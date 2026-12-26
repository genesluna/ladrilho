import {
  plain,
  wordCells,
  type ChatMsg,
  type Dir,
  type GameView,
  type Phase,
  type Player,
  type PuzzleView,
  type RoomView,
  type ServerMsg,
  type Size,
  type ThemeId,
  type Verdict,
  type Vote,
  type WordView,
} from '@ladrilho/shared';
import { create } from 'zustand';
import { emit } from './fx.ts';

export interface Cell {
  ch: string;
  locked: boolean;
  color: number | null;
  /** Lápis de quem escreveu. */
  pen: number | null;
  words: number[];
}

export interface Game {
  id: number;
  puzzle: PuzzleView;
  cells: Record<number, Cell>;
  hints: number;
  /** Palavras derrubadas na conferência, até alguém mexer nelas. */
  wrong: number[];
  /** Instante local em que a partida começou. */
  since: number;
  /** Duração final, quando termina. */
  took: number | null;
}

export interface Selection {
  cell: number;
  dir: Dir;
}

interface State {
  conn: 'idle' | 'connecting' | 'open' | 'lost';
  error: string | null;
  me: string;
  code: string;
  host: string;
  phase: Phase;
  theme: ThemeId;
  size: Size;
  dealing: boolean;
  players: Player[];
  chat: ChatMsg[];
  /** Mensagens que chegaram depois que o chat foi visto pela última vez. */
  unread: number;
  chatVisible: boolean;
  game: Game | null;
  sel: Selection | null;
  vote: (Omit<Vote, 'ms'> & { until: number }) | null;
  /** Revelação em andamento: a mesa inteira assiste junta. */
  reveal: { items: Verdict[]; at: number; shown: boolean } | null;
  ice: RTCIceServer[];
}

export const useStore = create<State>(() => ({
  conn: 'idle',
  error: null,
  me: '',
  code: '',
  host: '',
  phase: 'lobby',
  theme: 'mistura',
  size: 'media',
  dealing: false,
  players: [],
  chat: [],
  unread: 0,
  chatVisible: false,
  game: null,
  sel: null,
  vote: null,
  reveal: null,
  ice: [],
}));
export const get = useStore.getState;
export const set = useStore.setState;

let games = 0;
/** Letras enviadas e ainda não confirmadas: o eco delas não deve piscar na tela. */
const pending = new Map<number, number>();

export function markPending(cell: number) {
  pending.set(cell, (pending.get(cell) ?? 0) + 1);
}

function loadGame(view: GameView): Game {
  const cells: Record<number, Cell> = {};
  for (const c of view.cells) cells[c.i] = { ch: c.ch, locked: c.locked, color: c.color, pen: c.pen, words: [] };
  for (const w of view.puzzle.words)
    for (const i of wordCells(w, view.puzzle.w)) cells[i].words.push(w.id);
  pending.clear();
  return { id: ++games, puzzle: view.puzzle, cells, hints: view.hints, wrong: view.wrong, since: Date.now() - view.elapsed, took: null };
}

export function patchCell(i: number, patch: Partial<Cell>) {
  const { game } = get();
  if (!game?.cells[i]) return;
  set({ game: { ...game, cells: { ...game.cells, [i]: { ...game.cells[i], ...patch } } } });
}

export function cellsOf(word: WordView): number[] {
  return wordCells(word, get().game!.puzzle.w);
}

export function wordAt(game: Game, cell: number, dir: Dir): WordView | null {
  const id = game.cells[cell]?.words.find((w) => game.puzzle.words[w].dir === dir);
  return id === undefined ? null : game.puzzle.words[id];
}

export function activeWord(s: Pick<State, 'game' | 'sel'>): WordView | null {
  return s.game && s.sel ? wordAt(s.game, s.sel.cell, s.sel.dir) : null;
}

export const player = (id: string | null) => get().players.find((p) => p.id === id);

const localVote = (v: Vote | null) => v && { ids: v.ids, need: v.need, full: v.full, until: Date.now() + v.ms };

function enter(room: RoomView, you: string, ice: RTCIceServer[]) {
  stopReveal();
  const before = get();
  const game = room.game && loadGame(room.game);
  if (game && room.phase === 'finished') game.took = room.game!.elapsed;
  // Quem só reconectou continua com o cursor onde estava.
  const same = before.me === you && before.game && game && before.game.puzzle.w === game.puzzle.w && before.sel && game.cells[before.sel.cell];
  set({
    conn: 'open', error: null, me: you, code: room.code, host: room.host, phase: room.phase,
    theme: room.theme, size: room.size, players: room.players, chat: room.chat, dealing: false,
    unread: 0, ice, game: game && same ? { ...game, id: before.game!.id } : game,
    sel: same ? before.sel : game ? firstOpen(game) : null, reveal: null, vote: room.game ? localVote(room.game.vote) : null,
  });
}

function firstOpen(game: Game): Selection | null {
  const w = game.puzzle.words.find((x) => !x.answer);
  return w ? { cell: w.row * game.puzzle.w + w.col, dir: w.dir } : null;
}

/** O que esperaria e estragaria a surpresa se aparecesse no meio da revelação. */
const SPOILERS = new Set<ServerMsg['t']>(['cell', 'hint', 'game', 'lobby', 'finished', 'options', 'dealing', 'vote', 'verdict']);
let held: ServerMsg[] = [];
let stage = 0;

function stopReveal() {
  clearTimeout(stage);
  held = [];
}

function release() {
  set({ reveal: null });
  const queue = held;
  held = [];
  queue.forEach(apply);
}

/** Mostra um resultado por vez: suspense, a palavra vira, e só então os pontos. */
function runReveal(items: Verdict[]) {
  const pace = Math.max(0.55, Math.min(1.35, 15 / items.length)) * 1000;
  emit({ t: 'suspense' });
  set({ reveal: { items, at: -1, shown: false }, vote: null });
  const step = (at: number) => {
    if (at >= items.length) {
      stage = window.setTimeout(release, 900);
      return;
    }
    set({ reveal: { items, at, shown: false } });
    stage = window.setTimeout(() => {
      settle(items[at]);
      set({ reveal: { items, at, shown: true } });
      stage = window.setTimeout(() => step(at + 1), pace + (items[at].ok ? items[at].text.length * 35 : 300));
    }, pace * 0.75);
  };
  stage = window.setTimeout(() => step(0), 1300);
}

function settle(v: Verdict) {
  const { game, players, me } = get();
  if (!game) return;
  const word = game.puzzle.words[v.word];
  const at = cellsOf(word);
  const mine = v.by === me;
  if (!v.ok) {
    set({ game: { ...game, wrong: [...game.wrong, v.word] } });
    return emit({ t: 'wrong', cells: at, mine });
  }
  const letters = plain(v.text);
  const cells = { ...game.cells };
  at.forEach((i, k) => {
    pending.delete(i);
    cells[i] = { ...cells[i], ch: letters[k], locked: true, color: cells[i].color ?? v.color };
  });
  const words = game.puzzle.words.map((w) => (w.id === v.word ? { ...w, answer: v.text, color: v.color } : w));
  set({
    game: { ...game, cells, puzzle: { ...game.puzzle, words } },
    players: players.map((p) => ({ ...p, score: p.score + (v.gains.find((g) => g.id === p.id)?.points ?? 0) })),
  });
  emit({ t: 'solve', cells: at, color: v.color, mine, points: v.gains.find((g) => g.id === v.by)?.points ?? 0 });
}

export function apply(msg: ServerMsg) {
  const s = get();
  if (s.reveal) {
    if (SPOILERS.has(msg.t) || (msg.t === 'chat' && msg.msg.kind === 'event')) return void held.push(msg);
    if (msg.t === 'player') {
      // Presença e voz valem já; o placar espera a vez dele.
      held.push(msg);
      const { player: next } = msg;
      const old = s.players.find((p) => p.id === next.id);
      if (old) msg = { t: 'player', player: { ...next, score: old.score, words: old.words, assists: old.assists, misses: old.misses } };
    }
  }
  switch (msg.t) {
    case 'welcome':
      return enter(msg.room, msg.you, msg.ice);
    case 'error':
      return set({ error: msg.text, dealing: false });
    case 'player': {
      const known = s.players.some((p) => p.id === msg.player.id);
      const next = msg.player;
      if (!known) emit({ t: 'arrive' });
      return set({ players: known ? s.players.map((p) => (p.id === next.id ? next : p)) : [...s.players, next] });
    }
    case 'left':
      emit({ t: 'depart' });
      return set({ players: s.players.filter((p) => p.id !== msg.id) });
    case 'host':
      return set({ host: msg.id });
    case 'options':
      return set({ theme: msg.theme, size: msg.size });
    case 'dealing':
      return set({ dealing: msg.on });
    case 'game': {
      const game = loadGame(msg.game);
      return set({ game, phase: 'playing', dealing: false, sel: firstOpen(game), vote: null, error: null });
    }
    case 'lobby':
      return set({ phase: 'lobby', game: null, sel: null, vote: null });
    case 'cursor':
      return set({ players: s.players.map((p) => (p.id === msg.id ? { ...p, cursor: { cell: msg.cell, dir: msg.dir } } : p)) });
    case 'cell': {
      const mine = msg.by === s.me;
      const left = pending.get(msg.cell) ?? 0;
      if (mine && left > 0) pending.set(msg.cell, left - 1);
      if (left > (mine ? 1 : 0)) return;
      const cell = s.game?.cells[msg.cell];
      if (!cell || cell.ch === msg.ch) return;
      patchCell(msg.cell, { ch: msg.ch, pen: msg.ch ? (player(msg.by)?.color ?? null) : null });
      clearWrong(msg.cell);
      return emit({ t: msg.ch ? 'place' : 'erase', cell: msg.cell, mine: false });
    }
    case 'hint': {
      if (!s.game) return;
      pending.delete(msg.cell);
      patchCell(msg.cell, { ch: msg.ch, locked: true, pen: null });
      clearWrong(msg.cell);
      set({ game: { ...get().game!, hints: msg.hints } });
      return emit({ t: 'hint', cell: msg.cell });
    }
    case 'vote': {
      if (msg.vote && !s.vote) emit({ t: 'vote' });
      return set({ vote: localVote(msg.vote) });
    }
    case 'verdict':
      return runReveal(msg.items);
    case 'finished':
      if (s.game) set({ phase: 'finished', game: { ...s.game, took: msg.elapsed } });
      return emit({ t: 'finish' });
    case 'help': {
      const who = player(msg.by);
      if (s.game && who) emit({ t: 'help', cells: cellsOf(s.game.puzzle.words[msg.word]), color: who.color });
      return;
    }
    case 'chat': {
      const talk = msg.msg.kind !== 'event' && msg.msg.from !== s.me;
      if (talk && msg.msg.kind === 'chat') emit({ t: 'message' });
      return set({ chat: [...s.chat.slice(-119), msg.msg], unread: talk && !s.chatVisible ? s.unread + 1 : s.unread });
    }
  }
}

export function clearWrong(cell: number) {
  const { game } = get();
  const words = game?.cells[cell]?.words;
  if (game && words && game.wrong.some((w) => words.includes(w)))
    set({ game: { ...game, wrong: game.wrong.filter((w) => !words.includes(w)) } });
}

/** Há palavra completa esperando conferência? */
export function hasGuess(s: Pick<State, 'game'>): boolean {
  const g = s.game;
  return !!g && g.puzzle.words.some((w) => !w.answer && !g.wrong.includes(w.id) && wordCells(w, g.puzzle.w).every((i) => g.cells[i].ch));
}

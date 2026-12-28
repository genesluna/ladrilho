import {
  gridOf,
  LEVEL_DEFAULT,
  PAGES_DEFAULT,
  plain,
  sceneryOf,
  wordCells,
  type ChatMsg,
  type Dir,
  type GameView,
  type Level,
  type PageKind,
  type Phase,
  type Player,
  type Rating,
  type PuzzleView,
  type RoomView,
  type SceneryId,
  type SceneryPick,
  type ServerMsg,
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
  /** Dada pela lâmpada, e não escrita por alguém. */
  hint?: boolean;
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

interface Reveal {
  items: Verdict[];
  at: number;
  shown: boolean;
  /** Muitas de uma vez: as certas passam em varredura, e só os erros param para serem lidos. */
  quick: boolean;
}

/** Quantas vezes cada coisa aconteceu com a palavra. */
export interface Trouble {
  misses: number;
  hints: number;
  helps: number;
}

interface State {
  conn: 'idle' | 'connecting' | 'open' | 'lost';
  error: string | null;
  /** O servidor já é de uma versão que esta aba não entende. Só recarregar a página resolve. */
  outdated: boolean;
  me: string;
  code: string;
  host: string;
  phase: Phase;
  themes: ThemeId[];
  pages: PageKind[];
  level: Level;
  scenery: SceneryPick;
  draw: number;
  allowHints: boolean;
  allowOpen: boolean;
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
  reveal: Reveal | null;
  /** O que esta pessoa achou de cada dica da rodada. */
  ratings: Record<number, Rating>;
  /** O que deu trabalho em cada palavra da rodada. */
  trouble: Record<number, Trouble>;
  /** Palavra que a mesa acabou de abrir, com a pergunta sobre a dica ainda na tela. */
  asking: number | null;
  /** Primeiro toque num botão sem volta: a casa da lâmpada ou a palavra da resposta. O segundo confirma. */
  sure: { what: 'hint' | 'open'; at: number } | null;
  ice: RTCIceServer[];
  /** Teclado da tela aberto; `null` onde ele não existe, na tela larga. */
  keys: boolean | null;
}

export const useStore = create<State>(() => ({
  conn: 'idle',
  error: null,
  outdated: false,
  me: '',
  code: '',
  host: '',
  phase: 'lobby',
  themes: ['mistura'],
  pages: PAGES_DEFAULT,
  level: LEVEL_DEFAULT,
  scenery: 'auto',
  draw: 0,
  allowHints: true,
  allowOpen: true,
  dealing: false,
  players: [],
  chat: [],
  unread: 0,
  chatVisible: false,
  game: null,
  sel: null,
  vote: null,
  reveal: null,
  ratings: {},
  trouble: {},
  asking: null,
  sure: null,
  ice: [],
  keys: null,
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
  for (const c of view.cells)
    cells[c.i] = {
      ch: c.ch,
      locked: c.locked,
      color: c.color,
      pen: c.pen,
      hint: c.hint,
      words: [],
    };
  for (const w of view.puzzle.words)
    for (const i of wordCells(w, view.puzzle.grids)) cells[i].words.push(w.id);
  pending.clear();
  return {
    id: ++games,
    puzzle: view.puzzle,
    cells,
    hints: view.hints,
    wrong: view.wrong,
    since: Date.now() - view.elapsed,
    took: null,
  };
}

export function patchCell(i: number, patch: Partial<Cell>) {
  const { game } = get();
  if (!game?.cells[i]) return;
  set({ game: { ...game, cells: { ...game.cells, [i]: { ...game.cells[i], ...patch } } } });
}

export function cellsOf(word: WordView): number[] {
  return wordCells(word, get().game!.puzzle.grids);
}

export function wordAt(game: Game, cell: number, dir: Dir): WordView | null {
  const id = game.cells[cell]?.words.find((w) => game.puzzle.words[w].dir === dir);
  return id === undefined ? null : game.puzzle.words[id];
}

export function activeWord(s: Pick<State, 'game' | 'sel'>): WordView | null {
  return s.game && s.sel ? wordAt(s.game, s.sel.cell, s.sel.dir) : null;
}

/** Grade em cena: a da palavra que está sendo revelada ou a do cursor. */
export function activeGrid(s: Pick<State, 'game' | 'sel' | 'reveal'>): number {
  if (!s.game) return 0;
  const now = s.reveal?.items[s.reveal.at];
  if (now) return s.game.puzzle.words[now.word].on;
  return s.sel ? gridOf(s.sel.cell, s.game.puzzle.grids) : 0;
}

/** Cenário em cena. Fora de uma mesa vale a madeira, a cara do jogo. */
export const activeScenery = (s: Pick<State, 'code' | 'scenery' | 'themes' | 'draw'>): SceneryId =>
  s.code ? sceneryOf(s.scenery, s.themes, s.draw) : 'madeira';

export const player = (id: string | null) => get().players.find((p) => p.id === id);

const localVote = (v: Vote | null) =>
  v && { ids: v.ids, need: v.need, full: v.full, word: v.word, until: Date.now() + v.ms };

/** Quem só reconectou continua com o cursor onde estava. */
function keptCursor(before: State, game: Game): Selection | null {
  const { sel } = before;
  if (!before.game || !sel || !game.cells[sel.cell]) return null;
  const clues = (g: Game) => JSON.stringify(g.puzzle.words.map((w) => w.clue));
  return clues(before.game) === clues(game) ? sel : null;
}

function enter(room: RoomView, you: string, ice: RTCIceServer[]) {
  stopReveal();
  const before = get();
  const game = room.game && loadGame(room.game);
  if (game && room.phase === 'finished') game.took = room.game!.elapsed;
  // Uma página pode ter virado enquanto a conexão caiu: basta que as de antes sejam as mesmas. O jogador pode ser outro:
  // quem demora a voltar perde o lugar, e não os votos que deu nas dicas.
  const round =
    before.code === room.code &&
    !!before.game &&
    before.game.puzzle.words.every((w, k) => w.clue === game?.puzzle.words[k]?.clue);
  const cursor = before.me === you && game ? keptCursor(before, game) : null;
  set({
    conn: 'open',
    error: null,
    me: you,
    code: room.code,
    host: room.host,
    phase: room.phase,
    themes: room.themes,
    pages: room.pages,
    level: room.level,
    scenery: room.scenery,
    draw: room.draw,
    allowHints: room.allowHints,
    allowOpen: room.allowOpen,
    players: room.players,
    chat: room.chat,
    dealing: false,
    asking: null,
    sure: null,
    // Os números das palavras são da partida: os de outra mesa apontariam para o lugar errado.
    ...(!round && { ratings: {}, trouble: {} }),
    unread: 0,
    ice,
    game: game && cursor ? { ...game, id: before.game!.id } : game,
    sel: cursor ?? (game && firstOpen(game)),
    reveal: null,
    vote: room.game ? localVote(room.game.vote) : null,
  });
}

function firstOpen(game: Game): Selection | null {
  const w = game.puzzle.words.find((x) => !x.answer);
  return w ? { cell: wordCells(w, game.puzzle.grids)[0], dir: w.dir } : null;
}

/** O que esperaria e estragaria a surpresa se aparecesse no meio da revelação. */
const SPOILERS = new Set<ServerMsg['t']>([
  'cell',
  'hint',
  'game',
  'page',
  'lobby',
  'finished',
  'options',
  'dealing',
  'vote',
  'verdict',
]);
const PAGE_PAUSE = 1400;
/** A resposta que ninguém achou fica na tela o bastante para ser lida. */
const OPENED_PAUSE = 1800;
let held: { msg: ServerMsg; at: number }[] = [];
let stage = 0;

export function stopReveal() {
  clearTimeout(stage);
  held = [];
}

function release() {
  const last = get().reveal?.items.at(-1);
  set({ reveal: null, ...(last?.opened && { asking: last.word }) });
  const queue = held;
  held = [];
  for (const { msg, at } of queue) {
    if (msg.t === 'vote' && msg.vote)
      apply({ t: 'vote', vote: { ...msg.vote, ms: Math.max(0, msg.vote.ms - (Date.now() - at)) } });
    else if (msg.t !== 'player') apply(msg);
    else {
      // Só o placar esperou: cursor e presença já mudaram, e a pessoa pode até ter saído.
      const { id, score, words, assists, misses } = msg.player;
      set({
        players: get().players.map((p) =>
          p.id === id ? { ...p, score, words, assists, misses } : p,
        ),
      });
    }
  }
}

/** Mostra um resultado por vez: suspense, a palavra vira, e só então os pontos. */
function runReveal(all: Verdict[]) {
  // As certas dividem um tempo fixo, sejam poucas ou a página inteira; quem para a mesa são os erros.
  const quick = all.length > 10;
  // Na varredura os erros ficam para o fim: não cortam o embalo e são a última coisa que a mesa lê.
  const items = quick ? [...all.filter((v) => v.ok), ...all.filter((v) => !v.ok)] : all;
  const pace = Math.max(60, Math.min(800, 4500 / items.length));
  const pause = Math.max(350, Math.min(1000, 6000 / items.filter((v) => !v.ok).length));
  emit({ t: 'suspense' });
  set({ reveal: { items, at: -1, shown: false, quick }, vote: null });
  const rest = (v: Verdict) => {
    if (v.opened) return OPENED_PAUSE;
    return v.ok ? pace * 0.6 : pause;
  };
  const step = (at: number) => {
    if (at >= items.length) {
      // Página completa merece um respiro antes de a próxima chegar.
      const page = held.find(({ msg: m }) => m.t === 'verdict' || m.t === 'page')?.msg.t === 'page';
      if (page) {
        emit({ t: 'page' });
        set({ reveal: { items, at, shown: false, quick } });
      }
      stage = window.setTimeout(release, page ? PAGE_PAUSE : 500);
      return;
    }
    set({ reveal: { items, at, shown: false, quick } });
    stage = window.setTimeout(() => {
      settle(items[at], quick);
      set({ reveal: { items, at, shown: true, quick } });
      stage = window.setTimeout(() => step(at + 1), rest(items[at]));
    }, pace * 0.4);
  };
  stage = window.setTimeout(() => step(0), 700);
}

function settle(v: Verdict, quick: boolean) {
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
  if (v.opened) {
    at.forEach((i, k) => {
      pending.delete(i);
      if (game.cells[i].ch !== letters[k]) clearWrong(i);
      patchCell(i, { ch: letters[k], locked: true, pen: null });
    });
    const now = get().game!;
    const words = now.puzzle.words.map((w) =>
      w.id === v.word ? { ...w, answer: v.text, opened: true } : w,
    );
    set({
      game: {
        ...now,
        wrong: now.wrong.filter((w) => w !== v.word),
        puzzle: { ...now.puzzle, words },
      },
    });
    return emit({ t: 'hint', cell: at[0] });
  }
  const cells = { ...game.cells };
  at.forEach((i, k) => {
    pending.delete(i);
    cells[i] = { ...cells[i], ch: letters[k], locked: true, color: cells[i].color ?? v.color };
  });
  const words = game.puzzle.words.map((w) =>
    w.id === v.word ? { ...w, answer: v.text, color: v.color } : w,
  );
  set({
    game: { ...game, cells, puzzle: { ...game.puzzle, words } },
    players: players.map((p) => ({
      ...p,
      score: p.score + (v.gains.find((g) => g.id === p.id)?.points ?? 0),
    })),
  });
  emit({
    t: 'solve',
    cells: at,
    color: v.color,
    mine,
    quick,
    points: v.gains.find((g) => g.id === v.by)?.points ?? 0,
  });
}

/** Guarda para depois da revelação o que a estragaria, e devolve o que já vale agora. */
function hold(msg: ServerMsg): ServerMsg | null {
  const later = { msg, at: Date.now() };
  if (SPOILERS.has(msg.t) || (msg.t === 'chat' && msg.msg.kind === 'event')) {
    held.push(later);
    return null;
  }
  if (msg.t !== 'player') return msg;
  // Presença e voz valem já; o placar espera a vez dele.
  held.push(later);
  const old = player(msg.player.id);
  if (!old) return msg;
  const { score, words, assists, misses } = old;
  return { t: 'player', player: { ...msg.player, score, words, assists, misses } };
}

type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

function takePlayer({ player: next }: Msg<'player'>) {
  const { players } = get();
  const known = players.some((p) => p.id === next.id);
  if (!known) emit({ t: 'arrive' });
  set({ players: known ? players.map((p) => (p.id === next.id ? next : p)) : [...players, next] });
}

function takeGame(msg: Msg<'game'>) {
  const game = loadGame(msg.game);
  set({
    ratings: {},
    trouble: {},
    asking: null,
    sure: null,
    game,
    phase: 'playing',
    dealing: false,
    sel: firstOpen(game),
    vote: null,
    error: null,
  });
}

/** A mesma partida: as grades prontas ficam onde estão e a nova entra ao lado. */
function takePage(msg: Msg<'page'>) {
  const { game: old, players } = get();
  // O tempo recebido é de antes da revelação: vale o relógio que já estava correndo.
  const next = loadGame(msg.game);
  const game = { ...next, id: old?.id ?? next.id, since: old?.since ?? next.since };
  // Quem ainda não escolheu casa na página nova já não está na antiga.
  const { grids } = game.puzzle;
  const here = (p: Player) =>
    !!p.cursor && grids[gridOf(p.cursor.cell, grids)]?.page === grids.at(-1)!.page;
  set({
    game,
    sel: firstOpen(game),
    vote: null,
    players: players.map((p) => (here(p) ? p : { ...p, cursor: null })),
  });
}

function takeCell({ cell: at, ch, by }: Msg<'cell'>) {
  const { me, game } = get();
  const mine = by === me;
  const left = pending.get(at) ?? 0;
  if (mine && left > 0) pending.set(at, left - 1);
  if (left > (mine ? 1 : 0)) return;
  const cell = game?.cells[at];
  if (!cell) return;
  if (cell.ch === ch) return clearWrong(at);
  patchCell(at, { ch, pen: ch ? (player(by)?.color ?? null) : null });
  clearWrong(at);
  emit({ t: ch ? 'place' : 'erase', cell: at, mine: false });
}

function takeHint({ cell, ch, hints }: Msg<'hint'>) {
  const { game } = get();
  if (!game) return;
  pending.delete(cell);
  patchCell(cell, { ch, locked: true, pen: null, hint: true });
  trouble('hints', game.cells[cell]?.words ?? []);
  clearWrong(cell);
  set({ game: { ...get().game!, hints } });
  emit({ t: 'hint', cell });
}

function takeHelp(msg: Msg<'help'>) {
  const who = player(msg.by);
  // Pode ser de uma página que esta tela ainda não abriu.
  const word = get().game?.puzzle.words[msg.word];
  if (word) trouble('helps', [word.id]);
  if (word && who) emit({ t: 'help', cells: cellsOf(word), color: who.color });
}

function takeChat({ msg }: Msg<'chat'>) {
  const { me, chat, chatVisible, unread } = get();
  const talk = msg.kind !== 'event' && msg.from !== me;
  if (talk && msg.kind === 'chat') emit({ t: 'message' });
  set({ chat: [...chat.slice(-119), msg], unread: talk && !chatVisible ? unread + 1 : unread });
}

export function apply(msg: ServerMsg) {
  const now = get().reveal ? hold(msg) : msg;
  if (now) take(now);
}

function take(msg: ServerMsg) {
  const s = get();
  switch (msg.t) {
    case 'welcome':
      return enter(msg.room, msg.you, msg.ice);
    case 'error':
      return set({
        error: msg.text,
        dealing: false,
        outdated: s.outdated || msg.code === 'outdated',
      });
    case 'player':
      return takePlayer(msg);
    case 'left':
      emit({ t: 'depart' });
      return set({ players: s.players.filter((p) => p.id !== msg.id) });
    case 'host':
      return set({ host: msg.id });
    case 'options':
      return set({
        error: null,
        themes: msg.themes,
        pages: msg.pages,
        level: msg.level,
        scenery: msg.scenery,
        draw: msg.draw,
        allowHints: msg.allowHints,
        allowOpen: msg.allowOpen,
      });
    case 'dealing':
      return set({ dealing: msg.on });
    case 'game':
      return takeGame(msg);
    case 'page':
      return takePage(msg);
    case 'lobby':
      return set({ phase: 'lobby', game: null, sel: null, vote: null, asking: null });
    case 'cursor': {
      const cursor = { cell: msg.cell, dir: msg.dir };
      return set({ players: s.players.map((p) => (p.id === msg.id ? { ...p, cursor } : p)) });
    }
    case 'cell':
      return takeCell(msg);
    case 'hint':
      return takeHint(msg);
    case 'vote':
      if (msg.vote && !s.vote) emit({ t: 'vote' });
      return set({ vote: localVote(msg.vote) });
    case 'verdict':
      trouble(
        'misses',
        msg.items.filter((i) => !i.ok).map((i) => i.word),
      );
      return runReveal(msg.items);
    case 'finished':
      if (s.game) set({ phase: 'finished', game: { ...s.game, took: msg.elapsed } });
      return emit({ t: 'finish' });
    case 'help':
      return takeHelp(msg);
    case 'chat':
      return takeChat(msg);
  }
}

function trouble(kind: keyof Trouble, words: number[]) {
  const next = { ...get().trouble };
  for (const w of words) {
    const old = next[w] ?? { misses: 0, hints: 0, helps: 0 };
    next[w] = { ...old, [kind]: old[kind] + 1 };
  }
  set({ trouble: next });
}

/** As palavras que a mesa abriu e, até completar três, as que mais deram trabalho. */
export function troubled(s: Pick<State, 'trouble' | 'game'>): number[] {
  const opened = s.game!.puzzle.words.filter((w) => w.opened).map((w) => w.id);
  const sum = (w: number) => Object.values(s.trouble[w]).reduce((a: number, b: number) => a + b, 0);
  const hard = Object.keys(s.trouble)
    .map(Number)
    .filter((w) => !opened.includes(w))
    .sort((a, b) => sum(b) - sum(a));
  return [...opened, ...hard.slice(0, Math.max(0, 3 - opened.length))];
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
  return (
    !!g &&
    g.puzzle.words.some(
      (w) =>
        !w.answer &&
        !g.wrong.includes(w.id) &&
        wordCells(w, g.puzzle.grids).every((i) => g.cells[i].ch),
    )
  );
}

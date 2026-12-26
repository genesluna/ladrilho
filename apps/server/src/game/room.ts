import { generate, type Deal } from '@ladrilho/engine';
import {
  CHAT_MAX,
  GLAZES,
  MAX_PLAYERS,
  NAME_MAX,
  plain,
  SIZES,
  THEMES,
  wordCells,
  type ChatMsg,
  type ClientMsg,
  type GameView,
  type Phase,
  type Player,
  type RoomView,
  type ServerMsg,
  type Size,
  type ThemeId,
  type Verdict,
  type Vote,
  type WordView,
} from '@ladrilho/shared';

export const POINTS = { letter: 10, assist: 5 };
const CHAT_KEEP = 80;
const VOTE_MS = 30_000;
const FULL_MS = 6_000;

interface Puzzle {
  w: number;
  h: number;
  theme: ThemeId;
  words: (WordView & { grid: string; full: string; topic: string })[];
}

interface Cell {
  ch: string;
  by: string | null;
  pen: number | null;
  hint: boolean;
  locked: boolean;
  color: number | null;
  words: number[];
}

interface Game {
  puzzle: Puzzle;
  cells: Map<number, Cell>;
  solved: Set<number>;
  wrong: Set<number>;
  topics: Map<string, Topics>;
  hints: number;
  startedAt: number;
  endedAt: number | null;
}

/** Desempenho por tema da palavra, para o ranking por tópico. */
export type Topics = Record<string, { points: number; words: number; misses: number }>;

export interface MatchRecord {
  room: string;
  theme: ThemeId;
  size: Size;
  elapsed: number;
  players: { name: string; color: number; score: number; words: number; assists: number; misses: number; topics: Topics }[];
}

/** O que a sala precisa do mundo lá fora. */
export interface RoomDeps {
  send: (playerId: string, msg: ServerMsg) => void;
  /** Sorteia as candidatas de uma partida. */
  deal: (theme: ThemeId) => Promise<Deal>;
  /** Palavras que entraram na grade, para demorarem a voltar. */
  onDealt?: (grids: string[]) => void;
  onFinished?: (match: MatchRecord) => void;
  now?: () => number;
  rnd?: () => number;
}

/**
 * Regras de uma sala, sem saber nada de rede nem de NestJS: recebe mensagens já
 * associadas a um jogador e responde por `send`. O servidor é a autoridade.
 */
export class Room {
  readonly players = new Map<string, Player>();
  host = '';
  phase: Phase = 'lobby';
  theme: ThemeId = 'mistura';
  size: Size = 'media';
  private chat: ChatMsg[] = [];
  private chatId = 0;
  private game: Game | null = null;
  private dealing = false;
  private vote: { ids: Set<string>; full: boolean; until: number; timer: NodeJS.Timeout } | null = null;

  constructor(
    readonly code: string,
    private readonly deps: RoomDeps,
  ) {}

  private now() {
    return (this.deps.now ?? Date.now)();
  }
  private send(id: string, msg: ServerMsg) {
    this.deps.send(id, msg);
  }

  // ---------- pessoas ----------

  get full() {
    return this.players.size >= MAX_PLAYERS;
  }
  get empty() {
    return ![...this.players.values()].some((p) => p.online);
  }

  add(id: string, rawName: unknown, wanted: unknown): Player {
    const taken = new Set([...this.players.values()].map((p) => p.color));
    const color = Number.isInteger(wanted) && GLAZES[wanted as number] && !taken.has(wanted as number)
      ? (wanted as number)
      : GLAZES.findIndex((_, i) => !taken.has(i));
    const player: Player = {
      id,
      name: clean(rawName, NAME_MAX) || 'Visitante',
      color,
      score: 0,
      words: 0,
      assists: 0,
      misses: 0,
      online: true,
      voice: 'off',
      cursor: null,
    };
    this.players.set(id, player);
    if (!this.host) this.host = id;
    this.others(id, { t: 'player', player });
    this.event(player, 'sentou à mesa');
    return player;
  }

  setOnline(id: string, online: boolean) {
    const p = this.players.get(id);
    if (!p) return;
    p.online = online;
    if (!online) {
      p.voice = 'off';
      p.cursor = null;
    }
    this.others(id, { t: 'player', player: p });
    if (!online) this.rehost();
    else if (!this.players.get(this.host)?.online) this.rehost();
    this.recount();
  }

  remove(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.all({ t: 'left', id });
    this.event(p, 'deixou a mesa');
    this.rehost();
    this.recount();
  }

  private rehost() {
    if (this.players.get(this.host)?.online) return;
    const next = [...this.players.values()].find((p) => p.online);
    if (next && next.id !== this.host) {
      this.host = next.id;
      this.all({ t: 'host', id: next.id });
    }
  }

  view(): RoomView {
    return {
      code: this.code,
      host: this.host,
      phase: this.phase,
      theme: this.theme,
      size: this.size,
      players: [...this.players.values()],
      chat: this.chat,
      game: this.gameView(),
    };
  }

  // ---------- mensagens ----------

  handle(id: string, msg: ClientMsg) {
    const p = this.players.get(id);
    if (!p) return;
    switch (msg.t) {
      case 'options':
        if (id !== this.host || this.phase === 'playing' || this.dealing) return;
        if (!THEMES.some((t) => t.id === msg.theme) || !Object.hasOwn(SIZES, msg.size)) return;
        this.theme = msg.theme;
        this.size = msg.size;
        return this.all({ t: 'options', theme: this.theme, size: this.size });
      case 'start':
        if (id === this.host && this.phase !== 'playing') void this.start();
        return;
      case 'lobby':
        if (id !== this.host || this.phase === 'lobby' || this.dealing) return;
        this.closeVote();
        this.phase = 'lobby';
        this.game = null;
        return this.all({ t: 'lobby' });
      case 'cursor': {
        if (!this.game?.cells.has(msg.cell) || (msg.dir !== 'A' && msg.dir !== 'D')) return;
        p.cursor = { cell: msg.cell, dir: msg.dir };
        return this.others(id, { t: 'cursor', id, cell: msg.cell, dir: msg.dir });
      }
      case 'set':
        return this.setLetter(p, msg.cell, typeof msg.ch === 'string' ? plain(msg.ch).slice(0, 1) : '');
      case 'hint':
        return this.hint(p, msg.cell);
      case 'help': {
        const w = this.game?.puzzle.words[msg.word];
        if (!w || this.game!.solved.has(w.id)) return;
        this.all({ t: 'help', word: w.id, by: id });
        return this.say({ kind: 'help', from: id, name: p.name, color: p.color, text: 'pediu ajuda com', word: w.id });
      }
      case 'check':
        return this.askCheck(p);
      case 'chat': {
        const text = clean(msg.text, CHAT_MAX);
        if (text) this.say({ kind: 'chat', from: id, name: p.name, color: p.color, text });
        return;
      }
      case 'voice':
        if (msg.state !== 'off' && msg.state !== 'on' && msg.state !== 'muted') return;
        p.voice = msg.state;
        return this.all({ t: 'player', player: p });
      case 'signal':
        if (msg.to !== id && this.players.get(msg.to)?.online) this.send(msg.to, { t: 'signal', from: id, data: msg.data });
        return;
    }
  }

  // ---------- partida ----------

  async start() {
    if (this.dealing) return;
    this.dealing = true;
    this.all({ t: 'dealing', on: true });
    try {
      const { w, h, words } = generate(await this.deps.deal(this.theme), SIZES[this.size], this.deps.rnd);
      this.begin({
        w, h, theme: this.theme,
        words: words.map(({ entry, dir, row, col }, id) => ({
          id, dir, row, col, len: entry.grid.length, clue: entry.clue, grid: entry.grid, full: entry.answer, topic: entry.theme,
        })),
      });
    } catch (err) {
      console.error('Falha ao montar a grade', err);
      this.all({ t: 'dealing', on: false });
      this.send(this.host, { t: 'error', code: 'deal', text: 'Não foi possível montar a grade. Tente de novo.' });
    } finally {
      this.dealing = false;
    }
  }

  private begin(puzzle: Puzzle) {
    const cells = new Map<number, Cell>();
    for (const w of puzzle.words)
      for (const i of wordCells(w, puzzle.w)) {
        const c = cells.get(i) ?? { ch: '', by: null, pen: null, hint: false, locked: false, color: null, words: [] };
        c.words.push(w.id);
        cells.set(i, c);
      }
    this.game = { puzzle, cells, solved: new Set(), wrong: new Set(), topics: new Map(), hints: SIZES[this.size].hints, startedAt: this.now(), endedAt: null };
    this.phase = 'playing';
    for (const p of this.players.values()) {
      Object.assign(p, { score: 0, words: 0, assists: 0, misses: 0, cursor: null });
      this.all({ t: 'player', player: p });
    }
    this.all({ t: 'game', game: this.gameView()! });
    this.deps.onDealt?.(puzzle.words.map((w) => w.grid));
  }

  private setLetter(p: Player, i: number, ch: string) {
    const cell = this.phase === 'playing' ? this.game?.cells.get(i) : undefined;
    if (!cell) return;
    if (cell.locked) {
      // Corrige a tela de quem digitou enquanto a palavra era resolvida.
      return this.send(p.id, { t: 'cell', cell: i, ch: cell.ch, by: cell.by ?? p.id });
    }
    cell.ch = ch;
    cell.by = ch ? p.id : null;
    cell.pen = ch ? p.color : null;
    this.all({ t: 'cell', cell: i, ch, by: p.id });
    this.touched(cell);
  }

  private hint(p: Player, i: number) {
    const g = this.phase === 'playing' ? this.game : null;
    const cell = g?.cells.get(i);
    if (!g || !cell || cell.locked || g.hints <= 0) return;
    const w = g.puzzle.words[cell.words[0]];
    cell.ch = w.grid[wordCells(w, g.puzzle.w).indexOf(i)];
    Object.assign(cell, { by: null, pen: null, hint: true, locked: true });
    g.hints--;
    this.all({ t: 'hint', cell: i, ch: cell.ch, by: p.id, hints: g.hints });
    this.touched(cell);
  }

  /** Uma casa mudou: some a marca de erro, e a grade pode ter acabado de encher ou de abrir. */
  private touched(cell: Cell) {
    const g = this.game!;
    for (const id of cell.words) g.wrong.delete(id);
    if (this.vote?.full) this.closeVote();
    if (cell.ch && [...g.cells.values()].every((c) => c.ch)) this.openVote(true);
  }

  // ---------- conferência ----------

  /** Palavras completas que ainda ninguém confirmou. */
  private guesses() {
    const g = this.game!;
    return g.puzzle.words
      .filter((w) => !g.solved.has(w.id) && !g.wrong.has(w.id))
      .map((w) => ({ w, cells: wordCells(w, g.puzzle.w).map((i) => g.cells.get(i)!) }))
      .filter(({ cells }) => cells.every((c) => c.ch));
  }

  private need() {
    const online = [...this.players.values()].filter((p) => p.online).length;
    return Math.floor(online / 2) + 1;
  }

  private askCheck(p: Player) {
    if (this.phase !== 'playing' || this.vote?.full || !this.guesses().length) return;
    if (!this.vote) this.openVote(false);
    this.vote!.ids.add(p.id);
    this.recount();
  }

  private openVote(full: boolean) {
    this.closeVote(false);
    const ms = full ? FULL_MS : VOTE_MS;
    const timer = setTimeout(() => {
      this.closeVote();
      if (full) this.judge();
    }, ms);
    timer.unref();
    this.vote = { ids: new Set(), full, until: this.now() + ms, timer };
    if (full) this.all({ t: 'vote', vote: this.voteView() });
  }

  private closeVote(tell = true) {
    if (!this.vote) return;
    clearTimeout(this.vote.timer);
    this.vote = null;
    if (tell) this.all({ t: 'vote', vote: null });
  }

  private recount() {
    if (!this.vote || this.vote.full) return;
    const yes = [...this.vote.ids].filter((id) => this.players.get(id)?.online).length;
    if (yes >= this.need()) {
      this.closeVote();
      this.judge();
    } else this.all({ t: 'vote', vote: this.voteView() });
  }

  private voteView(): Vote | null {
    if (!this.vote) return null;
    return { ids: [...this.vote.ids], need: this.need(), full: this.vote.full, ms: Math.max(0, this.vote.until - this.now()) };
  }

  /** A hora da verdade: confirma as certas, marca as erradas e conta os pontos. */
  private judge() {
    const g = this.game!;
    const items: Verdict[] = [];
    for (const { w, cells } of this.guesses()) {
      const text = cells.map((c) => c.ch).join('');
      const ok = text === w.grid;
      const letters = new Map<string, number>();
      for (const c of cells) if (c.by && this.players.has(c.by)) letters.set(c.by, (letters.get(c.by) ?? 0) + 1);
      // Dono do palpite: quem escreveu mais letras; no empate, quem escreveu depois.
      const by = [...letters].reduce<[string, number] | null>((top, x) => (!top || x[1] >= top[1] ? x : top), null)?.[0] ?? null;
      const owner = by ? this.players.get(by)! : null;
      const gains: Verdict['gains'] = [];
      if (ok) {
        g.solved.add(w.id);
        w.answer = w.full;
        w.color = owner?.color ?? 0;
        if (owner) {
          owner.words++;
          gains.push({ id: owner.id, points: cells.filter((c) => !c.hint).length * POINTS.letter });
        }
        for (const [id, n] of letters) {
          if (id === by) continue;
          this.players.get(id)!.assists += n;
          gains.push({ id, points: n * POINTS.assist });
        }
        for (const { id, points } of gains) {
          this.players.get(id)!.score += points;
          const t = this.topic(id, w.topic);
          t.points += points;
          if (id === by) t.words++;
        }
      } else {
        g.wrong.add(w.id);
        if (owner) {
          owner.misses++;
          this.topic(owner.id, w.topic).misses++;
        }
      }
      items.push({ word: w.id, ok, text: ok ? w.full : text, by, name: owner?.name ?? 'Alguém', color: owner?.color ?? 0, gains });
    }
    // Só trava depois de julgar tudo, para a autoria das letras valer nos dois sentidos.
    for (const { word, ok, color } of items)
      if (ok)
        for (const i of wordCells(g.puzzle.words[word], g.puzzle.w)) {
          const c = g.cells.get(i)!;
          c.locked = true;
          c.color ??= color;
        }
    if (!items.length) return;
    this.all({ t: 'verdict', items });
    for (const p of this.players.values()) this.all({ t: 'player', player: p });
    const right = items.filter((i) => i.ok).length;
    const say = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    this.say({
      kind: 'event', from: null, name: 'Conferência', color: 5,
      text: [right && say(right, 'certa', 'certas'), items.length - right && say(items.length - right, 'errada', 'erradas')].filter(Boolean).join(' e '),
    });
    for (const i of items) {
      if (i.ok) continue;
      const w = g.puzzle.words[i.word];
      this.say({ kind: 'event', from: i.by, name: i.name, color: i.color, text: `jurava que "${w.clue}" era ${i.text}` });
    }
    if (g.solved.size === g.puzzle.words.length) this.finish();
  }

  private topic(id: string, theme: string) {
    const { topics } = this.game!;
    const mine = topics.get(id) ?? {};
    topics.set(id, mine);
    return (mine[theme] ??= { points: 0, words: 0, misses: 0 });
  }

  private finish() {
    const g = this.game!;
    this.phase = 'finished';
    g.endedAt = this.now();
    const elapsed = g.endedAt - g.startedAt;
    this.all({ t: 'finished', elapsed });
    this.deps.onFinished?.({
      room: this.code,
      theme: g.puzzle.theme,
      size: this.size,
      elapsed,
      players: [...this.players.values()].map(({ id, name, color, score, words, assists, misses }) => ({
        name, color, score, words, assists, misses, topics: g.topics.get(id) ?? {},
      })),
    });
  }

  private gameView(): GameView | null {
    const g = this.game;
    if (!g) return null;
    return {
      puzzle: {
        w: g.puzzle.w,
        h: g.puzzle.h,
        theme: g.puzzle.theme,
        words: g.puzzle.words.map(({ grid: _g, full: _f, topic: _t, ...view }) => view),
      },
      cells: [...g.cells].map(([i, c]) => ({ i, ch: c.ch, locked: c.locked, color: c.color, pen: c.pen })),
      elapsed: (g.endedAt ?? this.now()) - g.startedAt,
      hints: g.hints,
      wrong: [...g.wrong],
      vote: this.voteView(),
    };
  }

  /** Só para testes: a resposta de cada palavra. */
  solution() {
    return this.game!.puzzle.words.map((w) => ({ id: w.id, grid: w.grid, cells: wordCells(w, this.game!.puzzle.w) }));
  }

  // ---------- envio ----------

  private event(p: Player, text: string) {
    this.say({ kind: 'event', from: p.id, name: p.name, color: p.color, text });
  }
  private say(msg: Omit<ChatMsg, 'id'>) {
    const full = { ...msg, id: ++this.chatId };
    this.chat = [...this.chat.slice(1 - CHAT_KEEP), full];
    this.all({ t: 'chat', msg: full });
  }
  private all(msg: ServerMsg) {
    for (const p of this.players.values()) if (p.online) this.send(p.id, msg);
  }
  private others(id: string, msg: ServerMsg) {
    for (const p of this.players.values()) if (p.online && p.id !== id) this.send(p.id, msg);
  }
}

function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return [...raw.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
}

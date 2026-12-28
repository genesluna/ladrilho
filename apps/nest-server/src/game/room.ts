import { generateSoftly, type Deal } from '@ladrilho/engine';
import {
  ANIMALS,
  CHAT_MAX,
  GLAZES,
  isSceneryPick,
  MAX_PLAYERS,
  NAME_MAX,
  PAGES,
  LEVEL_DEFAULT,
  LEVELS,
  PAGES_DEFAULT,
  PAGES_MAX,
  plain,
  RATINGS,
  SCENERIES,
  tidyThemes,
  wordCells,
  type ChatMsg,
  type ClientMsg,
  type GameView,
  type Invitation,
  type Level,
  type GridView,
  type PageKind,
  type Phase,
  type Player,
  type Rating,
  type RoomView,
  type SceneryPick,
  type ServerMsg,
  type ThemeId,
  type Verdict,
  type Vote,
  type WordView,
} from '@ladrilho/shared';

export const POINTS = { letter: 10, assist: 5 };
const CHAT_KEEP = 80;
const VOTE_MS = 30_000;
const FULL_MS = 4_000;
/** Quanto a tela leva para mostrar a palavra aberta. Ninguém escreve nesse meio-tempo, e a pausa da conferência só vale depois. */
const OPENING_MS = 3_500;
/** Cor da palavra que ninguém acertou: Ardósia, a mais neutra. */
const OPENED = 7;

/** O que o cliente pede numa mensagem desse tipo. */
type Asked<T extends ClientMsg['t']> = Extract<ClientMsg, { t: T }>;

type Word = WordView & { grid: string; full: string; topic: string };

interface Puzzle {
  pages: PageKind[];
  grids: GridView[];
  themes: ThemeId[];
  words: Word[];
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

/** Uma palavra completa, com as casas dela. */
interface Guess {
  w: Word;
  cells: Cell[];
}

interface Game {
  /** O que a mesa já viu: as páginas abertas. */
  puzzle: Puzzle;
  /** A rodada inteira. As páginas fechadas não saem daqui. */
  round: Puzzle;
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
  themes: ThemeId[];
  pages: PageKind[];
  level: Level;
  elapsed: number;
  players: {
    name: string;
    color: number;
    avatar: number;
    score: number;
    words: number;
    assists: number;
    misses: number;
    topics: Topics;
  }[];
}

/** O que a sala precisa do mundo lá fora. */
/** Uma palavra que foi à mesa, com a dica que a trouxe. */
export type Used = { grid: string; clue: string };

export interface RoomDeps {
  send: (playerId: string, msg: ServerMsg) => void;
  /** Sorteia as candidatas de uma partida. */
  deal: (themes: ThemeId[], level: Level) => Promise<Deal>;
  /** Palavras e dicas que foram à mesa, para demorarem a voltar. */
  onDealt?: (used: Used[]) => void;
  onFinished?: (match: MatchRecord) => void;
  /** A mesa desistiu desta palavra e viu a resposta. */
  onOpened?: (word: Used) => void;
  onRated?: (playerId: string, word: Used, themes: ThemeId[], rating: Rating) => void;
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
  themes: ThemeId[] = ['mistura'];
  pages: PageKind[] = PAGES_DEFAULT;
  level: Level = LEVEL_DEFAULT;
  scenery: SceneryPick = 'auto';
  private draw: number;
  allowHints = true;
  allowOpen = true;
  private chat: ChatMsg[] = [];
  private chatId = 0;
  private game: Game | null = null;
  private dealing = false;
  private vote: {
    ids: Set<string>;
    full: boolean;
    word?: number;
    until: number;
    timer: NodeJS.Timeout;
  } | null = null;

  constructor(
    readonly code: string,
    private readonly deps: RoomDeps,
  ) {
    this.draw = this.dice(SCENERIES.length);
  }

  private dice(sides: number) {
    return Math.floor((this.deps.rnd ?? Math.random)() * sides);
  }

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

  add(id: string, rawName: unknown, color?: unknown, avatar?: unknown): Player {
    const player: Player = {
      id,
      name: clean(rawName, NAME_MAX) || 'Visitante',
      color: this.free('color', color, GLAZES.length),
      avatar: this.free('avatar', avatar, ANIMALS.length),
      score: 0,
      words: 0,
      assists: 0,
      misses: 0,
      online: true,
      voice: 'off',
      cursor: null,
    };
    this.players.set(id, player);
    // A primeira pessoa, ou a primeira a chegar depois que não sobrou ninguém conectado.
    if (!this.players.get(this.host)?.online) this.host = id;
    this.others(id, { t: 'player', player });
    this.event(player, 'sentou à mesa');
    return player;
  }

  /** Cor e bicho são únicos na mesa: se o pedido já tem dono, sai o próximo livre. */
  private free(what: 'color' | 'avatar', wanted: unknown, total: number, except?: Player): number {
    const taken = new Set(
      [...this.players.values()].filter((p) => p !== except).map((p) => p[what]),
    );
    const from =
      Number.isInteger(wanted) && (wanted as number) >= 0 && (wanted as number) < total
        ? (wanted as number)
        : 0;
    for (let k = 0; k < total; k++) if (!taken.has((from + k) % total)) return (from + k) % total;
    return from;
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
    this.rehost();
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

  /** O que está à vista nas páginas já abertas. Tem as respostas: não sai do servidor. */
  get shown(): Used[] {
    return used(this.game?.puzzle.words ?? []);
  }

  /** Para quem recebeu o convite saber de quem é a mesa. */
  invitation(): Invitation {
    return {
      host: this.players.get(this.host)?.name ?? '',
      phase: this.phase,
      full: this.full,
      players: [...this.players.values()]
        .filter((p) => p.online)
        .map(({ name, color, avatar }) => ({ name, color, avatar })),
    };
  }

  view(): RoomView {
    return {
      code: this.code,
      host: this.host,
      phase: this.phase,
      themes: this.themes,
      pages: this.pages,
      level: this.level,
      scenery: this.scenery,
      draw: this.draw,
      allowHints: this.allowHints,
      allowOpen: this.allowOpen,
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
      case 'look':
        return this.look(p, msg);
      case 'options':
        return this.setOptions(id, msg);
      case 'start':
        if (id === this.host && this.phase !== 'playing') void this.start();
        return;
      case 'lobby':
        return this.backToLobby(id);
      case 'cursor':
        return this.moveCursor(p, msg);
      case 'set':
        return this.setLetter(
          p,
          msg.cell,
          typeof msg.ch === 'string' ? plain(msg.ch).slice(0, 1) : '',
        );
      case 'hint':
        return this.hint(p, msg.cell);
      case 'help':
        return this.askHelp(p, msg.word);
      case 'check':
        return this.askCheck(p);
      case 'open':
        return this.askOpen(p, msg.word);
      case 'rate':
        return this.rate(p, msg.word, msg.rating);
      case 'chat':
        return this.talk(p, msg.text);
      case 'voice':
        return this.setVoice(p, msg.state);
      case 'signal':
        return this.relay(id, msg);
    }
  }

  private look(p: Player, msg: Asked<'look'>) {
    // No meio da partida a cor já está nas letras escritas.
    if (this.phase === 'playing') return;
    p.color = this.free('color', msg.color, GLAZES.length, p);
    p.avatar = this.free('avatar', msg.avatar, ANIMALS.length, p);
    this.all({ t: 'player', player: p });
  }

  private backToLobby(id: string) {
    if (id !== this.host || this.phase === 'lobby' || this.dealing) return;
    this.closeVote();
    this.phase = 'lobby';
    this.game = null;
    this.redraw();
    this.all({ t: 'lobby' });
  }

  private moveCursor(p: Player, { cell, dir }: Asked<'cursor'>) {
    if (!this.game?.cells.has(cell) || (dir !== 'A' && dir !== 'D')) return;
    p.cursor = { cell, dir };
    this.others(p.id, { t: 'cursor', id: p.id, cell, dir });
  }

  private askHelp(p: Player, word: number) {
    const w = this.game?.puzzle.words[word];
    if (!w || this.game!.solved.has(w.id)) return;
    this.all({ t: 'help', word: w.id, by: p.id });
    this.say({
      kind: 'help',
      from: p.id,
      name: p.name,
      color: p.color,
      text: 'pediu ajuda com',
      word: w.id,
    });
  }

  private talk(p: Player, raw: unknown) {
    const text = clean(raw, CHAT_MAX);
    if (text) this.say({ kind: 'chat', from: p.id, name: p.name, color: p.color, text });
  }

  private setVoice(p: Player, state: Player['voice']) {
    if (state !== 'off' && state !== 'on' && state !== 'muted') return;
    p.voice = state;
    this.all({ t: 'player', player: p });
  }

  /** Leva a conversa da voz de um navegador ao outro, sem olhar o que há nela. */
  private relay(from: string, { to, data }: Asked<'signal'>) {
    if (to !== from && this.players.get(to)?.online) this.send(to, { t: 'signal', from, data });
  }

  private setOptions(id: string, msg: Asked<'options'>) {
    if (id !== this.host || this.phase === 'playing' || this.dealing) return;
    if (!Array.isArray(msg.themes) || !validPages(msg.pages)) return;
    this.themes = tidyThemes(msg.themes);
    this.pages = [...msg.pages];
    if (LEVELS.some((l) => l.id === msg.level)) this.level = msg.level;
    if (isSceneryPick(msg.scenery)) this.scenery = msg.scenery;
    if (typeof msg.allowHints === 'boolean') this.allowHints = msg.allowHints;
    if (typeof msg.allowOpen === 'boolean') this.allowOpen = msg.allowOpen;
    this.tellOptions();
  }

  private tellOptions() {
    this.all({
      t: 'options',
      themes: this.themes,
      pages: this.pages,
      level: this.level,
      scenery: this.scenery,
      draw: this.draw,
      allowHints: this.allowHints,
      allowOpen: this.allowOpen,
    });
  }

  /** O passo nunca completa a volta: entre todos os cenários, o mesmo não sai duas vezes seguidas. */
  private redraw() {
    this.draw += 1 + this.dice(SCENERIES.length - 1);
    this.tellOptions();
  }

  // ---------- partida ----------

  async start() {
    if (this.dealing) return;
    this.dealing = true;
    this.all({ t: 'dealing', on: true });
    try {
      this.begin(await this.compose(this.themes, this.pages));
    } catch (err) {
      console.error('Falha ao montar a grade', err);
      this.all({ t: 'dealing', on: false });
      this.send(this.host, {
        t: 'error',
        code: 'deal',
        text: 'Não foi possível montar a grade. Tente de novo.',
      });
    } finally {
      this.dealing = false;
    }
  }

  /** Monta as grades de todas as páginas, sem repetir palavra entre elas. */
  private async compose(themes: ThemeId[], pages: PageKind[]): Promise<Puzzle> {
    const deal = await this.deps.deal(themes, this.level);
    const used = new Set<string>();
    const puzzle: Puzzle = { pages, themes, grids: [], words: [] };
    let at = 0;
    for (const [page, kind] of pages.entries())
      for (let k = 0; k < PAGES[kind].grids; k++) {
        const { w, h } = PAGES[kind];
        const fresh = (list: Deal['main']) => list.filter((e) => !used.has(e.grid));
        const { words } = await generateSoftly(
          { main: fresh(deal.main), filler: fresh(deal.filler) },
          { w, h },
          this.deps.rnd,
        );
        const on = puzzle.grids.push({ w, h, page, at }) - 1;
        at += w * h;
        for (const { entry, dir, row, col } of words) {
          used.add(entry.grid);
          puzzle.words.push({
            id: puzzle.words.length,
            on,
            dir,
            row,
            col,
            len: entry.grid.length,
            clue: entry.clue,
            grid: entry.grid,
            full: entry.answer,
            topic: entry.theme,
          });
        }
      }
    return puzzle;
  }

  private begin(round: Puzzle) {
    // Quem vem da sala de espera já viu o cenário: só muda para quem joga de novo direto.
    if (this.phase === 'finished') this.redraw();
    this.game = {
      puzzle: { ...round, grids: [], words: [] },
      round,
      cells: new Map(),
      solved: new Set(),
      wrong: new Set(),
      topics: new Map(),
      hints: 0,
      startedAt: this.now(),
      endedAt: null,
    };
    this.openPage(0);
    this.phase = 'playing';
    for (const p of this.players.values()) {
      Object.assign(p, { score: 0, words: 0, assists: 0, misses: 0, cursor: null });
      this.all({ t: 'player', player: p });
    }
    this.all({ t: 'game', game: this.gameView()! });
  }

  /** Põe na mesa uma página da rodada, com as dicas a que ela dá direito. */
  private openPage(page: number) {
    const { puzzle, round, cells } = this.game!;
    const fresh = round.words.filter((w) => round.grids[w.on].page === page);
    puzzle.grids.push(...round.grids.filter((g) => g.page === page));
    puzzle.words.push(...fresh);
    for (const w of fresh)
      for (const i of wordCells(w, puzzle.grids)) {
        const c = cells.get(i) ?? {
          ch: '',
          by: null,
          pen: null,
          hint: false,
          locked: false,
          color: null,
          words: [],
        };
        c.words.push(w.id);
        cells.set(i, c);
      }
    const { hints, grids } = PAGES[round.pages[page]];
    if (this.allowHints) this.game!.hints += hints * grids;
    this.deps.onDealt?.(used(fresh));
  }

  /** A página fechou: abre a próxima ou, se era a última, termina a partida. */
  private turnPage() {
    const { puzzle, round } = this.game!;
    const next = puzzle.grids.at(-1)!.page + 1;
    if (next >= round.pages.length) return this.finish();
    this.openPage(next);
    for (const p of this.players.values()) p.cursor = null;
    this.all({ t: 'page', game: this.gameView()! });
    this.say({
      kind: 'event',
      from: null,
      name: `Página ${next}`,
      color: 5,
      text: `completa. Agora, a ${next + 1} de ${round.pages.length}`,
    });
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
    cell.ch = w.grid[wordCells(w, g.puzzle.grids).indexOf(i)];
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
  private guesses(): Guess[] {
    const g = this.game!;
    return g.puzzle.words
      .filter((w) => !g.solved.has(w.id) && !g.wrong.has(w.id))
      .map((w) => ({ w, cells: wordCells(w, g.puzzle.grids).map((i) => g.cells.get(i)!) }))
      .filter(({ cells }) => cells.every((c) => c.ch));
  }

  private need() {
    const online = [...this.players.values()].filter((p) => p.online).length;
    return Math.floor(online / 2) + 1;
  }

  private askCheck(p: Player) {
    if (
      this.phase !== 'playing' ||
      this.vote?.full ||
      this.vote?.word !== undefined ||
      !this.guesses().length
    )
      return;
    if (!this.vote) this.openVote(false);
    this.vote!.ids.add(p.id);
    this.recount();
  }

  /** Ver a resposta de uma palavra: só com a maioria, porque não tem volta. */
  private askOpen(p: Player, word: number) {
    const w =
      this.allowOpen && this.phase === 'playing'
        ? this.game!.puzzle.words.find((x) => x.id === word)
        : undefined;
    if (!w || this.game!.solved.has(w.id) || (this.vote && this.vote.word !== w.id)) return;
    if (!this.vote) this.openVote(false, w.id);
    this.vote!.ids.add(p.id);
    this.recount();
  }

  /** Só a palavra já resolvida: antes disso, julgar a dica diria algo sobre a resposta. */
  private rate(p: Player, word: number, rating: Rating) {
    const w = this.game?.puzzle.words.find((x) => x.id === word);
    if (w && this.game!.solved.has(w.id) && RATINGS.includes(rating))
      this.deps.onRated?.(p.id, used([w])[0], this.game!.puzzle.themes, rating);
  }

  /** A mesa desistiu desta: a resposta entra na grade, ninguém pontua por ela, e as letras servem aos cruzamentos. */
  private openWord(id: number) {
    const g = this.game!;
    const w = g.puzzle.words[id];
    wordCells(w, g.puzzle.grids).forEach((i, k) => {
      const c = g.cells.get(i)!;
      if (c.ch !== w.grid[k]) {
        Object.assign(c, { ch: w.grid[k], by: null, pen: null, hint: true });
        for (const cross of c.words) g.wrong.delete(cross);
      }
      c.locked = true;
    });
    g.wrong.delete(id);
    g.solved.add(id);
    Object.assign(w, { answer: w.full, opened: true });
    this.deps.onOpened?.(used([w])[0]);
    this.all({
      t: 'verdict',
      items: [
        {
          word: id,
          ok: true,
          text: w.full,
          by: null,
          name: 'A mesa',
          color: OPENED,
          gains: [],
          opened: true,
        },
      ],
    });
    this.say({
      kind: 'event',
      from: null,
      name: 'A mesa',
      color: 5,
      text: `quis ver a resposta de "${w.clue}": ${w.full}`,
    });
    if (g.solved.size === g.puzzle.words.length) this.turnPage();
    else if (this.guesses().length && [...g.cells.values()].every((c) => c.ch))
      this.openVote(true, undefined, OPENING_MS);
  }

  private openVote(full: boolean, word?: number, wait = 0) {
    this.closeVote(false);
    const ms = wait + (full ? FULL_MS : VOTE_MS);
    const timer = setTimeout(() => {
      this.closeVote();
      if (full) this.judge();
    }, ms);
    timer.unref();
    this.vote = { ids: new Set(), full, word, until: this.now() + ms, timer };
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
      const { word } = this.vote;
      this.closeVote();
      if (word === undefined) this.judge();
      else this.openWord(word);
    } else this.all({ t: 'vote', vote: this.voteView() });
  }

  private voteView(): Vote | null {
    if (!this.vote) return null;
    return {
      ids: [...this.vote.ids],
      need: this.need(),
      full: this.vote.full,
      word: this.vote.word,
      ms: Math.max(0, this.vote.until - this.now()),
    };
  }

  /** A hora da verdade: confirma as certas, marca as erradas e conta os pontos. */
  private judge() {
    const g = this.game!;
    const items = this.guesses().map((guess) => this.verdict(guess));
    if (!items.length) return;
    // Só trava depois de julgar tudo, para a autoria das letras valer nos dois sentidos.
    for (const item of items) if (item.ok) this.lock(item);
    this.all({ t: 'verdict', items });
    for (const p of this.players.values()) this.all({ t: 'player', player: p });
    this.report(items);
    if (g.solved.size === g.puzzle.words.length) this.turnPage();
  }

  private verdict({ w, cells }: Guess): Verdict {
    const text = cells.map((c) => c.ch).join('');
    const ok = text === w.grid;
    const letters = this.authors(cells);
    const owner = this.ownerOf(letters);
    const gains = ok ? this.reward(w, cells, letters, owner) : [];
    if (!ok) this.blame(w, owner);
    return {
      word: w.id,
      ok,
      text: ok ? w.full : text,
      by: owner?.id ?? null,
      name: owner?.name ?? 'Alguém',
      color: owner?.color ?? 0,
      gains,
    };
  }

  /** Quantas letras são de cada pessoa que ainda está na mesa, na ordem em que aparecem na palavra. */
  private authors(cells: Cell[]): Map<string, number> {
    const letters = new Map<string, number>();
    for (const { by } of cells)
      if (by && this.players.has(by)) letters.set(by, (letters.get(by) ?? 0) + 1);
    return letters;
  }

  /** Dono do palpite: quem escreveu mais letras; no empate, quem tem a primeira letra mais adiante na palavra. */
  private ownerOf(letters: Map<string, number>): Player | null {
    let top: string | null = null;
    for (const [id, n] of letters) if (top === null || n >= letters.get(top)!) top = id;
    return top === null ? null : this.players.get(top)!;
  }

  /** Confirma a palavra e paga: o dono pela palavra inteira, menos as letras reveladas, e os outros pelas que escreveram. */
  private reward(
    w: Word,
    cells: Cell[],
    letters: Map<string, number>,
    owner: Player | null,
  ): Verdict['gains'] {
    this.game!.solved.add(w.id);
    w.answer = w.full;
    w.color = owner?.color ?? 0;
    if (!owner) return [];
    owner.words++;
    this.topic(owner.id, w.topic).words++;
    const gains = [{ id: owner.id, points: cells.filter((c) => !c.hint).length * POINTS.letter }];
    for (const [id, n] of letters) {
      if (id === owner.id) continue;
      this.players.get(id)!.assists += n;
      gains.push({ id, points: n * POINTS.assist });
    }
    for (const { id, points } of gains) {
      this.players.get(id)!.score += points;
      this.topic(id, w.topic).points += points;
    }
    return gains;
  }

  private blame(w: Word, owner: Player | null) {
    this.game!.wrong.add(w.id);
    if (!owner) return;
    owner.misses++;
    this.topic(owner.id, w.topic).misses++;
  }

  private lock({ word, color }: Verdict) {
    const { puzzle, cells } = this.game!;
    for (const i of wordCells(puzzle.words[word], puzzle.grids)) {
      const c = cells.get(i)!;
      c.locked = true;
      c.color ??= color;
    }
  }

  /** Conta no chat quantas estavam certas e quem jurava o quê nas erradas. */
  private report(items: Verdict[]) {
    const wrong = items.filter((i) => !i.ok);
    const right = items.length - wrong.length;
    const say = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
    this.say({
      kind: 'event',
      from: null,
      name: 'Conferência',
      color: 5,
      text: [
        right && say(right, 'certa', 'certas'),
        wrong.length && say(wrong.length, 'errada', 'erradas'),
      ]
        .filter(Boolean)
        .join(' e '),
    });
    for (const { word, by, name, color, text } of wrong) {
      const { clue } = this.game!.puzzle.words[word];
      this.say({ kind: 'event', from: by, name, color, text: `jurava que "${clue}" era ${text}` });
    }
  }

  private topic(id: string, theme: string) {
    const { topics } = this.game!;
    const mine = topics.get(id) ?? {};
    topics.set(id, mine);
    mine[theme] ??= { points: 0, words: 0, misses: 0 };
    return mine[theme];
  }

  private finish() {
    const g = this.game!;
    this.phase = 'finished';
    g.endedAt = this.now();
    const elapsed = g.endedAt - g.startedAt;
    this.all({ t: 'finished', elapsed });
    this.deps.onFinished?.({
      room: this.code,
      themes: g.puzzle.themes,
      pages: this.pages,
      level: this.level,
      elapsed,
      players: [...this.players.values()].map(
        ({ id, name, color, avatar, score, words, assists, misses }) => ({
          name,
          color,
          avatar,
          score,
          words,
          assists,
          misses,
          topics: g.topics.get(id) ?? {},
        }),
      ),
    });
  }

  private gameView(): GameView | null {
    const g = this.game;
    if (!g) return null;
    return {
      puzzle: {
        pages: g.puzzle.pages,
        grids: g.puzzle.grids,
        themes: g.puzzle.themes,
        words: g.puzzle.words.map(({ grid: _g, full: _f, topic: _t, ...view }) => view),
      },
      cells: [...g.cells].map(([i, c]) => ({
        i,
        ch: c.ch,
        locked: c.locked,
        color: c.color,
        pen: c.pen,
        hint: c.hint,
      })),
      elapsed: (g.endedAt ?? this.now()) - g.startedAt,
      hints: g.hints,
      wrong: [...g.wrong],
      vote: this.voteView(),
    };
  }

  /** Só para testes: a resposta de cada palavra da rodada, inclusive das páginas fechadas. */
  solution() {
    const { words, grids } = this.game!.round;
    return words.map((w) => ({
      id: w.id,
      page: grids[w.on].page,
      clue: w.clue,
      grid: w.grid,
      cells: wordCells(w, grids),
    }));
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

function validPages(pages: unknown): pages is PageKind[] {
  return (
    Array.isArray(pages) &&
    pages.length >= 1 &&
    pages.length <= PAGES_MAX &&
    pages.every((k) => typeof k === 'string' && Object.hasOwn(PAGES, k))
  );
}

function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return [
    ...raw
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, max)
    .join('');
}

function used(words: Used[]): Used[] {
  return words.map(({ grid, clue }) => ({ grid, clue }));
}

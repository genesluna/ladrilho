/**
 * Motor de cruzadas diretas: monta a grade a partir de uma lista de palavras.
 * Não conhece servidor, tela nem banco de dados.
 */

export interface Entry {
  /** Como se escreve, com acentos. */
  answer: string;
  /** Como aparece na grade: só A–Z. */
  grid: string;
  clue: string;
  theme: string;
}

export interface Placement {
  entry: Entry;
  /** A = horizontal, D = vertical. */
  dir: 'A' | 'D';
  row: number;
  col: number;
}

export interface Layout {
  w: number;
  h: number;
  words: Placement[];
  /** Fração das casas que tem letra ou dica. */
  density: number;
}

/** Candidatas de uma partida: as do tema e as curtas, que fecham os vãos. */
export interface Deal {
  main: Entry[];
  filler: Entry[];
}

const FREE = 0;
/** Casa que não pode virar letra: leva dica ou encerra uma palavra. */
const STOP = 1;
const A = 0;
const D = 1;

interface Word {
  entry: Entry;
  main: boolean;
  code: Uint8Array;
}
interface Spot {
  word: Word;
  dir: 0 | 1;
  at: number;
  score: number;
  /** Palavras que se formam de graça no outro sentido. */
  runs: { word: Word; at: number }[];
}
interface Placed {
  word: Word;
  dir: 0 | 1;
  at: number;
}
interface Lexicon {
  all: Word[];
  byLetter: { word: Word; k: number }[][];
  byGrid: Map<string, Word>;
}

function lexicon(deal: Deal, max: number): Lexicon {
  const all: Word[] = [];
  const byGrid = new Map<string, Word>();
  const byLetter: Lexicon['byLetter'] = Array.from({ length: 91 }, () => []);
  for (const [main, list] of [[true, deal.main], [false, deal.filler]] as const)
    for (const entry of list) {
      if (entry.grid.length < 2 || entry.grid.length > max || byGrid.has(entry.grid)) continue;
      const word: Word = { entry, main, code: Uint8Array.from(entry.grid, (c) => c.charCodeAt(0)) };
      all.push(word);
      byGrid.set(entry.grid, word);
      word.code.forEach((c, k) => byLetter[c].push({ word, k }));
    }
  return { all, byLetter, byGrid };
}

/**
 * Grade de cruzadas diretas. Cada palavra tem sua dica na casa imediatamente antes
 * da primeira letra; por geometria, uma casa de dica serve a no máximo duas palavras
 * (uma para a direita, outra para baixo). Palavras paralelas podem se encostar,
 * desde que toda sequência formada também esteja no léxico.
 */
class Draft {
  readonly grid: Uint8Array;
  /** Bit 1: letra já tem palavra horizontal; bit 2: vertical. */
  readonly used: Uint8Array;
  readonly placed: Placed[] = [];
  private readonly taken = new Set<Word>();
  crossings = 0;

  constructor(
    readonly w: number,
    readonly h: number,
    private readonly lex: Lexicon,
  ) {
    this.grid = new Uint8Array(w * h);
    this.used = new Uint8Array(w * h);
  }

  private inside(at: number, dir: 0 | 1, len: number) {
    const c = at % this.w;
    const r = (at / this.w) | 0;
    return dir === A ? c >= 1 && c + len <= this.w : r >= 1 && r + len <= this.h;
  }

  try(word: Word, dir: 0 | 1, at: number, rnd: () => number): Spot | null {
    const { grid, used, w } = this;
    const n = word.code.length;
    if (this.taken.has(word) || !this.inside(at, dir, n)) return null;
    const step = dir === A ? 1 : w;
    const side = dir === A ? w : 1;
    const bit = dir === A ? 1 : 2;
    if (grid[at - step] > STOP) return null;
    const end = at + step * n;
    const last = dir === A ? (at % w) + n === w : end >= grid.length;
    if (!last && grid[end] > STOP) return null;

    let hits = 0;
    let fresh = 0;
    let runs: Spot['runs'] | null = null;
    for (let k = 0, i = at; k < n; k++, i += step) {
      const g = grid[i];
      if (g === word.code[k]) {
        if (used[i] & bit) return null;
        hits++;
        continue;
      }
      if (g !== FREE) return null;
      fresh++;
      const run = this.run(i, side, word.code[k], dir);
      if (run === false) return null;
      if (run) {
        if (run.word === word || runs?.some((r) => r.word === run.word)) return null;
        (runs ??= []).push(run);
      }
    }
    if (!fresh) return null;
    const waste = (grid[at - step] === FREE ? 1 : 0) + (!last && grid[end] === FREE ? 1.4 : 0);
    const score =
      hits * 7 + (runs?.length ?? 0) * 12 + fresh * 0.9 + (word.main ? 9 : 0) + (n === 2 ? -6 : n > 3 ? 4 : 0) - waste * 2.5 + rnd() * 6;
    return { word, dir, at, score, runs: runs ?? [] };
  }

  /** A sequência que surgiria no outro sentido: nenhuma, uma palavra válida, ou proibida. */
  private run(i: number, side: number, code: number, dir: 0 | 1): { word: Word; at: number } | null | false {
    const { grid, used, w } = this;
    const col = i % w;
    // Limites da linha (sentido horizontal) para não dar a volta na grade.
    const lo = side === 1 ? i - col : col;
    const hi = side === 1 ? i - col + w - 1 : grid.length - w + col;
    let a = i;
    let b = i;
    while (a - side >= lo && grid[a - side] > STOP) a -= side;
    while (b + side <= hi && grid[b + side] > STOP) b += side;
    if (a === b) return null;
    if (a - side < lo) return false; // sem casa para a dica
    const bit = dir === A ? 2 : 1;
    let text = '';
    for (let j = a; j <= b; j += side) {
      if (j !== i && used[j] & bit) return false;
      text += String.fromCharCode(j === i ? code : grid[j]);
    }
    const word = this.lex.byGrid.get(text);
    return word && !this.taken.has(word) ? { word, at: a } : false;
  }

  put(spot: Spot) {
    this.write(spot.word, spot.dir, spot.at);
    for (const r of spot.runs) this.write(r.word, spot.dir === A ? D : A, r.at);
  }

  write(word: Word, dir: 0 | 1, at: number) {
    const step = dir === A ? 1 : this.w;
    this.grid[at - step] = STOP;
    word.code.forEach((c, k) => {
      const i = at + step * k;
      if (this.used[i]) this.crossings++;
      this.grid[i] = c;
      this.used[i] |= dir === A ? 1 : 2;
    });
    const end = at + step * word.code.length;
    const last = dir === A ? (at % this.w) + word.code.length === this.w : end >= this.grid.length;
    if (!last) this.grid[end] = STOP;
    this.taken.add(word);
    this.placed.push({ word, dir, at });
  }

  /** Melhor jogada que cruza alguma letra já posta. */
  best(rnd: () => number): Spot | null {
    let top: Spot | null = null;
    for (let i = 0; i < this.grid.length; i++) {
      const g = this.grid[i];
      if (g <= STOP || this.used[i] === 3) continue;
      const dir = this.used[i] & 1 ? D : A;
      const step = dir === A ? 1 : this.w;
      for (const { word, k } of this.lex.byLetter[g]) {
        const spot = this.try(word, dir, i - k * step, rnd);
        if (spot && (!top || spot.score > top.score)) top = spot;
      }
    }
    return top;
  }

  fill(rnd: () => number): this {
    for (let spot = this.best(rnd); spot; spot = this.best(rnd)) this.put(spot);
    return this;
  }

  score(): number {
    const n = this.placed.length;
    const own = this.placed.filter((p) => p.word.main).length / n;
    const tiny = this.placed.filter((p) => p.word.code.length === 2).length / n;
    return this.density() * 100 + own * 30 - tiny * 30 + (this.crossings / this.placed.length) * 5;
  }

  /**
   * Cópia sem as palavras que passam por um trecho da grade. O que sobra continua
   * válido: sequências que ficariam sem dica também caem, e só o maior pedaço
   * conectado permanece.
   */
  without(x0: number, y0: number, x1: number, y1: number): Draft | null {
    const { w, h } = this;
    const cells = (p: Placed) => Array.from(p.word.code, (_, k) => p.at + k * (p.dir === A ? 1 : w));
    let keep = this.placed.filter((p) => !cells(p).some((i) => i % w >= x0 && i % w <= x1 && ((i / w) | 0) >= y0 && ((i / w) | 0) <= y1));
    for (;;) {
      const owner = new Map<number, Placed[]>();
      for (const p of keep) for (const i of cells(p)) owner.set(i, [...(owner.get(i) ?? []), p]);
      const loose = keep.find((p) =>
        cells(p).some((i) => {
          if (owner.get(i)!.length > 1) return false;
          const side = p.dir === A ? w : 1;
          const c = i % w;
          return (
            ((p.dir === A ? i - w >= 0 : c > 0) && owner.has(i - side)) || ((p.dir === A ? i + w < w * h : c < w - 1) && owner.has(i + side))
          );
        }),
      );
      if (loose) {
        keep = keep.filter((p) => p !== loose);
        continue;
      }
      const groups: Placed[][] = [];
      const seen = new Set<Placed>();
      for (const p of keep) {
        if (seen.has(p)) continue;
        const group = [p];
        seen.add(p);
        for (const q of group) for (const i of cells(q)) for (const o of owner.get(i)!) if (!seen.has(o)) seen.add(o), group.push(o);
        groups.push(group);
      }
      const main = groups.sort((a, b) => b.length - a.length)[0];
      if (!main) return null;
      if (main.length < keep.length) {
        keep = main;
        continue;
      }
      const next = new Draft(w, h, this.lex);
      for (const p of keep) next.write(p.word, p.dir, p.at);
      return next;
    }
  }

  /** Quanto da área virou jogo: letras e casas de dica. */
  density(): number {
    const live = new Set<number>();
    this.grid.forEach((g, i) => g > STOP && live.add(i));
    for (const p of this.placed) live.add(p.at - (p.dir === A ? 1 : this.w));
    return live.size / this.grid.length;
  }
}

export interface Options {
  w: number;
  h: number;
  /** Grades começadas do zero; a melhor segue para o refinamento. */
  attempts?: number;
  /** Quantas vezes um trecho é desmontado e remontado em busca de mais densidade. */
  refine?: number;
}

export function generate(deal: Deal, opts: Options, rnd: () => number = Math.random): Layout {
  const { w, h, attempts = 12, refine = 160 } = opts;
  const lex = lexicon(deal, Math.max(w, h) - 1);
  const openers = shuffle(lex.all.filter((x) => x.main && x.code.length >= 5 && x.code.length < w), rnd);
  if (!openers.length) openers.push(...shuffle(lex.all.filter((x) => x.code.length < w), rnd));

  let start: Draft | null = null;
  for (let k = 0; k < attempts && openers.length; k++) {
    const draft = new Draft(w, h, lex);
    const first = draft.try(openers[k % openers.length], A, w * Math.floor(rnd() * Math.min(3, h)) + 1, rnd);
    if (!first) continue;
    draft.put(first);
    draft.fill(rnd);
    if (!start || draft.score() > start.score()) start = draft;
  }
  if (!start) throw new Error('Nenhuma grade possível com essas palavras');

  let best: Draft = start;
  let top = best.score();
  for (let k = 0; k < refine; k++) {
    const bw = 2 + Math.floor(rnd() * 3);
    const bh = 2 + Math.floor(rnd() * 3);
    const x = Math.floor(rnd() * (w - bw + 1));
    const y = Math.floor(rnd() * (h - bh + 1));
    const next: Draft | undefined = best.without(x, y, x + bw - 1, y + bh - 1)?.fill(rnd);
    const score = next?.score() ?? 0;
    if (next && score >= top) {
      best = next;
      top = score;
    }
  }
  return layout(best);
}

/** Recorta bordas vazias e ordena as palavras pela leitura. */
function layout(draft: Draft): Layout {
  const { w } = draft;
  const words = draft.placed
    .map(({ word, dir, at }) => ({ entry: word.entry, dir: dir === A ? ('A' as const) : ('D' as const), row: (at / w) | 0, col: at % w }))
    .sort((a, b) => a.row - b.row || a.col - b.col || (a.dir < b.dir ? -1 : 1));
  const n = (p: Placement) => p.entry.grid.length - 1;
  const r0 = Math.min(...words.map((p) => p.row - (p.dir === 'D' ? 1 : 0)));
  const c0 = Math.min(...words.map((p) => p.col - (p.dir === 'A' ? 1 : 0)));
  const r1 = Math.max(...words.map((p) => p.row + (p.dir === 'D' ? n(p) : 0)));
  const c1 = Math.max(...words.map((p) => p.col + (p.dir === 'A' ? n(p) : 0)));
  const out = { w: c1 - c0 + 1, h: r1 - r0 + 1, words: words.map((p) => ({ ...p, row: p.row - r0, col: p.col - c0 })) };
  const live = sketch(out).flat().filter((c) => c !== ' ').length;
  return { ...out, density: live / (out.w * out.h) };
}

/** A grade em texto: letras, `#` para dica e espaço para casa vazia. */
export function sketch({ w, h, words }: Pick<Layout, 'w' | 'h' | 'words'>): string[][] {
  const rows = Array.from({ length: h }, () => Array<string>(w).fill(' '));
  for (const { entry, dir, row, col } of words) {
    const [dr, dc] = dir === 'D' ? [1, 0] : [0, 1];
    rows[row - dr][col - dc] = '#';
    [...entry.grid].forEach((c, k) => (rows[row + dr * k][col + dc * k] = c));
  }
  return rows;
}

export function shuffle<T>(list: readonly T[], rnd: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

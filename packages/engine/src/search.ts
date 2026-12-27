import { ranked } from './heap.ts';
import type { Deal, Entry, Layout, Placement } from './index.ts';
import { lexicon, ROOT, type Lexicon } from './lexicon.ts';

/** A sequência vertical desta coluna precisa passar de uma letra. */
const MUST = 1;
/** A casa de dica logo acima ainda não serve a ninguém. */
const NEED = 2;
const HASH = 26;
const CLUE_COST = 2.4;
/** Nenhuma palavra fecha aqui, e a sequência pode parar assim mesmo. */
const NONE = -1;
/** A sequência não pode parar aqui. */
const STUCK = -2;
/** Filhas de cada grade que seguem adiante. Com mais que isso, uma só família toma o feixe e todas morrem juntas. */
const KIDS = 2;

/** Grades parciais em colunas de dados. Cada uma guarda só a fronteira; o resto se refaz pelos pais. */
class Beam {
  n = 0;
  readonly v: Int32Array;
  readonly f: Uint8Array;
  readonly h: Int32Array;
  readonly base: Float64Array;
  readonly slack: Float64Array;
  readonly hash: Int32Array;
  readonly last: Int32Array;
  constructor(size: number, w: number) {
    this.v = new Int32Array(size * w);
    this.f = new Uint8Array(size * w);
    this.h = new Int32Array(size);
    this.base = new Float64Array(size);
    this.slack = new Float64Array(size);
    this.hash = new Int32Array(size);
    this.last = new Int32Array(size);
  }
}

const mix = (col: number, v: number, f: number) => {
  let x = Math.imul(v * 8 + f + 1, 0x9e3779b1) ^ Math.imul(col + 11, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 15), 0xc2b2ae35);
  return x ^ (x >>> 13);
};

interface Child {
  parent: number;
  ch: number;
  v: number;
  h: number;
  /** Marcas da coluna atual e das duas anteriores. */
  f0: number;
  f1: number;
  f2: number;
  base: number;
  slack: number;
  hash: number;
  across: number;
  down: number;
  rank: number;
}

/**
 * Busca em feixe, da esquerda para a direita e de cima para baixo. Em cada casa entra
 * uma letra ou uma dica, e só sobrevive a grade em que toda sequência aberta ainda pode
 * virar palavra. Garantias, por construção:
 *  - toda sequência de duas ou mais letras é uma palavra do léxico, sem repetição;
 *  - toda letra pertence a alguma palavra;
 *  - toda casa de dica serve a uma ou duas palavras, uma por saída (direita e baixo).
 * Na borda não há casa antes da palavra, e a dica dobra a esquina. Por isso, como nas
 * revistas, a primeira linha alterna dica e letra (cada letra desce) e a primeira
 * coluna também (cada letra segue para a direita). O canto é sempre dica.
 */
class Search {
  private readonly lex: Lexicon;
  private now: Beam;
  private next: Beam;
  private pool: Child[] = [];
  private readonly parents: Int32Array[] = [];
  private readonly letters: Uint8Array[] = [];
  // Palavras de cada grade, em lista encadeada partilhada entre irmãs.
  private readonly chain: number[] = [-1];
  private readonly link: number[] = [-1];

  // A casa da vez, e quantas ainda há abaixo e à direita dela.
  private r = 0;
  private c = 0;
  private below = 0;
  private right = 0;

  // A grade da vez e o que a fronteira dela diz sobre a casa: os nós abertos na vertical e na horizontal,
  // as marcas desta coluna e das duas anteriores, e a folga sem contar esses nós.
  private s = 0;
  private at = 0;
  private v = 0;
  private hn = 0;
  private f = 0;
  private p1 = 0;
  private p2 = 0;
  private slack = 0;

  constructor(
    deal: Deal,
    private readonly w: number,
    private readonly h: number,
    private readonly size: number,
    private readonly rnd: () => number,
  ) {
    this.lex = lexicon(deal, Math.max(w, h), rnd);
    this.now = new Beam(size, w);
    this.next = new Beam(size, w);
    this.now.n = 1;
  }

  /** A cada casa devolve o controle, para o servidor atender outras mesas enquanto isso. */
  *run(): Generator<void, Layout | null> {
    const { w, h } = this;
    for (let cell = 0; cell < w * h; cell++) {
      this.r = (cell / w) | 0;
      this.c = cell % w;
      this.below = h - 1 - this.r;
      this.right = w - 1 - this.c;
      this.pool = [];
      for (let s = 0; s < this.now.n; s++) this.expand(s);
      if (!this.pool.length) return null;
      this.keep();
      yield;
    }
    return this.finished();
  }

  /** Tudo o que cabe na casa da vez, para uma das grades do feixe. */
  private expand(s: number) {
    const { now, c, below, right } = this;
    const { room, cols, mask } = this.lex;
    const at = s * this.w;
    this.s = s;
    this.at = at;
    this.v = now.v[at + c];
    this.f = now.f[at + c];
    this.hn = c ? now.h[s] : 0;
    this.p1 = c > 0 ? now.f[at + c - 1] : 0;
    this.p2 = c > 1 ? now.f[at + c - 2] : 0;
    const { v, hn } = this;
    this.slack =
      now.slack[s] - (v ? room[v * cols + below + 1] : 0) - (hn ? room[hn * cols + right + 1] : 0);

    this.clue();
    if (this.onlyClue()) return;
    let options = mask[v || ROOT] & mask[hn || ROOT];
    while (options) {
      const bit = options & -options;
      options ^= bit;
      this.letter(31 - Math.clz32(bit));
    }
  }

  /** Casas em que a letra não cabe: o canto, o que quebraria a alternância das bordas e a última linha sob uma dica sem uso. */
  private onlyClue(): boolean {
    const { r, c, v, hn, f, below } = this;
    if (r === 0) return c === 0 || hn > 0;
    return c === 0 ? v > 0 : (f & NEED) !== 0 && !below;
  }

  /**
   * Casas em que a dica não cabe. Na borda, ao lado de outra dica, ela quebra a alternância: na primeira coluna, uma
   * grade em pé em cada cinco saía assim; na primeira linha, só com um banco minúsculo, mas o custo da dica não é
   * garantia. Na última coluna, só serve à palavra que desce, e ela pede duas casas.
   */
  private onlyLetter(): boolean {
    const { r, c, v, hn, below, right } = this;
    return (
      (c === 0 && r > 0 && v === 0) || (r === 0 && c > 0 && hn === 0) || (right === 0 && below < 2)
    );
  }

  private clue() {
    const { hn, right, p1, p2 } = this;
    const { depth, end } = this.lex;
    if (this.onlyLetter()) return;
    const down = this.closing(this.v, this.f);
    if (down === STUCK) return;
    const owed = right ? 0 : NEED;
    if (depth[hn] >= 2) {
      if (end[hn] >= 0) this.push(HASH, 0, 0, owed, p1, p2, end[hn], down, CLUE_COST);
      return;
    }
    const left = this.cutLeft();
    if (left) this.push(HASH, 0, 0, owed, left[0], left[1], NONE, down, CLUE_COST);
  }

  /** A palavra vertical que uma dica fecharia sobre o nó `v`, com as marcas `f`; ou NONE, ou STUCK. */
  private closing(v: number, f: number): number {
    const { depth, end } = this.lex;
    if (depth[v] >= 2) return end[v] < 0 ? STUCK : end[v];
    const owed = depth[v] === 1 ? MUST : NEED;
    return f & owed ? STUCK : NONE;
  }

  /** As marcas das duas casas à esquerda quando a dica entra sem fechar palavra, ou null se ela não pode entrar. */
  private cutLeft(): [number, number] | null {
    const { hn, c, p1, p2 } = this;
    if (hn) return this.single(c - 1, p1, p2, this.now.v[this.at + c - 1]);
    if (!c) return [p1, p2];
    return this.canServeBelow(c) ? [p1 | NEED, p2] : null;
  }

  /** Há altura para a palavra que desceria da dica à esquerda da coluna `c`? Na primeira coluna, ela dobra a esquina. */
  private canServeBelow(c: number): boolean {
    return this.below >= (c > 1 ? 2 : 1);
  }

  /** Fecha a horizontal cuja única letra está na coluna `e`; devolve as marcas novas de e e e-1, ou null. */
  private single(e: number, fe: number, fPrev: number, vNode: number): [number, number] | null {
    const { r, below } = this;
    const { depth, least } = this.lex;
    if (!e) return null;
    if (depth[vNode] < 2) {
      // Sozinha na horizontal: tem que virar palavra na vertical.
      if (!below || least[vNode] > below) return null;
      fe |= MUST;
    }
    if (r > 0) {
      if (!this.canServeBelow(e)) return null;
      fPrev |= NEED;
    }
    return [fe, fPrev];
  }

  private letter(ch: number) {
    const { c, f, below, right, p1, p2 } = this;
    const { child, depth, least, end } = this.lex;
    const nv = child[(this.v || ROOT) * 26 + ch];
    const nh = child[(this.hn || ROOT) * 26 + ch];
    const long = depth[nv] >= 2;
    const f0 = !long && f & NEED && c ? MUST : 0;
    if ((long || f0) && least[nv] > below) return;
    if ((depth[nh] >= 2 || !c) && least[nh] > right) return;
    const down = !below && long ? end[nv] : NONE;
    if (right) this.push(ch, nv, nh, f0, p1, p2, NONE, down, 0);
    else if (depth[nh] >= 2) this.push(ch, nv, 0, f0, p1, p2, end[nh], down, 0);
    else {
      const left = this.single(c, f0, p1, nv);
      if (left) this.push(ch, nv, 0, left[0], left[1], p2, NONE, down, 0);
    }
  }

  /** Guarda a grade com esta casa preenchida, se ela não repete palavra e ainda tem para onde ir. */
  private push(
    ch: number,
    nv: number,
    nh: number,
    f0: number,
    f1: number,
    f2: number,
    across: number,
    down: number,
    cost: number,
  ) {
    const { now, s, below, right } = this;
    const { room, cols } = this.lex;
    if (across >= 0 && (across === down || this.has(across))) return;
    if (down >= 0 && this.has(down)) return;
    if (right && !this.goesOn(nv, nh)) return;
    const base = now.base[s] + this.value(across) + this.value(down) - cost;
    const slack =
      this.slack +
      (nv && below ? room[nv * cols + below] : 0) +
      (nh && right ? room[nh * cols + right] : 0);
    const hash = this.rehash(nv, nh, f0, f1, f2);
    const rank = base + slack * 0.75 + this.rnd() * 0.6;
    this.pool.push({
      parent: s,
      ch,
      v: nv,
      h: nh,
      f0,
      f1,
      f2,
      base,
      slack,
      hash,
      across,
      down,
      rank,
    });
  }

  private value(word: number): number {
    return word >= 0 ? this.lex.words[word].value : 0;
  }

  private has(word: number): boolean {
    for (let k = this.now.last[this.s]; k > 0; k = this.link[k])
      if (this.chain[k] === word) return true;
    return false;
  }

  /** Olha uma casa à frente: ela ainda aceita dica ou letra? */
  private goesOn(nv: number, nh: number): boolean {
    const { now, r } = this;
    const { mask } = this.lex;
    const next = this.at + this.c + 1;
    const v = now.v[next];
    if ((r > 0 || !nh) && mask[v || ROOT] & mask[nh || ROOT]) return true;
    return this.closing(v, now.f[next]) !== STUCK && this.canEnd(nv, nh);
  }

  /** A horizontal pode parar nesta casa? Letra sozinha só se tiver, ou ainda puder ter, a sua palavra na vertical. */
  private canEnd(nv: number, nh: number): boolean {
    const { depth, end } = this.lex;
    if (depth[nh] >= 2) return end[nh] >= 0;
    return !nh || (this.c > 0 && (depth[nv] >= 2 || this.below > 0));
  }

  /** A assinatura da fronteira, refeita só no que esta casa mudou. */
  private rehash(nv: number, nh: number, f0: number, f1: number, f2: number): number {
    const { now, s, at, c, p1, p2 } = this;
    let hash = now.hash[s] ^ mix(c, this.v, this.f) ^ mix(c, nv, f0);
    hash ^= mix(97, now.h[s], 0) ^ mix(97, nh, 0);
    if (c > 0) hash ^= mix(c - 1, now.v[at + c - 1], p1) ^ mix(c - 1, now.v[at + c - 1], f1);
    if (c > 1) hash ^= mix(c - 2, now.v[at + c - 2], p2) ^ mix(c - 2, now.v[at + c - 2], f2);
    return hash;
  }

  /** As melhores seguem, sem fronteiras repetidas e sem uma só família tomar o feixe. */
  private keep() {
    const { now, next, size } = this;
    const seen = new Set<number>();
    const kids = new Uint8Array(now.n);
    const from = new Int32Array(size);
    const put = new Uint8Array(size);
    let n = 0;
    for (const x of ranked(this.pool)) {
      if (n === size) break;
      if (seen.has(x.hash) || kids[x.parent] >= KIDS) continue;
      seen.add(x.hash);
      kids[x.parent]++;
      this.copy(x, n);
      from[n] = x.parent;
      put[n] = x.ch;
      n++;
    }
    next.n = n;
    this.parents.push(from);
    this.letters.push(put);
    this.now = next;
    this.next = now;
  }

  /** Passa a candidata para a posição `n` do próximo feixe. */
  private copy(x: Child, n: number) {
    const { now, next, w, c } = this;
    const src = x.parent * w;
    const dst = n * w;
    next.v.set(now.v.subarray(src, src + w), dst);
    next.f.set(now.f.subarray(src, src + w), dst);
    next.v[dst + c] = x.v;
    next.f[dst + c] = x.f0;
    if (c > 0) next.f[dst + c - 1] = x.f1;
    if (c > 1) next.f[dst + c - 2] = x.f2;
    next.h[n] = x.h;
    next.base[n] = x.base;
    next.slack[n] = x.slack;
    next.hash[n] = x.hash;
    next.last[n] = this.note(this.note(now.last[x.parent], x.across), x.down);
  }

  /** Acrescenta a palavra à lista que termina em `last` e devolve o novo fim. */
  private note(last: number, word: number): number {
    if (word < 0) return last;
    this.link.push(last);
    return this.chain.push(word) - 1;
  }

  /** A melhor grade completa em que todas as palavras se cruzam. */
  private finished(): Layout | null {
    const { w, h } = this;
    const byGrid = new Map(this.lex.words.map((x) => [x.entry.grid, x.entry]));
    for (let s = 0; s < this.now.n; s++) {
      const layout = { w, h, words: read(this.text(s), w, h, byGrid) };
      if (connected(layout)) return layout;
    }
    return null;
  }

  /** As casas da grade `s`, refeitas de trás para a frente pelos pais. */
  private text(s: number): string[] {
    const text = Array<string>(this.w * this.h);
    for (let cell = text.length - 1, k = s; cell >= 0; k = this.parents[cell][k], cell--) {
      const ch = this.letters[cell][k];
      text[cell] = ch === HASH ? '#' : String.fromCharCode(65 + ch);
    }
    return text;
  }
}

export function search(
  deal: Deal,
  w: number,
  h: number,
  size: number,
  rnd: () => number,
): Generator<void, Layout | null> {
  return new Search(deal, w, h, size, rnd).run();
}

/** Lê as palavras de uma grade pronta, na ordem da leitura. */
function read(text: string[], w: number, h: number, byGrid: Map<string, Entry>): Placement[] {
  const out: Placement[] = [];
  const scan = (
    dir: 'A' | 'D',
    lines: number,
    len: number,
    at: (a: number, b: number) => number,
  ) => {
    for (let a = 0; a < lines; a++) {
      const line = Array.from({ length: len }, (_, b) => text[at(a, b)]).join('');
      for (const m of line.matchAll(/[A-Z]{2,}/g)) {
        const i = at(a, m.index);
        out.push({ entry: byGrid.get(m[0])!, dir, row: (i / w) | 0, col: i % w });
      }
    }
  };
  scan('A', h, w, (a, b) => a * w + b);
  scan('D', w, h, (a, b) => b * w + a);
  return out.sort((a, b) => a.row - b.row || a.col - b.col || (a.dir < b.dir ? -1 : 1));
}

/** Dá para ir de qualquer palavra a qualquer outra pelos cruzamentos? */
function connected({ w, words }: Layout): boolean {
  const owners = new Map<number, number[]>();
  const cells = words.map(({ entry, dir, row, col }) =>
    Array.from(entry.grid, (_, k) => row * w + col + k * (dir === 'A' ? 1 : w)),
  );
  cells.forEach((list, id) => list.forEach((i) => owners.set(i, [...(owners.get(i) ?? []), id])));
  const seen = new Set([0]);
  for (const id of seen) for (const i of cells[id]) for (const o of owners.get(i)!) seen.add(o);
  return seen.size === words.length;
}

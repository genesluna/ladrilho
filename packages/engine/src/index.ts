/**
 * Motor de cruzadas diretas no padrão brasileiro: um retângulo inteiro, em que toda
 * casa é letra ou dica. Não conhece servidor, tela nem banco de dados.
 */
import { ranked } from './heap.ts';

export interface Entry {
  /** Como se escreve, com acentos. */
  answer: string;
  /** Como aparece na grade: só A–Z. */
  grid: string;
  clue: string;
  theme: string;
  /** Quanto combina com o pedido, além do tema: entra na nota da grade. */
  fit?: number;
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
}

/** Candidatas de uma partida: as do tema têm preferência; as demais fecham a grade. */
export interface Deal {
  main: Entry[];
  filler: Entry[];
}

export interface Options {
  w: number;
  h: number;
  /** Grades parciais mantidas em paralelo: mais largura, grade melhor e mais lenta. */
  beam?: number;
  /** Uma tentativa fecha em cerca de dois terços das vezes; cada nova tentativa é um pouco mais larga. */
  tries?: number;
}

/** Onde fica a dica de uma palavra: antes da primeira letra ou, na borda, dobrando a esquina. */
export function clueSpot({ dir, row, col }: Pick<Placement, 'dir' | 'row' | 'col'>): { row: number; col: number } {
  const left = dir === 'A' ? col > 0 : row === 0;
  return left ? { row, col: col - 1 } : { row: row - 1, col };
}

// ---------- léxico ----------

/** Árvore de prefixos em vetores planos. O nó 0 quer dizer "nenhuma sequência aberta"; o 1 é a raiz. */
interface Lexicon {
  words: { entry: Entry; value: number; weight: number }[];
  child: Int32Array;
  mask: Int32Array;
  depth: Uint8Array;
  /** Palavra que termina no nó, ou -1. */
  end: Int32Array;
  /** Letras que faltam, no mínimo, para fechar alguma palavra. */
  least: Uint8Array;
  /** Folga de cada nó conforme o espaço que resta: log de quantas palavras ainda cabem. */
  room: Float32Array;
  span: number;
}

const ROOT = 1;
/** Quanto uma palavra do tema vale a mais, na nota e na folga. Calibrado com `bench`. */
const THEME_BONUS = 9;
const THEME_WEIGHT = 30;
/** Quanto custa uma palavra de duas letras. Com 3, uma grade em pé levava até 17 delas; com 16, umas 4, que é o que a borda exige. */
const TINY_COST = 16;
/** Quanto custa uma palavra de três letras. Com 0.8, cada resposta curta nova no banco tirava lugar das maiores: a rodada de dev foi de 23 para 29 delas. Com 4, volta a 23 e fecha como antes. */
const SHORT_COST = 4;
/** Em quantos pontos de nota negativa a palavra perde quase dois terços da atração. */
const FADE = 6;
/** Filhas de cada grade que seguem adiante. Com mais que isso, uma só família toma o feixe e todas morrem juntas. */
const KIDS = 2;

function lexicon(deal: Deal, span: number, rnd: () => number): Lexicon {
  const words: Lexicon['words'] = [];
  const seen = new Set<string>();
  for (const [main, list] of [[true, deal.main], [false, deal.filler]] as const)
    for (const entry of list) {
      const n = entry.grid.length;
      if (n < 2 || n > span || seen.has(entry.grid)) continue;
      seen.add(entry.grid);
      // As de duas letras são argamassa: nem do tema valem mais, e só entram quando a grade não fecha sem elas.
      const themed = main && n > 2;
      const fit = entry.fit ?? 0;
      // Palavra longa e do tema vale mais; o sorteio faz cada partida puxar para um lado.
      const value = Math.min(n, 9) * 0.9 - (n === 2 ? TINY_COST : n === 3 ? SHORT_COST : 0) + (themed ? THEME_BONUS + n * 0.25 : 0) + fit + rnd() * 3;
      // A nota só chega quando a palavra fecha. Sem isto, a que está em baixa ainda atrairia a busca pelo começo.
      words.push({ entry, value, weight: (themed ? THEME_WEIGHT : 1) * Math.exp(Math.min(0, fit) / FADE) });
    }
  const size = words.reduce((s, x) => s + x.entry.grid.length, 2);
  const child = new Int32Array(size * 26);
  const mask = new Int32Array(size);
  const depth = new Uint8Array(size);
  const end = new Int32Array(size).fill(-1);
  let nodes = 2;
  words.forEach(({ entry }, id) => {
    let n = ROOT;
    for (let k = 0; k < entry.grid.length; k++) {
      const c = entry.grid.charCodeAt(k) - 65;
      if (!child[n * 26 + c]) {
        child[n * 26 + c] = nodes;
        mask[n] |= 1 << c;
        depth[nodes] = depth[n] + 1;
        nodes++;
      }
      n = child[n * 26 + c];
    }
    end[n] = id;
  });
  const least = new Uint8Array(size).fill(99);
  const cols = span + 1;
  const room = new Float32Array(size * cols);
  // Filhos sempre têm número maior que o pai: de trás para a frente, basta uma passada.
  for (let n = nodes - 1; n >= ROOT; n--) {
    if (end[n] >= 0) {
      least[n] = 0;
      for (let k = 0; k < cols; k++) room[n * cols + k] += words[end[n]].weight;
    }
    for (let c = 0; c < 26; c++) {
      const m = child[n * 26 + c];
      if (!m) continue;
      least[n] = Math.min(least[n], least[m] + 1);
      for (let k = 1; k < cols; k++) room[n * cols + k] += room[m * cols + k - 1];
    }
  }
  for (let i = 0; i < room.length; i++) room[i] = Math.log1p(room[i]);
  return { words, child, mask, depth, end, least, room, span };
}

// ---------- busca ----------

/** A sequência vertical desta coluna precisa passar de uma letra. */
const MUST = 1;
/** A casa de dica logo acima ainda não serve a ninguém. */
const NEED = 2;
const HASH = 26;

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
  constructor(readonly size: number, w: number) {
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
 * Casas em que a dica não cabe. Na borda, ao lado de outra dica, ela quebra a alternância: na primeira coluna, uma
 * grade em pé em cada cinco saía assim; na primeira linha, só com um banco minúsculo, mas o custo da dica não é
 * garantia. Na última coluna, só serve à palavra que desce, e ela pede duas casas.
 */
const noClue = (r: number, c: number, v: number, hn: number, right: number, below: number): boolean =>
  (c === 0 && r > 0 && v === 0) || (r === 0 && c > 0 && hn === 0) || (right === 0 && below < 2);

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
 * A cada casa devolve o controle, para o servidor atender outras mesas enquanto isso.
 */
function* search(deal: Deal, w: number, h: number, size: number, rnd: () => number): Generator<void, Layout | null> {
  const lex = lexicon(deal, Math.max(w, h), rnd);
  const { child, mask, depth, end, least, room, words } = lex;
  const cols = lex.span + 1;
  let now = new Beam(size, w);
  let next = new Beam(size, w);
  now.n = 1;
  const parents: Int32Array[] = [];
  const letters: Uint8Array[] = [];
  // Palavras de cada grade, em lista encadeada partilhada entre irmãs.
  const chain: number[] = [-1];
  const link: number[] = [-1];
  const has = (at: number, word: number) => {
    for (let k = at; k > 0; k = link[k]) if (chain[k] === word) return true;
    return false;
  };

  let pool: Child[] = [];
  for (let cell = 0; cell < w * h; cell++) {
    const r = (cell / w) | 0;
    const c = cell % w;
    const below = h - 1 - r;
    const right = w - 1 - c;
    pool = [];
    for (let s = 0; s < now.n; s++) {
      const at = s * w;
      const v = now.v[at + c];
      const f = now.f[at + c];
      const hn = c ? now.h[s] : 0;
      const hd = depth[hn];
      const p1 = c > 0 ? now.f[at + c - 1] : 0;
      const p2 = c > 1 ? now.f[at + c - 2] : 0;
      const oldSlack = now.slack[s] - (v ? room[v * cols + below + 1] : 0) - (hn ? room[hn * cols + right + 1] : 0);

      const push = (ch: number, nv: number, nh: number, f0: number, f1: number, f2: number, across: number, down: number, cost: number) => {
        if (across >= 0 && (across === down || has(now.last[s], across))) return;
        if (down >= 0 && has(now.last[s], down)) return;
        // Olha uma casa à frente: ela ainda aceita dica ou letra?
        if (right) {
          const v1 = now.v[at + c + 1];
          const g = now.f[at + c + 1];
          const d1 = depth[v1];
          const hash = (d1 >= 2 ? end[v1] >= 0 : !(d1 ? g & MUST : g & NEED)) && (depth[nh] < 2 ? !nh || (c > 0 && (depth[nv] >= 2 || below > 0)) : end[nh] >= 0);
          const letter = !(r === 0 && nh) && (mask[v1 || ROOT] & mask[nh || ROOT]) !== 0;
          if (!hash && !letter) return;
        }
        const base = now.base[s] + (across >= 0 ? words[across].value : 0) + (down >= 0 ? words[down].value : 0) - cost;
        const slack = oldSlack + (nv && below ? room[nv * cols + below] : 0) + (nh && right ? room[nh * cols + right] : 0);
        let hash = now.hash[s] ^ mix(c, v, f) ^ mix(c, nv, f0) ^ mix(97, now.h[s], 0) ^ mix(97, nh, 0);
        if (c > 0) hash ^= mix(c - 1, now.v[at + c - 1], p1) ^ mix(c - 1, now.v[at + c - 1], f1);
        if (c > 1) hash ^= mix(c - 2, now.v[at + c - 2], p2) ^ mix(c - 2, now.v[at + c - 2], f2);
        pool.push({ parent: s, ch, v: nv, h: nh, f0, f1, f2, base, slack, hash, across, down, rank: base + slack * 0.75 + rnd() * 0.6 });
      };

      /** Fecha a horizontal cuja última letra está na coluna `e`; devolve as marcas novas de e e e-1, ou null. */
      const single = (e: number, fe: number, fPrev: number, vNode: number): [number, number] | null => {
        if (!e) return null;
        if (depth[vNode] < 2) {
          // Sozinha na horizontal: tem que virar palavra na vertical.
          if (!below || least[vNode] > below) return null;
          fe |= MUST;
        }
        if (r > 0) {
          if (below < (e > 1 ? 2 : 1)) return null;
          fPrev |= NEED;
        }
        return [fe, fPrev];
      };

      // Dica nesta casa.
      dica: {
        let down = -1;
        const vd = depth[v];
        if (vd >= 2) {
          if ((down = end[v]) < 0) break dica;
        } else if (vd === 1 ? f & MUST : f & NEED) break dica;
        let across = -1;
        let f1 = p1;
        let f2 = p2;
        if (hd >= 2) {
          if ((across = end[hn]) < 0) break dica;
        } else if (hd === 1) {
          const out = single(c - 1, p1, p2, now.v[at + c - 1]);
          if (!out) break dica;
          [f1, f2] = out;
        } else if (c) {
          if (below < (c > 1 ? 2 : 1)) break dica;
          f1 |= NEED;
        }
        if (noClue(r, c, v, hn, right, below)) break dica;
        push(HASH, 0, 0, right ? 0 : NEED, f1, f2, across, down, 2.4);
      }

      // Letra nesta casa, respeitando a alternância das bordas.
      if (!cell || (r === 0 && hd) || (c === 0 && v) || (f & NEED && c && !below)) continue;
      let options = mask[v || ROOT] & mask[hn || ROOT];
      while (options) {
        const bit = options & -options;
        options ^= bit;
        const ch = 31 - Math.clz32(bit);
        const nv = child[(v || ROOT) * 26 + ch];
        const nh = child[(hn || ROOT) * 26 + ch];
        const vd = depth[nv];
        const nhd = depth[nh];
        let f0 = 0;
        let f1 = p1;
        let f2 = p2;
        if (vd === 1 && f & NEED && c) f0 |= MUST;
        if ((vd >= 2 || f0 & MUST) && least[nv] > below) continue;
        if ((nhd >= 2 || !c) && least[nh] > right) continue;
        let across = -1;
        if (!right) {
          if (nhd >= 2) across = end[nh];
          else {
            const out = single(c, f0, f1, nv);
            if (!out) continue;
            [f0, f1] = out;
          }
        }
        const down = !below && vd >= 2 ? end[nv] : -1;
        push(ch, nv, right ? nh : 0, f0, f1, f2, across, down, 0);
      }
    }
    if (!pool.length) return null;

    // As melhores seguem, sem fronteiras repetidas e sem uma só família tomar o feixe.
    const seen = new Set<number>();
    const kids = new Uint8Array(now.n);
    const from = new Int32Array(size);
    const put = new Uint8Array(size);
    let n = 0;
    for (const x of ranked(pool)) {
      if (n === size) break;
      if (seen.has(x.hash) || kids[x.parent] >= KIDS) continue;
      seen.add(x.hash);
      kids[x.parent]++;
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
      let last = now.last[x.parent];
      for (const word of [x.across, x.down])
        if (word >= 0) {
          chain.push(word);
          link.push(last);
          last = chain.length - 1;
        }
      next.last[n] = last;
      from[n] = x.parent;
      put[n] = x.ch;
      n++;
    }
    next.n = n;
    parents.push(from);
    letters.push(put);
    [now, next] = [next, now];
    yield;
  }

  const byGrid = new Map(words.map((x) => [x.entry.grid, x.entry]));
  for (let s = 0; s < now.n; s++) {
    const text = Array<string>(w * h);
    for (let cell = w * h - 1, k = s; cell >= 0; k = parents[cell][k], cell--)
      text[cell] = letters[cell][k] === HASH ? '#' : String.fromCharCode(65 + letters[cell][k]);
    const layout = { w, h, words: read(text, w, h, byGrid) };
    if (connected(layout)) return layout;
  }
  return null;
}

/** Lê as palavras de uma grade pronta, na ordem da leitura. */
function read(text: string[], w: number, h: number, byGrid: Map<string, Entry>): Placement[] {
  const out: Placement[] = [];
  const scan = (dir: 'A' | 'D', lines: number, len: number, at: (a: number, b: number) => number) => {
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
  const cells = words.map(({ entry, dir, row, col }) => Array.from(entry.grid, (_, k) => row * w + col + k * (dir === 'A' ? 1 : w)));
  cells.forEach((list, id) => list.forEach((i) => owners.set(i, [...(owners.get(i) ?? []), id])));
  const seen = new Set([0]);
  for (const id of seen) for (const i of cells[id]) for (const o of owners.get(i)!) seen.add(o);
  return seen.size === words.length;
}

function* attempts(deal: Deal, { w, h, beam = 700, tries = 14 }: Options, rnd: () => number): Generator<void, Layout> {
  for (let k = 0; k < tries; k++) {
    const layout = yield* search(deal, w, h, Math.round(beam * 1.12 ** k), rnd);
    if (layout) return layout;
  }
  throw new Error('Nenhuma grade possível com essas palavras');
}

export function generate(deal: Deal, opts: Options, rnd: () => number = Math.random): Layout {
  const run = attempts(deal, opts, rnd);
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
  }
}

/** Igual a `generate`, mas cede a vez a cada poucos milissegundos para não travar o servidor. */
export async function generateSoftly(deal: Deal, opts: Options, rnd: () => number = Math.random): Promise<Layout> {
  const run = attempts(deal, opts, rnd);
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
    await new Promise((r) => setImmediate(r));
  }
}

/** A grade em texto: letras e `#` para dica. Um espaço seria uma casa vazia, que não deve existir. */
export function sketch({ w, h, words }: Layout): string[][] {
  const rows = Array.from({ length: h }, () => Array<string>(w).fill(' '));
  for (const p of words) {
    const [dr, dc] = p.dir === 'D' ? [1, 0] : [0, 1];
    const clue = clueSpot(p);
    rows[clue.row][clue.col] = '#';
    [...p.entry.grid].forEach((c, k) => (rows[p.row + dr * k][p.col + dc * k] = c));
  }
  return rows;
}

import type { Deal, Entry } from './index.ts';

interface Word {
  entry: Entry;
  value: number;
  weight: number;
}

/** Árvore de prefixos em vetores planos. O nó 0 quer dizer "nenhuma sequência aberta"; o 1 é a raiz. */
interface Tree {
  nodes: number;
  child: Int32Array;
  mask: Int32Array;
  depth: Uint8Array;
  /** Palavra que termina no nó, ou -1. */
  end: Int32Array;
}

export interface Lexicon extends Tree {
  words: Word[];
  /** Letras que faltam, no mínimo, para fechar alguma palavra. */
  least: Uint8Array;
  /** Folga de cada nó conforme o espaço que resta: log de quantas palavras ainda cabem. */
  room: Float32Array;
  /** Quantas casas de `room` cabem a cada nó. */
  cols: number;
}

export const ROOT = 1;
/** Quanto uma palavra do tema vale a mais, na nota e na folga. Calibrado com `bench`. */
const THEME_BONUS = 9;
const THEME_WEIGHT = 30;
/** Quanto custa uma palavra de duas letras. Com 3, uma grade em pé levava até 17 delas; com 16, umas 4, que é o que a borda exige. */
const TINY_COST = 16;
/** Quanto custa uma palavra de três letras. Com 0.8, cada resposta curta nova no banco tirava lugar das maiores: a rodada de dev foi de 23 para 29 delas. Com 4, volta a 23 e fecha como antes. */
const SHORT_COST = 4;
/** Em quantos pontos de nota negativa a palavra perde quase dois terços da atração. */
const FADE = 6;

function shortCost(letters: number): number {
  if (letters === 2) return TINY_COST;
  return letters === 3 ? SHORT_COST : 0;
}

function weigh(entry: Entry, main: boolean, rnd: () => number): Word {
  const n = entry.grid.length;
  // As de duas letras são argamassa: nem do tema valem mais, e só entram quando a grade não fecha sem elas.
  const themed = main && n > 2;
  const fit = entry.fit ?? 0;
  const bonus = themed ? THEME_BONUS + n * 0.25 : 0;
  return {
    entry,
    // Palavra longa e do tema vale mais; o sorteio faz cada partida puxar para um lado.
    value: Math.min(n, 9) * 0.9 - shortCost(n) + bonus + fit + rnd() * 3,
    // A nota só chega quando a palavra fecha. Sem isto, a que está em baixa ainda atrairia a busca pelo começo.
    weight: (themed ? THEME_WEIGHT : 1) * Math.exp(Math.min(0, fit) / FADE),
  };
}

/** As candidatas que cabem, sem repetição: na dúvida, vale a do tema. */
function choose({ main, filler }: Deal, span: number, rnd: () => number): Word[] {
  const words: Word[] = [];
  const seen = new Set<string>();
  for (const list of [main, filler])
    for (const entry of list) {
      const n = entry.grid.length;
      if (n < 2 || n > span || seen.has(entry.grid)) continue;
      seen.add(entry.grid);
      words.push(weigh(entry, list === main, rnd));
    }
  return words;
}

function grow(words: Word[]): Tree {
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
  return { nodes, child, mask, depth, end };
}

function measure({ nodes, child, end }: Tree, words: Word[], cols: number) {
  const least = new Uint8Array(end.length).fill(99);
  const room = new Float32Array(end.length * cols);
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
  return { least, room: room.map((x) => Math.log1p(x)) };
}

/** As candidatas da partida, prontas para a busca. `span` é o maior lado da grade. */
export function lexicon(deal: Deal, span: number, rnd: () => number): Lexicon {
  const words = choose(deal, span, rnd);
  const tree = grow(words);
  const cols = span + 1;
  return { ...tree, ...measure(tree, words, cols), words, cols };
}

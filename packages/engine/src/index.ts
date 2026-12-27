/**
 * Motor de cruzadas diretas no padrão brasileiro: um retângulo inteiro, em que toda
 * casa é letra ou dica. Não conhece servidor, tela nem banco de dados.
 */
import { search } from './search.ts';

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
export function clueSpot({ dir, row, col }: Pick<Placement, 'dir' | 'row' | 'col'>): {
  row: number;
  col: number;
} {
  const left = dir === 'A' ? col > 0 : row === 0;
  return left ? { row, col: col - 1 } : { row: row - 1, col };
}

function* attempts(
  deal: Deal,
  { w, h, beam = 700, tries = 14 }: Options,
  rnd: () => number,
): Generator<void, Layout> {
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
export async function generateSoftly(
  deal: Deal,
  opts: Options,
  rnd: () => number = Math.random,
): Promise<Layout> {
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

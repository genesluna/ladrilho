import {
  clueBends,
  clueCell,
  wordCells,
  type Dir,
  type GridView,
  type WordView,
} from '@ladrilho/shared';
import type { BoardSpec, ClueSpec } from './BoardModel.ts';

/** Junta em cada casa de dica as palavras que ela anuncia. */
export function clueSpecs(
  words: Pick<WordView, 'id' | 'dir' | 'row' | 'col' | 'on' | 'clue'>[],
  grids: GridView[],
): ClueSpec[] {
  const clues = new Map<number, ClueSpec>();
  for (const word of words) {
    const cell = clueCell(word, grids);
    const spec = clues.get(cell) ?? { cell };
    const bent = clueBends(word);
    spec[(word.dir === 'A') !== bent ? 'right' : 'down'] = { id: word.id, text: word.clue, bent };
    clues.set(cell, spec);
  }
  return [...clues.values()];
}

/**
 * Uma direta de verdade na tela inicial, com as regras do jogo. O nome do jogo a atravessa, e
 * cada letra dele tem a cor de um dos lugares.
 */
export const HOME: BoardSpec = (() => {
  const grid: GridView = { w: 9, h: 6, page: 0, at: 0 };
  const list: [dir: Dir, row: number, col: number, answer: string, clue: string][] = [
    ['A', 1, 0, 'TAMOIO', 'Confederação que enfrentou os portugueses'],
    ['A', 1, 7, 'SM', 'Remove impedimentos da sprint (sigla)'],
    ['A', 2, 1, 'LADRILHO', 'Dá nome a este jogo'],
    ['A', 3, 0, 'OITO', 'Letras no nome deste jogo'],
    ['A', 3, 5, 'AI', 'Quem bate o dedinho diz'],
    ['A', 4, 1, 'AIA', 'Narra o conto de Margaret Atwood'],
    ['A', 4, 5, 'BOOL', 'Só aceita sim ou não'],
    ['A', 5, 0, 'NOZ', 'Quebra-se no Natal'],
    ['A', 5, 4, 'VANIA', 'Tio de Tchékhov'],
    ['D', 0, 1, 'TALIAO', 'Pena do olho por olho'],
    ['D', 0, 3, 'NODOA', 'Mancha difícil de sair'],
    ['D', 0, 5, 'GOIABA', 'Faz par com o queijo'],
    ['D', 0, 7, 'ZSH', 'Shell que ganha temas com o Oh My'],
    ['D', 1, 2, 'MATIZ', 'O nome da cor'],
    ['D', 1, 4, 'IR', 'Deixar o lugar'],
    ['D', 2, 6, 'LION', 'Líder dos Thundercats'],
    ['D', 1, 8, 'MOELA', 'Faz as vezes de dente na ave'],
    ['D', 4, 7, 'OI', 'Quebra o gelo'],
  ];
  const words = list.map(([dir, row, col, answer, clue], id) => ({
    id,
    dir,
    row,
    col,
    answer,
    clue,
    len: answer.length,
    on: 0,
  }));
  const cells: BoardSpec['cells'] = {};
  for (const w of words)
    wordCells(w, [grid]).forEach((i, k) => (cells[i] = { ch: w.answer[k], color: null }));
  wordCells(words[2], [grid]).forEach((i, k) => (cells[i].color = k));
  return { key: 'home', w: grid.w, h: grid.h, at: 0, cells, clues: clueSpecs(words, [grid]) };
})();

/** Casas de LADRILHO, na ordem de leitura. */
export const NAME = Array.from({ length: 8 }, (_, k) => 2 * HOME.w + 1 + k);

/** Conta os toques na tela inicial até alguém achar um dos segredos. */
export class Secrets {
  private readonly left = new Set(Object.keys(HOME.cells).map(Number));
  private spelled = 0;

  /** `name`: tocou o nome do jogo em ordem. `all`: não falta nenhuma letra. */
  tap(cell: number): 'name' | 'all' | null {
    this.spelled = this.spell(cell);
    if (this.left.delete(cell) && !this.left.size) return 'all';
    return this.spelled === NAME.length ? 'name' : null;
  }

  /** Quantas letras do nome estão em ordem depois deste toque. Errar no L já recomeça por ele. */
  private spell(cell: number): number {
    if (cell === NAME[this.spelled]) return this.spelled + 1;
    return cell === NAME[0] ? 1 : 0;
  }

  /** As últimas que faltam, para chamarem a atenção; antes disso, nenhuma. */
  get last(): number[] {
    return this.left.size <= 6 ? [...this.left] : [];
  }
}

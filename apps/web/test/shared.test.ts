import {
  clueSpot,
  gridOf,
  hasGroup,
  plain,
  themeLabel,
  toggleGroup,
  wordCells,
} from '@ladrilho/shared';
import { describe, expect, it } from 'vitest';
import { AMOR, CACA, GATO, GRIDS, TEMPO, TIO, TREM, WORDS } from './round.ts';

describe('geometria da rodada', () => {
  it('conta as casas de cada palavra a partir do começo da sua grade', () => {
    expect(wordCells(WORDS[TEMPO], GRIDS)).toEqual([5, 6, 7, 8, 9]);
    expect(wordCells(WORDS[AMOR], GRIDS)).toEqual([2, 7, 12, 17]);
    expect(wordCells(WORDS[GATO], GRIDS)).toEqual([34, 35, 36, 37]);
    expect(wordCells(WORDS[CACA], GRIDS)).toEqual([31, 35, 39, 43]);
  });

  const spot = (id: number) => clueSpot(WORDS[id], WORDS, GRIDS);

  it('põe a dica logo antes da palavra', () => {
    expect(spot(TREM)).toEqual({ cell: 15, turn: 'straight', exit: 'right' });
    expect(spot(TIO)).toEqual({ cell: 11, turn: 'straight', exit: 'down' });
  });

  it('na borda a dica dobra a esquina: de cima para a horizontal, da esquerda para a vertical', () => {
    expect(spot(TEMPO)).toEqual({ cell: 0, turn: 'bent', exit: 'down' });
    expect(spot(AMOR)).toEqual({ cell: 1, turn: 'bent', exit: 'right' });
    expect(spot(GATO)).toEqual({ cell: 30, turn: 'bent', exit: 'down' });
    expect(spot(CACA)).toEqual({ cell: 30, turn: 'bent', exit: 'right' });
  });

  /** Cada palavra como [direção, linha, coluna, tamanho], numa grade só. */
  const spots = (...list: ['A' | 'D', number, number, number][]) => {
    const words = list.map(([dir, row, col, len]) => ({ on: 0, dir, row, col, len }));
    return words.map((w) => {
      const { cell, turn, exit } = clueSpot(w, words, GRIDS);
      return [cell, turn, exit];
    });
  };

  /*
   *   S O L # A
   *   # # U . .
   *   P . Z . .
   */
  it('deitada no canto: a dica fica embaixo, e a que nasce na última letra é anunciada da direita', () => {
    expect(spots(['A', 0, 0, 3], ['D', 0, 2, 3], ['D', 0, 4, 3], ['A', 2, 0, 5])).toEqual([
      [5, 'back', 'right'],
      [3, 'back', 'down'],
      [3, 'bent', 'right'],
      [5, 'bent', 'down'],
    ]);
  });

  /*
   *   M # P
   *   A # .
   *   R U A
   *   # . .
   *   O . .
   */
  it('em pé no canto: a dica fica à direita, e a que nasce na última letra é anunciada de baixo', () => {
    expect(spots(['D', 0, 0, 3], ['A', 2, 0, 3], ['D', 0, 2, 3], ['A', 4, 0, 3])).toEqual([
      [1, 'back', 'down'],
      [15, 'back', 'right'],
      [1, 'bent', 'right'],
      [15, 'bent', 'down'],
    ]);
  });

  /*
   *   # S O L #
   *   M # # U .
   *   A # . Z .
   *   R U A . .
   *   # . . . .
   */
  it('uma deitada e uma em pé a partir do canto: a segunda é anunciada da direita', () => {
    expect(spots(['A', 0, 1, 3], ['D', 1, 0, 3], ['D', 0, 3, 3], ['A', 3, 0, 3])).toEqual([
      [0, 'straight', 'right'],
      [6, 'back', 'down'],
      [4, 'back', 'down'],
      [20, 'back', 'right'],
    ]);
  });

  it('nenhuma dica cai sobre letra nem fora da grade da palavra', () => {
    const letters = new Set(WORDS.flatMap((w) => wordCells(w, GRIDS)));
    for (const w of WORDS) {
      expect(letters.has(spot(w.id).cell)).toBe(false);
      expect(gridOf(spot(w.id).cell, GRIDS)).toBe(w.on);
    }
  });

  it('acha a grade de uma casa, inclusive nas pontas', () => {
    expect([0, 29, 30, 45].map((i) => gridOf(i, GRIDS))).toEqual([0, 0, 1, 1]);
    expect([-1, 46].map((i) => gridOf(i, GRIDS))).toEqual([-1, -1]);
  });

  it('tira acento, cedilha, espaço e pontuação', () => {
    expect(plain('açaí')).toBe('ACAI');
    expect(plain('Pão de queijo')).toBe('PAODEQUEIJO');
    expect(plain('pré-sal, 2ª')).toBe('PRESAL');
    expect(plain('123 !?')).toBe('');
  });
});

describe('categoria inteira', () => {
  it('um toque marca todos os temas dela e mantém os de fora', () => {
    expect(toggleGroup(['cozinha', 'dev'], 'mundo')).toEqual([
      'brasil',
      'cozinha',
      'esportes',
      'dev',
    ]);
  });

  it('outro toque desmarca só os dela', () => {
    expect(toggleGroup(['brasil', 'cozinha', 'esportes', 'dev'], 'mundo')).toEqual(['dev']);
  });

  it('marcar uma categoria tira a Mistura, e desmarcar a última volta para ela', () => {
    const all = toggleGroup(['mistura'], 'mundo');
    expect(all).toEqual(['brasil', 'cozinha', 'esportes']);
    expect(toggleGroup(all, 'mundo')).toEqual(['mistura']);
  });

  it('na partida, aparece com o nome da categoria só quando está completa', () => {
    expect(hasGroup(['brasil', 'cozinha'], 'mundo')).toBe(false);
    expect(themeLabel(['brasil', 'cozinha'])).toBe('Brasil e Cozinha');
    expect(themeLabel(['brasil', 'cozinha', 'esportes'])).toBe('Mundo e gente');
    expect(themeLabel(['filosofia', 'brasil', 'cozinha', 'esportes'])).toBe(
      'Filosofia, Mundo e gente',
    );
    expect(themeLabel(['mistura'])).toBe('Mistura');
  });
});

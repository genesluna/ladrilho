import {
  clueBends,
  clueCell,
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

  it('põe a dica logo antes da palavra', () => {
    expect(clueCell(WORDS[TREM], GRIDS)).toBe(15);
    expect(clueCell(WORDS[TIO], GRIDS)).toBe(11);
  });

  it('na borda a dica dobra a esquina: de cima para a horizontal, da esquerda para a vertical', () => {
    expect(clueCell(WORDS[TEMPO], GRIDS)).toBe(0);
    expect(clueCell(WORDS[AMOR], GRIDS)).toBe(1);
    expect(clueCell(WORDS[GATO], GRIDS)).toBe(30);
    expect(clueCell(WORDS[CACA], GRIDS)).toBe(30);
    expect(WORDS.map(clueBends)).toEqual([true, true, false, false, true, true]);
  });

  it('nenhuma dica cai sobre letra nem fora da grade da palavra', () => {
    const letters = new Set(WORDS.flatMap((w) => wordCells(w, GRIDS)));
    for (const w of WORDS) {
      expect(letters.has(clueCell(w, GRIDS))).toBe(false);
      expect(gridOf(clueCell(w, GRIDS), GRIDS)).toBe(w.on);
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

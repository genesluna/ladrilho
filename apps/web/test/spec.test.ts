import { describe, expect, it } from 'vitest';
import { HOME, NAME, Secrets } from '../src/scene/spec.ts';

/** A capa é escrita à mão: nada além deste teste garante que ela segue as regras do jogo. */
describe('grade da tela inicial', () => {
  const { w, h, cells, clues } = HOME;
  const at = (r: number, c: number) => (r < h && c < w ? cells[r * w + c]?.ch : undefined);
  const hints = new Set(clues!.map((c) => c.cell));

  it('toda casa é letra ou dica, nunca as duas nem nenhuma', () => {
    for (let i = 0; i < w * h; i++) expect([i, !!cells[i] !== hints.has(i)]).toEqual([i, true]);
    expect(Object.keys(cells).length + hints.size).toBe(w * h);
  });

  it('a primeira linha e a primeira coluna alternam dica e letra', () => {
    for (let c = 0; c < w; c++) expect(hints.has(c)).toBe(c % 2 === 0);
    for (let r = 0; r < h; r++) expect(hints.has(r * w)).toBe(r % 2 === 0);
  });

  it('as letras que se leem na grade são exatamente as palavras anunciadas', () => {
    const runs: string[] = [];
    const scan = (
      lines: number,
      len: number,
      get: (a: number, b: number) => string | undefined,
    ) => {
      for (let a = 0; a < lines; a++) {
        const line = Array.from({ length: len }, (_, b) => get(a, b) ?? ' ').join('');
        runs.push(...line.split(' ').filter((x) => x.length > 1));
      }
    };
    scan(h, w, (r, c) => at(r, c));
    scan(w, h, (c, r) => at(r, c));
    expect(runs.sort()).toEqual(
      [
        'TAMOIO',
        'SM',
        'LADRILHO',
        'OITO',
        'AI',
        'AIA',
        'BOOL',
        'NOZ',
        'VANIA',
        'TALIAO',
        'NODOA',
        'GOIABA',
        'ZSH',
        'MATIZ',
        'IR',
        'LION',
        'MOELA',
        'OI',
      ].sort(),
    );
    expect(clues!.flatMap((c) => [c.right, c.down]).filter(Boolean)).toHaveLength(runs.length);
  });
});

describe('segredos da tela inicial', () => {
  const letters = Object.keys(HOME.cells).map(Number);

  it('o nome vale em ordem, e um erro recomeça a contagem', () => {
    expect(NAME.map((i) => HOME.cells[i].ch).join('')).toBe('LADRILHO');
    const s = new Secrets();
    expect(NAME.slice(0, 5).map((i) => s.tap(i))).toEqual(Array(5).fill(null));
    expect(s.tap(letters.at(-1)!)).toBeNull();
    expect(NAME.map((i) => s.tap(i)).at(-1)).toBe('name');
  });

  it('todas as letras valem em qualquer ordem, com repetição, e só uma vez', () => {
    const s = new Secrets();
    const order = [...letters].reverse();
    const got = order.flatMap((i, k) => (k + 1 < order.length ? [s.tap(i), s.tap(i)] : [s.tap(i)]));
    expect(got.filter((x) => x === 'all')).toHaveLength(1);
    expect(got.at(-1)).toBe('all');
    expect(s.tap(order[0])).toBeNull();
  });

  it('só as últimas letras se denunciam', () => {
    const s = new Secrets();
    expect(s.last).toEqual([]);
    letters.slice(0, -3).forEach((i) => s.tap(i));
    expect(s.last).toEqual(letters.slice(-3));
  });
});

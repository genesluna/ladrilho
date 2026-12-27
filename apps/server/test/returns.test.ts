import { describe, expect, it } from 'vitest';
import { returns, spread } from '../src/words/returns.ts';

const ar = (clue: string) => [{ grid: 'AR', clue }];
/** Rodadas em que AR não sai. */
const idle = (n: number) => Array.from({ length: n }, () => []);

describe('voltas das palavras', () => {
  it('não conta a primeira vez', () => {
    expect(returns([ar('A')], 5)).toEqual([]);
    expect(returns([...idle(3), ar('A')], 5)).toEqual([]);
  });

  it('a quinta rodada ainda é recente, e a sexta não', () => {
    expect(returns([ar('A'), ...idle(4), ar('A')], 5)).toMatchObject([
      { gap: 5, soon: true, sameClue: true },
    ]);
    expect(returns([ar('A'), ...idle(5), ar('A')], 5)).toMatchObject([
      { gap: 6, soon: false, sameClue: false, oldClue: true },
    ]);
  });

  it('compara com todas as dicas da janela, e não só com a última', () => {
    expect(returns([ar('A'), ar('B'), ar('A')], 5).at(-1)).toMatchObject({
      gap: 1,
      sameClue: true,
    });
    expect(returns([ar('A'), ar('B'), ar('C')], 5).at(-1)).toMatchObject({
      gap: 1,
      sameClue: false,
      oldClue: false,
    });
  });

  it('esquece a dica que saiu da janela, mesmo que a palavra tenha voltado depois', () => {
    expect(returns([ar('A'), ...idle(3), ar('B'), idle(1)[0], ar('A')], 5).at(-1)).toMatchObject({
      gap: 2,
      soon: true,
      sameClue: false,
    });
  });

  it('reparte os intervalos em faixas, com o teto dentro da faixa', () => {
    expect(spread([1, 5, 6, 10, 11, 40], [5, 10])).toEqual([2, 2, 2]);
    expect(spread([], [5, 10])).toEqual([0, 0, 0]);
  });
});

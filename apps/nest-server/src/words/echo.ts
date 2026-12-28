import { plain } from '@ladrilho/shared';
import { reading, wordsOf } from './check.ts';

/** Palavras de ligação e avisos do guia, que não dizem nada sobre a ideia da dica. */
const EMPTY = new Set(
  `para como quem onde pelo pela pelos pelas mais menos depois antes assim entre sobre esse essa este esta isso dele dela seus suas
  quando cada todo toda todos todas ainda muito muita outro outra também nunca sempre inglês sigla abrev símbolo`
    .split(/\s+/)
    .map(plain),
);

/** Começo de cada palavra cheia: junta "tela" e "telas", "surfista" e "surfar". */
const stems = (clue: string) =>
  new Set(
    wordsOf(clue)
      .filter((w) => w.length > 3 && !EMPTY.has(w))
      .map((w) => w.slice(0, 5)),
  );

/** A primeira dica de `others` igual a esta ou com pelo menos `shared` palavras cheias em comum: costuma ser a mesma ideia. */
export function echo(clue: string, others: string[], shared: number): string | undefined {
  const mine = stems(clue);
  return others.find(
    (other) =>
      reading(other) === reading(clue) ||
      [...stems(other)].filter((w) => mine.has(w)).length >= shared,
  );
}

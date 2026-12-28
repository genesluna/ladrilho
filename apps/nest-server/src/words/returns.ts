/** Quanto as palavras voltam ao longo das rodadas. Só conta: não conhece banco, gerador nem sorteio. */

/** Uma palavra que foi à mesa, com a dica que levou. */
export interface Use {
  grid: string;
  clue: string;
}

/** Uma palavra que já tinha saído. */
export interface Return extends Use {
  round: number;
  /** Rodadas desde a última vez. */
  gap: number;
  /** Saiu dentro da janela recente, a que quem joga percebe. */
  soon: boolean;
  /** Voltou com uma dica que já tinha levado dentro da janela, e não só com a última. */
  sameClue: boolean;
  /** Voltou com uma dica que já tinha levado, em qualquer época. */
  oldClue: boolean;
}

/** As voltas de uma sequência de rodadas. `window` é quantas rodadas para trás ainda contam como recentes. */
export function returns(rounds: Use[][], window: number): Return[] {
  const past = new Map<string, { round: number; clue: string }[]>();
  const out: Return[] = [];
  rounds.forEach((uses, round) => {
    for (const { grid, clue } of uses) {
      const before = past.get(grid) ?? [];
      const recent = before.filter((b) => round - b.round <= window);
      const worn = (list: typeof before) => list.some((b) => b.clue === clue);
      if (before.length)
        out.push({
          grid,
          clue,
          round,
          gap: round - before.at(-1)!.round,
          soon: recent.length > 0,
          sameClue: worn(recent),
          oldClue: worn(before),
        });
      past.set(grid, [...before, { round, clue }]);
    }
  });
  return out;
}

/** Quantos valores caem em cada faixa; `tops` são os tetos, e o que passa do último fica na faixa final. */
export function spread(values: number[], tops: number[]): number[] {
  const out = Array<number>(tops.length + 1).fill(0);
  for (const v of values) {
    const k = tops.findIndex((top) => v <= top);
    out[k < 0 ? tops.length : k]++;
  }
  return out;
}

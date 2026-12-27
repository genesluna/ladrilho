/** O gerador percorre os inteiros de 1 a SPAN - 1 antes de repetir. */
export const SPAN = 2147483647;

/** A sequência crua de uma semente. */
export function steps(seed: number): () => number {
  let at = seed;
  return () => {
    at = (at * 16807) % SPAN;
    return at;
  };
}

/** Sorteio com semente, entre 0 e 1: o desenho sai igual em toda máquina e a cada visita. */
export function dice(seed: number): () => number {
  const next = steps(seed);
  return () => next() / SPAN;
}

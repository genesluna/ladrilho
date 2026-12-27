import { describe, expect, it } from 'vitest';
import { ranked } from '../src/heap.ts';

/** Notas embaralhadas sem acaso: o passo e o tamanho são primos entre si, e nenhuma se repete. */
const shuffled = (n: number) =>
  Array.from({ length: n }, (_, k) => ({ id: k, rank: ((k * 7919) % n) - n / 2 }));
const sorted = <T extends { rank: number }>(list: T[]) => [...list].sort((a, b) => b.rank - a.rank);

describe('fila das melhores candidatas', () => {
  it('entrega na mesma ordem que ordenar a lista inteira', () => {
    for (const n of [0, 1, 2, 3, 4, 5, 10, 100, 5000]) {
      const list = shuffled(n);
      expect([...ranked([...list])], `${n} candidatas`).toEqual(sorted(list));
    }
  });

  it('entrega as melhores mesmo quando a busca para no meio', () => {
    const list = shuffled(5000);
    const best: typeof list = [];
    for (const x of ranked([...list])) {
      if (best.length === 700) break;
      best.push(x);
    }
    expect(best).toEqual(sorted(list).slice(0, 700));
  });

  it('não perde nem repete candidata quando as notas empatam', () => {
    const list = Array.from({ length: 200 }, (_, id) => ({ id, rank: id % 3 }));
    const out = [...ranked([...list])];
    expect(out.map((x) => x.rank)).toEqual(sorted(list).map((x) => x.rank));
    expect(new Set(out.map((x) => x.id)).size).toBe(200);
  });
});

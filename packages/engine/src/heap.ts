/** Desce o item da posição `i` até ele não perder para nenhum dos dois abaixo. */
function sink<T extends { rank: number }>(heap: T[], i: number, size: number) {
  const item = heap[i];
  for (let kid = 2 * i + 1; kid < size; kid = 2 * i + 1) {
    if (kid + 1 < size && heap[kid + 1].rank > heap[kid].rank) kid++;
    if (heap[kid].rank <= item.rank) break;
    heap[i] = heap[kid];
    i = kid;
  }
  heap[i] = item;
}

/**
 * Entrega a lista da maior nota para a menor, uma por vez, e a bagunça no caminho. Quem para cedo não paga
 * pela ordem do resto: o feixe aproveita umas 700 de milhares, e ordenar todas era metade do tempo do gerador.
 * Ao contrário do `sort`, não promete a ordem entre notas iguais.
 */
export function* ranked<T extends { rank: number }>(list: T[]): Generator<T, void> {
  for (let i = (list.length >> 1) - 1; i >= 0; i--) sink(list, i, list.length);
  for (let size = list.length - 1; size >= 0; size--) {
    const top = list[0];
    list[0] = list[size];
    sink(list, 0, size);
    yield top;
  }
}

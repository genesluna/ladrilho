/// Uma candidata pela posição que ela ocupa na lista, com a nota.
#[derive(Clone, Copy)]
pub struct Rank {
    pub rank: f64,
    pub id: u32,
}

/// Desce o item da posição `i` até ele não perder para nenhum dos dois abaixo.
fn sink(heap: &mut [Rank], mut i: usize) {
    let item = heap[i];
    let mut kid = 2 * i + 1;
    while kid < heap.len() {
        if kid + 1 < heap.len() && heap[kid + 1].rank > heap[kid].rank {
            kid += 1;
        }
        if heap[kid].rank <= item.rank {
            break;
        }
        heap[i] = heap[kid];
        i = kid;
        kid = 2 * i + 1;
    }
    heap[i] = item;
}

/// Entrega a lista da maior nota para a menor, uma por vez, e a bagunça no caminho. Quem para cedo não paga pela ordem do
/// resto: o feixe aproveita umas 700 de milhares.
pub struct Ranked<'a> {
    heap: &'a mut [Rank],
    left: usize,
}

pub fn ranked(heap: &mut [Rank]) -> Ranked<'_> {
    for i in (0..heap.len() / 2).rev() {
        sink(heap, i);
    }
    let left = heap.len();
    Ranked { heap, left }
}

impl Iterator for Ranked<'_> {
    type Item = u32;

    fn next(&mut self) -> Option<u32> {
        self.left = self.left.checked_sub(1)?;
        let top = self.heap[0].id;
        self.heap[0] = self.heap[self.left];
        if self.left > 0 {
            sink(&mut self.heap[..self.left], 0);
        }
        Some(top)
    }
}

#[cfg(test)]
mod tests;

/// Quantos bits do número guardam a posição da candidata. O resto é a nota.
const ID: u32 = 24;
/// Maior nota, para cima ou para baixo, que ainda se distingue das vizinhas. Uma grade boa não chega à metade.
const LIMIT: f64 = 8192.0;
/// Em quantas partes se divide cada ponto da nota.
const GRAIN: f64 = (1_u64 << 26) as f64;

/// A nota e a posição de uma candidata num número só, em que o menor é a melhor: comparar inteiros é mais rápido que comparar
/// notas e depois desempatar.
#[inline]
pub fn ranked(rank: f64, id: usize) -> u64 {
    let rank = ((LIMIT - rank) * GRAIN).min(2.0 * LIMIT * GRAIN - 1.0);
    (rank as u64) << ID | id as u64
}

/// Entrega as posições da maior nota para a menor, e embaralha a lista no caminho. Só ordena de `step` em `step`: quem para
/// cedo não paga pela ordem do resto.
pub struct Top<'a> {
    list: &'a mut [u64],
    step: usize,
    at: usize,
    sorted: usize,
}

pub fn top(list: &mut [u64], step: usize) -> Top<'_> {
    Top { list, step, at: 0, sorted: 0 }
}

impl Iterator for Top<'_> {
    type Item = usize;

    fn next(&mut self) -> Option<usize> {
        if self.at == self.sorted {
            let rest = &mut self.list[self.at..];
            if self.step < rest.len() {
                rest.select_nth_unstable(self.step);
            }
            let step = self.step.min(rest.len());
            rest[..step].sort_unstable();
            self.sorted += step;
        }
        let id = self.list.get(self.at)? & ((1 << ID) - 1);
        self.at += 1;
        Some(id as usize)
    }
}

#[cfg(test)]
mod tests;

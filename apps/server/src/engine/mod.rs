//! Motor de cruzadas diretas no padrão brasileiro: um retângulo inteiro, em que toda casa é letra ou dica.
//! Não conhece servidor, tela nem banco de dados.
mod corner;
mod lexicon;
mod search;
mod seen;
mod top;

use corner::{Corner, Opening};
use lexicon::lexicon;
use search::Search;

/// Uma palavra que pode entrar na grade. Só empresta as letras: o banco continua dono delas.
#[derive(Clone, Copy)]
pub struct Candidate<'a> {
    /// Como aparece na grade: só A–Z.
    pub grid: &'a [u8],
    /// Quanto combina com o pedido, além do tema: entra na nota da grade.
    pub fit: f64,
    /// É do tema pedido? As outras só fecham a grade.
    pub main: bool,
}

pub struct Placement {
    /// Posição na lista de candidatas.
    pub word: usize,
    pub down: bool,
    pub row: usize,
    pub col: usize,
    pub len: usize,
}

/// Grades parciais mantidas em paralelo: mais largura, grade melhor e mais lenta.
const BEAM: f64 = 700.0;
/// Uma tentativa fecha em cerca de dois terços das vezes; cada nova tentativa é um pouco mais larga.
const TRIES: i32 = 14;

/// Uma grade pronta. A nota serve para comparar grades das mesmas candidatas e do mesmo tamanho.
pub struct Grid {
    pub words: Vec<Placement>,
    pub score: f64,
}

/// Monta grades enquanto `another`, que recebe quantas já fecharam, pedir mais uma, e fica com a de maior nota. Nada, se nenhuma
/// tentativa fechou.
pub fn generate(
    words: &[Candidate],
    w: usize,
    h: usize,
    rng: &mut Rng,
    another: &dyn Fn(usize) -> bool,
) -> Option<Grid> {
    let mut lex = lexicon(words, w.max(h));
    // Um começo só para todas as tentativas: se cada uma tivesse o seu, o que costuma dar nota maior sairia mais.
    let corner = Corner::draw(w, h, rng);
    let mut best: Option<Grid> = None;
    let (mut ready, mut failed) = (0, 0);
    while failed < TRIES && (ready == 0 || another(ready)) {
        lex.shuffle(rng);
        let size = (BEAM * 1.12_f64.powi(failed)).round() as usize;
        let opening = Opening::draw(corner, &lex, words, rng);
        let Some(grid) = Search::new(&lex, w, h, size, opening, rng).run() else {
            failed += 1;
            continue;
        };
        ready += 1;
        if best.as_ref().is_none_or(|best| grid.score > best.score) {
            best = Some(grid);
        }
    }
    best
}

/// Sorteio com semente (mulberry32): a mesma semente dá sempre a mesma grade.
pub struct Rng(u32);

impl Rng {
    pub fn new(seed: u32) -> Self {
        Rng(seed)
    }

    /// Um número de 0 a 1, sem chegar a 1.
    pub fn float(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b_79f5);
        let s = self.0;
        let mut t = (s ^ (s >> 15)).wrapping_mul(1 | s);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }

    /// Um número de 0 a `sides - 1`.
    pub fn dice(&mut self, sides: usize) -> usize {
        (self.float() * sides as f64) as usize
    }
}

#[cfg(test)]
mod tests;

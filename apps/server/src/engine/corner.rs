use std::ops::RangeInclusive;

use super::lexicon::Lexicon;
use super::{Candidate, Rng};

/// Tamanhos da palavra do canto. As letras dela não cruzam com nada: longa, gastaria a borda inteira.
const SIZES: RangeInclusive<usize> = 3..=5;

/// O que há no canto de cima, à esquerda. Sem variar, a grade começava sempre igual.
#[derive(Clone, Copy, PartialEq)]
pub enum Corner {
    /// Uma casa de dica, com uma palavra em pé ao lado e uma deitada embaixo.
    Clue,
    /// A primeira letra de uma palavra deitada. A dica dela fica embaixo.
    Across,
    /// A primeira letra de uma palavra em pé. A dica dela fica à direita.
    Down,
}

impl Corner {
    pub fn draw(w: usize, h: usize, rng: &mut Rng) -> Self {
        if w.min(h) <= *SIZES.end() {
            return Corner::Clue;
        }
        [Corner::Clue, Corner::Across, Corner::Down][rng.dice(3)]
    }
}

/// As letras da palavra que começa no canto, se houver. No máximo uma das duas tem alguma.
#[derive(Clone, Copy, Default)]
pub struct Opening<'a> {
    pub across: &'a [u8],
    pub down: &'a [u8],
}

impl<'a> Opening<'a> {
    /// Sorteia a palavra do canto. Como nada cruza com ela, basta o peso: as do tema saem mais, e as cansadas, menos.
    pub fn draw(corner: Corner, lex: &Lexicon, list: &[Candidate<'a>], rng: &mut Rng) -> Self {
        if corner == Corner::Clue {
            return Opening::default();
        }
        // Primeiro o tamanho: no banco há bem mais palavras de cinco letras que de três.
        let size = SIZES.start() + rng.dice(SIZES.count());
        let fits =
            || lex.words.iter().map(|word| (list[word.id as usize].grid, word.weight)).filter(|x| x.0.len() == size);
        let mut left = rng.float() * fits().map(|(_, weight)| weight).sum::<f64>();
        let chosen = fits().find(|(_, weight)| {
            left -= weight;
            left < 0.0
        });
        let word = chosen.map_or(&[][..], |(grid, _)| grid);
        if corner == Corner::Across { Opening { across: word, down: &[] } } else { Opening { across: &[], down: word } }
    }

    /// A letra que esta casa precisa ter.
    pub fn letter(&self, r: usize, c: usize) -> Option<usize> {
        let ch = match (r, c) {
            (0, 0) => self.across.first().or(self.down.first()),
            (0, _) => self.across.get(c),
            (_, 0) => self.down.get(r),
            _ => None,
        };
        ch.map(|ch| usize::from(ch - b'A'))
    }

    /// Casa encostada na palavra do canto: só dica, ou a letra ao lado viraria uma palavra sem lugar para a dica.
    pub fn wall(&self, r: usize, c: usize) -> bool {
        (r == 1 && c < self.across.len()) || (c == 1 && r < self.down.len())
    }

    /// Há uma palavra solta no canto? Ela é sempre a primeira da leitura.
    pub fn is_word(&self) -> bool {
        !self.across.is_empty() || !self.down.is_empty()
    }
}

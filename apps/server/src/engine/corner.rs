use super::lexicon::Lexicon;
use super::{Candidate, Rng};

/// Tamanhos da palavra do canto. As letras dela não cruzam com nada: longa, gastaria a borda inteira.
const ONE: &[usize] = &[3, 4, 5];
/// Com duas palavras, as letras sem cruzamento dobram, e elas precisam ser menores.
const TWO: &[usize] = &[3, 4];
/// Menor lado em que cabem a palavra, a dica do fim dela e o começo da alternância.
const ROOM: usize = 7;

/// Como a grade começa. Sem variar, eram sempre uma palavra em pé na primeira linha e uma deitada na primeira coluna.
#[derive(Clone, Copy, PartialEq)]
pub enum Corner {
    /// Dica no canto, e as bordas já alternam a partir dele.
    Clue,
    /// Uma palavra deitada nasce no canto. A dica dela fica embaixo.
    Across,
    /// Uma palavra em pé nasce no canto. A dica dela fica à direita.
    Down,
    /// Dica no canto, com uma palavra deitada seguindo pela primeira linha e uma em pé descendo pela primeira coluna. A casa de
    /// dica da segunda linha com a segunda coluna anuncia a que está em pé.
    Both,
}

impl Corner {
    pub fn draw(w: usize, h: usize, rng: &mut Rng) -> Self {
        if w.min(h) < ROOM {
            return Corner::Clue;
        }
        [Corner::Clue, Corner::Across, Corner::Down, Corner::Both][rng.dice(4)]
    }
}

/// As letras das palavras que seguem pela borda a partir do canto, se houver.
#[derive(Clone, Copy, Default)]
pub struct Opening<'a> {
    across: &'a [u8],
    down: &'a [u8],
    /// Onde elas começam: 0 no canto, 1 logo depois da dica que está nele.
    from: usize,
}

impl<'a> Opening<'a> {
    /// Sorteia as palavras do canto. Como nada cruza com elas, basta o peso: as do tema saem mais, e as cansadas, menos.
    pub fn draw(corner: Corner, lex: &Lexicon, list: &[Candidate<'a>], rng: &mut Rng) -> Self {
        let mut word = |sizes, not| pick(sizes, not, lex, list, rng);
        match corner {
            Corner::Clue => Opening::default(),
            Corner::Across => Opening { across: word(ONE, &[]), ..Opening::default() },
            Corner::Down => Opening { down: word(ONE, &[]), ..Opening::default() },
            Corner::Both => {
                let across = word(TWO, &[]);
                let down = word(TWO, across);
                // Uma sem a outra não fecha: a dica do canto e a da casa 2 × 2 contam com as duas.
                if across.is_empty() || down.is_empty() {
                    Opening::default()
                } else {
                    Opening { across, down, from: 1 }
                }
            }
        }
    }

    /// A letra que esta casa precisa ter.
    pub fn letter(&self, r: usize, c: usize) -> Option<usize> {
        let at = |word: &[u8], k: usize| word.get(k.checked_sub(self.from)?).copied();
        let across = if r == 0 { at(self.across, c) } else { None };
        let down = if c == 0 { at(self.down, r) } else { None };
        across.or(down).map(|ch| usize::from(ch - b'A'))
    }

    /// Casa encostada numa palavra do canto: só dica, ou a letra ao lado viraria uma palavra sem lugar para a dica.
    pub fn wall(&self, r: usize, c: usize) -> bool {
        (r == 1 && self.letter(0, c).is_some() && !self.across.is_empty())
            || (c == 1 && self.letter(r, 0).is_some() && !self.down.is_empty())
    }

    /// A casa à esquerda desta não é dica à espera de uso: é letra da palavra em pé ou a dica que já a anuncia.
    pub fn settled_left(&self, r: usize, c: usize) -> bool {
        !self.down.is_empty() && self.wall(r, c) && (c == 1 || (r, c) == (1, 2))
    }
}

/// Uma palavra de um destes tamanhos, diferente de `not`. Nenhuma, se o banco não tem.
fn pick<'a>(sizes: &[usize], not: &[u8], lex: &Lexicon, list: &[Candidate<'a>], rng: &mut Rng) -> &'a [u8] {
    // Primeiro o tamanho: no banco há bem mais palavras de cinco letras que de três.
    let size = sizes[rng.dice(sizes.len())];
    let words = || lex.words.iter().map(|word| (list[word.id as usize].grid, word.weight));
    let fits = || words().filter(|(grid, _)| grid.len() == size && *grid != not);
    let mut left = rng.float() * fits().map(|(_, weight)| weight).sum::<f64>();
    let chosen = fits().find(|(_, weight)| {
        left -= weight;
        left < 0.0
    });
    chosen.map_or(&[], |(grid, _)| grid)
}

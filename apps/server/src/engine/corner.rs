use super::lexicon::{Lexicon, ROOT};
use super::{Candidate, Rng};

/// Tamanhos da palavra que segue pela borda. Só a última letra dela cruza com outra: longa, seriam letras demais sem cruzamento.
const SIZES: [usize; 2] = [3, 4];
/// Menor lado em que cabem a palavra, a dica do fim dela e o começo da alternância.
const ROOM: usize = 7;
/// Menor lado para duas palavras na borda. Na folha dividida, elas deixariam letras demais sem cruzamento.
const ROOM_FOR_TWO: usize = 11;

/// Até onde a preferência pelo nível pedido pesa. Sem teto, o nível difícil só poria difíceis na borda, onde quase não há
/// cruzamento para ajudar.
const FIT_TOP: f64 = 3.0;
/// Em quantos pontos de preferência a palavra sai quase três vezes mais. Com este valor, a borda fica com proporção parecida de
/// níveis do resto da grade.
const FIT_PULL: f64 = 1.5;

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
        let kinds = if w.min(h) < ROOM_FOR_TWO { 3 } else { 4 };
        [Corner::Clue, Corner::Across, Corner::Down, Corner::Both][rng.dice(kinds)]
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
    /// Sorteia as palavras do canto: as do tema e as do nível pedido saem mais, e as cansadas, menos.
    pub fn draw(corner: Corner, lex: &Lexicon, list: &[Candidate<'a>], rng: &mut Rng) -> Self {
        let mut word = |not| pick(not, lex, list, rng);
        match corner {
            Corner::Clue => Opening::default(),
            Corner::Across => Opening { across: word(&[]), ..Opening::default() },
            Corner::Down => Opening { down: word(&[]), ..Opening::default() },
            Corner::Both => {
                let across = word(&[]);
                let down = word(across);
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

    /// Casa encostada numa palavra do canto: só dica, ou a letra ao lado viraria uma palavra sem lugar para a dica. A última letra
    /// escapa: a palavra que nasce nela é anunciada pela casa de dica seguinte.
    pub fn wall(&self, r: usize, c: usize) -> bool {
        let along = |word: &[u8], k: usize| k >= self.from && k + 1 < self.from + word.len();
        (r == 1 && along(self.across, c)) || (c == 1 && along(self.down, r))
    }

    /// A última letra da palavra do canto, onde nasce outra que cruza com ela.
    pub fn is_last(&self, r: usize, c: usize) -> bool {
        let last = |word: &[u8], k: usize| !word.is_empty() && k + 1 == self.from + word.len();
        (r == 0 && last(self.across, c)) || (c == 0 && last(self.down, r))
    }

    /// Só dica, se a sequência vertical (`down`) ou a horizontal que chega aqui tem uma letra: a casa que a anunciaria já anuncia a
    /// palavra que nasce na última letra do canto.
    pub fn cuts(&self, r: usize, c: usize, down: bool) -> bool {
        if down { r == 2 && c > 0 && self.is_last(0, c - 1) } else { c == 2 && r > 0 && self.is_last(r - 1, 0) }
    }

    /// A casa à esquerda desta não é dica à espera de uso: é letra da palavra em pé ou a dica que já a anuncia.
    pub fn settled_left(&self, r: usize, c: usize) -> bool {
        !self.down.is_empty() && self.wall(r, c) && (c == 1 || (r, c) == (1, 2))
    }
}

/// Uma palavra para a borda, diferente de `not` e com uma última letra que comece outra. Nenhuma, se o banco não tem.
fn pick<'a>(not: &[u8], lex: &Lexicon, list: &[Candidate<'a>], rng: &mut Rng) -> &'a [u8] {
    // Primeiro o tamanho: no banco há bem mais palavras de quatro letras que de três.
    let size = SIZES[rng.dice(SIZES.len())];
    let starts = |grid: &[u8]| lex.nodes[ROOT].mask & (1 << (grid[size - 1] - b'A')) != 0;
    let words = || {
        lex.words.iter().map(|word| {
            let Candidate { grid, fit, .. } = list[word.id as usize];
            // O peso já desconta a nota negativa, que é a do cansaço.
            (grid, word.weight * (fit.clamp(0.0, FIT_TOP) / FIT_PULL).exp())
        })
    };
    let fits = || words().filter(|(grid, _)| grid.len() == size && *grid != not && starts(grid));
    let mut left = rng.float() * fits().map(|(_, weight)| weight).sum::<f64>();
    let chosen = fits().find(|(_, weight)| {
        left -= weight;
        left < 0.0
    });
    chosen.map_or(&[], |(grid, _)| grid)
}

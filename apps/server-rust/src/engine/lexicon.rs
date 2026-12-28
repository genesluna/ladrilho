use std::collections::HashSet;

use super::{Candidate, Rng};

pub const ROOT: usize = 1;
/// Quanto uma palavra do tema vale a mais, na nota e na folga. Calibrado com o `bench` do servidor em TypeScript.
pub(super) const THEME_BONUS: f64 = 9.0;
pub(super) const THEME_WEIGHT: f64 = 30.0;
/// Quanto custa uma palavra de duas letras. Com 16, uma grade em pé leva umas 4, que é o que a borda exige.
pub(super) const TINY_COST: f64 = 16.0;
/// Quanto custa uma palavra de três letras: menos que isso, e cada resposta curta nova no banco tira lugar das maiores.
pub(super) const SHORT_COST: f64 = 4.0;
/// Em quantos pontos de nota negativa a palavra perde quase dois terços da atração.
pub(super) const FADE: f64 = 6.0;

/// Árvore de prefixos em vetores planos. O nó 0 quer dizer "nenhuma sequência aberta"; o 1 é a raiz.
pub struct Lexicon {
    pub child: Vec<u32>,
    pub mask: Vec<u32>,
    pub depth: Vec<u8>,
    /// Palavra que termina no nó, ou -1.
    pub end: Vec<i32>,
    /// Letras que faltam, no mínimo, para fechar alguma palavra.
    pub least: Vec<u8>,
    /// Folga de cada nó conforme o espaço que resta: log de quantas palavras ainda cabem.
    pub room: Vec<f32>,
    /// Quantas casas de `room` cabem a cada nó.
    pub cols: usize,
    pub words: Vec<Word>,
}

pub struct Word {
    /// Posição na lista de candidatas.
    pub id: u32,
    pub value: f64,
    weight: f64,
}

fn weigh(id: usize, word: &Candidate, rng: &mut Rng) -> Word {
    let n = word.grid.len();
    // As de duas letras são argamassa: nem do tema valem mais, e só entram quando a grade não fecha sem elas.
    let themed = word.main && n > 2;
    let bonus = if themed { THEME_BONUS + n as f64 * 0.25 } else { 0.0 };
    let short = match n {
        2 => TINY_COST,
        3 => SHORT_COST,
        _ => 0.0,
    };
    Word {
        id: id as u32,
        // Palavra longa e do tema vale mais; o sorteio faz cada partida puxar para um lado.
        value: n.min(9) as f64 * 0.9 - short + bonus + word.fit + rng.float() * 3.0,
        // A nota só chega quando a palavra fecha. Sem isto, a que está em baixa ainda atrairia a busca pelo começo.
        weight: if themed { THEME_WEIGHT } else { 1.0 } * (word.fit.min(0.0) / FADE).exp(),
    }
}

/// As candidatas da partida, prontas para a busca. `span` é o maior lado da grade.
pub fn lexicon(list: &[Candidate], span: usize, rng: &mut Rng) -> Lexicon {
    let mut seen = HashSet::with_capacity(list.len());
    let mut words = Vec::with_capacity(list.len());
    let mut size = 2;
    for (id, word) in list.iter().enumerate() {
        let n = word.grid.len();
        if (2..=span).contains(&n) && seen.insert(word.grid) {
            words.push(weigh(id, word, rng));
            size += n;
        }
    }
    let mut tree = Lexicon {
        child: vec![0; size * 26],
        mask: vec![0; size],
        depth: vec![0; size],
        end: vec![-1; size],
        least: vec![99; size],
        room: vec![0.0; size * (span + 1)],
        cols: span + 1,
        words,
    };
    let nodes = grow(&mut tree, list);
    measure(&mut tree, nodes);
    tree
}

fn grow(tree: &mut Lexicon, list: &[Candidate]) -> usize {
    let mut nodes = 2;
    for (at, word) in tree.words.iter().enumerate() {
        let mut n = ROOT;
        for &letter in list[word.id as usize].grid {
            let c = usize::from(letter - b'A');
            if tree.child[n * 26 + c] == 0 {
                tree.child[n * 26 + c] = nodes as u32;
                tree.mask[n] |= 1 << c;
                tree.depth[nodes] = tree.depth[n] + 1;
                nodes += 1;
            }
            n = tree.child[n * 26 + c] as usize;
        }
        tree.end[n] = at as i32;
    }
    nodes
}

fn measure(tree: &mut Lexicon, nodes: usize) {
    let cols = tree.cols;
    // Filhos sempre têm número maior que o pai: de trás para a frente, basta uma passada.
    for n in (ROOT..nodes).rev() {
        // O nó e os filhos saem do mesmo vetor: cortá-lo em dois prova ao compilador que um não é o outro.
        let (head, tail) = tree.room.split_at_mut((n + 1) * cols);
        let own = &mut head[n * cols..];
        if let Ok(word) = usize::try_from(tree.end[n]) {
            tree.least[n] = 0;
            for x in own.iter_mut() {
                *x = (f64::from(*x) + tree.words[word].weight) as f32;
            }
        }
        for c in 0..26 {
            let kid = tree.child[n * 26 + c] as usize;
            if kid == 0 {
                continue;
            }
            tree.least[n] = tree.least[n].min(tree.least[kid] + 1);
            let theirs = &tail[(kid - n - 1) * cols..][..cols];
            for k in 1..cols {
                own[k] += theirs[k - 1];
            }
        }
    }
    for x in &mut tree.room {
        *x = f64::from(*x).ln_1p() as f32;
    }
}

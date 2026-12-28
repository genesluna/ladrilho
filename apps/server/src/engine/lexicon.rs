use std::collections::HashSet;
use std::ops::Range;

use super::{Candidate, Rng};

pub const ROOT: usize = 1;
/// Quanto uma palavra do tema vale a mais, na nota e na folga. Calibrado com o `bench`.
pub(super) const THEME_BONUS: f64 = 9.0;
pub(super) const THEME_WEIGHT: f64 = 30.0;
/// Quanto custa uma palavra de duas letras. Com 16, uma grade em pé leva umas 4, que é o que a borda exige.
pub(super) const TINY_COST: f64 = 16.0;
/// Quanto custa uma palavra de três letras: menos que isso, e cada resposta curta nova no banco tira lugar das maiores.
pub(super) const SHORT_COST: f64 = 4.0;
/// Em quantos pontos de nota negativa a palavra perde quase dois terços da atração.
pub(super) const FADE: f64 = 6.0;

/// Um nó da árvore de prefixos: tudo o que a busca pergunta sobre ele, junto na memória.
#[derive(Clone, Copy)]
pub struct Node {
    /// As letras que continuam alguma palavra, um bit para cada.
    pub mask: u32,
    /// O primeiro filho. Os outros vêm em seguida, em ordem alfabética.
    first: u32,
    /// Palavra que termina no nó, ou -1.
    pub end: i32,
    pub depth: u8,
    /// Letras que faltam, no mínimo, para fechar alguma palavra.
    pub least: u8,
}

/// As palavras em árvore. O nó 0 quer dizer "nenhuma sequência aberta"; o 1 é a raiz.
pub struct Lexicon {
    pub nodes: Vec<Node>,
    /// Folga de cada nó conforme o espaço que resta: log de quantas palavras ainda cabem. Uma camada por espaço, porque em cada
    /// casa da grade ele é o mesmo para a busca toda.
    room: Vec<f32>,
    pub words: Vec<Word>,
}

impl Node {
    fn kids(&self) -> Range<usize> {
        let first = self.first as usize;
        first..first + self.mask.count_ones() as usize
    }
}

impl Lexicon {
    /// O filho pela letra `ch`, que precisa estar na `mask` do nó.
    #[inline]
    pub fn child(&self, n: usize, ch: usize) -> usize {
        let node = &self.nodes[n];
        node.first as usize + (node.mask & ((1 << ch) - 1)).count_ones() as usize
    }

    #[inline]
    pub fn room(&self, n: usize, left: usize) -> f64 {
        f64::from(self.room[left * self.nodes.len() + n])
    }

    /// Sorteia de novo um pouco da nota de cada palavra: é o que faz cada tentativa puxar para um lado.
    pub fn shuffle(&mut self, rng: &mut Rng) {
        for word in &mut self.words {
            word.value = word.fixed + rng.float() * 3.0;
        }
    }
}

pub struct Word {
    /// Posição na lista de candidatas.
    pub id: u32,
    /// A nota nesta tentativa: a parte fixa e o sorteio.
    pub value: f64,
    pub fixed: f64,
    pub(super) weight: f64,
}

fn weigh(id: usize, word: &Candidate) -> Word {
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
        value: 0.0,
        // Palavra longa e do tema vale mais.
        fixed: n.min(9) as f64 * 0.9 - short + bonus + word.fit,
        // A nota só chega quando a palavra fecha. Sem isto, a que está em baixa ainda atrairia a busca pelo começo.
        weight: if themed { THEME_WEIGHT } else { 1.0 } * (word.fit.min(0.0) / FADE).exp(),
    }
}

/// As candidatas da partida, prontas para a busca. `span` é o maior lado da grade. Falta só o `shuffle` de cada tentativa.
pub fn lexicon(list: &[Candidate], span: usize) -> Lexicon {
    let mut seen = HashSet::with_capacity(list.len());
    let fits = |word: &Candidate| (2..=span).contains(&word.grid.len());
    let words: Vec<Word> = (0..)
        .zip(list)
        .filter(|(_, word)| fits(word) && seen.insert(word.grid))
        .map(|(id, word)| weigh(id, word))
        .collect();
    let nodes = grow(&words, list);
    let room = measure(&nodes, &words, span);
    Lexicon { nodes, room, words }
}

/// A árvore, um nível de cada vez. Em ordem alfabética, as palavras de um nó são vizinhas, e basta cortar a faixa dele em uma
/// parte por letra: cada letra do banco é lida uma vez.
fn grow(words: &[Word], list: &[Candidate]) -> Vec<Node> {
    let grid = |word: usize| list[words[word].id as usize].grid;
    let mut order: Vec<usize> = (0..words.len()).collect();
    order.sort_unstable_by_key(|&word| grid(word));

    let blank = Node { mask: 0, first: 0, end: -1, depth: 0, least: 99 };
    let mut nodes = vec![blank; 2];
    let mut spans = vec![0..0, 0..order.len()];
    let mut n = ROOT;
    while n < nodes.len() {
        let mut span = &order[spans[n].clone()];
        let mut from = spans[n].start;
        let depth = usize::from(nodes[n].depth);
        if let Some((&word, rest)) = span.split_first().filter(|(word, _)| grid(**word).len() == depth) {
            nodes[n].end = word as i32;
            span = rest;
            from += 1;
        }
        nodes[n].first = nodes.len() as u32;
        for kid in span.chunk_by(|&a, &b| grid(a)[depth] == grid(b)[depth]) {
            nodes[n].mask |= 1 << (grid(kid[0])[depth] - b'A');
            nodes.push(Node { depth: nodes[n].depth + 1, ..blank });
            spans.push(from..from + kid.len());
            from += kid.len();
        }
        n += 1;
    }
    // Filhos sempre têm número maior que o pai: de trás para a frente, basta uma passada.
    for n in (ROOT..nodes.len()).rev() {
        let nearest = nodes[nodes[n].kids()].iter().map(|kid| kid.least + 1).min();
        nodes[n].least = if nodes[n].end < 0 { nearest.unwrap_or(blank.least) } else { 0 };
    }
    nodes
}

/// As camadas de `room`. Com uma casa a mais, cabe em cada nó a palavra dele e o que cabia nos filhos com uma casa a menos.
fn measure(nodes: &[Node], words: &[Word], span: usize) -> Vec<f32> {
    let log = |x: f32| f64::from(x).ln_1p() as f32;
    let own: Vec<f32> = nodes.iter().map(|n| usize::try_from(n.end).map_or(0.0, |w| words[w].weight as f32)).collect();
    let mut room = Vec::with_capacity(nodes.len() * (span + 1));
    room.extend(own.iter().map(|&x| log(x)));
    let mut last = own.clone();
    for _ in 0..span {
        let above = room.len() - nodes.len();
        let next: Vec<f32> =
            nodes.iter().zip(&own).map(|(node, &own)| last[node.kids()].iter().fold(own, |sum, x| sum + x)).collect();
        for (n, &x) in next.iter().enumerate() {
            // Quase todo nó já esgotou o que tem embaixo: repetir o log pronto poupa a maior parte da conta.
            room.push(if x == last[n] { room[above + n] } else { log(x) });
        }
        last = next;
    }
    room
}

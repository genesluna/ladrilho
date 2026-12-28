use std::collections::{HashMap, HashSet};

use super::heap::{Rank, ranked};
use super::lexicon::{Lexicon, ROOT, lexicon};
use super::{Candidate, Placement, Rng};

/// A sequência vertical desta coluna precisa passar de uma letra.
const MUST: u8 = 1;
/// A casa de dica logo acima ainda não serve a ninguém.
const NEED: u8 = 2;
const HASH: u8 = 26;
pub(super) const CLUE_COST: f64 = 2.4;
/// Nenhuma palavra fecha aqui, e a sequência pode parar assim mesmo.
const NONE: i32 = -1;
/// A sequência não pode parar aqui.
const STUCK: i32 = -2;
/// Filhas de cada grade que seguem adiante. Com mais que isso, uma só família toma o feixe e todas morrem juntas.
const KIDS: u8 = 2;

/// Grades parciais em colunas de dados. Cada uma guarda só a fronteira; o resto se refaz pelos pais.
struct Beam {
    n: usize,
    v: Vec<u32>,
    f: Vec<u8>,
    h: Vec<u32>,
    base: Vec<f64>,
    slack: Vec<f64>,
    hash: Vec<u32>,
    last: Vec<u32>,
}
impl Beam {
    fn new(size: usize, w: usize) -> Self {
        Beam {
            n: 0,
            v: vec![0; size * w],
            f: vec![0; size * w],
            h: vec![0; size],
            base: vec![0.0; size],
            slack: vec![0.0; size],
            hash: vec![0; size],
            last: vec![0; size],
        }
    }
}

#[inline]
fn mix(col: usize, v: u32, f: u8) -> u32 {
    let mut x = (v * 8 + f as u32 + 1).wrapping_mul(0x9e3779b1) ^ (col as u32 + 11).wrapping_mul(0x85ebca6b);
    x = (x ^ (x >> 15)).wrapping_mul(0xc2b2ae35);
    x ^ (x >> 13)
}

#[derive(Clone, Copy)]
struct Child {
    base: f64,
    slack: f64,
    parent: u32,
    v: u32,
    h: u32,
    hash: u32,
    across: i32,
    down: i32,
    ch: u8,
    f0: u8,
    f1: u8,
    f2: u8,
}

/// Busca em feixe, da esquerda para a direita e de cima para baixo. Em cada casa entra uma letra ou uma dica, e só
/// sobrevive a grade em que toda sequência aberta ainda pode virar palavra. Garantias, por construção:
///  - toda sequência de duas ou mais letras é uma palavra do léxico, sem repetição;
///  - toda letra pertence a alguma palavra;
///  - toda casa de dica serve a uma ou duas palavras, uma por saída (direita e baixo).
///
/// Na borda não há casa antes da palavra, e a dica dobra a esquina. Por isso, como nas revistas, a primeira linha alterna
/// dica e letra (cada letra desce) e a primeira coluna também (cada letra segue para a direita). O canto é sempre dica.
pub struct Search<'a> {
    lex: Lexicon,
    list: &'a [Candidate<'a>],
    w: usize,
    h: usize,
    size: usize,
    rng: &'a mut Rng,
    now: Beam,
    next: Beam,
    pool: Vec<Child>,
    order: Vec<Rank>,
    parents: Vec<Vec<u32>>,
    letters: Vec<Vec<u8>>,
    // Palavras de cada grade, em lista encadeada partilhada entre irmãs.
    chain: Vec<i32>,
    link: Vec<u32>,

    // A casa da vez, e quantas ainda há abaixo e à direita dela.
    r: usize,
    c: usize,
    below: usize,
    right: usize,

    // A grade da vez e o que a fronteira dela diz sobre a casa: os nós abertos na vertical e na horizontal,
    // as marcas desta coluna e das duas anteriores, e a folga sem contar esses nós.
    s: usize,
    at: usize,
    v: usize,
    hn: usize,
    f: u8,
    p1: u8,
    p2: u8,
    slack: f64,
}

impl<'a> Search<'a> {
    pub fn new(list: &'a [Candidate<'a>], w: usize, h: usize, size: usize, rng: &'a mut Rng) -> Self {
        let lex = lexicon(list, w.max(h), rng);
        let mut now = Beam::new(size, w);
        now.n = 1;
        let next = Beam::new(size, w);
        Search {
            lex,
            list,
            w,
            h,
            size,
            rng,
            now,
            next,
            pool: vec![],
            order: vec![],
            parents: vec![],
            letters: vec![],
            chain: vec![NONE],
            link: vec![0],
            r: 0,
            c: 0,
            below: 0,
            right: 0,
            s: 0,
            at: 0,
            v: 0,
            hn: 0,
            f: 0,
            p1: 0,
            p2: 0,
            slack: 0.0,
        }
    }

    pub fn run(mut self) -> Option<Vec<Placement>> {
        for cell in 0..self.w * self.h {
            self.r = cell / self.w;
            self.c = cell % self.w;
            self.below = self.h - 1 - self.r;
            self.right = self.w - 1 - self.c;
            self.pool.clear();
            self.order.clear();
            for s in 0..self.now.n {
                self.expand(s);
            }
            if self.pool.is_empty() {
                return None;
            }
            self.keep();
        }
        (0..self.now.n).map(|s| self.read(&self.text(s))).find(|words| connected(words, self.w, self.h))
    }

    /// Tudo o que cabe na casa da vez, para uma das grades do feixe.
    fn expand(&mut self, s: usize) {
        let (c, now, lex) = (self.c, &self.now, &self.lex);
        let at = s * self.w;
        self.s = s;
        self.at = at;
        self.v = now.v[at + c] as usize;
        self.f = now.f[at + c];
        self.hn = if c > 0 { now.h[s] as usize } else { 0 };
        self.p1 = if c > 0 { now.f[at + c - 1] } else { 0 };
        self.p2 = if c > 1 { now.f[at + c - 2] } else { 0 };
        self.slack = now.slack[s]
            - if self.v > 0 { lex.room[self.v * lex.cols + self.below + 1] as f64 } else { 0.0 }
            - if self.hn > 0 { lex.room[self.hn * lex.cols + self.right + 1] as f64 } else { 0.0 };
        self.clue();
        if self.only_clue() {
            return;
        }
        let mut options = self.lex.mask[self.v.max(ROOT)] & self.lex.mask[self.hn.max(ROOT)];
        while options != 0 {
            let ch = options.trailing_zeros();
            options &= options - 1;
            self.letter(ch as usize);
        }
    }

    /// Casas em que a letra não cabe: o canto, o que quebraria a alternância das bordas e a última linha sob uma dica sem uso.
    fn only_clue(&self) -> bool {
        if self.r == 0 {
            return self.c == 0 || self.hn > 0;
        }
        if self.c == 0 { self.v > 0 } else { self.f & NEED != 0 && self.below == 0 }
    }

    /// Casas em que a dica não cabe. Na borda, ao lado de outra dica, ela quebra a alternância; na última coluna, só serve à
    /// palavra que desce, e ela pede duas casas.
    fn only_letter(&self) -> bool {
        (self.c == 0 && self.r > 0 && self.v == 0)
            || (self.r == 0 && self.c > 0 && self.hn == 0)
            || (self.right == 0 && self.below < 2)
    }

    fn clue(&mut self) {
        if self.only_letter() {
            return;
        }
        let down = self.closing(self.v, self.f);
        if down == STUCK {
            return;
        }
        let owed = if self.right > 0 { 0 } else { NEED };
        let (p1, p2, hn) = (self.p1, self.p2, self.hn);
        if self.lex.depth[hn] >= 2 {
            let across = self.lex.end[hn];
            if across >= 0 {
                self.push(HASH, 0, 0, owed, p1, p2, across, down, CLUE_COST);
            }
            return;
        }
        if let Some((f1, f2)) = self.cut_left() {
            self.push(HASH, 0, 0, owed, f1, f2, NONE, down, CLUE_COST);
        }
    }

    /// A palavra vertical que uma dica fecharia sobre o nó `v`, com as marcas `f`; ou NONE, ou STUCK.
    #[inline]
    fn closing(&self, v: usize, f: u8) -> i32 {
        let d = self.lex.depth[v];
        if d >= 2 {
            return if self.lex.end[v] < 0 { STUCK } else { self.lex.end[v] };
        }
        if f & (if d == 1 { MUST } else { NEED }) != 0 { STUCK } else { NONE }
    }

    /// As marcas das duas casas à esquerda quando a dica entra sem fechar palavra, ou nada se ela não pode entrar.
    fn cut_left(&self) -> Option<(u8, u8)> {
        let c = self.c;
        if self.hn > 0 {
            return self.single(c - 1, self.p1, self.p2, self.now.v[self.at + c - 1] as usize);
        }
        if c == 0 {
            return Some((self.p1, self.p2));
        }
        self.can_serve_below(c).then_some((self.p1 | NEED, self.p2))
    }

    /// Há altura para a palavra que desceria da dica à esquerda da coluna `c`? Na primeira coluna, ela dobra a esquina.
    fn can_serve_below(&self, c: usize) -> bool {
        self.below >= if c > 1 { 2 } else { 1 }
    }

    /// Fecha a horizontal cuja única letra está na coluna `e`; devolve as marcas novas de e e e-1.
    fn single(&self, e: usize, mut fe: u8, mut prev: u8, v: usize) -> Option<(u8, u8)> {
        if e == 0 {
            return None;
        }
        if self.lex.depth[v] < 2 {
            if self.below == 0 || self.lex.least[v] as usize > self.below {
                return None;
            }
            fe |= MUST;
        }
        if self.r > 0 {
            if !self.can_serve_below(e) {
                return None;
            }
            prev |= NEED;
        }
        Some((fe, prev))
    }

    fn letter(&mut self, ch: usize) {
        let lex = &self.lex;
        let nv = lex.child[self.v.max(ROOT) * 26 + ch] as usize;
        let nh = lex.child[self.hn.max(ROOT) * 26 + ch] as usize;
        let long = lex.depth[nv] >= 2;
        let f0 = if !long && self.f & NEED != 0 && self.c > 0 { MUST } else { 0 };
        if (long || f0 != 0) && lex.least[nv] as usize > self.below {
            return;
        }
        if (lex.depth[nh] >= 2 || self.c == 0) && lex.least[nh] as usize > self.right {
            return;
        }
        let down = if self.below == 0 && long { lex.end[nv] } else { NONE };
        let (p1, p2, ch) = (self.p1, self.p2, ch as u8);
        if self.right > 0 {
            self.push(ch, nv, nh, f0, p1, p2, NONE, down, 0.0);
        } else if lex.depth[nh] >= 2 {
            let across = lex.end[nh];
            self.push(ch, nv, 0, f0, p1, p2, across, down, 0.0);
        } else if let Some((f0, f1)) = self.single(self.c, f0, p1, nv) {
            self.push(ch, nv, 0, f0, f1, p2, NONE, down, 0.0);
        }
    }

    /// Guarda a grade com esta casa preenchida, se ela não repete palavra e ainda tem para onde ir.
    #[allow(clippy::too_many_arguments)]
    #[inline]
    fn push(&mut self, ch: u8, nv: usize, nh: usize, f0: u8, f1: u8, f2: u8, across: i32, down: i32, cost: f64) {
        if across >= 0 && (across == down || self.has(across)) {
            return;
        }
        if down >= 0 && self.has(down) {
            return;
        }
        if self.right > 0 && !self.goes_on(nv, nh) {
            return;
        }
        let lex = &self.lex;
        let value = |w: i32| if w >= 0 { lex.words[w as usize].value } else { 0.0 };
        let base = self.now.base[self.s] + value(across) + value(down) - cost;
        let slack = self.slack
            + if nv > 0 && self.below > 0 { lex.room[nv * lex.cols + self.below] as f64 } else { 0.0 }
            + if nh > 0 && self.right > 0 { lex.room[nh * lex.cols + self.right] as f64 } else { 0.0 };
        let hash = self.rehash(nv as u32, nh as u32, f0, f1, f2);
        let rank = base + slack * 0.75 + self.rng.float() * 0.6;
        self.order.push(Rank { rank, id: self.pool.len() as u32 });
        self.pool.push(Child {
            base,
            slack,
            parent: self.s as u32,
            v: nv as u32,
            h: nh as u32,
            hash,
            across,
            down,
            ch,
            f0,
            f1,
            f2,
        });
    }

    fn has(&self, word: i32) -> bool {
        let mut k = self.now.last[self.s] as usize;
        while k > 0 {
            if self.chain[k] == word {
                return true;
            }
            k = self.link[k] as usize;
        }
        false
    }

    /// Olha uma casa à frente: ela ainda aceita dica ou letra?
    #[inline]
    fn goes_on(&self, nv: usize, nh: usize) -> bool {
        let next = self.at + self.c + 1;
        let v = self.now.v[next] as usize;
        if (self.r > 0 || nh == 0) && self.lex.mask[v.max(ROOT)] & self.lex.mask[nh.max(ROOT)] != 0 {
            return true;
        }
        self.closing(v, self.now.f[next]) != STUCK && self.can_end(nv, nh)
    }

    /// A horizontal pode parar nesta casa? Letra sozinha só se tiver, ou ainda puder ter, a sua palavra na vertical.
    fn can_end(&self, nv: usize, nh: usize) -> bool {
        if self.lex.depth[nh] >= 2 {
            return self.lex.end[nh] >= 0;
        }
        nh == 0 || (self.c > 0 && (self.lex.depth[nv] >= 2 || self.below > 0))
    }

    /// A assinatura da fronteira, refeita só no que esta casa mudou.
    #[inline]
    fn rehash(&self, nv: u32, nh: u32, f0: u8, f1: u8, f2: u8) -> u32 {
        let (now, c, at) = (&self.now, self.c, self.at);
        let mut hash = now.hash[self.s] ^ mix(c, self.v as u32, self.f) ^ mix(c, nv, f0);
        hash ^= mix(97, now.h[self.s], 0) ^ mix(97, nh, 0);
        if c > 0 {
            let v = now.v[at + c - 1];
            hash ^= mix(c - 1, v, self.p1) ^ mix(c - 1, v, f1);
        }
        if c > 1 {
            let v = now.v[at + c - 2];
            hash ^= mix(c - 2, v, self.p2) ^ mix(c - 2, v, f2);
        }
        hash
    }

    /// As melhores seguem, sem fronteiras repetidas e sem uma só família tomar o feixe.
    fn keep(&mut self) {
        let mut seen: HashSet<u32> = HashSet::with_capacity(self.size);
        let mut kids = vec![0u8; self.now.n];
        let (mut from, mut put) = (vec![0u32; self.size], vec![0u8; self.size]);
        let mut n = 0;
        // A lista sai de `self` enquanto é consumida, para `copy` poder mexer no resto.
        let mut order = std::mem::take(&mut self.order);
        for id in ranked(&mut order) {
            if n == self.size {
                break;
            }
            let x = self.pool[id as usize];
            if kids[x.parent as usize] >= KIDS || !seen.insert(x.hash) {
                continue;
            }
            kids[x.parent as usize] += 1;
            self.copy(&x, n);
            from[n] = x.parent;
            put[n] = x.ch;
            n += 1;
        }
        self.order = order;
        self.next.n = n;
        self.parents.push(from);
        self.letters.push(put);
        std::mem::swap(&mut self.now, &mut self.next);
    }

    /// Passa a candidata para a posição `n` do próximo feixe.
    fn copy(&mut self, x: &Child, n: usize) {
        let (w, c) = (self.w, self.c);
        let (src, dst) = (x.parent as usize * w, n * w);
        let last = self.note(self.now.last[x.parent as usize], x.across);
        let last = self.note(last, x.down);
        let (now, next) = (&self.now, &mut self.next);
        next.v[dst..dst + w].copy_from_slice(&now.v[src..src + w]);
        next.f[dst..dst + w].copy_from_slice(&now.f[src..src + w]);
        next.v[dst + c] = x.v;
        next.f[dst + c] = x.f0;
        if c > 0 {
            next.f[dst + c - 1] = x.f1;
        }
        if c > 1 {
            next.f[dst + c - 2] = x.f2;
        }
        next.h[n] = x.h;
        next.base[n] = x.base;
        next.slack[n] = x.slack;
        next.hash[n] = x.hash;
        next.last[n] = last;
    }

    /// Acrescenta a palavra à lista que termina em `last` e devolve o novo fim.
    fn note(&mut self, last: u32, word: i32) -> u32 {
        if word < 0 {
            return last;
        }
        self.link.push(last);
        self.chain.push(word);
        self.chain.len() as u32 - 1
    }

    /// As casas da grade `s`, refeitas de trás para a frente pelos pais.
    fn text(&self, s: usize) -> Vec<u8> {
        let mut text = vec![b'#'; self.w * self.h];
        let mut k = s;
        for cell in (0..text.len()).rev() {
            let ch = self.letters[cell][k];
            if ch != HASH {
                text[cell] = b'A' + ch;
            }
            k = self.parents[cell][k] as usize;
        }
        text
    }

    /// Lê as palavras de uma grade pronta, na ordem da leitura.
    fn read(&self, text: &[u8]) -> Vec<Placement> {
        let by: HashMap<&[u8], usize> =
            self.lex.words.iter().map(|x| (self.list[x.id as usize].grid, x.id as usize)).collect();
        let mut out = Vec::new();
        for down in [false, true] {
            let (lines, len) = if down { (self.w, self.h) } else { (self.h, self.w) };
            for a in 0..lines {
                let line: Vec<u8> =
                    (0..len).map(|b| text[if down { b * self.w + a } else { a * self.w + b }]).collect();
                let mut b = 0;
                for part in line.split(|&ch| ch == b'#') {
                    if part.len() >= 2 {
                        let (row, col) = if down { (b, a) } else { (a, b) };
                        out.push(Placement { word: by[part], down, row, col, len: part.len() });
                    }
                    b += part.len() + 1;
                }
            }
        }
        out.sort_by_key(|p| (p.row, p.col, p.down));
        out
    }
}

/// Dá para ir de qualquer palavra a qualquer outra pelos cruzamentos?
fn connected(words: &[Placement], w: usize, h: usize) -> bool {
    let cells = |p: &Placement| {
        let (at, step, len) = (p.row * w + p.col, if p.down { w } else { 1 }, p.len);
        (0..len).map(move |k| at + k * step)
    };
    let mut owners = vec![Vec::new(); w * h];
    for (id, p) in words.iter().enumerate() {
        for i in cells(p) {
            owners[i].push(id);
        }
    }
    let mut seen = vec![false; words.len()];
    seen[0] = true;
    let mut queue = vec![0];
    let mut n = 0;
    while let Some(id) = queue.pop() {
        n += 1;
        for i in cells(&words[id]) {
            for &o in &owners[i] {
                if !seen[o] {
                    seen[o] = true;
                    queue.push(o);
                }
            }
        }
    }
    n == words.len()
}

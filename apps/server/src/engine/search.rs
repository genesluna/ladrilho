use super::corner::Opening;
use super::lexicon::{Lexicon, ROOT};
use super::seen::Seen;
use super::top::{ranked, top};
use super::{Grid, Placement, Rng};

/// A sequência vertical desta coluna precisa passar de uma letra.
const MUST: u8 = 1;
/// A casa de dica logo acima ainda não serve a ninguém.
const NEED: u8 = 2;
const HASH: u8 = 26;
/// Na assinatura, o lugar da sequência horizontal, depois do das colunas.
const ACROSS: usize = 255;
pub(super) const CLUE_COST: f64 = 2.4;
/// Quanto custa uma letra que só faz parte de uma palavra: quem erra ou trava nela não tem o cruzamento para ajudar. Mais que
/// isto, e as respostas de duas letras voltam a crescer.
pub(super) const LONE_COST: f64 = 8.0;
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
    hash: Vec<u64>,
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

/// Um pedaço da assinatura (splitmix64). São 64 bits porque, com 32, duas grades diferentes às vezes passavam por iguais.
#[inline]
fn mix(col: usize, v: u32, f: u8) -> u64 {
    let part = u64::from(v) << 16 | u64::from(f) << 8 | col as u64;
    let mut x = part.wrapping_add(0x9e37_79b9_7f4a_7c15);
    x = (x ^ (x >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    x ^ (x >> 31)
}

#[derive(Clone, Copy)]
struct Child {
    base: f64,
    slack: f64,
    parent: u32,
    v: u32,
    h: u32,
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
/// dica e letra (cada letra desce) e a primeira coluna também (cada letra segue para a direita). Conforme a `Opening`,
/// a borda começa por uma palavra já escolhida, e a alternância vem depois dela.
pub struct Search<'a> {
    lex: &'a Lexicon,
    w: usize,
    h: usize,
    size: usize,
    opening: Opening<'a>,
    rng: &'a mut Rng,
    now: Beam,
    next: Beam,
    pool: Vec<Child>,
    /// As mesmas de `pool`, com a nota.
    order: Vec<u64>,
    seen: Seen,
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
    /// A letra de uma palavra do canto que cai nesta casa.
    given: Option<usize>,
    /// Esta casa encosta em uma palavra do canto, e por isso é dica.
    wall: bool,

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
    pub fn new(lex: &'a Lexicon, w: usize, h: usize, size: usize, opening: Opening<'a>, rng: &'a mut Rng) -> Self {
        let mut now = Beam::new(size, w);
        now.n = 1;
        let next = Beam::new(size, w);
        Search {
            lex,
            w,
            h,
            size,
            opening,
            rng,
            now,
            next,
            pool: vec![],
            order: vec![],
            seen: Seen::new(size),
            parents: vec![],
            letters: vec![],
            chain: vec![NONE],
            link: vec![0],
            r: 0,
            c: 0,
            below: 0,
            right: 0,
            given: None,
            wall: false,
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

    pub fn run(mut self) -> Option<Grid> {
        for cell in 0..self.w * self.h {
            self.r = cell / self.w;
            self.c = cell % self.w;
            self.below = self.h - 1 - self.r;
            self.right = self.w - 1 - self.c;
            self.given = self.opening.letter(self.r, self.c);
            self.wall = self.opening.wall(self.r, self.c);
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
        (0..self.now.n).map(|s| self.read(&self.text(s))).find(|grid| connected(&grid.words, self.w, self.h))
    }

    /// Tudo o que cabe na casa da vez, para uma das grades do feixe.
    fn expand(&mut self, s: usize) {
        let (c, now, lex) = (self.c, &self.now, self.lex);
        let at = s * self.w;
        self.s = s;
        self.at = at;
        self.v = now.v[at + c] as usize;
        self.f = now.f[at + c];
        self.hn = if c > 0 { now.h[s] as usize } else { 0 };
        self.p1 = if c > 0 { now.f[at + c - 1] } else { 0 };
        self.p2 = if c > 1 { now.f[at + c - 2] } else { 0 };
        self.slack = now.slack[s]
            - if self.v > 0 { lex.room(self.v, self.below + 1) } else { 0.0 }
            - if self.hn > 0 { lex.room(self.hn, self.right + 1) } else { 0.0 };
        if let Some(ch) = self.given {
            self.open(ch);
            return;
        }
        self.clue();
        if self.only_clue() {
            return;
        }
        let mut options = self.lex.nodes[self.v.max(ROOT)].mask & self.lex.nodes[self.hn.max(ROOT)].mask;
        while options != 0 {
            let ch = options.trailing_zeros();
            options &= options - 1;
            self.letter(ch as usize);
        }
    }

    /// Uma letra de palavra do canto. Na outra direção vem a dica, menos na última letra: ali nasce a palavra que cruza com ela.
    fn open(&mut self, ch: usize) {
        // A casa do canto pode ser de uma ou de outra: se a seguinte, na linha, também tem letra, é da deitada.
        let across = self.r == 0 && self.opening.letter(0, self.c.max(1)).is_some();
        let node = self.lex.child(if across { self.hn } else { self.v }.max(ROOT), ch);
        let crossing = if self.opening.is_last(self.r, self.c) { self.lex.child(ROOT, ch) } else { 0 };
        let (nv, nh) = if across { (crossing, node) } else { (node, crossing) };
        let f0 = if across && crossing > 0 { MUST } else { 0 };
        self.add(ch as u8, nv, nh, f0, self.p1, self.p2, NONE, NONE, 0.0);
    }

    /// Casas em que a letra não cabe: o canto, o contorno das palavras dele, o que quebraria a alternância das bordas e a última
    /// linha sob uma dica sem uso.
    fn only_clue(&self) -> bool {
        let one = |node: usize| self.lex.nodes[node].depth == 1;
        let cut = |down, node| one(node) && self.opening.cuts(self.r, self.c, down);
        if self.wall || cut(true, self.v) || cut(false, self.hn) {
            return true;
        }
        if self.r == 0 {
            return self.c == 0 || self.hn > 0;
        }
        if self.c == 0 { self.v > 0 } else { self.f & NEED != 0 && self.below == 0 }
    }

    /// Casas em que a dica não cabe. Na borda, ao lado de outra dica, ela quebra a alternância; na última coluna, só serve à
    /// palavra que desce, e ela pede duas casas.
    fn only_letter(&self) -> bool {
        let edge = (self.c == 0 && self.r > 0 && self.v == 0) || (self.r == 0 && self.c > 0 && self.hn == 0);
        (edge && !self.wall) || (self.right == 0 && self.below < 2)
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
        let cost = CLUE_COST + if self.lex.nodes[self.v].depth == 1 { LONE_COST } else { 0.0 };
        if self.lex.nodes[hn].depth >= 2 {
            let across = self.lex.nodes[hn].end;
            if across >= 0 {
                self.push(HASH, 0, 0, owed, p1, p2, across, down, cost);
            }
            return;
        }
        if let Some((f1, f2)) = self.cut_left() {
            let cost = cost + if hn > 0 { LONE_COST } else { 0.0 };
            self.push(HASH, 0, 0, owed, f1, f2, NONE, down, cost);
        }
    }

    /// A palavra vertical que uma dica fecharia sobre o nó `v`, com as marcas `f`; ou NONE, ou STUCK.
    #[inline]
    fn closing(&self, v: usize, f: u8) -> i32 {
        let d = self.lex.nodes[v].depth;
        if d >= 2 {
            return if self.lex.nodes[v].end < 0 { STUCK } else { self.lex.nodes[v].end };
        }
        if f & (if d == 1 { MUST } else { NEED }) != 0 { STUCK } else { NONE }
    }

    /// As marcas das duas casas à esquerda quando a dica entra sem fechar palavra, ou nada se ela não pode entrar.
    fn cut_left(&self) -> Option<(u8, u8)> {
        let c = self.c;
        if self.hn > 0 {
            return self.single(c - 1, self.p1, self.p2, self.now.v[self.at + c - 1] as usize);
        }
        if c == 0 || self.opening.settled_left(self.r, c) {
            return Some((self.p1, self.p2));
        }
        self.can_serve_below(c).then_some((self.p1 | NEED, self.p2))
    }

    /// Há altura para a palavra que desceria da dica à esquerda da coluna `c`? Na primeira coluna, ela dobra a esquina. Ao lado da
    /// palavra em pé do canto, a casa de baixo também é dica.
    fn can_serve_below(&self, c: usize) -> bool {
        if c == 2 && self.opening.wall(self.r + 1, 1) {
            return false;
        }
        self.below >= if c > 1 { 2 } else { 1 }
    }

    /// Fecha a horizontal cuja única letra está na coluna `e`; devolve as marcas novas de e e e-1.
    fn single(&self, e: usize, mut fe: u8, mut prev: u8, v: usize) -> Option<(u8, u8)> {
        if e == 0 {
            return None;
        }
        if self.lex.nodes[v].depth < 2 {
            if self.below == 0 || self.lex.nodes[v].least as usize > self.below {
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
        let lex = self.lex;
        let nv = lex.child(self.v.max(ROOT), ch);
        let nh = lex.child(self.hn.max(ROOT), ch);
        let long = lex.nodes[nv].depth >= 2;
        let f0 = if !long && self.f & NEED != 0 && self.c > 0 { MUST } else { 0 };
        if (long || f0 != 0) && lex.nodes[nv].least as usize > self.below {
            return;
        }
        if (lex.nodes[nh].depth >= 2 || self.c == 0) && lex.nodes[nh].least as usize > self.right {
            return;
        }
        let down = if self.below == 0 && long { lex.nodes[nv].end } else { NONE };
        let cost = if self.below == 0 && !long { LONE_COST } else { 0.0 };
        let (p1, p2, ch) = (self.p1, self.p2, ch as u8);
        if self.right > 0 {
            self.push(ch, nv, nh, f0, p1, p2, NONE, down, cost);
        } else if lex.nodes[nh].depth >= 2 {
            let across = lex.nodes[nh].end;
            self.push(ch, nv, 0, f0, p1, p2, across, down, cost);
        } else if let Some((f0, f1)) = self.single(self.c, f0, p1, nv) {
            self.push(ch, nv, 0, f0, f1, p2, NONE, down, cost + LONE_COST);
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
        self.add(ch, nv, nh, f0, f1, f2, across, down, cost);
    }

    /// Guarda a grade sem conferir nada.
    #[allow(clippy::too_many_arguments)]
    #[inline]
    fn add(&mut self, ch: u8, nv: usize, nh: usize, f0: u8, f1: u8, f2: u8, across: i32, down: i32, cost: f64) {
        let lex = self.lex;
        let value = |w: i32| if w >= 0 { lex.words[w as usize].value } else { 0.0 };
        let base = self.now.base[self.s] + value(across) + value(down) - cost;
        let slack = self.slack
            + if nv > 0 && self.below > 0 { lex.room(nv, self.below) } else { 0.0 }
            + if nh > 0 && self.right > 0 { lex.room(nh, self.right) } else { 0.0 };
        let rank = base + slack * 0.75 + self.rng.float() * 0.6;
        self.order.push(ranked(rank, self.pool.len()));
        self.pool.push(Child {
            base,
            slack,
            parent: self.s as u32,
            v: nv as u32,
            h: nh as u32,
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
        if (self.r > 0 || nh == 0) && self.lex.nodes[v.max(ROOT)].mask & self.lex.nodes[nh.max(ROOT)].mask != 0 {
            return true;
        }
        self.closing(v, self.now.f[next]) != STUCK && self.can_end(nv, nh)
    }

    /// A horizontal pode parar nesta casa? Letra sozinha só se tiver, ou ainda puder ter, a sua palavra na vertical.
    fn can_end(&self, nv: usize, nh: usize) -> bool {
        if self.lex.nodes[nh].depth >= 2 {
            return self.lex.nodes[nh].end >= 0;
        }
        nh == 0 || (self.c > 0 && (self.lex.nodes[nv].depth >= 2 || self.below > 0))
    }

    /// A assinatura da fronteira de uma candidata, refeita só no que esta casa mudou.
    fn sign(&self, x: &Child) -> u64 {
        let (now, c, s) = (&self.now, self.c, x.parent as usize);
        let at = s * self.w;
        let moved = |col: usize, v: u32, f: u8| mix(col, now.v[at + col], now.f[at + col]) ^ mix(col, v, f);
        let mut hash = now.hash[s] ^ mix(ACROSS, now.h[s], 0) ^ mix(ACROSS, x.h, 0) ^ moved(c, x.v, x.f0);
        if c > 0 {
            hash ^= moved(c - 1, now.v[at + c - 1], x.f1);
        }
        if c > 1 {
            hash ^= moved(c - 2, now.v[at + c - 2], x.f2);
        }
        hash
    }

    /// As melhores seguem, sem fronteiras repetidas e sem uma só família tomar o feixe.
    fn keep(&mut self) {
        self.seen.clear();
        let mut kids = vec![0u8; self.now.n];
        let (mut from, mut put) = (vec![0u32; self.size], vec![0u8; self.size]);
        let mut n = 0;
        // A lista sai de `self` enquanto é consumida, para `copy` poder mexer no resto.
        let mut order = std::mem::take(&mut self.order);
        for id in top(&mut order, self.size * 2) {
            let x = self.pool[id];
            if kids[x.parent as usize] >= KIDS {
                continue;
            }
            // A assinatura custa caro, e a maioria das candidatas nem chega até aqui.
            let hash = self.sign(&x);
            if !self.seen.insert(hash) {
                continue;
            }
            self.next.hash[n] = hash;
            kids[x.parent as usize] += 1;
            self.copy(&x, n);
            from[n] = x.parent;
            put[n] = x.ch;
            n += 1;
            if n == self.size {
                break;
            }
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

    /// Lê as palavras de uma grade pronta, na ordem da leitura. A nota é a da busca sem o sorteio, que muda a cada tentativa.
    fn read(&self, text: &[u8]) -> Grid {
        let lex = self.lex;
        let word = |part: &[u8]| {
            let node = part.iter().fold(ROOT, |n, ch| lex.child(n, usize::from(ch - b'A')));
            &lex.words[lex.nodes[node].end as usize]
        };
        let clues = text.iter().filter(|&&ch| ch == b'#').count();
        let mut score = -CLUE_COST * clues as f64;
        // Quantas palavras passam por cada letra: uma ou duas.
        let letters = text.len() - clues;
        let mut passes = 0;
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
                        let word = word(part);
                        score += word.fixed;
                        passes += part.len();
                        out.push(Placement { word: word.id as usize, down, row, col, len: part.len() });
                    }
                    b += part.len() + 1;
                }
            }
        }
        score -= LONE_COST * (2 * letters - passes) as f64;
        out.sort_by_key(|p| (p.row, p.col, p.down));
        Grid { words: out, score }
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

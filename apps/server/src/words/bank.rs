use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::contract::{CRAFT_THEMES, Dir, GridView, MIX, PageKind, ThemeId, WordView};
use crate::engine::{Candidate, Rng, generate};
use crate::room::{Round, Word};

/// O que cada nível de partida prefere, por nível de palavra. No leve, as difíceis nem entram; no difícil, as leves ainda
/// servem de liga, porque sem elas a grade não fecha.
const FIT: [[Option<f64>; 3]; 3] =
    [[Some(5.0), Some(0.0), None], [Some(0.0), Some(3.0), Some(1.0)], [Some(0.0), Some(4.0), Some(8.0)]];
/// Quanto uma palavra perde de preferência ao sair, e em quantos dias recupera tudo.
const TIRED: f64 = 40.0;
const REST_DAYS: f64 = 60.0;
/// Quantas palavras precisam ir à mesa depois dela para o cansaço cair à metade: umas quinze rodadas.
const HALF: f64 = 1500.0;
/// Na escolha da dica, quanto vale ela ser de um dos temas pedidos.
const ON_THEME: f64 = 6.0;
/// Quanto perde a dica que a mesa já viu, mesmo depois do descanso.
const SEEN: f64 = 3.0;
const DAY: f64 = 86_400.0;

/// Uma dica ativa, como está no Postgres.
pub struct Clue {
    pub answer: String,
    pub grid: String,
    pub clue: String,
    pub theme: String,
    pub level: u8,
    /// Quando saiu, no tempo em que o descanso era do servidor inteiro, em segundos. Ninguém mais grava.
    pub word_at: Option<f64>,
    pub clue_at: Option<f64>,
}

/// Uma dica que alguém da mesa já viu, e há quantos dias.
pub struct Seen {
    pub grid: String,
    pub clue: String,
    pub age: f64,
}

pub struct Ask {
    pub themes: Vec<ThemeId>,
    pub pages: Vec<PageKind>,
    pub level: u8,
    pub seen: Vec<Seen>,
}

/// Todas as dicas, na memória: elas quase nunca mudam, e lê-las do Postgres a cada partida era a parte mais lenta do sorteio.
pub struct Bank {
    pub clues: Vec<Clue>,
    /// Para cada palavra, as dicas dela.
    words: Vec<Vec<usize>>,
    /// A palavra de cada dica.
    word_of: Vec<usize>,
    by_grid: HashMap<String, usize>,
}

/// Uma palavra sorteada, já com a dica escolhida.
pub struct Pick {
    word: usize,
    /// Posição em `Bank::clues`.
    pub clue: usize,
    pub(super) fit: f64,
    /// É das preferidas do pedido, e não só das que fecham a grade.
    pub main: bool,
}

fn fatigue(age: Option<f64>) -> f64 {
    age.map_or(0.0, |age| TIRED * (1.0 - age / REST_DAYS).max(0.0))
}

/// Entre as dicas da mesma palavra, a descansada ganha de qualquer cansada. No mesmo nível e tema, a inédita ganha da já
/// vista, e a mais antiga da mais recente.
fn stale(age: Option<f64>) -> f64 {
    match age {
        None => 0.0,
        Some(age) if age < REST_DAYS => 100.0 - age,
        Some(age) => SEEN + REST_DAYS / (age + REST_DAYS),
    }
}

/// A idade mais recente das duas.
fn latest(a: Option<f64>, b: Option<f64>) -> Option<f64> {
    a.into_iter().chain(b).min_by(f64::total_cmp)
}

impl Clue {
    /// O arquivo é conferido na leitura, mas no Postgres qualquer um escreve, e a tabela aceita quase tudo.
    fn is_sound(&self) -> bool {
        (1..=3).contains(&self.level) && !self.grid.is_empty() && self.grid.bytes().all(|b| b.is_ascii_uppercase())
    }
}

impl Bank {
    /// Uma linha estragada fica de fora: no sorteio, ela derrubaria a rodada de todas as mesas.
    pub fn new(mut clues: Vec<Clue>) -> Self {
        let total = clues.len();
        clues.retain(Clue::is_sound);
        if clues.len() < total {
            eprintln!("{} linhas de `words` com nível ou grade inválida ficaram de fora", total - clues.len());
        }
        let mut by_grid = HashMap::new();
        let mut words: Vec<Vec<usize>> = Vec::new();
        let mut word_of = Vec::with_capacity(clues.len());
        for (at, clue) in clues.iter().enumerate() {
            let word = *by_grid.entry(clue.grid.clone()).or_insert(words.len());
            if word == words.len() {
                words.push(vec![]);
            }
            words[word].push(at);
            word_of.push(word);
        }
        Bank { clues, words, word_of, by_grid }
    }

    pub fn len(&self) -> usize {
        self.clues.len()
    }

    pub fn is_empty(&self) -> bool {
        self.clues.is_empty()
    }

    /// Candidatas para uma partida, uma dica por palavra, as do tema primeiro: elas têm preferência na grade, e as demais
    /// fecham os cruzamentos. A Mistura leva um terço de palavras do ofício.
    ///
    /// O que alguém da mesa viu há pouco perde a preferência e a recupera aos poucos, a mais antiga antes da mais recente.
    /// Nada é retirado: toda grade depende das curtas, e sem elas nenhuma fecha.
    pub fn draw(&self, ask: &Ask, rng: &mut Rng) -> Vec<Pick> {
        let mix = ask.themes.contains(&MIX);
        let asked = |c: &Clue| !mix && ask.themes.contains(&c.theme.as_str());
        let fit = |c: &Clue| FIT[usize::from(ask.level) - 1][usize::from(c.level) - 1];
        let (word_age, clue_age) = self.ages(&ask.seen);

        // Embaralhar decide os empates, entre as dicas e entre as palavras.
        let mut order: Vec<usize> = (0..self.clues.len()).collect();
        for i in (1..order.len()).rev() {
            order.swap(i, rng.dice(i + 1));
        }
        let mut best: Vec<Option<(usize, f64)>> = vec![None; self.words.len()];
        let mut first = Vec::with_capacity(self.words.len());
        for at in order {
            let clue = &self.clues[at];
            let Some(fit) = fit(clue) else { continue };
            let score = fit + if asked(clue) { ON_THEME } else { 0.0 } - stale(clue_age[at]);
            let word = self.word_of[at];
            match best[word] {
                None => first.push(word),
                Some((_, high)) if score <= high => continue,
                Some(_) => {}
            }
            best[word] = Some((at, score));
        }

        let chosen = || first.iter().filter_map(|&word| best[word].map(|(at, _)| (word, at)));
        // O dia não distingue quem saiu há uma rodada de quem saiu há dez; a fila de saída, sim.
        let mut queue: Vec<(f64, usize)> = chosen().filter_map(|(word, at)| Some((word_age[at]?, word))).collect();
        queue.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut since = vec![0.0; self.words.len()];
        for (k, (_, word)) in queue.into_iter().enumerate() {
            since[word] = k as f64;
        }
        let mut picks: Vec<Pick> = chosen()
            .map(|(word, at)| {
                let tired = fatigue(word_age[at]) * HALF / (HALF + since[word]);
                let clue = &self.clues[at];
                Pick { word, clue: at, fit: fit(clue).unwrap_or_default() - tired, main: asked(clue) }
            })
            .collect();
        picks.sort_by(|a, b| b.fit.total_cmp(&a.fit));
        if mix {
            self.mix(&mut picks);
        }
        picks.sort_by_key(|p| !p.main);
        picks
    }

    /// Na Mistura, as do ofício e o dobro disso das outras, as preferidas primeiro.
    fn mix(&self, picks: &mut [Pick]) {
        let theme = |p: &Pick| self.clues[p.clue].theme.as_str();
        let craft = |p: &Pick| CRAFT_THEMES.contains(&theme(p));
        let mut left = 2 * picks.iter().filter(|p| craft(p)).count();
        for p in picks {
            p.main = craft(p) || (left > 0 && theme(p) != "curtas");
            if p.main && !craft(p) {
                left -= 1;
            }
        }
    }

    /// Há quantos dias a mesa viu a palavra e a dica, para cada dica do banco.
    fn ages(&self, seen: &[Seen]) -> (Vec<Option<f64>>, Vec<Option<f64>>) {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64();
        let legacy = |at: Option<f64>| at.map(|at| (now - at) / DAY).filter(|age| *age < REST_DAYS);
        let mut word_age: Vec<Option<f64>> = self.clues.iter().map(|c| legacy(c.word_at)).collect();
        let mut clue_age: Vec<Option<f64>> = self.clues.iter().map(|c| legacy(c.clue_at)).collect();
        for s in seen {
            for &at in self.by_grid.get(&s.grid).map_or(&[][..], |&word| &self.words[word]) {
                word_age[at] = latest(word_age[at], Some(s.age));
                if self.clues[at].clue == s.clue {
                    clue_age[at] = latest(clue_age[at], Some(s.age));
                }
            }
        }
        (word_age, clue_age)
    }

    /// Monta as grades de todas as páginas, sem repetir palavra entre elas. Nada, se alguma não fechou. Cada grade é a melhor
    /// das que `another` pedir.
    pub fn round(&self, ask: &Ask, rng: &mut Rng, another: &dyn Fn(usize) -> bool) -> Option<Round> {
        let mut picks = self.draw(ask, rng);
        let mut round = Round { pages: ask.pages.clone(), themes: ask.themes.clone(), grids: vec![], words: vec![] };
        let mut at = 0;
        for (page, kind) in ask.pages.iter().enumerate() {
            for _ in 0..kind.grids() {
                let (w, h) = kind.size();
                let candidate =
                    |p: &Pick| Candidate { grid: self.clues[p.clue].grid.as_bytes(), fit: p.fit, main: p.main };
                let list: Vec<Candidate> = picks.iter().map(candidate).collect();
                let placed = generate(&list, w, h, rng, another)?.words;
                let on = round.grids.len();
                round.grids.push(GridView { w, h, page, at });
                at += w * h;
                let mut used = Vec::with_capacity(placed.len());
                for p in placed {
                    used.push(picks[p.word].word);
                    let clue = &self.clues[picks[p.word].clue];
                    let view = WordView {
                        id: round.words.len(),
                        dir: if p.down { Dir::D } else { Dir::A },
                        row: p.row,
                        col: p.col,
                        len: p.len,
                        on,
                        clue: clue.clue.clone(),
                        answer: None,
                        color: None,
                        opened: None,
                    };
                    round.words.push(Word {
                        view,
                        grid: clue.grid.clone(),
                        full: clue.answer.clone(),
                        topic: clue.theme.clone(),
                    });
                }
                picks.retain(|p| !used.contains(&p.word));
            }
        }
        Some(round)
    }
}

#[cfg(test)]
mod tests;

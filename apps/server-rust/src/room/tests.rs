use std::sync::LazyLock;

use serde_json::{Value, json};

use super::*;
use crate::words::{Ask, Bank, Clue, files};

mod game;
mod options;

/// As palavras de verdade, lidas uma vez para todos os testes.
static BANK: LazyLock<Bank> = LazyLock::new(|| {
    let clue = |theme: &str, e: files::Entry| Clue {
        answer: e.answer,
        grid: e.grid,
        clue: e.clue,
        theme: theme.into(),
        level: e.level,
        word_at: None,
        clue_at: None,
    };
    let files = files::read_words().unwrap().into_iter();
    Bank::new(files.flat_map(|(theme, list)| list.into_iter().map(move |e| clue(&theme, e))).collect())
});

/// Uma mesa com relógio e sorteio na mão do teste, e tudo o que ela pediu para fora.
struct Table {
    room: Room,
    now: u64,
    rng: Rng,
    /// O que cada pessoa recebeu, no JSON que vai para a rede.
    log: Vec<(PlayerId, Value)>,
    asked: Vec<Ask>,
    finished: Vec<MatchRecord>,
    opened: Vec<Used>,
    rated: Vec<(PlayerId, Used, Vec<ThemeId>, String)>,
}

/// A resposta de uma palavra da rodada, inclusive das páginas fechadas.
#[derive(Clone)]
struct Answer {
    id: usize,
    page: usize,
    clue: String,
    grid: String,
    cells: Vec<usize>,
}

impl Table {
    fn empty() -> Self {
        Table {
            // Um código que nunca é resposta: MESA está no banco e passaria por solução vazada.
            room: Room::new("XKQZ".into(), 1),
            now: 0,
            rng: Rng::new(1),
            log: vec![],
            asked: vec![],
            finished: vec![],
            opened: vec![],
            rated: vec![],
        }
    }

    fn add(&mut self, id: &str, name: &str, color: Option<usize>, avatar: Option<usize>) {
        self.room.add(self.now, id, Some(name), color, avatar);
        self.absorb();
    }

    fn set_online(&mut self, id: &str, online: bool) {
        self.room.set_online(self.now, id, online);
        self.absorb();
    }

    /// A mensagem passa pela mesma leitura das que vêm da rede.
    #[track_caller]
    fn handle(&mut self, who: &str, msg: Value) {
        self.room.handle(self.now, who, serde_json::from_value(msg).unwrap());
        self.absorb();
    }

    fn absorb(&mut self) {
        for effect in self.room.take_effects() {
            match effect {
                Effect::Send { to, msg } => {
                    let msg = serde_json::to_value(msg).unwrap();
                    self.log.extend(to.into_iter().map(|id| (id, msg.clone())));
                }
                Effect::Deal { themes, pages, level } => self.asked.push(Ask { themes, pages, level, seen: vec![] }),
                Effect::Shown(_) => {}
                Effect::Finished(record) => self.finished.push(record),
                Effect::Opened(word) => self.opened.push(word),
                Effect::Rated { player, word, themes, rating } => self.rated.push((player, word, themes, rating)),
            }
        }
    }

    fn start(&mut self) {
        self.room.start();
        self.absorb();
        self.deal();
    }

    /// Entrega a rodada que a mesa pediu.
    #[track_caller]
    fn deal(&mut self) {
        assert!(self.room.dealing);
        let round = BANK.round(self.asked.last().unwrap(), &mut self.rng).unwrap();
        self.room.dealt(self.now, Some(round));
        self.absorb();
    }

    /// Passa o tempo, acordando a mesa em cada hora marcada.
    fn advance(&mut self, ms: u64) {
        let until = self.now + ms;
        while let Some(at) = self.room.deadline().filter(|at| *at <= until) {
            self.now = at;
            self.room.tick(at);
            self.absorb();
        }
        self.now = until;
    }

    #[track_caller]
    fn write(&mut self, who: &str, cells: &[usize], word: &str) {
        for (cell, ch) in cells.iter().zip(word.chars()) {
            self.handle(who, json!({ "t": "set", "cell": cell, "ch": ch }));
        }
    }

    /// Preenche uma página inteira e espera a conferência automática.
    fn finish_page(&mut self, page: usize) {
        for w in self.solution().iter().filter(|w| w.page == page) {
            self.write("ana", &w.cells, &w.grid);
        }
        self.advance(6000);
    }

    /// Os dois pedem: com duas pessoas, a maioria é unanimidade.
    fn both(&mut self, msg: &Value) {
        for who in ["ana", "bia"] {
            self.handle(who, msg.clone());
        }
    }

    fn check(&mut self) {
        self.both(&json!({ "t": "check" }));
    }

    fn open(&mut self, word: usize) {
        self.both(&json!({ "t": "open", "word": word }));
    }

    fn got(&self, to: &str, t: &str) -> Vec<&Value> {
        self.log.iter().filter(|(id, msg)| id == to && msg["t"] == t).map(|(_, msg)| msg).collect()
    }

    #[track_caller]
    fn last(&self, to: &str, t: &str) -> &Value {
        self.got(to, t).last().unwrap()
    }

    fn player(&self, id: &str) -> Value {
        serde_json::to_value(self.room.player(id).unwrap()).unwrap()
    }

    fn view(&self) -> Value {
        serde_json::to_value(self.room.view()).unwrap()
    }

    fn game(&self) -> GameView {
        self.room.view().game.unwrap()
    }

    fn cell(&self, i: usize) -> CellView {
        self.game().cells.into_iter().find(|c| c.i == i).unwrap()
    }

    /// Tudo o que já saiu para a rede, e o que sairia para quem entrasse agora.
    fn sent(&self) -> String {
        serde_json::to_string(&self.log).unwrap() + &self.view().to_string()
    }

    fn solution(&self) -> Vec<Answer> {
        let g = self.room.game.as_ref().unwrap();
        let answer = |w: &Word| Answer {
            id: w.view.id,
            page: g.round.grids[w.view.on].page,
            clue: w.view.clue.clone(),
            grid: w.grid.clone(),
            cells: g.cells_of(w.view.id),
        };
        g.round.words.iter().map(answer).collect()
    }

    fn longest(&self) -> Answer {
        self.solution().into_iter().reduce(|a, b| if b.grid.len() > a.grid.len() { b } else { a }).unwrap()
    }
}

/// Uma letra que não é esta.
fn other_than(ch: &str) -> &'static str {
    if ch == "X" { "Y" } else { "X" }
}

/// A palavra com a última letra trocada.
fn misspelled(word: &str) -> String {
    let (start, last) = word.split_at(word.len() - 1);
    start.to_owned() + other_than(last)
}

/// Tem tudo o que se espera? Campo a mais não atrapalha; item a mais numa lista, sim.
fn like(got: &Value, want: &Value) -> bool {
    match (got, want) {
        (Value::Object(got), Value::Object(want)) => {
            want.iter().all(|(key, want)| got.get(key).is_some_and(|got| like(got, want)))
        }
        (Value::Array(got), Value::Array(want)) => {
            got.len() == want.len() && got.iter().zip(want).all(|(got, want)| like(got, want))
        }
        _ => got == want,
    }
}

#[track_caller]
fn assert_like(got: &Value, want: &Value) {
    assert!(like(got, want), "esperava {want:#} em {got:#}");
}

/// CASA e COR, cruzadas no C: a menor rodada em que dá para testar as regras. Outra palavra abre a segunda página.
fn round(pages: usize) -> Round {
    let word = |id, on, dir, len, clue: &str, full: &str| Word {
        view: WordView { id, dir, row: 0, col: 0, len, on, clue: clue.into(), answer: None, color: None, opened: None },
        grid: plain(full),
        full: full.into(),
        topic: "dev".into(),
    };
    let mut words = vec![word(0, 0, Dir::A, 4, "Lar", "Casa"), word(1, 0, Dir::D, 3, "Azul, por exemplo", "Cor")];
    let mut grids = vec![GridView { w: 4, h: 3, page: 0, at: 0 }];
    if pages == 2 {
        words.push(word(2, 1, Dir::A, 3, "Pôr do", "Sol"));
        grids.push(GridView { w: 4, h: 3, page: 1, at: 12 });
    }
    Round { pages: vec![PageKind::Inteira; pages], themes: vec!["dev"], grids, words }
}

fn playing(pages: usize) -> Room {
    let mut room = Room::new("XKQZ".into(), 1);
    room.add(0, "ana", Some("Ana"), Some(0), Some(5));
    room.add(0, "bia", Some("Bia"), Some(0), Some(5));
    room.handle(0, "ana", ClientMsg::Start);
    room.dealt(0, Some(round(pages)));
    room.take_effects();
    room
}

fn write(room: &mut Room, who: &str, cells: &[usize], text: &str) {
    for (cell, ch) in cells.iter().zip(text.chars()) {
        room.handle(0, who, ClientMsg::Set { cell: Some(*cell), ch: Some(ch.into()) });
    }
}

#[test]
fn a_solucao_nao_sai_antes_da_hora() {
    let mut room = playing(2);
    let view = serde_json::to_string(&room.view()).unwrap();
    assert!(!view.contains("Casa") && !view.contains("CASA") && !view.contains("Pôr do"));
    write(&mut room, "ana", &[0, 1, 2, 3], "CASA");
    room.handle(0, "ana", ClientMsg::Check);
    room.handle(0, "bia", ClientMsg::Check);
    let view = serde_json::to_string(&room.view()).unwrap();
    assert!(view.contains("Casa") && !view.contains("\"Cor\""));
}

#[test]
fn grade_cheia_confere_sozinha_e_a_pagina_seguinte_so_abre_depois() {
    let mut room = playing(2);
    write(&mut room, "ana", &[0, 1, 2, 3], "CASA");
    write(&mut room, "ana", &[4, 8], "OR");
    assert_eq!(room.deadline(), Some(FULL_MS));
    room.tick(FULL_MS - 1);
    assert_eq!(room.view().game.unwrap().puzzle.words.len(), 2);
    room.tick(FULL_MS);
    assert_eq!(room.view().game.unwrap().puzzle.words.len(), 3);
    assert_eq!(room.phase(), Phase::Playing);
}

#[test]
fn o_cenario_nunca_repete_entre_partidas() {
    let mut room = playing(1);
    for _ in 0..50 {
        let before = room.options.draw % SCENERIES.len();
        room.handle(0, "ana", ClientMsg::Lobby);
        assert_ne!(room.options.draw % SCENERIES.len(), before);
        room.start();
        room.dealt(0, Some(round(1)));
    }
}

#[test]
fn limpa_o_texto() {
    assert_eq!(clean("  a\u{202e}b \n\t c  ", 16), "a b c");
    assert_eq!(clean("çãé😀x", 4), "çãé😀");
}

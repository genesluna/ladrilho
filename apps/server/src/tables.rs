//! Todas as mesas abertas: acha a de quem chega. Daí em diante a conexão fala direto com ela.
use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use rand::seq::IndexedRandom;
use tokio::sync::mpsc::UnboundedSender;
use tokio::sync::oneshot;

use crate::contract::{ClientMsg, IceServer, Invitation, Join, PROTOCOL, PlayerId};
use crate::socket::{Conn, encode};
use crate::table::{Event, Refusal, Table};
use crate::words::Library;

const CODE_LETTERS: &[u8] = b"ABCDEFGHJKLMNPQRSTUVXZ";

pub struct Tables {
    pub words: Arc<dyn Library>,
    pub ice: Vec<IceServer>,
    open: Mutex<Open>,
}

#[derive(Default)]
struct Open {
    /// Por código.
    tables: HashMap<String, UnboundedSender<Event>>,
    /// O código da mesa em que cada token tem lugar.
    tokens: HashMap<String, String>,
}

/// O lugar de uma conexão numa mesa.
pub struct Seat {
    table: UnboundedSender<Event>,
    player: PlayerId,
    conn: u64,
}

impl Seat {
    /// `false` se a mesa não existe mais.
    pub fn play(&self, msg: ClientMsg) -> bool {
        self.table.send(Event::Play { player: self.player.clone(), conn: self.conn, msg }).is_ok()
    }

    /// Levantou da mesa.
    pub fn leave(self) {
        let _ = self.table.send(Event::Leave { player: self.player, conn: self.conn });
    }

    /// A conexão caiu: o lugar espera um pouco.
    pub fn drop(self) {
        let _ = self.table.send(Event::Drop { player: self.player, conn: self.conn });
    }
}

impl Tables {
    pub fn new(words: Arc<dyn Library>, ice: Vec<IceServer>) -> Arc<Self> {
        Arc::new(Tables { words, ice, open: Mutex::default() })
    }

    /// A tranca dura o tempo de uma consulta ao mapa, e nunca atravessa um `await`.
    fn open(&self) -> MutexGuard<'_, Open> {
        self.open.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub async fn join(self: &Arc<Self>, conn: &Conn, join: Join) -> Option<Seat> {
        // Com a conexão se fechando, a pessoa ganharia o lugar e a página contaria como vista sem que nada chegasse a ela.
        if !conn.is_open() {
            return None;
        }
        // Uma aba de outra versão desenharia a grade errada. Esta recusa até a 0.5.0 sabe mostrar.
        if join.v != Some(PROTOCOL) {
            conn.send(encode(&Refusal::Outdated.into()));
            return None;
        }
        let table = self.find(&join);
        let (reply, answer) = oneshot::channel();
        let asked = table.as_ref().is_some_and(|t| t.send(Event::Join { conn: conn.clone(), join, reply }).is_ok());
        let answer = if asked { answer.await.unwrap_or(Err(Refusal::NotFound)) } else { Err(Refusal::NotFound) };
        match answer {
            Ok(player) => Some(Seat { table: table?, player, conn: conn.id }),
            Err(why) => {
                conn.send(encode(&why.into()));
                None
            }
        }
    }

    /// A mesa em que a pessoa já tem lugar, a do código ou, sem código, uma nova.
    fn find(self: &Arc<Self>, join: &Join) -> Option<UnboundedSender<Event>> {
        let mut open = self.open();
        let back = join.token.as_ref().and_then(|token| open.tokens.get(token));
        let back = back.filter(|&at| join.code.as_ref().is_none_or(|code| code.is_empty() || code == at));
        if let Some(code) = back.cloned().or_else(|| join.code.as_ref().map(|code| code.to_uppercase())) {
            return open.tables.get(&code).cloned();
        }
        let code = loop {
            let code = draw_code();
            if !open.tables.contains_key(&code) {
                break code;
            }
        };
        let table = Table::open(code.clone(), self.clone());
        open.tables.insert(code, table.clone());
        Some(table)
    }

    /// Para quem recebeu o convite saber de quem é a mesa.
    pub async fn invitation(&self, code: &str) -> Option<Invitation> {
        let table = self.open().tables.get(&code.to_uppercase()).cloned()?;
        let (reply, answer) = oneshot::channel();
        table.send(Event::Invite(reply)).ok()?;
        answer.await.ok()
    }

    pub fn seated(&self, token: String, code: String) {
        self.open().tokens.insert(token, code);
    }

    pub fn vacated(&self, token: &str) {
        self.open().tokens.remove(token);
    }

    pub fn closed(&self, code: &str) {
        let mut open = self.open();
        open.tables.remove(code);
        open.tokens.retain(|_, at| at != code);
    }
}

#[cfg(test)]
impl Tables {
    pub fn open_tokens(&self) -> Vec<String> {
        self.open().tokens.keys().cloned().collect()
    }
}

fn draw_code() -> String {
    let mut rng = rand::rng();
    (0..4).filter_map(|_| CODE_LETTERS.choose(&mut rng)).map(|&letter| char::from(letter)).collect()
}

//! Palavras: carga dos arquivos, sorteio, histórico e ranking.
mod bank;
pub mod files;
mod generator;
#[cfg(test)]
pub mod testing;

use std::pin::Pin;
use std::sync::{Arc, PoisonError, RwLock};
use std::time::Duration;

use tokio::sync::mpsc;

pub use bank::{Ask, Bank, Clue, Seen};
use generator::Generator;
pub use generator::{GRIDS, Hurry};

use crate::contract::{PageKind, RankRow, ThemeId};
use crate::db::{Db, Error};
use crate::room::{MatchRecord, Round, Used};

/// De quanto em quanto tempo o banco é relido, para valer o que alguém editou à mão no Postgres.
const RELOAD: Duration = Duration::from_mins(5);

pub struct Words {
    db: Db,
    /// Quem está sorteando segura a sua cópia do ponteiro: trocar o banco não espera por ninguém.
    bank: RwLock<Arc<Bank>>,
    generator: Generator,
    votes: mpsc::UnboundedSender<Vote>,
}

/// A opinião de alguém sobre uma dica.
struct Vote {
    person: String,
    word: Used,
    themes: Vec<ThemeId>,
    rating: String,
}

impl Words {
    pub async fn load(db: Db) -> Result<Arc<Self>, Error> {
        for (theme, list) in files::read_words()? {
            db.seed(&theme, &list).await?;
        }
        let clues = db.clues().await?;
        println!("{} palavras ativas", clues.len());
        let words = Self::new(db, clues);
        tokio::spawn(Self::keep_fresh(words.clone()));
        Ok(words)
    }

    pub fn new(db: Db, clues: Vec<Clue>) -> Arc<Self> {
        let (votes, inbox) = mpsc::unbounded_channel();
        tokio::spawn(save_votes(db.clone(), inbox));
        Arc::new(Words { db, bank: RwLock::new(Arc::new(Bank::new(clues))), generator: Generator::start(), votes })
    }

    async fn keep_fresh(words: Arc<Self>) {
        loop {
            tokio::time::sleep(RELOAD).await;
            match words.db.clues().await {
                Ok(clues) => *words.bank.write().unwrap_or_else(PoisonError::into_inner) = Arc::new(Bank::new(clues)),
                Err(err) => eprintln!("Falha ao reler as palavras: {err}"),
            }
        }
    }

    pub async fn ranking(&self, theme: Option<ThemeId>) -> Result<Vec<RankRow>, Error> {
        self.db.ranking(theme).await
    }

    async fn draw(self: Arc<Self>, order: Order, hurry: Hurry) -> Option<Round> {
        let Order { themes, pages, level, people } = order;
        let seen = match self.db.seen(&people).await {
            Ok(seen) => seen,
            Err(err) => {
                eprintln!("Falha ao ler o que a mesa já viu: {err}");
                return None;
            }
        };
        let bank = self.bank.read().unwrap_or_else(PoisonError::into_inner).clone();
        self.generator.round(bank, Ask { themes, pages, level, seen }, hurry).await
    }
}

/// Tudo o que decide uma rodada. Mudou alguma coisa, a que já estava montada não serve mais.
#[derive(Clone, Debug, PartialEq)]
pub struct Order {
    pub themes: Vec<ThemeId>,
    pub pages: Vec<PageKind>,
    pub level: u8,
    pub people: Vec<String>,
}

/// O que as mesas pedem às palavras. É um trait porque, nos testes das mesas, entra outro no lugar.
pub trait Library: Send + Sync {
    /// Sorteia e monta uma rodada, na fila do gerador.
    fn round(self: Arc<Self>, order: Order, hurry: Hurry) -> Drawing;
    /// Marca o que estas pessoas viram.
    fn touch(&self, used: Vec<Used>, people: Vec<String>);
    fn rate(&self, person: String, word: Used, themes: Vec<ThemeId>, rating: String);
    fn opened(&self, word: Used);
    fn record(&self, record: MatchRecord);
}

pub type Drawing = Pin<Box<dyn Future<Output = Option<Round>> + Send>>;

/// Histórico é secundário: ninguém espera por ele, e uma falha aqui não pode derrubar a partida.
impl Library for Words {
    fn round(self: Arc<Self>, order: Order, hurry: Hurry) -> Drawing {
        Box::pin(self.draw(order, hurry))
    }

    fn touch(&self, used: Vec<Used>, people: Vec<String>) {
        let db = self.db.clone();
        tokio::spawn(async move { quietly(db.touch(&used, &people).await) });
    }

    fn rate(&self, person: String, word: Used, themes: Vec<ThemeId>, rating: String) {
        let _ = self.votes.send(Vote { person, word, themes, rating });
    }

    fn opened(&self, word: Used) {
        let db = self.db.clone();
        tokio::spawn(async move { quietly(db.opened(&word).await) });
    }

    fn record(&self, record: MatchRecord) {
        let db = self.db.clone();
        tokio::spawn(async move { quietly(db.record(&record).await) });
    }
}

/// Um voto por vez, na ordem em que chegaram: gravados ao mesmo tempo, o de quem mudou de ideia podia perder para o anterior.
async fn save_votes(db: Db, mut inbox: mpsc::UnboundedReceiver<Vote>) {
    while let Some(Vote { person, word, themes, rating }) = inbox.recv().await {
        quietly(db.rate(&person, &word, &themes, &rating).await);
    }
}

fn quietly(done: Result<(), Error>) {
    if let Err(err) = done {
        eprintln!("Falha ao gravar o histórico: {err}");
    }
}

#[cfg(test)]
mod tests;

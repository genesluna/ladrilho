//! Uma mesa em funcionamento: uma tarefa que é dona das regras (`Room`) e dos lugares, e atende uma fila, um pedido por vez.
//! Só ela mexe no que é dela, e por isso não há tranca nenhuma aqui.
use std::collections::{HashMap, HashSet};
use std::future::pending;
use std::sync::Arc;
use std::sync::atomic::Ordering::Relaxed;
use std::time::Duration;

use rand::Rng as _;
use tokio::sync::mpsc::{self, UnboundedReceiver, UnboundedSender};
use tokio::sync::oneshot;
use tokio::time::{Instant, sleep_until};

use crate::contract::{ClientMsg, Invitation, Join, MAX_PLAYERS, Phase, PlayerId, ServerMsg};
use crate::room::{Effect, Room, Round, Used};
use crate::socket::{Conn, encode};
use crate::tables::Tables;
use crate::words::{Drawing, Hurry, Order};

const EMPTY_TABLE_TTL: u64 = 10 * 60_000;
/// Quanto a mesa precisa ficar sem mudar nada para a próxima rodada começar a ser montada.
const PAUSE: u64 = 1_000;
/// Por quanto tempo a rodada pronta vale. Depois disso, a mesa pode ter visto as palavras dela em outra.
const FRESH: u64 = 10 * 60_000;
/// Quantas pessoas por mesa têm gravado o histórico de quem entra no meio, ou o voto nas dicas: o código vem do cliente, e
/// trocá-lo em laço encheria o banco.
const LATE: usize = 4 * MAX_PLAYERS;

/// Tempo para voltar depois de perder a conexão sem perder o lugar nem os pontos.
fn grace(phase: Phase) -> u64 {
    match phase {
        Phase::Lobby => 25_000,
        Phase::Playing => 5 * 60_000,
        Phase::Finished => 60_000,
    }
}

/// Por que alguém não entrou.
#[derive(Clone, Copy, Debug)]
pub enum Refusal {
    Outdated,
    NotFound,
    Full,
}

impl From<Refusal> for ServerMsg {
    fn from(why: Refusal) -> Self {
        let (code, text) = match why {
            Refusal::Outdated => ("outdated", "O Ladrilho foi atualizado. Recarregue a página para continuar jogando."),
            Refusal::NotFound => ("not-found", "Não encontramos essa mesa. Confira o código."),
            Refusal::Full => ("full", "Essa mesa já está completa."),
        };
        ServerMsg::Error { code, text }
    }
}

/// Tudo o que chega a uma mesa.
pub enum Event {
    /// Chegou alguém. A resposta diz quem a pessoa é aqui, ou por que não entrou.
    Join {
        conn: Conn,
        join: Join,
        reply: oneshot::Sender<Result<PlayerId, Refusal>>,
    },
    Play {
        player: PlayerId,
        conn: u64,
        msg: ClientMsg,
    },
    Leave {
        player: PlayerId,
        conn: u64,
    },
    Drop {
        player: PlayerId,
        conn: u64,
    },
    Invite(oneshot::Sender<Invitation>),
}

struct Seat {
    /// Ordem de chegada.
    order: usize,
    token: String,
    /// Código do navegador, para saber o que a pessoa já viu. Não vai para os outros nem para o log.
    person: String,
    conn: Option<Conn>,
    /// Uma página abriu e não chegou a esta pessoa.
    missed: bool,
    /// Sem conexão, quando o lugar vaga.
    until: Option<u64>,
}

impl Seat {
    fn reachable(&self) -> bool {
        self.conn.as_ref().is_some_and(Conn::is_open)
    }
}

pub struct Table {
    code: String,
    room: Room,
    seats: HashMap<PlayerId, Seat>,
    /// Quantas pessoas já se sentaram aqui.
    arrivals: usize,
    late: HashSet<String>,
    voters: HashSet<String>,
    /// Sem ninguém, quando a mesa some.
    empty_until: Option<u64>,
    tables: Arc<Tables>,
    /// A rodada que está sendo montada. Soltá-la desiste dela, e o gerador passa à próxima da fila.
    drawing: Option<Drawing>,
    /// O clique de quem começa a partida apressa a rodada que já está sendo montada.
    hurry: Hurry,
    next: Option<Next>,
    clock: Instant,
}

/// A próxima rodada, montada enquanto a mesa ainda se prepara, para o clique não esperar.
struct Next {
    order: Order,
    /// Quando começar a montá-la. Nada, se já começou.
    at: Option<u64>,
    /// A rodada, e até quando ela vale.
    ready: Option<(u64, Round)>,
}

/// A mesa sai da lista quando a tarefa termina, mesmo que seja por um erro: `drop` roda nos dois casos.
impl Drop for Table {
    fn drop(&mut self) {
        self.tables.closed(&self.code);
    }
}

impl Table {
    /// Abre uma mesa e devolve por onde falar com ela.
    pub fn open(code: String, tables: Arc<Tables>) -> UnboundedSender<Event> {
        let (me, inbox) = mpsc::unbounded_channel();
        let table = Table {
            room: Room::new(code.clone(), rand::random()),
            code,
            seats: HashMap::new(),
            arrivals: 0,
            late: HashSet::new(),
            voters: HashSet::new(),
            empty_until: Some(EMPTY_TABLE_TTL),
            tables,
            drawing: None,
            hurry: Hurry::default(),
            next: None,
            clock: Instant::now(),
        };
        tokio::spawn(table.run(inbox));
        me
    }

    async fn run(mut self, mut inbox: UnboundedReceiver<Event>) {
        while self.empty_until.is_none_or(|until| self.now() < until) {
            // Espera um pedido ou a próxima hora marcada: o fim de um voto, de uma ausência ou da própria mesa.
            let wake = self.wake().map(|ms| self.clock + Duration::from_millis(ms));
            tokio::select! {
                Some(event) = inbox.recv() => self.on(event),
                round = drawn(&mut self.drawing) => self.drew(round),
                () = sleep_until(wake.unwrap_or(self.clock)), if wake.is_some() => self.tick(),
            }
            self.foresee();
        }
    }

    fn now(&self) -> u64 {
        self.clock.elapsed().as_millis() as u64
    }

    fn wake(&self) -> Option<u64> {
        let away = self.seats.values().filter_map(|s| s.until);
        let ahead = self.next.as_ref().and_then(|next| next.at);
        away.chain(self.room.deadline()).chain(self.empty_until).chain(ahead).min()
    }

    fn tick(&mut self) {
        let now = self.now();
        self.room.tick(now);
        self.settle();
        let gone = self.seats.iter().filter(|(_, s)| s.until.is_some_and(|until| until <= now));
        for player in gone.map(|(id, _)| id.clone()).collect::<Vec<_>>() {
            self.vacate(&player);
        }
        if let Some(next) = self.next.as_mut().filter(|next| next.at.is_some_and(|at| at <= now)) {
            next.at = None;
            let order = next.order.clone();
            self.draw(order, false);
        }
    }

    fn on(&mut self, event: Event) {
        match event {
            Event::Join { conn, join, reply } => {
                let _ = reply.send(self.join(conn, join));
            }
            Event::Play { player, conn, msg } if self.holds(&player, conn) => {
                self.room.handle(self.now(), &player, msg);
                self.settle();
            }
            Event::Leave { player, conn } if self.holds(&player, conn) => self.vacate(&player),
            Event::Drop { player, conn } if self.holds(&player, conn) => self.away(&player),
            Event::Invite(reply) => {
                let _ = reply.send(self.room.invitation());
            }
            // Veio de uma conexão que já perdeu o lugar para outra.
            Event::Play { .. } | Event::Leave { .. } | Event::Drop { .. } => {}
        }
    }

    /// Pede uma rodada às palavras. A mesa não para por causa dela: `run` a acompanha enquanto atende os pedidos.
    fn draw(&mut self, order: Order, hurry: bool) {
        self.hurry = Arc::new(hurry.into());
        self.drawing = Some(self.tables.words.clone().round(order, self.hurry.clone()));
    }

    /// Uma rodada ficou pronta. Se ainda não a pediram, ela espera pelo clique.
    fn drew(&mut self, round: Option<Round>) {
        self.drawing = None;
        let until = self.now() + FRESH;
        if self.room.dealing() {
            self.dealt(round);
        } else if let Some(next) = &mut self.next {
            next.ready = round.map(|round| (until, round));
        }
    }

    /// Acompanha o que a mesa pediria se começasse agora. O que mudou descarta a rodada adiantada, e a seguinte só começa a ser
    /// montada depois de uma pausa: quem escolhe os temas muda várias coisas seguidas.
    fn foresee(&mut self) {
        if self.room.dealing() {
            return;
        }
        let people = || Some(self.people(|_| true)).filter(|people| !people.is_empty());
        let plan = self.room.plan().and_then(|plan| Some((plan, people()?)));
        let order = plan.map(|((themes, pages, level), people)| Order { themes, pages, level, people });
        if self.next.as_ref().map(|next| &next.order) != order.as_ref() {
            self.drawing = None;
            let at = Some(self.now() + PAUSE);
            self.next = order.map(|order| Next { order, at, ready: None });
        }
    }

    /// Começa com a rodada adiantada, se ela é exatamente a que a mesa pede agora e ainda vale.
    fn deal(&mut self, order: Order) {
        match self.next.take().filter(|next| next.order == order) {
            Some(Next { ready: Some((until, round)), .. }) if self.now() < until => self.dealt(Some(round)),
            Some(_) if self.drawing.is_some() => self.hurry.store(true, Relaxed),
            _ => self.draw(order, true),
        }
    }

    fn dealt(&mut self, round: Option<Round>) {
        self.drawing = None;
        self.room.dealt(self.now(), round);
        self.settle();
    }

    /// O lugar é desta conexão?
    fn holds(&self, player: &str, conn: u64) -> bool {
        self.seats.get(player).and_then(|s| s.conn.as_ref()).is_some_and(|c| c.id == conn)
    }

    // ---------- lugares ----------

    fn join(&mut self, conn: Conn, join: Join) -> Result<PlayerId, Refusal> {
        let back = join.token.and_then(|token| self.seats.iter().find(|(_, s)| s.token == token));
        if let Some(id) = back.map(|(id, _)| id.clone()) {
            self.resume(&id, conn);
            return Ok(id);
        }
        if self.room.is_full() {
            return Err(Refusal::Full);
        }
        let id = hex(&rand::rng().random::<[u8; 6]>());
        let token = hex(&rand::rng().random::<[u8; 18]>());
        // Sem código, o lugar ganha um: ao menos nesta mesa as palavras não se repetem.
        let person = join.person.filter(|p| is_person(p)).unwrap_or_else(|| hex(&rand::rng().random::<[u8; 16]>()));
        self.tables.seated(token.clone(), self.code.clone());
        let order = self.arrivals;
        self.arrivals += 1;
        let seat = Seat { order, token, person: person.clone(), conn: Some(conn), missed: false, until: None };
        self.seats.insert(id.clone(), seat);
        self.empty_until = None;
        self.room.add(self.now(), &id, join.name.as_deref(), join.color, join.avatar);
        self.settle();
        self.welcome(&id);
        // Quem chega no meio também vê o que já está na mesa.
        let shown = self.room.shown();
        if !shown.is_empty() && admit(&mut self.late, &person) {
            self.tables.words.touch(shown, vec![person]);
        }
        Ok(id)
    }

    fn resume(&mut self, id: &str, conn: Conn) {
        let Some(seat) = self.seats.get_mut(id) else { return };
        seat.until = None;
        if let Some(old) = seat.conn.replace(conn) {
            old.close(4001, "aberto em outra janela");
        }
        let missed = std::mem::take(&mut seat.missed).then(|| seat.person.clone());
        self.room.set_online(self.now(), id, true);
        self.settle();
        self.welcome(id);
        if let Some(person) = missed {
            self.tables.words.touch(self.room.shown(), vec![person]);
        }
    }

    fn welcome(&self, id: &str) {
        let Some(Seat { token, conn: Some(conn), .. }) = self.seats.get(id) else { return };
        let room = Box::new(self.room.view());
        let msg = ServerMsg::Welcome { you: id.to_owned(), token: token.clone(), room, ice: self.tables.ice.clone() };
        conn.send(encode(&msg));
    }

    fn away(&mut self, id: &str) {
        if let Some(seat) = self.seats.get_mut(id) {
            seat.conn = None;
        }
        self.room.set_online(self.now(), id, false);
        self.settle();
        // O prazo sai depois: esta ausência pode ter fechado um voto e, com ele, a partida.
        let until = self.now() + grace(self.room.phase());
        if let Some(seat) = self.seats.get_mut(id) {
            seat.until = Some(until);
        }
    }

    fn vacate(&mut self, id: &str) {
        let Some(seat) = self.seats.remove(id) else { return };
        self.tables.vacated(&seat.token);
        self.room.remove(self.now(), id);
        self.settle();
        if self.seats.is_empty() {
            self.empty_until = Some(self.now() + EMPTY_TABLE_TTL);
            // Ninguém mais espera a rodada: montá-la só atrasaria as outras mesas.
            if self.room.dealing() {
                self.dealt(None);
            }
        }
    }

    // ---------- efeitos ----------

    /// Faz o que as regras pediram, na ordem em que pediram.
    fn settle(&mut self) {
        for effect in self.room.take_effects() {
            self.apply(effect);
        }
    }

    fn apply(&mut self, effect: Effect) {
        let words = &self.tables.words;
        match effect {
            Effect::Send { to, msg } => {
                let text = encode(&msg);
                for conn in to.iter().filter_map(|id| self.seats.get(id)?.conn.as_ref()) {
                    conn.send(text.clone());
                }
            }
            Effect::Deal { themes, pages, level } => {
                let people = self.people(|_| true);
                self.deal(Order { themes, pages, level, people });
            }
            Effect::Shown(used) => self.shown(used),
            Effect::Finished(record) => words.record(record),
            Effect::Opened(word) => words.opened(word),
            Effect::Rated { player, word, themes, rating } => {
                let Some(person) = self.seats.get(&player).map(|s| s.person.clone()) else { return };
                if admit(&mut self.voters, &person) {
                    words.rate(person, word, themes, rating);
                }
            }
        }
    }

    /// A página só conta como vista para quem a recebeu. Quem está sem conexão, ou com ela no fim, a vê se voltar.
    fn shown(&mut self, used: Vec<Used>) {
        for seat in self.seats.values_mut().filter(|s| !s.reachable()) {
            seat.missed = true;
        }
        self.tables.words.touch(used, self.people(Seat::reachable));
    }

    /// Os códigos de quem tem lugar na mesa, por ordem de chegada. Duas abas do mesmo navegador são um código só.
    fn people(&self, which: fn(&Seat) -> bool) -> Vec<String> {
        let mut seats: Vec<&Seat> = self.seats.values().filter(|s| which(s)).collect();
        seats.sort_by_key(|s| s.order);
        let mut known = HashSet::new();
        seats.into_iter().filter(|s| known.insert(&s.person)).map(|s| s.person.clone()).collect()
    }
}

/// A rodada pedida, quando ficar pronta. Sem pedido, nunca chega.
async fn drawn(drawing: &mut Option<Drawing>) -> Option<Round> {
    match drawing {
        Some(drawing) => drawing.await,
        None => pending().await,
    }
}

/// Anota a pessoa na lista da mesa; `false` se ela é nova e a lista já encheu.
fn admit(list: &mut HashSet<String>, person: &str) -> bool {
    let room = list.contains(person) || list.len() < LATE;
    if room {
        list.insert(person.to_owned());
    }
    room
}

fn is_person(code: &str) -> bool {
    (16..=64).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

#[cfg(test)]
mod tests;

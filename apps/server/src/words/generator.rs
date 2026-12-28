use std::cell::RefCell;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::{Arc, mpsc};
use std::thread;

use tokio::sync::oneshot;

use super::bank::{Ask, Bank};
use crate::engine::Rng;
use crate::room::Round;

/// Quantas grades montar para cada lugar da rodada, para ficar com a melhor. Com cinco, há bem menos respostas de duas letras.
pub const GRIDS: usize = 5;

/// Há alguém olhando para a tela à espera desta rodada? Começa falso na que se monta adiantada e vira verdadeiro no clique.
pub type Hurry = Arc<AtomicBool>;

struct Job {
    bank: Arc<Bank>,
    ask: Ask,
    hurry: Hurry,
    reply: oneshot::Sender<Option<Round>>,
}

impl Job {
    fn hurried(&self) -> bool {
        self.hurry.load(Relaxed)
    }
}

/// Os pedidos que esperam, vistos pela thread do gerador.
struct Queue {
    inbox: mpsc::Receiver<Job>,
    waiting: RefCell<Vec<Job>>,
}

impl Queue {
    /// O próximo pedido: primeiro quem já clicou, e entre iguais quem chegou antes. Nada, quando não vem mais nenhum.
    fn next(&self) -> Option<Job> {
        loop {
            self.collect();
            let mut waiting = self.waiting.borrow_mut();
            if !waiting.is_empty() {
                let at = waiting.iter().position(Job::hurried).unwrap_or(0);
                return Some(waiting.remove(at));
            }
            waiting.push(self.inbox.recv().ok()?);
        }
    }

    /// Alguém clicou e espera a sua vez?
    fn pressed(&self) -> bool {
        self.collect();
        self.waiting.borrow().iter().any(Job::hurried)
    }

    /// Recolhe os que chegaram e esquece os que a mesa abandonou.
    fn collect(&self) {
        let mut waiting = self.waiting.borrow_mut();
        waiting.extend(self.inbox.try_iter());
        waiting.retain(|job| !job.reply.is_closed());
    }
}

/// Uma thread só para montar grades, uma rodada por vez. O servidor tem dois núcleos: o outro fica para quem está jogando.
pub struct Generator {
    queue: mpsc::Sender<Job>,
}

impl Generator {
    pub fn start() -> Self {
        let (queue, inbox) = mpsc::channel();
        thread::Builder::new()
            .name("gerador".into())
            .spawn(move || work(&Queue { inbox, waiting: RefCell::default() }))
            .expect("o sistema não criou a thread do gerador");
        Generator { queue }
    }

    pub async fn round(&self, bank: Arc<Bank>, ask: Ask, hurry: Hurry) -> Option<Round> {
        let (reply, round) = oneshot::channel();
        self.queue.send(Job { bank, ask, hurry, reply }).ok()?;
        round.await.ok()?
    }
}

fn work(queue: &Queue) {
    while let Some(job) = queue.next() {
        // Com alguém à espera na fila, não se compara mais nada: o tempo dele pesa mais que uma grade um pouco melhor.
        let another = |ready| ready < GRIDS && !queue.pressed() && !job.reply.is_closed();
        let mut rng = Rng::new(rand::random());
        // Um erro do motor perde esta rodada, e não a thread: as outras mesas ainda precisam dela.
        let round = catch_unwind(AssertUnwindSafe(|| job.bank.round(&job.ask, &mut rng, &another)));
        let _ = job.reply.send(round.unwrap_or_default());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    type Reply = oneshot::Receiver<Option<Round>>;

    /// Um pedido que se reconhece pelo nível.
    fn job(level: u8, hurry: bool) -> (Job, Reply) {
        let (reply, round) = oneshot::channel();
        let ask = Ask { themes: vec![], pages: vec![], level, seen: vec![] };
        (Job { bank: Arc::new(Bank::new(vec![])), ask, hurry: Arc::new(hurry.into()), reply }, round)
    }

    /// Uma fila com estes pedidos. As respostas vêm junto porque soltar uma é desistir do pedido.
    fn queue(jobs: &[(u8, bool)]) -> (Queue, Vec<Hurry>, Vec<Reply>) {
        let (sender, inbox) = mpsc::channel();
        let (mut hurries, mut replies) = (vec![], vec![]);
        for &(level, hurry) in jobs {
            let (job, reply) = job(level, hurry);
            hurries.push(job.hurry.clone());
            replies.push(reply);
            sender.send(job).unwrap();
        }
        (Queue { inbox, waiting: RefCell::default() }, hurries, replies)
    }

    fn order(queue: &Queue) -> Vec<u8> {
        std::iter::from_fn(|| queue.next()).map(|job| job.ask.level).collect()
    }

    #[test]
    fn quem_clicou_passa_a_frente_e_entre_iguais_vale_a_chegada() {
        let (queue, _, _replies) = queue(&[(1, false), (2, true), (3, false), (4, true)]);
        assert_eq!(order(&queue), [2, 4, 1, 3]);
    }

    #[test]
    fn o_clique_adianta_a_rodada_que_ja_estava_na_fila() {
        let (queue, hurries, _replies) = queue(&[(1, false), (2, false)]);
        assert!(!queue.pressed(), "mesa que só configura não apressa as outras");
        hurries[1].store(true, Relaxed);
        assert!(queue.pressed());
        assert_eq!(order(&queue), [2, 1]);
    }

    #[test]
    fn pedido_abandonado_nao_apressa_ninguem_nem_e_atendido() {
        let (queue, _, mut replies) = queue(&[(1, true), (2, false)]);
        replies.remove(0);
        assert!(!queue.pressed());
        assert_eq!(order(&queue), [2]);
    }

    #[tokio::test]
    async fn responde_mesmo_quando_nenhuma_grade_fecha() {
        let ask = Ask { themes: vec![], pages: vec![crate::contract::PageKind::Inteira], level: 2, seen: vec![] };
        assert!(Generator::start().round(Arc::new(Bank::new(vec![])), ask, Hurry::default()).await.is_none());
    }
}

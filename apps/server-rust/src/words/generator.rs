use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Arc, mpsc};
use std::thread;

use tokio::sync::oneshot;

use super::bank::{Ask, Bank};
use crate::engine::Rng;
use crate::room::Round;

struct Job {
    bank: Arc<Bank>,
    ask: Ask,
    reply: oneshot::Sender<Option<Round>>,
}

/// Uma thread só para montar grades, uma rodada por vez. O servidor tem dois núcleos: o outro fica para quem está jogando.
pub struct Generator {
    queue: mpsc::Sender<Job>,
}

impl Generator {
    pub fn start() -> Self {
        let (queue, jobs) = mpsc::channel::<Job>();
        thread::Builder::new()
            .name("gerador".into())
            .spawn(move || {
                for job in jobs.into_iter().filter(|job| !job.reply.is_closed()) {
                    let mut rng = Rng::new(rand::random());
                    // Um erro do motor perde esta rodada, e não a thread: as outras mesas ainda precisam dela.
                    let round = catch_unwind(AssertUnwindSafe(|| job.bank.round(&job.ask, &mut rng)));
                    let _ = job.reply.send(round.unwrap_or_default());
                }
            })
            .expect("o sistema não criou a thread do gerador");
        Generator { queue }
    }

    pub async fn round(&self, bank: Arc<Bank>, ask: Ask) -> Option<Round> {
        let (reply, round) = oneshot::channel();
        self.queue.send(Job { bank, ask, reply }).ok()?;
        round.await.ok()?
    }
}

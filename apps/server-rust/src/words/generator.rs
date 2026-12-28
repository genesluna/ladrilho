use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, mpsc};
use std::thread;

use tokio::sync::oneshot;

use super::bank::{Ask, Bank};
use crate::engine::Rng;
use crate::room::Round;

/// Quantas grades montar para cada lugar da rodada, para ficar com a melhor. Com cinco, há bem menos respostas de duas letras.
pub const GRIDS: usize = 5;

struct Job {
    bank: Arc<Bank>,
    ask: Ask,
    reply: oneshot::Sender<Option<Round>>,
}

/// Uma thread só para montar grades, uma rodada por vez. O servidor tem dois núcleos: o outro fica para quem está jogando.
pub struct Generator {
    queue: mpsc::Sender<Job>,
    /// Quantos pedidos estão na fila, fora o que está sendo montado.
    waiting: Arc<AtomicUsize>,
}

impl Generator {
    pub fn start() -> Self {
        let (queue, jobs) = mpsc::channel::<Job>();
        let waiting = Arc::new(AtomicUsize::new(0));
        let behind = waiting.clone();
        thread::Builder::new()
            .name("gerador".into())
            .spawn(move || {
                for job in jobs {
                    behind.fetch_sub(1, Relaxed);
                    if job.reply.is_closed() {
                        continue;
                    }
                    let another = |ready| worth_it(ready, behind.load(Relaxed)) && !job.reply.is_closed();
                    let mut rng = Rng::new(rand::random());
                    // Um erro do motor perde esta rodada, e não a thread: as outras mesas ainda precisam dela.
                    let round = catch_unwind(AssertUnwindSafe(|| job.bank.round(&job.ask, &mut rng, &another)));
                    let _ = job.reply.send(round.unwrap_or_default());
                }
            })
            .expect("o sistema não criou a thread do gerador");
        Generator { queue, waiting }
    }

    pub async fn round(&self, bank: Arc<Bank>, ask: Ask) -> Option<Round> {
        let (reply, round) = oneshot::channel();
        self.waiting.fetch_add(1, Relaxed);
        self.queue.send(Job { bank, ask, reply }).ok()?;
        round.await.ok()?
    }
}

/// Vale montar mais uma grade para comparar? Com outra mesa na fila, não: a espera dela pesa mais que uma grade um pouco melhor.
fn worth_it(ready: usize, waiting: usize) -> bool {
    ready < GRIDS && waiting == 0
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;

    #[test]
    fn compara_cinco_grades_mas_so_enquanto_ninguem_espera() {
        assert!((1..GRIDS).all(|ready| worth_it(ready, 0)));
        assert!(!worth_it(GRIDS, 0));
        assert!(!worth_it(1, 1));
    }

    /// Um pedido que ficasse na conta para sempre acabaria com a comparação até o servidor reiniciar.
    #[tokio::test]
    async fn a_conta_da_fila_volta_a_zero_mesmo_com_pedido_abandonado() {
        let generator = Generator::start();
        let empty = Arc::new(Bank::new(vec![]));
        let round = || {
            let ask = Ask { themes: vec![], pages: vec![crate::contract::PageKind::Inteira], level: 2, seen: vec![] };
            generator.round(empty.clone(), ask)
        };
        for _ in 0..3 {
            let _ = tokio::time::timeout(Duration::ZERO, round()).await;
        }
        assert!(round().await.is_none());
        assert_eq!(generator.waiting.load(Relaxed), 0);
    }
}

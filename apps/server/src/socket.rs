//! Uma conexão WebSocket: uma tarefa lê, outra escreve, e a mesa só conhece a fila de saída.
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use axum::extract::ws::{CloseFrame, Message, Utf8Bytes, WebSocket};
use futures_util::stream::SplitStream;
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc::{self, UnboundedReceiver, UnboundedSender};
use tokio::time::{Instant, interval_at, timeout};

use crate::contract::{ClientMsg, ServerMsg};
use crate::tables::{Seat, Tables};

/// A maior mensagem aceita.
pub const MAX_PAYLOAD: usize = 64 * 1024;
/// Fichas por segundo e reserva: digitação rápida passa, inundação não. A reserva cobre quem entra na voz com a mesa cheia:
/// são onze conexões negociadas de uma vez, cada uma com uma dúzia ou mais de mensagens.
const PER_SECOND: f64 = 40.0;
const BURST: f64 = 300.0;
const HEARTBEAT: Duration = Duration::from_secs(25);
/// Quanto esperamos o outro lado se despedir.
const FAREWELL: Duration = Duration::from_secs(5);

/// O lado da mesa numa conexão. Copiá-lo é barato, e escrever nele nunca espera: a fila não tem limite, mas quem não a esvazia
/// também não responde ao ping, e cai em menos de um minuto.
#[derive(Clone)]
pub struct Conn {
    /// Distingue esta conexão da que a mesma pessoa tinha antes.
    pub id: u64,
    outbox: UnboundedSender<Message>,
    /// Já mandamos fechar, mesmo que o outro lado ainda não saiba.
    closing: Arc<AtomicBool>,
}

impl Conn {
    pub fn new() -> (Self, UnboundedReceiver<Message>) {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let (outbox, inbox) = mpsc::unbounded_channel();
        (Conn { id: NEXT.fetch_add(1, Ordering::Relaxed), outbox, closing: Arc::default() }, inbox)
    }

    pub fn is_open(&self) -> bool {
        !self.outbox.is_closed() && !self.closing.load(Ordering::Relaxed)
    }

    /// Um texto já pronto: numa mesa de doze, a mensagem é escrita uma vez, e cada fila leva um ponteiro para ela.
    pub fn send(&self, text: Utf8Bytes) {
        let _ = self.outbox.send(Message::Text(text));
    }

    pub fn close(&self, code: u16, reason: &'static str) {
        self.closing.store(true, Ordering::Relaxed);
        let _ = self.outbox.send(Message::Close(Some(CloseFrame { code, reason: reason.into() })));
    }
}

pub fn encode(msg: &ServerMsg) -> Utf8Bytes {
    // Só falharia com um mapa de chaves que não são texto, e o contrato não tem nenhum.
    serde_json::to_string(msg).unwrap_or_default().into()
}

/// Prova de vida. O pong precisa devolver o que foi no ping: quem não lê o que recebe não tem como saber, e a fila de saída
/// dele não cresce para sempre.
#[derive(Default)]
struct Pulse {
    waiting: Option<[u8; 8]>,
}

impl Pulse {
    /// O próximo ping, ou nada se o anterior ficou sem resposta.
    fn beat(&mut self) -> Option<[u8; 8]> {
        if self.waiting.is_some() {
            return None;
        }
        self.waiting = Some(rand::random());
        self.waiting
    }

    fn pong(&mut self, echo: &[u8]) {
        if self.waiting.is_some_and(|ping| ping == echo) {
            self.waiting = None;
        }
    }
}

struct Bucket {
    tokens: f64,
    at: Instant,
}

impl Bucket {
    fn new() -> Self {
        Bucket { tokens: BURST, at: Instant::now() }
    }

    fn allow(&mut self) -> bool {
        let now = Instant::now();
        self.tokens = BURST.min(self.tokens + (now - self.at).as_secs_f64() * PER_SECOND) - 1.0;
        self.at = now;
        self.tokens >= 0.0
    }
}

/// Cuida de uma conexão do começo ao fim.
pub async fn serve(socket: WebSocket, tables: Arc<Tables>) {
    let (mut sink, mut stream) = socket.split();
    let (conn, mut inbox) = Conn::new();
    // Quem escreve é outra tarefa: um navegador lento para de receber sem parar de ser ouvido.
    let writer = tokio::spawn(async move {
        while let Some(msg) = inbox.recv().await {
            if sink.send(msg).await.is_err() {
                break;
            }
        }
    });
    let mut seat = None;
    listen(&mut stream, &conn, &tables, &mut seat).await;
    if let Some(seat) = seat {
        seat.drop();
    }
    // Lê até o fim: fechar com mensagens por ler faria o sistema descartar também a nossa despedida.
    let _ = timeout(FAREWELL, async { while let Some(Ok(_)) = stream.next().await {} }).await;
    writer.abort();
}

async fn listen(stream: &mut SplitStream<WebSocket>, conn: &Conn, tables: &Arc<Tables>, seat: &mut Option<Seat>) {
    let mut bucket = Bucket::new();
    let mut beat = interval_at(Instant::now() + HEARTBEAT, HEARTBEAT);
    let mut pulse = Pulse::default();
    loop {
        let msg = tokio::select! {
            msg = stream.next() => msg,
            _ = beat.tick() => {
                let Some(ping) = pulse.beat() else { return };
                let _ = conn.outbox.send(Message::Ping(ping.to_vec().into()));
                continue;
            }
        };
        let raw = match &msg {
            Some(Ok(Message::Text(text))) => text.as_bytes(),
            Some(Ok(Message::Binary(bytes))) => bytes,
            Some(Ok(Message::Pong(echo))) => {
                pulse.pong(echo);
                continue;
            }
            Some(Ok(Message::Ping(_))) => continue,
            Some(Ok(Message::Close(_)) | Err(_)) | None => return,
        };
        if !bucket.allow() {
            return conn.close(4008, "mensagens demais");
        }
        // Lixo é ignorado.
        let Ok(msg) = serde_json::from_slice(raw) else { continue };
        match (msg, seat.take()) {
            (ClientMsg::Join(join), None) => *seat = tables.join(conn, join).await,
            (ClientMsg::Leave, Some(old)) => old.leave(),
            (_, None) => {}
            (ClientMsg::Join(_), Some(same)) => *seat = Some(same),
            (msg, Some(same)) => {
                // A mesa acabou por baixo de nós: sem a conexão, o cliente entra de novo.
                if !same.play(msg) {
                    return;
                }
                *seat = Some(same);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_o_pong_que_devolve_o_ping_prova_que_alguem_esta_lendo() {
        let mut pulse = Pulse::default();
        pulse.pong(b"");
        let ping = pulse.beat().unwrap();
        for forged in [&b""[..], b"12345678", &ping[..7]] {
            pulse.pong(forged);
            assert!(pulse.beat().is_none());
        }
        pulse.pong(&ping);
        assert!(pulse.beat().is_some());
    }

    #[tokio::test(start_paused = true)]
    async fn a_reserva_acaba_e_volta_com_o_tempo() {
        let mut bucket = Bucket::new();
        assert_eq!((0..400).filter(|_| bucket.allow()).count(), 300);
        tokio::time::advance(Duration::from_secs(60)).await;
        assert!(bucket.allow());
    }
}

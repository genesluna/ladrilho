//! As rotas HTTP, o WebSocket e o front compilado.
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use axum::extract::{Path as Segment, Query, State, WebSocketUpgrade};
use axum::http::header::CACHE_CONTROL;
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, get_service};
use axum::{Json, Router};
use serde_json::json;
use tower_http::services::ServeDir;
use tower_http::set_header::SetResponseHeaderLayer;

use crate::contract::{Invitation, MIX, PROTOCOL, Phase, theme};
use crate::socket::{MAX_PAYLOAD, serve};
use crate::tables::Tables;
use crate::words::Words;

const NO_STORE: [(axum::http::HeaderName, &str); 1] = [(CACHE_CONTROL, "no-store")];

/// O que as rotas alcançam.
#[derive(Clone)]
pub struct App {
    pub tables: Arc<Tables>,
    pub words: Arc<Words>,
}

pub fn router(app: App, web: Option<&Path>) -> Router {
    let api = Router::new()
        .route("/health", get(async || Json(json!({ "ok": true }))))
        .route("/api/ranking", get(ranking))
        .route("/api/mesa/{code}", get(invitation))
        .route("/ws", get(upgrade))
        .with_state(app);
    let Some(web) = web else { return api };
    // O nome dos arquivos em `assets/` muda com o conteúdo. Os outros, o navegador confere a cada visita.
    api.nest_service("/assets", get_service(files(&web.join("assets"), "public, max-age=31536000, immutable")))
        .fallback_service(files(web, "public, max-age=0"))
}

fn files(dir: &Path, cache: &'static str) -> Router {
    let found = |status: StatusCode| status.is_success() || status == StatusCode::NOT_MODIFIED;
    let header = move |res: &Response<_>| found(res.status()).then_some(HeaderValue::from_static(cache));
    Router::new().fallback_service(ServeDir::new(dir)).layer(SetResponseHeaderLayer::overriding(CACHE_CONTROL, header))
}

async fn ranking(State(App { words, .. }): State<App>, Query(query): Query<HashMap<String, String>>) -> Response {
    let theme = query.get("tema").and_then(|id| theme(id)).filter(|id| *id != MIX);
    match words.ranking(theme).await {
        Ok(rows) => (NO_STORE, Json(rows)).into_response(),
        Err(err) => {
            eprintln!("Falha ao ler o ranking: {err}");
            StatusCode::INTERNAL_SERVER_ERROR.into_response()
        }
    }
}

async fn invitation(
    State(App { tables, .. }): State<App>,
    Segment(code): Segment<String>,
    Query(query): Query<HashMap<String, String>>,
) -> impl IntoResponse {
    // Para a aba de outra versão, toda mesa parece aberta e vazia: com a mesa fechada, a 0.5.0 esconde o aviso de que precisa
    // recarregar a página.
    let outdated = query.get("v").is_none_or(|v| *v != PROTOCOL.to_string());
    let table = if outdated {
        Some(Invitation { host: String::new(), phase: Phase::Lobby, full: false, players: vec![] })
    } else {
        tables.invitation(&code).await
    };
    (NO_STORE, Json(json!({ "table": table })))
}

async fn upgrade(State(App { tables, .. }): State<App>, ws: WebSocketUpgrade) -> Response {
    // O limite do quadro vale já no cabeçalho; o da mensagem, só depois de tudo recebido.
    ws.max_frame_size(MAX_PAYLOAD).max_message_size(MAX_PAYLOAD).on_upgrade(|socket| serve(socket, tables))
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::{TcpListener, TcpStream};
    use tokio::time::timeout;

    use super::*;
    use crate::db::Db;

    fn app() -> App {
        let words = Words::new(Db::lazy("postgres://ninguem@127.0.0.1:1/nada").unwrap(), vec![]);
        App { tables: Tables::new(words.clone(), vec![]), words }
    }

    #[tokio::test]
    async fn so_a_aba_desta_versao_fica_sabendo_que_a_mesa_fechou() {
        let ask = async |v: Option<usize>| {
            let query = v.map(|v| ("v".to_owned(), v.to_string())).into_iter().collect();
            let answer = invitation(State(app()), Segment("BSGS".into()), Query(query)).await.into_response();
            let body = axum::body::to_bytes(answer.into_body(), 1024).await.unwrap();
            serde_json::from_slice::<serde_json::Value>(&body).unwrap()["table"].clone()
        };
        assert!(ask(Some(PROTOCOL)).await.is_null());
        // A 0.5.0 não diz a versão, e só mostra o aviso para recarregar se a mesa parecer aberta.
        for old in [None, Some(PROTOCOL - 1)] {
            assert_eq!(ask(old).await, json!({ "host": "", "phase": "lobby", "full": false, "players": [] }));
        }
    }

    #[tokio::test]
    async fn quadro_grande_demais_e_recusado_pelo_cabecalho() {
        let app = app();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let at = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, router(app, None)).await });

        let mut tcp = TcpStream::connect(at).await.unwrap();
        let hello = "GET /ws HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\
                     Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n";
        tcp.write_all(hello.as_bytes()).await.unwrap();
        let mut answer = [0; 1024];
        let n = tcp.read(&mut answer).await.unwrap();
        assert!(answer[..n].starts_with(b"HTTP/1.1 101"));

        // Texto com máscara, anunciando 1 MB, e nada além do cabeçalho.
        let mut header = vec![0x81, 0xff];
        header.extend((1_u64 << 20).to_be_bytes());
        header.extend([0; 4]);
        tcp.write_all(&header).await.unwrap();
        let closed = timeout(Duration::from_secs(3), tcp.read_to_end(&mut vec![])).await;
        assert!(closed.is_ok(), "o servidor ficou esperando o resto do quadro");
    }
}

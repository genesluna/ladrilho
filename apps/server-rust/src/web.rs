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

use crate::contract::{MIX, theme};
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

async fn invitation(State(App { tables, .. }): State<App>, Segment(code): Segment<String>) -> impl IntoResponse {
    (NO_STORE, Json(json!({ "table": tables.invitation(&code).await })))
}

async fn upgrade(State(App { tables, .. }): State<App>, ws: WebSocketUpgrade) -> Response {
    ws.max_message_size(MAX_PAYLOAD).on_upgrade(|socket| serve(socket, tables))
}

use axum::extract::ws::Message;
use serde_json::Value;

use super::*;
use crate::db::Db;
use crate::words::Words;

/// Mesas de verdade, com um banco que nunca responde: o histórico falha, e o jogo segue.
fn tables() -> Arc<Tables> {
    let db = Db::lazy("postgres://ninguem@127.0.0.1:1/nada").unwrap();
    Tables::new(Words::new(db, vec![]), vec![])
}

fn join(code: Option<&str>, token: Option<&str>) -> Join {
    Join { code: code.map(Into::into), token: token.map(Into::into), name: Some("Ana".into()), ..Join::default() }
}

/// As mensagens que chegaram até agora; um fechamento vira `{"close": código}`.
fn read(inbox: &mut UnboundedReceiver<Message>) -> Vec<Value> {
    let value = |msg| match msg {
        Message::Text(text) => serde_json::from_str(&text).unwrap(),
        Message::Close(Some(frame)) => serde_json::json!({ "close": frame.code }),
        _ => Value::Null,
    };
    std::iter::from_fn(|| inbox.try_recv().ok()).map(value).collect()
}

fn welcome(list: &[Value]) -> (String, String) {
    let msg = list.iter().find(|m| m["t"] == "welcome").unwrap();
    (msg["room"]["code"].as_str().unwrap().into(), msg["token"].as_str().unwrap().into())
}

#[tokio::test(start_paused = true)]
async fn o_token_devolve_o_lugar_e_fecha_a_aba_antiga() {
    let tables = tables();
    let (first, mut old) = Conn::new();
    let seat = tables.join(&first, join(None, None)).await.unwrap();
    let (code, token) = welcome(&read(&mut old));
    let (second, mut new) = Conn::new();
    tables.join(&second, join(Some(&code), Some(&token))).await.unwrap();
    assert_eq!(read(&mut old).last().unwrap()["close"], 4001);
    assert_eq!(welcome(&read(&mut new)), (code.clone(), token));
    // A aba antiga ainda fala, mas o lugar já não é dela.
    seat.drop();
    tokio::time::sleep(Duration::from_secs(60)).await;
    assert_eq!(tables.invitation(&code).await.unwrap().players.len(), 1);
}

#[tokio::test(start_paused = true)]
async fn quem_nao_volta_perde_o_lugar_e_a_mesa_vazia_some() {
    let tables = tables();
    let (conn, mut inbox) = Conn::new();
    let seat = tables.join(&conn, join(None, None)).await.unwrap();
    let (code, token) = welcome(&read(&mut inbox));
    seat.drop();
    tokio::time::sleep(Duration::from_secs(26)).await;
    assert!(tables.invitation(&code).await.unwrap().players.is_empty());
    assert!(tables.open_tokens().is_empty());
    tokio::time::sleep(Duration::from_mins(10)).await;
    assert!(tables.invitation(&code).await.is_none());
    assert!(tables.join(&conn, join(Some(&code), Some(&token))).await.is_none());
    assert_eq!(read(&mut inbox).last().unwrap()["code"], "not-found");
}

#[tokio::test(start_paused = true)]
async fn a_decima_terceira_pessoa_nao_entra() {
    let tables = tables();
    let (host, mut inbox) = Conn::new();
    tables.join(&host, join(None, None)).await.unwrap();
    let (code, _) = welcome(&read(&mut inbox));
    for _ in 1..MAX_PLAYERS {
        assert!(tables.join(&Conn::new().0, join(Some(&code.to_lowercase()), None)).await.is_some());
    }
    let (late, mut inbox) = Conn::new();
    assert!(tables.join(&late, join(Some(&code), None)).await.is_none());
    assert_eq!(read(&mut inbox)[0]["code"], "full");
}

#[tokio::test]
async fn sem_banco_a_rodada_falha_e_a_mesa_continua() {
    let tables = tables();
    let (conn, mut inbox) = Conn::new();
    let seat = tables.join(&conn, join(None, None)).await.unwrap();
    assert!(seat.play(ClientMsg::Start));
    tokio::time::timeout(Duration::from_secs(10), async {
        while !read(&mut inbox).iter().any(|m| m["code"] == "deal") {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    })
    .await
    .unwrap();
    assert!(seat.play(ClientMsg::Chat { text: Some("oi".into()) }));
}

#[test]
fn so_aceita_codigo_de_pessoa_bem_formado() {
    assert!(is_person("abcdefgh-1234_XY"));
    assert!(!is_person("curto") && !is_person("tem espaço no meio"));
}

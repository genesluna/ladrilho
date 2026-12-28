use std::sync::{LazyLock, Mutex};

use axum::extract::ws::Message;
use serde_json::{Value, json};

use super::*;
use crate::contract::{MIX, PageKind, ThemeId};
use crate::db::Db;
use crate::engine::Rng;
use crate::room::MatchRecord;
use crate::tables;
use crate::words::testing::BANK;
use crate::words::{Ask, Library, Words};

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
        Message::Close(Some(frame)) => json!({ "close": frame.code }),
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
    assert!(tables.join(&first, join(None, None)).await.is_none(), "a aba que mandamos fechar não ganha outro lugar");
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

// ---------- quem viu quais palavras ----------

const ANA: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const BIA: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const CAIO: &str = "cccccccccccccccccccccccccccccccc";

/// Duas rodadas diferentes, com as palavras de verdade. Montar uma demora, e por isso os testes dividem as mesmas.
static ROUNDS: LazyLock<Vec<Round>> = LazyLock::new(|| {
    let ask = Ask { themes: vec![MIX], pages: vec![PageKind::Inteira, PageKind::Dividida], level: 2, seen: vec![] };
    (1..20).filter_map(|seed| BANK.round(&ask, &mut Rng::new(seed), &|_| false)).take(2).collect()
});

#[derive(Clone, Debug, PartialEq)]
struct Touch {
    used: Vec<Used>,
    people: Vec<String>,
}

/// No lugar do banco, só anota o que as mesas pediram.
#[derive(Default)]
struct Notes {
    dealt: Mutex<Vec<Vec<String>>>,
    touched: Mutex<Vec<Touch>>,
    votes: Mutex<Vec<(String, String)>>,
}

impl Notes {
    fn dealt(&self) -> Vec<Vec<String>> {
        self.dealt.lock().unwrap().clone()
    }

    fn touched(&self) -> Vec<Touch> {
        self.touched.lock().unwrap().clone()
    }

    /// Só as pessoas de cada anotação do histórico.
    fn viewers(&self) -> Vec<Vec<String>> {
        self.touched().into_iter().map(|t| t.people).collect()
    }

    fn votes(&self) -> Vec<(String, String)> {
        self.votes.lock().unwrap().clone()
    }
}

impl Library for Notes {
    fn round(self: Arc<Self>, _: Vec<ThemeId>, _: Vec<PageKind>, _: u8, people: Vec<String>) -> Drawing {
        let mut dealt = self.dealt.lock().unwrap();
        let round = ROUNDS[dealt.len() % ROUNDS.len()].clone();
        dealt.push(people);
        Box::pin(async { Some(round) })
    }

    fn touch(&self, used: Vec<Used>, people: Vec<String>) {
        self.touched.lock().unwrap().push(Touch { used, people });
    }

    fn rate(&self, person: String, _: Used, _: Vec<ThemeId>, rating: String) {
        self.votes.lock().unwrap().push((person, rating));
    }

    fn opened(&self, _: Used) {}

    fn record(&self, _: MatchRecord) {}
}

/// Um gerador que nunca termina: guarda por onde responderia, e assim se vê quem ainda espera.
#[derive(Default)]
struct Stuck(Mutex<Vec<oneshot::Sender<Option<Round>>>>);

impl Library for Stuck {
    fn round(self: Arc<Self>, _: Vec<ThemeId>, _: Vec<PageKind>, _: u8, _: Vec<String>) -> Drawing {
        let (reply, round) = oneshot::channel();
        self.0.lock().unwrap().push(reply);
        Box::pin(async { round.await.ok()? })
    }

    fn touch(&self, _: Vec<Used>, _: Vec<String>) {}

    fn rate(&self, _: String, _: Used, _: Vec<ThemeId>, _: String) {}

    fn opened(&self, _: Used) {}

    fn record(&self, _: MatchRecord) {}
}

fn noted() -> (Arc<Notes>, Arc<Tables>) {
    let notes = Arc::new(Notes::default());
    (notes.clone(), Tables::new(notes, vec![]))
}

/// Alguém sentado, com tudo o que já recebeu. Soltar a `inbox` é fechar a conexão.
struct Guest {
    seat: tables::Seat,
    inbox: UnboundedReceiver<Message>,
    got: Vec<Value>,
    code: String,
    token: String,
}

impl Guest {
    fn got(&mut self) -> &[Value] {
        self.got.extend(read(&mut self.inbox));
        &self.got
    }

    fn play(&self, msg: ClientMsg) {
        assert!(self.seat.play(msg));
    }
}

/// O código da pessoa passa pela leitura do protocolo, porque o cliente pode mandar qualquer coisa nele.
fn hello(name: &str, person: impl Into<Value>, code: Option<&str>, token: Option<&str>) -> Join {
    let msg = json!({ "name": name, "color": 0, "avatar": 0, "person": person.into() });
    Join { code: code.map(Into::into), token: token.map(Into::into), ..serde_json::from_value(msg).unwrap() }
}

async fn sit(
    tables: &Arc<Tables>,
    name: &str,
    person: impl Into<Value>,
    code: Option<&str>,
    token: Option<&str>,
) -> Guest {
    let (conn, mut inbox) = Conn::new();
    let seat = tables.join(&conn, hello(name, person, code, token)).await.unwrap();
    let got = read(&mut inbox);
    let (code, token) = welcome(&got);
    Guest { seat, inbox, got, code, token }
}

/// Espera as mesas tratarem tudo o que já foi pedido: com o relógio parado, a hora só anda quando ninguém tem o que fazer.
async fn quiet() {
    tokio::time::sleep(Duration::from_millis(1)).await;
}

async fn start(notes: &Notes, host: &Guest) {
    let before = notes.touched().len();
    host.play(ClientMsg::Start);
    quiet().await;
    assert!(notes.touched().len() > before);
}

async fn again(notes: &Notes, host: &Guest) {
    host.play(ClientMsg::Lobby);
    start(notes, host).await;
}

#[tokio::test(start_paused = true)]
async fn o_sorteio_e_o_descanso_recebem_o_codigo_de_quem_esta_na_mesa_sem_repetir_o_de_duas_abas() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let _tab = sit(&tables, "Ana de novo", ANA, Some(&ana.code), None).await;
    let _bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    let _other = sit(&tables, "Outra mesa", CAIO, None, None).await;
    start(&notes, &ana).await;
    assert_eq!(notes.dealt(), [[ANA, BIA]]);
    let touched = notes.touched();
    assert_eq!(touched.len(), 1);
    assert_eq!(touched[0].people, [ANA, BIA]);
    assert!(touched[0].used.len() > 40);
}

#[tokio::test(start_paused = true)]
async fn quem_entra_no_meio_passa_a_ter_visto_o_que_ja_esta_na_mesa() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    start(&notes, &ana).await;
    sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    let touched = notes.touched();
    assert_eq!(touched.len(), 2);
    assert_eq!(touched[1], Touch { used: touched[0].used.clone(), people: vec![BIA.into()] });
}

#[tokio::test(start_paused = true)]
async fn entrar_e_sair_em_laco_com_codigos_novos_nao_enche_o_historico_e_quem_ja_entrou_continua_contando() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    start(&notes, &ana).await;
    let visit = async |person: &str| sit(&tables, "Visita", person, Some(&ana.code), None).await.seat.leave();
    visit(BIA).await;
    for k in 0..200 {
        visit(&format!("{k:032}")).await;
    }
    assert!(notes.viewers().into_iter().flatten().collect::<HashSet<_>>().len() < 60);
    notes.touched.lock().unwrap().clear();
    visit(BIA).await;
    assert_eq!(notes.viewers(), [[BIA]]);
}

#[tokio::test(start_paused = true)]
async fn a_pagina_que_abre_enquanto_a_pessoa_esta_sem_conexao_so_conta_como_vista_quando_ela_volta() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    bia.seat.drop();
    start(&notes, &ana).await;
    assert_eq!(notes.dealt(), [[ANA, BIA]]);
    assert_eq!(notes.viewers(), [[ANA]]);
    let back = sit(&tables, "Bia", BIA, Some(&ana.code), Some(&bia.token)).await;
    let touched = notes.touched();
    assert_eq!(touched[1], Touch { used: touched[0].used.clone(), people: vec![BIA.into()] });
    back.seat.drop();
    sit(&tables, "Bia", BIA, Some(&ana.code), Some(&bia.token)).await;
    assert_eq!(notes.touched().len(), 2);
}

#[tokio::test(start_paused = true)]
async fn a_pagina_que_abre_com_a_conexao_se_fechando_nao_foi_enviada_e_tambem_so_conta_quando_a_pessoa_volta() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let mut bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    let got = bia.got().len();
    // O navegador já pediu para fechar, e o servidor ainda não terminou de fechar.
    bia.inbox.close();
    start(&notes, &ana).await;
    assert_eq!(bia.got().len(), got);
    assert_eq!(notes.viewers(), [[ANA]]);
    bia.seat.drop();
    sit(&tables, "Bia", BIA, Some(&ana.code), Some(&bia.token)).await;
    let touched = notes.touched();
    assert_eq!(touched[1], Touch { used: touched[0].used.clone(), people: vec![BIA.into()] });
}

#[tokio::test(start_paused = true)]
async fn quem_entra_ou_volta_com_a_conexao_ja_se_fechando_nao_ganha_lugar_nem_historico_e_pode_tentar_de_novo() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    bia.seat.drop();
    start(&notes, &ana).await;
    for (person, token) in [(CAIO, None), (BIA, Some(bia.token.as_str()))] {
        let (conn, mut inbox) = Conn::new();
        inbox.close();
        assert!(tables.join(&conn, hello("Alguém", person, Some(&ana.code), token)).await.is_none());
        assert!(read(&mut inbox).is_empty());
    }
    assert_eq!(notes.viewers(), [[ANA]]);
    let back = sit(&tables, "Bia", BIA, Some(&ana.code), Some(&bia.token)).await;
    let hi = back.got.iter().find(|m| m["t"] == "welcome").unwrap();
    assert_eq!(hi["room"]["players"].as_array().unwrap().len(), 2);
    let touched = notes.touched();
    assert_eq!(touched[1], Touch { used: touched[0].used.clone(), people: vec![BIA.into()] });
}

#[tokio::test(start_paused = true)]
async fn quem_perde_uma_rodada_e_volta_na_seguinte_so_viu_a_que_esta_na_mesa() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    bia.seat.drop();
    start(&notes, &ana).await;
    again(&notes, &ana).await;
    sit(&tables, "Bia", BIA, Some(&ana.code), Some(&bia.token)).await;
    assert_eq!(notes.viewers(), [[ANA], [ANA], [BIA]]);
    let touched = notes.touched();
    assert_eq!(touched[2].used, touched[1].used);
    assert_ne!(touched[2].used, touched[0].used);
}

#[tokio::test(start_paused = true)]
async fn quem_nao_volta_a_tempo_nao_viu_a_pagina_e_deixa_de_pesar_no_sorteio() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    start(&notes, &ana).await;
    bia.seat.drop();
    again(&notes, &ana).await;
    tokio::time::sleep(Duration::from_mins(5)).await;
    quiet().await;
    again(&notes, &ana).await;
    assert_eq!(notes.dealt(), [vec![ANA, BIA], vec![ANA, BIA], vec![ANA]]);
    assert_eq!(notes.viewers(), [vec![ANA, BIA], vec![ANA], vec![ANA]]);
}

#[tokio::test(start_paused = true)]
async fn quem_saiu_da_mesa_nao_pesa_no_proximo_sorteio() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    bia.seat.leave();
    start(&notes, &ana).await;
    assert_eq!(notes.dealt(), [[ANA]]);
}

#[tokio::test(start_paused = true)]
async fn codigo_ausente_ou_estranho_vira_um_so_deste_lugar() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", "x'; drop table words", None, None).await;
    let _bia = sit(&tables, "Bia", Value::Null, Some(&ana.code), None).await;
    let _caio = sit(&tables, "Caio", json!({ "length": 32 }), Some(&ana.code), None).await;
    start(&notes, &ana).await;
    let dealt = notes.dealt();
    assert_eq!(dealt[0].iter().collect::<HashSet<_>>().len(), 3);
    for person in &dealt[0] {
        assert!(person.len() == 32 && person.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')), "{person}");
    }
}

#[tokio::test(start_paused = true)]
async fn o_codigo_de_uma_pessoa_nao_chega_a_ninguem() {
    let (notes, tables) = noted();
    let mut ana = sit(&tables, "Ana", ANA, None, None).await;
    let mut bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    start(&notes, &ana).await;
    let sent = json!([ana.got(), bia.got()]).to_string();
    // Sem a partida na lista, a procura abaixo não provaria nada.
    assert_eq!(sent.matches(r#""t":"game""#).count(), 2);
    assert!(!sent.contains(ANA));
    assert!(!sent.contains(BIA));
}

#[tokio::test(start_paused = true)]
async fn o_voto_na_dica_leva_o_codigo_de_quem_votou_e_troca_lo_em_laco_nao_enche_o_banco() {
    let (notes, tables) = noted();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    start(&notes, &ana).await;
    // Sozinha na mesa, o voto dela é a maioria.
    ana.play(ClientMsg::Open { word: Some(0) });
    let vote = |who: &Guest, rating: &str| who.play(ClientMsg::Rate { word: Some(0), rating: Some(rating.into()) });
    vote(&ana, "errada");
    quiet().await;
    assert_eq!(notes.votes(), [(ANA.into(), "errada".into())]);
    for k in 0..200 {
        let guest = sit(&tables, "Visita", format!("{k:032}"), Some(&ana.code), None).await;
        vote(&guest, "boa");
        guest.seat.leave();
    }
    quiet().await;
    assert!(notes.votes().len() < 60);
    vote(&ana, "boa");
    quiet().await;
    assert_eq!(notes.votes().last(), Some(&(ANA.into(), "boa".into())));
}

#[tokio::test(start_paused = true)]
async fn a_mesa_que_esvazia_desiste_da_rodada_e_quem_chega_depois_pode_comecar() {
    let stuck = Arc::new(Stuck::default());
    let tables = Tables::new(stuck.clone(), vec![]);
    let waiting = || stuck.0.lock().unwrap().iter().map(|reply| !reply.is_closed()).collect::<Vec<_>>();
    let ana = sit(&tables, "Ana", ANA, None, None).await;
    let bia = sit(&tables, "Bia", BIA, Some(&ana.code), None).await;
    ana.play(ClientMsg::Start);
    bia.seat.leave();
    quiet().await;
    assert_eq!(waiting(), [true], "ainda há quem espere");
    ana.seat.leave();
    quiet().await;
    assert_eq!(waiting(), [false]);
    let caio = sit(&tables, "Caio", CAIO, Some(&ana.code), None).await;
    caio.play(ClientMsg::Start);
    quiet().await;
    assert_eq!(waiting(), [false, true]);
}

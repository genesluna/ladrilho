//! Os exemplos de `packages/shared/test/messages.ts`, que o TypeScript confere contra os tipos do cliente.
use serde_json::json;

use super::*;

const MESSAGES: &str = include_str!("../../../../packages/shared/test/messages.ts");

/// A lista `export const <name> = [ ... ] satisfies`, que é JSON.
fn samples(name: &str) -> Vec<Value> {
    let (_, from) = MESSAGES.split_once(&format!("export const {name} = ")).unwrap();
    let (list, _) = from.split_once(" satisfies").unwrap();
    serde_json::from_str(list).unwrap_or_else(|err| panic!("{name} não é JSON: {err}"))
}

/// Um por vez, para o erro mostrar só a mensagem que mudou.
fn same<T: Serialize>(name: &str, ours: &[T]) {
    let theirs = samples(name);
    for (ours, theirs) in ours.iter().zip(&theirs) {
        assert_eq!(&serde_json::to_value(ours).unwrap(), theirs);
    }
    assert_eq!(ours.len(), theirs.len(), "{name}");
}

fn ana() -> Player {
    Player {
        id: "p1".into(),
        name: "Ana".into(),
        color: 3,
        avatar: 41,
        score: 90,
        words: 4,
        assists: 2,
        misses: 1,
        online: true,
        voice: Voice::On,
        cursor: None,
    }
}

fn bia() -> Player {
    let (online, voice) = (false, Voice::Off);
    let (id, name) = ("p2".into(), "Bia".into());
    Player { id, name, color: 5, avatar: 0, score: 0, words: 0, assists: 0, misses: 0, online, voice, cursor: None }
}

fn said(id: usize, kind: ChatKind, text: &str) -> ChatMsg {
    ChatMsg { id, kind, from: Some("p1".into()), name: "Ana".into(), color: 3, text: text.into(), word: None }
}

fn vote(ids: &[&str], full: bool, word: Option<usize>) -> Vote {
    Vote { ids: ids.iter().map(|&id| id.into()).collect(), need: 2, full, word, ms: 8000 }
}

/// Uma partida com tudo o que pode faltar presente numa palavra e numa casa, e ausente em outra.
fn game() -> GameView {
    let word = |id, dir, row, col, len, clue: &str| {
        let (clue, answer) = (clue.into(), None);
        WordView { id, dir, row, col, len, on: 0, clue, answer, color: None, opened: None }
    };
    let solved = WordView {
        answer: Some("Açúcar".into()),
        color: Some(3),
        opened: Some(true),
        ..word(1, Dir::D, 0, 1, 4, "Pão de (?)")
    };
    GameView {
        puzzle: PuzzleView {
            pages: vec![PageKind::Inteira, PageKind::Dividida],
            grids: vec![GridView { w: 11, h: 15, page: 0, at: 0 }],
            themes: vec!["dev", "qa"],
            words: vec![word(0, Dir::A, 1, 0, 3, "Abre o arquivo e não mia"), solved],
        },
        cells: vec![
            CellView { i: 11, ch: "C".into(), locked: true, color: Some(3), pen: Some(5), hint: false },
            CellView { i: 12, ch: String::new(), locked: false, color: None, pen: None, hint: true },
        ],
        elapsed: 1234,
        hints: 3,
        wrong: vec![0],
        vote: Some(vote(&["p1"], true, None)),
    }
}

fn blank() -> GameView {
    let puzzle = PuzzleView { pages: vec![PageKind::Dividida], grids: vec![], themes: vec![MIX], words: vec![] };
    GameView { puzzle, cells: vec![], elapsed: 0, hints: 0, wrong: vec![], vote: None }
}

fn room() -> RoomView {
    let cursor = Some(Cursor { cell: 12, dir: Dir::A });
    RoomView {
        code: "BSGS".into(),
        host: "p1".into(),
        phase: Phase::Playing,
        options: Options {
            themes: vec!["dev", "qa"],
            pages: vec![PageKind::Inteira, PageKind::Dividida],
            level: 2,
            scenery: "auto",
            draw: 7,
            allow_hints: true,
            allow_open: false,
        },
        players: vec![Player { voice: Voice::Muted, cursor, ..ana() }, bia()],
        chat: vec![
            said(1, ChatKind::Chat, "oi"),
            ChatMsg { word: Some(0), ..said(2, ChatKind::Help, "Ajuda aqui?") },
            ChatMsg { from: None, name: "A mesa".into(), color: 0, ..said(3, ChatKind::Event, "Bia saiu") },
        ],
        game: Some(game()),
    }
}

/// Tipo de mensagem novo não compila sem passar por aqui: junte também um exemplo dele, dos dois lados.
fn known(msg: &ServerMsg) {
    match msg {
        ServerMsg::Welcome { .. }
        | ServerMsg::Error { .. }
        | ServerMsg::Player { .. }
        | ServerMsg::Left { .. }
        | ServerMsg::Host { .. }
        | ServerMsg::Options(_)
        | ServerMsg::Dealing { .. }
        | ServerMsg::Game { .. }
        | ServerMsg::Page { .. }
        | ServerMsg::Lobby
        | ServerMsg::Cursor { .. }
        | ServerMsg::Cell { .. }
        | ServerMsg::Hint { .. }
        | ServerMsg::Vote { .. }
        | ServerMsg::Verdict { .. }
        | ServerMsg::Finished { .. }
        | ServerMsg::Help { .. }
        | ServerMsg::Chat { .. }
        | ServerMsg::Signal { .. } => {}
    }
}

#[test]
fn o_que_o_servidor_envia_e_o_que_o_cliente_espera() {
    let by = || "p1".to_owned();
    let data = || json!({ "sdp": "v=0" });
    let guess = Verdict {
        word: 0,
        ok: false,
        text: "CAO".into(),
        by: Some(by()),
        name: "Ana".into(),
        color: 3,
        gains: vec![Gain { id: by(), points: 30 }],
        opened: None,
    };
    let given = Verdict {
        word: 1,
        ok: true,
        text: "Açúcar".into(),
        by: None,
        name: "A mesa".into(),
        color: 0,
        gains: vec![],
        opened: Some(true),
    };
    let ice = vec![
        IceServer { urls: json!("stun:exemplo.dev:3478"), username: None, credential: None },
        IceServer {
            urls: json!(["turn:exemplo.dev:3478"]),
            username: Some("ana".into()),
            credential: Some("senha".into()),
        },
    ];
    let options = Options {
        themes: vec![MIX],
        pages: vec![PageKind::Inteira],
        level: 3,
        scenery: "madeira",
        draw: 7,
        allow_hints: false,
        allow_open: true,
    };
    let list = [
        ServerMsg::Welcome { you: by(), token: "segredo".into(), room: Box::new(room()), ice },
        ServerMsg::Error { code: "not-found", text: "Não encontramos essa mesa." },
        ServerMsg::Player { player: ana() },
        ServerMsg::Left { id: "p2".into() },
        ServerMsg::Host { id: by() },
        ServerMsg::Options(options),
        ServerMsg::Dealing { on: true },
        ServerMsg::Game { game: blank() },
        ServerMsg::Page { game: blank() },
        ServerMsg::Lobby,
        ServerMsg::Cursor { id: by(), cell: 12, dir: Dir::D },
        ServerMsg::Cell { cell: 12, ch: "A".into(), by: by() },
        ServerMsg::Hint { cell: 12, ch: "A".into(), by: by(), hints: 2 },
        ServerMsg::Vote { vote: Some(vote(&["p1", "p2"], false, Some(1))) },
        ServerMsg::Verdict { items: vec![guess, given] },
        ServerMsg::Finished { elapsed: 1234 },
        ServerMsg::Help { word: 1, by: by() },
        ServerMsg::Chat { msg: said(4, ChatKind::Chat, "oi") },
        ServerMsg::Signal { from: by(), data: data() },
    ];
    list.iter().for_each(known);
    same("SERVER", &list);

    let face = Face { name: "Ana".into(), color: 3, avatar: 41 };
    same("INVITATION", &[Invitation { host: "Ana".into(), phase: Phase::Lobby, full: false, players: vec![face] }]);
    let (name, color, avatar) = ("Ana".into(), 3, 41);
    same("RANKING", &[RankRow { name, color, avatar, matches: 9, wins: 4, points: 700, words: 60, misses: 5 }]);
}

/// Um campo com outro nome não derruba a mensagem: vira ausente, e o pedido se perde calado. Por isso ela volta a ser JSON
/// e precisa sair inteira.
#[test]
fn o_servidor_entende_tudo_o_que_o_cliente_envia() {
    for sent in samples("CLIENT") {
        let read: ClientMsg = serde_json::from_value(sent.clone()).unwrap_or_else(|err| panic!("{sent}: {err}"));
        assert_eq!(serde_json::to_value(read).unwrap(), sent);
    }
}

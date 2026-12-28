//! O contrato com o cliente, espelho de `packages/shared/src/index.ts`. Mudou lá, muda aqui: `cargo test` compara as listas e as
//! mensagens.
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer, Serialize};
use serde_json::Value;
use unicode_normalization::UnicodeNormalization;

/// Versão da conversa com o cliente. Quando subir está em `packages/shared`.
pub const PROTOCOL: usize = 2;
pub const MAX_PLAYERS: usize = 12;
pub const NAME_MAX: usize = 16;
pub const CHAT_MAX: usize = 240;
pub const PAGES_MAX: usize = 4;
/// Quantas cores e quantos bichos há: na rede só vai o índice.
pub const GLAZES: usize = 12;
pub const ANIMALS: usize = 100;
pub const RATINGS: [&str; 5] = ["boa", "ruim", "confusa", "errada", "tema"];
pub const MIX: &str = "mistura";

/// Os temas, na ordem em que a mesa os mostra.
pub const THEMES: [&str; 19] = [
    MIX,
    "filosofia",
    "ciencia",
    "historiabr",
    "historia",
    "geografia",
    "natureza",
    "arte",
    "musica",
    "literatura",
    "cinema",
    "palavras",
    "brasil",
    "cozinha",
    "esportes",
    "dev",
    "qa",
    "design",
    "gestao",
];
/// Temas do ofício: aparecem dosados na Mistura.
pub const CRAFT_THEMES: [&str; 4] = ["dev", "qa", "design", "gestao"];
pub const SCENERIES: [&str; 8] =
    ["madeira", "praia", "boteco", "revista", "biblioteca", "atelie", "laboratorio", "palco"];

/// Um texto das listas acima. Quem tem um `ThemeId` tem um tema que existe: ele só nasce de `theme()`.
pub type ThemeId = &'static str;

pub fn theme(id: &str) -> Option<ThemeId> {
    THEMES.into_iter().find(|t| *t == id)
}

/// O cenário pedido, ou `auto` para os temas decidirem.
pub fn scenery(id: &str) -> Option<&'static str> {
    SCENERIES.into_iter().chain(["auto"]).find(|s| *s == id)
}

/// Temas da rodada em ordem fixa e sem repetição; vazio ou com Mistura, vale só a Mistura.
pub fn tidy_themes(ids: &[Value]) -> Vec<ThemeId> {
    let out: Vec<ThemeId> = THEMES.into_iter().filter(|t| ids.iter().any(|id| id.as_str() == Some(t))).collect();
    if out.is_empty() || out.contains(&MIX) { vec![MIX] } else { out }
}

/// Tira acentos e cedilha: na grade, "AÇAÍ" vira "ACAI".
pub fn plain(s: &str) -> String {
    let bare = s.nfd().filter(|c| !('\u{300}'..='\u{36f}').contains(c));
    bare.flat_map(char::to_uppercase).filter(char::is_ascii_uppercase).collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Dir {
    /// Horizontal.
    A,
    /// Vertical.
    D,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Voice {
    Off,
    On,
    Muted,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Lobby,
    Playing,
    Finished,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PageKind {
    /// Uma grade em pé.
    Inteira,
    /// Duas grades deitadas.
    Dividida,
}

impl PageKind {
    pub fn id(self) -> &'static str {
        match self {
            PageKind::Inteira => "inteira",
            PageKind::Dividida => "dividida",
        }
    }
    pub fn grids(self) -> usize {
        match self {
            PageKind::Inteira => 1,
            PageKind::Dividida => 2,
        }
    }
    /// Largura e altura de cada grade.
    pub fn size(self) -> (usize, usize) {
        match self {
            PageKind::Inteira => (11, 15),
            PageKind::Dividida => (11, 7),
        }
    }
    /// Letras reveladas a que cada grade dá direito.
    pub fn hints(self) -> usize {
        match self {
            PageKind::Inteira => 3,
            PageKind::Dividida => 2,
        }
    }
}

// ---------- o que sai ----------

#[derive(Clone, Debug, Serialize)]
pub struct WordView {
    pub id: usize,
    pub dir: Dir,
    pub row: usize,
    pub col: usize,
    pub len: usize,
    /// Índice da grade em que está.
    pub on: usize,
    pub clue: String,
    /// Preenchidos só depois que a conferência confirma a palavra.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answer: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<usize>,
    /// A mesa desistiu dela e votou para ver a resposta.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub opened: Option<bool>,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct GridView {
    pub w: usize,
    pub h: usize,
    /// Página a que pertence, a partir de 0.
    pub page: usize,
    /// Número da primeira casa: as casas são contadas em sequência por toda a rodada.
    pub at: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct PuzzleView {
    /// Todas as páginas da rodada, inclusive as que ainda vão abrir.
    pub pages: Vec<PageKind>,
    /// Só as grades e as palavras das páginas já abertas.
    pub grids: Vec<GridView>,
    pub themes: Vec<ThemeId>,
    pub words: Vec<WordView>,
}

#[derive(Clone, Debug, Serialize)]
pub struct CellView {
    pub i: usize,
    pub ch: String,
    pub locked: bool,
    pub color: Option<usize>,
    pub pen: Option<usize>,
    pub hint: bool,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct Cursor {
    pub cell: usize,
    pub dir: Dir,
}

pub type PlayerId = String;

#[derive(Clone, Debug, Serialize)]
pub struct Player {
    pub id: PlayerId,
    pub name: String,
    pub color: usize,
    pub avatar: usize,
    pub score: usize,
    pub words: usize,
    pub assists: usize,
    pub misses: usize,
    pub online: bool,
    pub voice: Voice,
    pub cursor: Option<Cursor>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Vote {
    pub ids: Vec<PlayerId>,
    pub need: usize,
    /// A grade encheu: a conferência acontece sozinha se ninguém mudar nada.
    pub full: bool,
    /// O voto é para ver a resposta desta palavra, e não para conferir.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub word: Option<usize>,
    /// Tempo restante.
    pub ms: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct Gain {
    pub id: PlayerId,
    pub points: usize,
}

/// Resultado de uma palavra na conferência.
#[derive(Clone, Debug, Serialize)]
pub struct Verdict {
    pub word: usize,
    pub ok: bool,
    /// O que estava escrito, ou a grafia com acentos quando acertaram.
    pub text: String,
    /// Quem escreveu a maior parte do palpite.
    pub by: Option<PlayerId>,
    pub name: String,
    pub color: usize,
    pub gains: Vec<Gain>,
    /// A mesa votou para ver a resposta: ninguém acertou.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub opened: Option<bool>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatKind {
    Chat,
    Help,
    Event,
}

#[derive(Clone, Debug, Serialize)]
pub struct ChatMsg {
    pub id: usize,
    pub kind: ChatKind,
    pub from: Option<PlayerId>,
    pub name: String,
    pub color: usize,
    pub text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub word: Option<usize>,
}

#[derive(Clone, Debug, Serialize)]
pub struct GameView {
    pub puzzle: PuzzleView,
    pub cells: Vec<CellView>,
    pub elapsed: u64,
    pub hints: usize,
    /// Palavras que a última conferência derrubou e ninguém mexeu ainda.
    pub wrong: Vec<usize>,
    pub vote: Option<Vote>,
}

/// O que a mesa combinou para a próxima rodada.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Options {
    pub themes: Vec<ThemeId>,
    pub pages: Vec<PageKind>,
    pub level: u8,
    pub scenery: &'static str,
    /// Número sorteado pelo servidor: no automático, decide o cenário da mesa.
    pub draw: usize,
    pub allow_hints: bool,
    pub allow_open: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct RoomView {
    pub code: String,
    pub host: PlayerId,
    pub phase: Phase,
    #[serde(flatten)]
    pub options: Options,
    pub players: Vec<Player>,
    pub chat: Vec<ChatMsg>,
    pub game: Option<GameView>,
}

#[derive(Clone, Debug, Serialize)]
pub struct Face {
    pub name: String,
    pub color: usize,
    pub avatar: usize,
}

/// O que o convite mostra antes de a pessoa entrar.
#[derive(Clone, Debug, Serialize)]
pub struct Invitation {
    pub host: String,
    pub phase: Phase,
    pub full: bool,
    pub players: Vec<Face>,
}

#[derive(Clone, Debug, Serialize)]
pub struct IceServer {
    pub urls: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credential: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum ServerMsg {
    Welcome {
        you: PlayerId,
        token: String,
        room: Box<RoomView>,
        ice: Vec<IceServer>,
    },
    Error {
        code: &'static str,
        text: &'static str,
    },
    Player {
        player: Player,
    },
    Left {
        id: PlayerId,
    },
    Host {
        id: PlayerId,
    },
    Options(Options),
    Dealing {
        on: bool,
    },
    Game {
        game: GameView,
    },
    /// A página atual fechou: a mesma partida, com a próxima página aberta.
    Page {
        game: GameView,
    },
    Lobby,
    Cursor {
        id: PlayerId,
        cell: usize,
        dir: Dir,
    },
    Cell {
        cell: usize,
        ch: String,
        by: PlayerId,
    },
    Hint {
        cell: usize,
        ch: String,
        by: PlayerId,
        hints: usize,
    },
    Vote {
        vote: Option<Vote>,
    },
    Verdict {
        items: Vec<Verdict>,
    },
    Finished {
        elapsed: u64,
    },
    Help {
        word: usize,
        by: PlayerId,
    },
    Chat {
        msg: ChatMsg,
    },
    Signal {
        from: PlayerId,
        data: Value,
    },
}

#[derive(Clone, Debug, Serialize)]
pub struct RankRow {
    pub name: String,
    pub color: i32,
    pub avatar: i32,
    pub matches: i32,
    pub wins: i32,
    pub points: i32,
    pub words: i32,
    pub misses: i32,
}

// ---------- o que chega ----------

/// O que o cliente pede. Todo campo é suspeito: o que vier com o tipo errado chega como `None`, e quem trata decide.
#[derive(Clone, Debug, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(tag = "t", rename_all = "lowercase")]
pub enum ClientMsg {
    Join(Join),
    Leave,
    Look {
        #[serde(default, deserialize_with = "index")]
        color: Option<usize>,
        #[serde(default, deserialize_with = "index")]
        avatar: Option<usize>,
    },
    Options(Asked),
    Start,
    Lobby,
    Cursor {
        #[serde(default, deserialize_with = "index")]
        cell: Option<usize>,
        #[serde(default, deserialize_with = "lenient")]
        dir: Option<Dir>,
    },
    Set {
        #[serde(default, deserialize_with = "index")]
        cell: Option<usize>,
        #[serde(default, deserialize_with = "lenient")]
        ch: Option<String>,
    },
    Hint {
        #[serde(default, deserialize_with = "index")]
        cell: Option<usize>,
    },
    Help {
        #[serde(default, deserialize_with = "index")]
        word: Option<usize>,
    },
    Check,
    Open {
        #[serde(default, deserialize_with = "index")]
        word: Option<usize>,
    },
    Rate {
        #[serde(default, deserialize_with = "index")]
        word: Option<usize>,
        #[serde(default, deserialize_with = "lenient")]
        rating: Option<String>,
    },
    Chat {
        #[serde(default, deserialize_with = "lenient")]
        text: Option<String>,
    },
    Voice {
        #[serde(default, deserialize_with = "lenient")]
        state: Option<Voice>,
    },
    Signal {
        #[serde(default, deserialize_with = "lenient")]
        to: Option<String>,
        #[serde(default)]
        data: Value,
    },
}

#[derive(Clone, Debug, Default, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
pub struct Join {
    /// `PROTOCOL` da aba. Ausente nas da 0.5.0 ou de antes.
    #[serde(default, deserialize_with = "index")]
    pub v: Option<usize>,
    /// Presente, mas com outro tipo, é um código que não existe; ausente, é pedido de mesa nova.
    #[serde(default, deserialize_with = "code")]
    pub code: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub name: Option<String>,
    #[serde(default, deserialize_with = "index")]
    pub color: Option<usize>,
    #[serde(default, deserialize_with = "index")]
    pub avatar: Option<usize>,
    #[serde(default, deserialize_with = "lenient")]
    pub token: Option<String>,
    /// Código do navegador, para saber o que a pessoa já viu. Não vai para os outros nem para o log.
    #[serde(default, deserialize_with = "lenient")]
    pub person: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[cfg_attr(test, derive(Serialize))]
#[serde(rename_all = "camelCase")]
pub struct Asked {
    #[serde(default, deserialize_with = "lenient")]
    pub themes: Option<Vec<Value>>,
    #[serde(default, deserialize_with = "lenient")]
    pub pages: Option<Vec<PageKind>>,
    #[serde(default, deserialize_with = "index")]
    pub level: Option<usize>,
    #[serde(default, deserialize_with = "lenient")]
    pub scenery: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub allow_hints: Option<bool>,
    #[serde(default, deserialize_with = "lenient")]
    pub allow_open: Option<bool>,
}

/// O valor, se ele tem o tipo esperado.
fn lenient<'de, D: Deserializer<'de>, T: DeserializeOwned>(from: D) -> Result<Option<T>, D::Error> {
    Ok(serde_json::from_value(Value::deserialize(from)?).ok())
}

/// Um número inteiro e não negativo. `3.0` também serve: para o JavaScript é o mesmo que `3`.
fn index<'de, D: Deserializer<'de>>(from: D) -> Result<Option<usize>, D::Error> {
    let value = Value::deserialize(from)?.as_f64();
    Ok(value.filter(|x| x.fract() == 0.0 && (0.0..1e9).contains(x)).map(|x| x as usize))
}

fn code<'de, D: Deserializer<'de>>(from: D) -> Result<Option<String>, D::Error> {
    Ok(Some(match Value::deserialize(from)? {
        Value::String(code) => code,
        _ => "?".into(),
    }))
}

#[cfg(test)]
mod samples;

#[cfg(test)]
mod tests {
    use super::*;

    const SHARED: &str = include_str!("../../../packages/shared/src/index.ts");

    /// Os textos entre aspas de `export const <name> = [ ... ]`, depois de `key`.
    fn list(name: &str, key: &str) -> Vec<&'static str> {
        let from = SHARED.find(&format!("export const {name} = [")).unwrap();
        let body = &SHARED[from..][..SHARED[from..].find("\n]").unwrap_or_else(|| SHARED[from..].find(';').unwrap())];
        body.split(key).skip(1).filter_map(|part| part.split('\'').nth(1)).collect()
    }

    #[test]
    fn as_listas_sao_as_mesmas_do_typescript() {
        assert_eq!(list("THEMES", "id:"), THEMES);
        assert_eq!(list("SCENERIES", " id:"), SCENERIES);
        assert_eq!(list("GLAZES", "name:").len(), GLAZES);
        assert_eq!(list("ANIMALS", "\n  ").len(), ANIMALS);
        for (name, value) in [
            ("PROTOCOL", PROTOCOL),
            ("MAX_PLAYERS", MAX_PLAYERS),
            ("NAME_MAX", NAME_MAX),
            ("CHAT_MAX", CHAT_MAX),
            ("PAGES_MAX", PAGES_MAX),
        ] {
            assert!(SHARED.contains(&format!("export const {name} = {value};")), "{name}");
        }
        for (kind, hints) in [(PageKind::Inteira, 3), (PageKind::Dividida, 2)] {
            let (w, h) = kind.size();
            assert!(SHARED.contains(&format!("grids: {}, w: {w}, h: {h}, hints: {hints}", kind.grids())));
        }
    }

    #[test]
    fn tipo_errado_vira_ausente_e_nao_derruba_a_mensagem() {
        let msg = serde_json::from_str(r#"{"t":"set","cell":3.0,"ch":7}"#).unwrap();
        assert!(matches!(msg, ClientMsg::Set { cell: Some(3), ch: None }));
        let msg = serde_json::from_str(r#"{"t":"join","code":null,"name":[]}"#).unwrap();
        assert!(matches!(msg, ClientMsg::Join(Join { code: Some(_), name: None, .. })));
        assert!(serde_json::from_str::<ClientMsg>(r#"{"t":"nada"}"#).is_err());
    }

    #[test]
    fn plain_tira_acentos() {
        assert_eq!(plain("Açaí com pão-de-ló"), "ACAICOMPAODELO");
        assert_eq!(plain("ß"), "SS");
    }
}

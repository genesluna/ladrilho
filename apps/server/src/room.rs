//! Regras de uma mesa, sem saber nada de rede, banco ou relógio: recebe a hora e a mensagem, e devolve efeitos.
use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};

use crate::contract::*;
use crate::engine::Rng;

const LETTER: usize = 10;
const ASSIST: usize = 5;
const CHAT_KEEP: usize = 80;
const VOTE_MS: u64 = 30_000;
const FULL_MS: u64 = 4_000;
/// Quanto a tela leva para mostrar a palavra aberta. Ninguém escreve nesse meio-tempo, e a pausa da conferência só vale depois.
const OPENING_MS: u64 = 3_500;
/// Cor da palavra que ninguém acertou: Ardósia, a mais neutra.
const OPENED: usize = 7;
/// Cor dos avisos da própria mesa no chat.
const TABLE: usize = 5;

/// O que a mesa quer que aconteça lá fora.
#[derive(Debug)]
pub enum Effect {
    Send {
        to: Vec<PlayerId>,
        msg: ServerMsg,
    },
    /// Sorteia e monta uma rodada; a resposta volta por `Room::dealt`.
    Deal {
        themes: Vec<ThemeId>,
        pages: Vec<PageKind>,
        level: u8,
    },
    /// Palavras e dicas que foram à mesa, para demorarem a voltar.
    Shown(Vec<Used>),
    Finished(MatchRecord),
    /// A mesa desistiu desta palavra e viu a resposta.
    Opened(Used),
    Rated {
        player: PlayerId,
        word: Used,
        themes: Vec<ThemeId>,
        rating: String,
    },
}

/// Uma palavra que foi à mesa, com a dica que a trouxe.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize)]
pub struct Used {
    pub grid: String,
    pub clue: String,
}

/// Uma palavra da rodada. Não implementa `Serialize` de propósito: só `view` pode ir para a rede.
#[derive(Clone, Debug)]
pub struct Word {
    pub view: WordView,
    pub grid: String,
    pub full: String,
    pub topic: String,
}

impl Word {
    fn used(&self) -> Used {
        Used { grid: self.grid.clone(), clue: self.view.clue.clone() }
    }
}

/// A rodada inteira, na ordem das páginas.
#[derive(Clone, Debug)]
pub struct Round {
    pub pages: Vec<PageKind>,
    pub themes: Vec<ThemeId>,
    pub grids: Vec<GridView>,
    pub words: Vec<Word>,
}

/// Desempenho por tema da palavra, para o ranking por tópico.
pub type Topics = BTreeMap<String, Topic>;

#[derive(Clone, Copy, Debug, Default, serde::Serialize)]
pub struct Topic {
    pub points: usize,
    pub words: usize,
    pub misses: usize,
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct MatchRecord {
    pub room: String,
    pub themes: Vec<ThemeId>,
    pub pages: Vec<PageKind>,
    pub level: u8,
    pub elapsed: u64,
    pub players: Vec<Record>,
}

#[derive(Clone, Debug, serde::Serialize)]
pub struct Record {
    pub name: String,
    pub color: usize,
    pub avatar: usize,
    pub score: usize,
    pub words: usize,
    pub assists: usize,
    pub misses: usize,
    pub topics: Topics,
}

#[derive(Default)]
struct Cell {
    ch: String,
    by: Option<PlayerId>,
    pen: Option<usize>,
    hint: bool,
    locked: bool,
    color: Option<usize>,
    words: Vec<usize>,
}

struct Game {
    round: Round,
    /// Quantas grades e palavras a mesa já viu. As das páginas fechadas não saem daqui.
    grids: usize,
    words: usize,
    cells: BTreeMap<usize, Cell>,
    solved: BTreeSet<usize>,
    wrong: BTreeSet<usize>,
    topics: HashMap<PlayerId, Topics>,
    hints: usize,
    started_at: u64,
    ended_at: Option<u64>,
}

struct Ballot {
    ids: Vec<PlayerId>,
    full: bool,
    word: Option<usize>,
    until: u64,
}

pub struct Room {
    code: String,
    players: Vec<Player>,
    host: PlayerId,
    phase: Phase,
    options: Options,
    chat: VecDeque<ChatMsg>,
    chat_id: usize,
    game: Option<Game>,
    dealing: bool,
    vote: Option<Ballot>,
    rng: Rng,
    /// A hora que veio com a última chamada, em milissegundos.
    now: u64,
    effects: Vec<Effect>,
}

/// As casas de uma palavra, na ordem das letras.
fn cells_of<'a>(w: &'a WordView, grids: &[GridView]) -> impl Iterator<Item = usize> + use<'a> {
    let g = grids[w.on];
    let step = if w.dir == Dir::A { 1 } else { g.w };
    let start = g.at + w.row * g.w + w.col;
    (0..w.len).map(move |k| start + k * step)
}

impl Game {
    fn new(round: Round, now: u64) -> Self {
        Game {
            round,
            grids: 0,
            words: 0,
            cells: BTreeMap::new(),
            solved: BTreeSet::new(),
            wrong: BTreeSet::new(),
            topics: HashMap::new(),
            hints: 0,
            started_at: now,
            ended_at: None,
        }
    }

    /// As palavras das páginas já abertas.
    fn shown(&self) -> &[Word] {
        &self.round.words[..self.words]
    }

    fn cells_of(&self, id: usize) -> Vec<usize> {
        cells_of(&self.round.words[id].view, &self.round.grids).collect()
    }

    fn filled(&self) -> bool {
        self.cells.values().all(|c| !c.ch.is_empty())
    }

    fn done(&self) -> bool {
        self.solved.len() == self.words
    }

    /// Palavras completas que ainda ninguém confirmou.
    fn guesses(&self) -> Vec<usize> {
        let open = |id: &usize| !self.solved.contains(id) && !self.wrong.contains(id);
        let full = |id: &usize| self.cells_of(*id).iter().all(|i| !self.cells[i].ch.is_empty());
        (0..self.words).filter(open).filter(full).collect()
    }

    /// Abre uma página e devolve as palavras novas.
    fn open_page(&mut self, page: usize) -> Vec<Used> {
        let from = self.words;
        self.grids += self.round.grids.iter().filter(|g| g.page == page).count();
        self.words += self.round.words.iter().filter(|w| self.round.grids[w.view.on].page == page).count();
        for id in from..self.words {
            for i in self.cells_of(id) {
                self.cells.entry(i).or_default().words.push(id);
            }
        }
        self.shown()[from..].iter().map(Word::used).collect()
    }

    fn topic(&mut self, player: &str, word: usize) -> &mut Topic {
        let theme = self.round.words[word].topic.clone();
        self.topics.entry(player.to_owned()).or_default().entry(theme).or_default()
    }

    /// Quantas letras são de cada pessoa que ainda está na mesa, na ordem em que aparecem na palavra.
    fn authors(&self, cells: &[usize], players: &[Player]) -> Vec<(PlayerId, usize)> {
        let mut letters: Vec<(PlayerId, usize)> = Vec::new();
        for by in cells.iter().filter_map(|i| self.cells[i].by.as_ref()) {
            if let Some((_, n)) = letters.iter_mut().find(|(id, _)| id == by) {
                *n += 1;
            } else if players.iter().any(|p| p.id == *by) {
                letters.push((by.clone(), 1));
            }
        }
        letters
    }

    /// Confere uma palavra: confirma e paga, ou marca o erro.
    fn judge(&mut self, id: usize, players: &mut [Player]) -> Verdict {
        let cells = self.cells_of(id);
        let text: String = cells.iter().map(|i| self.cells[i].ch.as_str()).collect();
        let ok = text == self.round.words[id].grid;
        let letters = self.authors(&cells, players);
        // Dono do palpite: quem escreveu mais letras; no empate, quem tem a primeira letra mais adiante na palavra.
        let owner = letters.iter().max_by_key(|(_, n)| *n).map(|(who, _)| who.clone());
        let face = owner.as_ref().and_then(|who| players.iter().find(|p| p.id == *who));
        let (name, color) = face.map_or(("Alguém".to_owned(), 0), |p| (p.name.clone(), p.color));
        let gains = if ok { self.reward(id, color, &cells, letters, owner.as_deref(), players) } else { vec![] };
        if !ok {
            self.blame(id, owner.as_deref(), players);
        }
        let text = if ok { self.round.words[id].full.clone() } else { text };
        Verdict { word: id, ok, text, by: owner, name, color, gains, opened: None }
    }

    /// Paga o dono pela palavra inteira, menos as letras reveladas, e os outros pelas que escreveram.
    fn reward(
        &mut self,
        id: usize,
        color: usize,
        cells: &[usize],
        letters: Vec<(PlayerId, usize)>,
        owner: Option<&str>,
        players: &mut [Player],
    ) -> Vec<Gain> {
        self.solved.insert(id);
        let word = &mut self.round.words[id];
        word.view.answer = Some(word.full.clone());
        word.view.color = Some(color);
        let Some(owner) = owner else { return vec![] };
        let own = cells.iter().filter(|i| !self.cells[i].hint).count();
        let mut gains = vec![Gain { id: owner.to_owned(), points: own * LETTER }];
        self.topic(owner, id).words += 1;
        for (who, n) in letters.into_iter().filter(|(who, _)| who != owner) {
            gains.push(Gain { id: who, points: n * ASSIST });
        }
        for gain in &gains {
            self.topic(&gain.id, id).points += gain.points;
            let Some(p) = players.iter_mut().find(|p| p.id == gain.id) else { continue };
            p.score += gain.points;
            if p.id == owner {
                p.words += 1;
            } else {
                p.assists += gain.points / ASSIST;
            }
        }
        gains
    }

    fn blame(&mut self, id: usize, owner: Option<&str>, players: &mut [Player]) {
        self.wrong.insert(id);
        let Some(p) = players.iter_mut().find(|p| Some(p.id.as_str()) == owner) else { return };
        p.misses += 1;
        self.topic(&p.id, id).misses += 1;
    }

    fn lock(&mut self, id: usize, color: usize) {
        for i in self.cells_of(id) {
            let c = self.cells.entry(i).or_default();
            c.locked = true;
            c.color.get_or_insert(color);
        }
    }

    /// Põe a resposta na grade. Ninguém pontua por ela, e as letras servem aos cruzamentos.
    fn give_up(&mut self, id: usize) {
        let letters: Vec<char> = self.round.words[id].grid.chars().collect();
        for (i, letter) in self.cells_of(id).into_iter().zip(letters) {
            let c = self.cells.entry(i).or_default();
            if !c.ch.starts_with(letter) {
                (c.ch, c.by, c.pen, c.hint) = (letter.to_string(), None, None, true);
                for cross in &c.words {
                    self.wrong.remove(cross);
                }
            }
            c.locked = true;
        }
        self.wrong.remove(&id);
        self.solved.insert(id);
        let word = &mut self.round.words[id];
        word.view.answer = Some(word.full.clone());
        word.view.opened = Some(true);
    }
}

impl Room {
    pub fn new(code: String, seed: u32) -> Self {
        let mut rng = Rng::new(seed);
        let options = Options {
            themes: vec![MIX],
            pages: vec![PageKind::Inteira, PageKind::Dividida],
            level: 2,
            scenery: "auto",
            draw: rng.dice(SCENERIES.len()),
            allow_hints: true,
            allow_open: true,
        };
        Room {
            code,
            players: vec![],
            host: String::new(),
            phase: Phase::Lobby,
            options,
            chat: VecDeque::new(),
            chat_id: 0,
            game: None,
            dealing: false,
            vote: None,
            rng,
            now: 0,
            effects: vec![],
        }
    }

    /// Tira da mesa o que ela pediu desde a última vez.
    pub fn take_effects(&mut self) -> Vec<Effect> {
        std::mem::take(&mut self.effects)
    }

    // ---------- pessoas ----------

    pub fn is_full(&self) -> bool {
        self.players.len() >= MAX_PLAYERS
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    fn player(&self, id: &str) -> Option<&Player> {
        self.players.iter().find(|p| p.id == id)
    }

    pub fn add(&mut self, now: u64, id: &str, name: Option<&str>, color: Option<usize>, avatar: Option<usize>) {
        self.now = now;
        let name = clean(name.unwrap_or_default(), NAME_MAX);
        let player = Player {
            id: id.to_owned(),
            name: if name.is_empty() { "Visitante".into() } else { name },
            color: self.free(|p| p.color, color, GLAZES, id),
            avatar: self.free(|p| p.avatar, avatar, ANIMALS, id),
            score: 0,
            words: 0,
            assists: 0,
            misses: 0,
            online: true,
            voice: Voice::Off,
            cursor: None,
        };
        self.players.push(player.clone());
        // A primeira pessoa, ou a primeira a chegar depois que não sobrou ninguém conectado.
        if !self.player(&self.host).is_some_and(|p| p.online) {
            self.host = id.to_owned();
        }
        self.others(id, ServerMsg::Player { player: player.clone() });
        self.event(&player, "sentou à mesa");
    }

    /// Cor e bicho são únicos na mesa: se o pedido já tem dono, sai o próximo livre.
    fn free(&self, what: fn(&Player) -> usize, wanted: Option<usize>, total: usize, except: &str) -> usize {
        let from = wanted.filter(|x| *x < total).unwrap_or(0);
        let taken = |x: &usize| self.players.iter().any(|p| p.id != except && what(p) == *x);
        (from..total).chain(0..from).find(|x| !taken(x)).unwrap_or(from)
    }

    pub fn set_online(&mut self, now: u64, id: &str, online: bool) {
        self.now = now;
        let Some(p) = self.players.iter_mut().find(|p| p.id == id) else { return };
        p.online = online;
        if !online {
            p.voice = Voice::Off;
            p.cursor = None;
        }
        let player = p.clone();
        self.others(id, ServerMsg::Player { player });
        self.rehost();
        self.recount();
    }

    pub fn remove(&mut self, now: u64, id: &str) {
        self.now = now;
        let Some(at) = self.players.iter().position(|p| p.id == id) else { return };
        let player = self.players.remove(at);
        self.all(ServerMsg::Left { id: id.to_owned() });
        self.event(&player, "deixou a mesa");
        self.rehost();
        self.recount();
    }

    fn rehost(&mut self) {
        if self.player(&self.host).is_some_and(|p| p.online) {
            return;
        }
        if let Some(next) = self.players.iter().find(|p| p.online).map(|p| p.id.clone()) {
            self.host.clone_from(&next);
            self.all(ServerMsg::Host { id: next });
        }
    }

    /// O que está à vista nas páginas já abertas. Tem as respostas: não sai do servidor.
    pub fn shown(&self) -> Vec<Used> {
        self.game.iter().flat_map(|g| g.shown()).map(Word::used).collect()
    }

    /// Para quem recebeu o convite saber de quem é a mesa.
    pub fn invitation(&self) -> Invitation {
        let face = |p: &Player| Face { name: p.name.clone(), color: p.color, avatar: p.avatar };
        Invitation {
            host: self.player(&self.host).map(|p| p.name.clone()).unwrap_or_default(),
            phase: self.phase,
            full: self.is_full(),
            players: self.players.iter().filter(|p| p.online).map(face).collect(),
        }
    }

    /// A mesa inteira, como estava na última chamada: os tempos contam até ali.
    pub fn view(&self) -> RoomView {
        RoomView {
            code: self.code.clone(),
            host: self.host.clone(),
            phase: self.phase,
            options: self.options.clone(),
            players: self.players.clone(),
            chat: self.chat.iter().cloned().collect(),
            game: self.game_view(),
        }
    }

    // ---------- mensagens ----------

    pub fn handle(&mut self, now: u64, id: &str, msg: ClientMsg) {
        self.now = now;
        let Some(at) = self.players.iter().position(|p| p.id == id) else { return };
        match msg {
            ClientMsg::Look { color, avatar } => self.look(at, color, avatar),
            ClientMsg::Options(asked) => self.set_options(id, asked),
            ClientMsg::Start => {
                if id == self.host && self.phase != Phase::Playing {
                    self.start();
                }
            }
            ClientMsg::Lobby => self.back_to_lobby(id),
            ClientMsg::Cursor { cell: Some(cell), dir: Some(dir) } => self.move_cursor(at, Cursor { cell, dir }),
            ClientMsg::Set { cell: Some(cell), ch } => {
                let ch = plain(&ch.unwrap_or_default()).chars().next().map(String::from).unwrap_or_default();
                self.set_letter(at, cell, ch);
            }
            ClientMsg::Hint { cell: Some(cell) } => self.hint(id, cell),
            ClientMsg::Help { word: Some(word) } => self.ask_help(at, word),
            ClientMsg::Check => self.ask_check(id),
            ClientMsg::Open { word: Some(word) } => self.ask_open(id, word),
            ClientMsg::Rate { word: Some(word), rating: Some(rating) } => self.rate(id, word, rating),
            ClientMsg::Chat { text: Some(text) } => self.talk(at, &text),
            ClientMsg::Voice { state: Some(state) } => {
                self.players[at].voice = state;
                self.tell_player(at);
            }
            ClientMsg::Signal { to: Some(to), data } => self.relay(id, to, data),
            // `Join` e `Leave` são da mesa física, em `table.rs`. O resto veio sem um campo de que precisa.
            _ => {}
        }
    }

    fn tell_player(&mut self, at: usize) {
        self.all(ServerMsg::Player { player: self.players[at].clone() });
    }

    fn look(&mut self, at: usize, color: Option<usize>, avatar: Option<usize>) {
        // No meio da partida a cor já está nas letras escritas.
        if self.phase == Phase::Playing {
            return;
        }
        let id = self.players[at].id.clone();
        self.players[at].color = self.free(|p| p.color, color, GLAZES, &id);
        self.players[at].avatar = self.free(|p| p.avatar, avatar, ANIMALS, &id);
        self.tell_player(at);
    }

    fn back_to_lobby(&mut self, id: &str) {
        if id != self.host || self.phase == Phase::Lobby || self.dealing {
            return;
        }
        self.close_vote();
        self.phase = Phase::Lobby;
        self.game = None;
        self.redraw();
        self.all(ServerMsg::Lobby);
    }

    fn move_cursor(&mut self, at: usize, cursor: Cursor) {
        if !self.game.as_ref().is_some_and(|g| g.cells.contains_key(&cursor.cell)) {
            return;
        }
        self.players[at].cursor = Some(cursor);
        let id = self.players[at].id.clone();
        self.others(&id.clone(), ServerMsg::Cursor { id, cell: cursor.cell, dir: cursor.dir });
    }

    fn ask_help(&mut self, at: usize, word: usize) {
        if !self.game.as_ref().is_some_and(|g| word < g.words && !g.solved.contains(&word)) {
            return;
        }
        let Player { id, name, color, .. } = self.players[at].clone();
        self.all(ServerMsg::Help { word, by: id.clone() });
        self.say(ChatKind::Help, Some(id), name, color, "pediu ajuda com".into(), Some(word));
    }

    fn talk(&mut self, at: usize, raw: &str) {
        let text = clean(raw, CHAT_MAX);
        if !text.is_empty() {
            let Player { id, name, color, .. } = self.players[at].clone();
            self.say(ChatKind::Chat, Some(id), name, color, text, None);
        }
    }

    /// Leva a conversa da voz de um navegador ao outro, sem olhar o que há nela.
    fn relay(&mut self, from: &str, to: PlayerId, data: serde_json::Value) {
        if to != from && self.player(&to).is_some_and(|p| p.online) {
            self.effects.push(Effect::Send { to: vec![to], msg: ServerMsg::Signal { from: from.to_owned(), data } });
        }
    }

    fn set_options(&mut self, id: &str, asked: Asked) {
        if id != self.host || self.phase == Phase::Playing || self.dealing {
            return;
        }
        let (Some(themes), Some(pages)) = (asked.themes, asked.pages) else { return };
        if !(1..=PAGES_MAX).contains(&pages.len()) {
            return;
        }
        let now = &mut self.options;
        now.themes = tidy_themes(&themes);
        now.pages = pages;
        if let Some(level @ 1..=3) = asked.level {
            now.level = level as u8;
        }
        now.scenery = asked.scenery.and_then(|s| scenery(&s)).unwrap_or(now.scenery);
        now.allow_hints = asked.allow_hints.unwrap_or(now.allow_hints);
        now.allow_open = asked.allow_open.unwrap_or(now.allow_open);
        self.tell_options();
    }

    fn tell_options(&mut self) {
        self.all(ServerMsg::Options(self.options.clone()));
    }

    /// O passo nunca completa a volta: entre todos os cenários, o mesmo não sai duas vezes seguidas.
    fn redraw(&mut self) {
        self.options.draw += 1 + self.rng.dice(SCENERIES.len() - 1);
        self.tell_options();
    }

    // ---------- partida ----------

    /// Já pediram a rodada, e ela ainda não chegou?
    pub fn dealing(&self) -> bool {
        self.dealing
    }

    /// Os temas, as páginas e o nível da próxima rodada. Durante a partida não há próxima: as opções ainda podem mudar.
    pub fn plan(&self) -> Option<(Vec<ThemeId>, Vec<PageKind>, u8)> {
        let Options { themes, pages, level, .. } = &self.options;
        (self.phase != Phase::Playing).then(|| (themes.clone(), pages.clone(), *level))
    }

    /// Pede uma rodada. A mesa continua viva enquanto ela é montada, e a resposta chega por `dealt`.
    pub fn start(&mut self) {
        if self.dealing {
            return;
        }
        self.dealing = true;
        self.all(ServerMsg::Dealing { on: true });
        let Options { themes, pages, level, .. } = self.options.clone();
        self.effects.push(Effect::Deal { themes, pages, level });
    }

    /// A rodada ficou pronta, ou não deu para montá-la.
    pub fn dealt(&mut self, now: u64, round: Option<Round>) {
        self.now = now;
        if let Some(round) = round {
            self.begin(round);
        } else {
            self.all(ServerMsg::Dealing { on: false });
            let text = "Não foi possível montar a grade. Tente de novo.";
            let msg = ServerMsg::Error { code: "deal", text };
            self.effects.push(Effect::Send { to: vec![self.host.clone()], msg });
        }
        self.dealing = false;
    }

    fn begin(&mut self, round: Round) {
        // Quem vem da sala de espera já viu o cenário: só muda para quem joga de novo direto.
        if self.phase == Phase::Finished {
            self.redraw();
        }
        self.game = Some(Game::new(round, self.now));
        self.open_page(0);
        self.phase = Phase::Playing;
        for at in 0..self.players.len() {
            let p = &mut self.players[at];
            (p.score, p.words, p.assists, p.misses, p.cursor) = (0, 0, 0, 0, None);
            self.tell_player(at);
        }
        if let Some(game) = self.game_view() {
            self.all(ServerMsg::Game { game });
        }
    }

    /// Põe na mesa uma página da rodada, com as dicas a que ela dá direito.
    fn open_page(&mut self, page: usize) {
        let Some(g) = &mut self.game else { return };
        let fresh = g.open_page(page);
        let kind = g.round.pages[page];
        if self.options.allow_hints {
            g.hints += kind.hints() * kind.grids();
        }
        self.effects.push(Effect::Shown(fresh));
    }

    /// A página fechou: abre a próxima ou, se era a última, termina a partida.
    fn turn_page(&mut self) {
        let Some(g) = &self.game else { return };
        let (next, total) = (g.round.grids[g.grids - 1].page + 1, g.round.pages.len());
        if next >= total {
            return self.finish();
        }
        self.open_page(next);
        for p in &mut self.players {
            p.cursor = None;
        }
        if let Some(game) = self.game_view() {
            self.all(ServerMsg::Page { game });
        }
        let text = format!("completa. Agora, a {} de {total}", next + 1);
        self.say(ChatKind::Event, None, format!("Página {next}"), TABLE, text, None);
    }

    fn set_letter(&mut self, at: usize, i: usize, ch: String) {
        if self.phase != Phase::Playing {
            return;
        }
        let Some(cell) = self.game.as_mut().and_then(|g| g.cells.get_mut(&i)) else { return };
        let Player { id, color, .. } = &self.players[at];
        if cell.locked {
            // Corrige a tela de quem digitou enquanto a palavra era resolvida.
            let by = cell.by.clone().unwrap_or_else(|| id.clone());
            let msg = ServerMsg::Cell { cell: i, ch: cell.ch.clone(), by };
            self.effects.push(Effect::Send { to: vec![id.clone()], msg });
            return;
        }
        let by = id.clone();
        cell.by = (!ch.is_empty()).then(|| by.clone());
        cell.pen = (!ch.is_empty()).then_some(*color);
        cell.ch.clone_from(&ch);
        self.all(ServerMsg::Cell { cell: i, ch, by });
        self.touched(i);
    }

    fn hint(&mut self, id: &str, i: usize) {
        if self.phase != Phase::Playing {
            return;
        }
        let Some(g) = self.game.as_mut().filter(|g| g.hints > 0) else { return };
        let Some(word) = g.cells.get(&i).filter(|c| !c.locked).map(|c| c.words[0]) else { return };
        let Some(k) = g.cells_of(word).iter().position(|x| *x == i) else { return };
        let ch = g.round.words[word].grid[k..=k].to_owned();
        let cell = g.cells.entry(i).or_default();
        (cell.by, cell.pen, cell.hint, cell.locked) = (None, None, true, true);
        cell.ch.clone_from(&ch);
        g.hints -= 1;
        let hints = g.hints;
        self.all(ServerMsg::Hint { cell: i, ch, by: id.to_owned(), hints });
        self.touched(i);
    }

    /// Uma casa mudou: some a marca de erro, e a grade pode ter acabado de encher ou de abrir.
    fn touched(&mut self, i: usize) {
        let Some(Game { cells, wrong, .. }) = &mut self.game else { return };
        for id in &cells[&i].words {
            wrong.remove(id);
        }
        if self.vote.as_ref().is_some_and(|v| v.full) {
            self.close_vote();
        }
        if self.game.as_ref().is_some_and(Game::filled) {
            self.open_vote(true, None, 0);
        }
    }

    // ---------- conferência ----------

    fn need(&self) -> usize {
        self.players.iter().filter(|p| p.online).count() / 2 + 1
    }

    fn ask_check(&mut self, id: &str) {
        let busy = self.vote.as_ref().is_some_and(|v| v.full || v.word.is_some());
        let some = self.game.as_ref().is_some_and(|g| !g.guesses().is_empty());
        if self.phase == Phase::Playing && !busy && some {
            self.support(id, None);
        }
    }

    /// Ver a resposta de uma palavra: só com a maioria, porque não tem volta.
    fn ask_open(&mut self, id: &str, word: usize) {
        let open = self.game.as_ref().is_some_and(|g| word < g.words && !g.solved.contains(&word));
        let busy = self.vote.as_ref().is_some_and(|v| v.word != Some(word));
        if self.options.allow_open && self.phase == Phase::Playing && open && !busy {
            self.support(id, Some(word));
        }
    }

    /// Junta um voto ao pedido em aberto, ou abre um.
    fn support(&mut self, id: &str, word: Option<usize>) {
        if self.vote.is_none() {
            self.open_vote(false, word, 0);
        }
        if let Some(vote) = self.vote.as_mut().filter(|v| v.ids.iter().all(|x| x != id)) {
            vote.ids.push(id.to_owned());
        }
        self.recount();
    }

    /// Só a palavra já resolvida: antes disso, julgar a dica diria algo sobre a resposta.
    fn rate(&mut self, id: &str, word: usize, rating: String) {
        let Some(g) = &self.game else { return };
        if g.solved.contains(&word) && RATINGS.contains(&rating.as_str()) {
            let (word, themes) = (g.round.words[word].used(), g.round.themes.clone());
            self.effects.push(Effect::Rated { player: id.to_owned(), word, themes, rating });
        }
    }

    /// A mesa desistiu desta palavra.
    fn open_word(&mut self, id: usize) {
        let Some(g) = &mut self.game else { return };
        g.give_up(id);
        let word = &g.round.words[id];
        let (used, full) = (word.used(), word.full.clone());
        let (done, again) = (g.done(), g.filled() && !g.guesses().is_empty());
        let text = format!("quis ver a resposta de \"{}\": {full}", used.clue);
        self.effects.push(Effect::Opened(used));
        let (name, opened) = ("A mesa".to_owned(), Some(true));
        let item = Verdict { word: id, ok: true, text: full, by: None, name, color: OPENED, gains: vec![], opened };
        self.all(ServerMsg::Verdict { items: vec![item] });
        self.say(ChatKind::Event, None, "A mesa".into(), TABLE, text, None);
        if done {
            self.turn_page();
        } else if again {
            self.open_vote(true, None, OPENING_MS);
        }
    }

    fn open_vote(&mut self, full: bool, word: Option<usize>, wait: u64) {
        let until = self.now + wait + if full { FULL_MS } else { VOTE_MS };
        self.vote = Some(Ballot { ids: vec![], full, word, until });
        if full {
            self.all(ServerMsg::Vote { vote: self.vote_view() });
        }
    }

    fn close_vote(&mut self) {
        if self.vote.take().is_some() {
            self.all(ServerMsg::Vote { vote: None });
        }
    }

    /// Quando a mesa precisa ser acordada, se ninguém disser nada antes.
    pub fn deadline(&self) -> Option<u64> {
        self.vote.as_ref().map(|v| v.until)
    }

    /// O tempo passou: o voto pode ter vencido.
    pub fn tick(&mut self, now: u64) {
        self.now = now;
        let Some(full) = self.vote.as_ref().filter(|v| v.until <= now).map(|v| v.full) else { return };
        self.close_vote();
        if full {
            self.judge();
        }
    }

    fn recount(&mut self) {
        let Some(vote) = self.vote.as_ref().filter(|v| !v.full) else { return };
        let yes = vote.ids.iter().filter(|id| self.player(id).is_some_and(|p| p.online)).count();
        let word = vote.word;
        if yes < self.need() {
            return self.all(ServerMsg::Vote { vote: self.vote_view() });
        }
        self.close_vote();
        match word {
            Some(id) => self.open_word(id),
            None => self.judge(),
        }
    }

    fn vote_view(&self) -> Option<Vote> {
        let v = self.vote.as_ref()?;
        let ms = v.until.saturating_sub(self.now);
        Some(Vote { ids: v.ids.clone(), need: self.need(), full: v.full, word: v.word, ms })
    }

    /// A hora da verdade: confirma as certas, marca as erradas e conta os pontos.
    fn judge(&mut self) {
        let Some(g) = &mut self.game else { return };
        let items: Vec<Verdict> = g.guesses().into_iter().map(|id| g.judge(id, &mut self.players)).collect();
        if items.is_empty() {
            return;
        }
        // Só trava depois de julgar tudo, para a autoria das letras valer nos dois sentidos.
        for item in items.iter().filter(|i| i.ok) {
            g.lock(item.word, item.color);
        }
        let done = g.done();
        self.all(ServerMsg::Verdict { items: items.clone() });
        for at in 0..self.players.len() {
            self.tell_player(at);
        }
        self.report(items);
        if done {
            self.turn_page();
        }
    }

    /// Conta no chat quantas estavam certas e quem jurava o quê nas erradas.
    fn report(&mut self, items: Vec<Verdict>) {
        let (right, wrong): (Vec<Verdict>, Vec<Verdict>) = items.into_iter().partition(|i| i.ok);
        let count = |n: usize, one: &str| match n {
            0 => None,
            1 => Some(format!("1 {one}")),
            _ => Some(format!("{n} {one}s")),
        };
        let parts: Vec<String> =
            [count(right.len(), "certa"), count(wrong.len(), "errada")].into_iter().flatten().collect();
        self.say(ChatKind::Event, None, "Conferência".into(), TABLE, parts.join(" e "), None);
        for Verdict { word, by, name, color, text, .. } in wrong {
            let Some(g) = &self.game else { return };
            let text = format!("jurava que \"{}\" era {text}", g.round.words[word].view.clue);
            self.say(ChatKind::Event, by, name, color, text, None);
        }
    }

    fn finish(&mut self) {
        let Some(g) = &mut self.game else { return };
        self.phase = Phase::Finished;
        g.ended_at = Some(self.now);
        let elapsed = self.now - g.started_at;
        let record = |p: &Player| Record {
            name: p.name.clone(),
            color: p.color,
            avatar: p.avatar,
            score: p.score,
            words: p.words,
            assists: p.assists,
            misses: p.misses,
            topics: g.topics.get(&p.id).cloned().unwrap_or_default(),
        };
        let record = MatchRecord {
            room: self.code.clone(),
            themes: g.round.themes.clone(),
            pages: g.round.pages.clone(),
            level: self.options.level,
            elapsed,
            players: self.players.iter().map(record).collect(),
        };
        self.all(ServerMsg::Finished { elapsed });
        self.effects.push(Effect::Finished(record));
    }

    fn game_view(&self) -> Option<GameView> {
        let g = self.game.as_ref()?;
        let cell = |(i, c): (&usize, &Cell)| CellView {
            i: *i,
            ch: c.ch.clone(),
            locked: c.locked,
            color: c.color,
            pen: c.pen,
            hint: c.hint,
        };
        Some(GameView {
            puzzle: PuzzleView {
                pages: g.round.pages.clone(),
                grids: g.round.grids[..g.grids].to_vec(),
                themes: g.round.themes.clone(),
                words: g.shown().iter().map(|w| w.view.clone()).collect(),
            },
            cells: g.cells.iter().map(cell).collect(),
            elapsed: g.ended_at.unwrap_or(self.now) - g.started_at,
            hints: g.hints,
            wrong: g.wrong.iter().copied().collect(),
            vote: self.vote_view(),
        })
    }

    // ---------- envio ----------

    fn event(&mut self, p: &Player, text: &str) {
        self.say(ChatKind::Event, Some(p.id.clone()), p.name.clone(), p.color, text.into(), None);
    }

    fn say(
        &mut self,
        kind: ChatKind,
        from: Option<PlayerId>,
        name: String,
        color: usize,
        text: String,
        word: Option<usize>,
    ) {
        self.chat_id += 1;
        let msg = ChatMsg { id: self.chat_id, kind, from, name, color, text, word };
        if self.chat.len() == CHAT_KEEP {
            self.chat.pop_front();
        }
        self.chat.push_back(msg.clone());
        self.all(ServerMsg::Chat { msg });
    }

    fn all(&mut self, msg: ServerMsg) {
        self.others("", msg);
    }

    fn others(&mut self, id: &str, msg: ServerMsg) {
        let to = self.players.iter().filter(|p| p.online && p.id != id).map(|p| p.id.clone()).collect();
        self.effects.push(Effect::Send { to, msg });
    }
}

/// Uma linha só, sem caracteres de controle nem os que invertem o sentido do texto.
fn clean(raw: &str, max: usize) -> String {
    let odd = |c: char| matches!(c, '\u{0}'..='\u{1f}' | '\u{7f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}' | '\u{feff}');
    let spaced: String = raw.chars().map(|c| if odd(c) { ' ' } else { c }).collect();
    let words: Vec<&str> = spaced.split_whitespace().collect();
    words.join(" ").chars().take(max).collect()
}

#[cfg(test)]
mod tests;

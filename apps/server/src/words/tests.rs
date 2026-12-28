use std::cell::Cell;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::slice::from_ref;

use super::files::{Entry, read_words};
use super::*;
use crate::contract::{CRAFT_THEMES, MIX};
use crate::db::Review;
use crate::db::testing::TestDb;
use crate::engine::Rng;
use crate::room::{Record, Topic, Topics};

/// Quem joga nestes testes, salvo quando o teste diz outra pessoa.
const US: &[&str] = &["nós"];
/// Um dia, na unidade em que `age` recua o relógio.
const DAY: i32 = 24;

type Files = BTreeMap<String, Vec<Entry>>;

/// Uma palavra sorteada, já com a dica escolhida.
struct Dealt {
    grid: String,
    clue: String,
    theme: String,
    level: u8,
    fit: f64,
}

struct Deal {
    main: Vec<Dealt>,
    filler: Vec<Dealt>,
}

impl Deal {
    fn find(&self, grid: &str) -> &Dealt {
        self.main.iter().chain(&self.filler).find(|d| d.grid == grid).unwrap()
    }
}

/// Um banco só do teste, já com as palavras do jogo.
struct Desk {
    test: TestDb,
    files: Files,
    seed: Cell<u32>,
}

impl Desk {
    async fn new() -> Self {
        let desk =
            Desk { test: TestDb::new().await, files: read_words().unwrap().into_iter().collect(), seed: Cell::new(0) };
        desk.seed(&desk.files).await;
        desk
    }

    /// Carrega os arquivos e diz quantas dicas ficaram ativas.
    async fn seed(&self, files: &Files) -> usize {
        for (theme, list) in files {
            self.test.db.seed(theme, list).await.unwrap();
        }
        self.test.db.clues().await.unwrap().len()
    }

    fn total(&self) -> usize {
        self.files.values().map(Vec::len).sum()
    }

    /// Recarrega um tema como se o arquivo dele tivesse também estas dicas, com o nível, para a palavra ZZZ.
    async fn plant(&self, theme: &str, own: &[(&str, u8)]) {
        let own = own.iter().map(|&(clue, level)| Entry {
            answer: "Zzz".into(),
            grid: "ZZZ".into(),
            clue: clue.into(),
            level,
        });
        let list: Vec<Entry> = self.files[theme].iter().cloned().chain(own).collect();
        self.test.db.seed(theme, &list).await.unwrap();
    }

    async fn deal(&self, themes: &[ThemeId], level: u8, people: &[&str]) -> Deal {
        let bank = Bank::new(self.test.db.clues().await.unwrap());
        let seen = self.test.db.seen(&names(people)).await.unwrap();
        // Cada sorteio com a sua semente: variam entre si, e a falha se repete.
        self.seed.set(self.seed.get() + 1);
        let ask = Ask { themes: themes.to_vec(), pages: vec![], level, seen };
        let picks = bank.draw(&ask, &mut Rng::new(self.seed.get()));
        assert!(picks.is_sorted_by_key(|p| !p.main), "as do tema vêm primeiro");
        let (main, filler): (Vec<_>, Vec<_>) = picks.into_iter().partition(|p| p.main);
        let dealt = |list: Vec<bank::Pick>| {
            let one = |p: bank::Pick| {
                let c = &bank.clues[p.clue];
                Dealt { grid: c.grid.clone(), clue: c.clue.clone(), theme: c.theme.clone(), level: c.level, fit: p.fit }
            };
            list.into_iter().map(one).collect()
        };
        Deal { main: dealt(main), filler: dealt(filler) }
    }

    /// Preferência da palavra, para nós, numa partida de nível médio.
    async fn fit(&self, theme: ThemeId, grid: &str) -> f64 {
        self.deal(&[theme], 2, US).await.find(grid).fit
    }

    /// A dica que sai para a palavra plantada.
    async fn pick(&self, theme: ThemeId, level: u8) -> String {
        self.deal(&[theme], level, US).await.find("ZZZ").clue.clone()
    }

    /// Preferência da palavra e a dica escolhida, para quem está na mesa.
    async fn drawn(&self, grid: &str, people: &[&str]) -> (f64, String) {
        let deal = self.deal(&[MIX], 2, people).await;
        let word = deal.find(grid);
        (word.fit, word.clue.clone())
    }

    async fn touch(&self, used: &[Used], people: &[&str]) {
        self.test.db.touch(used, &names(people)).await.unwrap();
    }

    /// Faz o tempo passar: o que foi visto, com um destes valores na coluna, passa a ter estas horas.
    async fn age(&self, column: &str, values: &[&str], hours: i32) {
        let sql =
            format!("update seen_clues set seen_at = now() - make_interval(hours => $2) where {column} = any($1)");
        self.test.sql(&sql, &[&values, &hours]).await;
    }

    /// Nós vimos esta dica da palavra plantada há tantos dias.
    async fn seen_ago(&self, clue: &str, days: i32) {
        self.touch(&[used("ZZZ", clue)], US).await;
        self.age("clue", &[clue], days * DAY).await;
    }

    async fn rested(&self) {
        self.test.sql("delete from seen_clues", &[]).await;
        self.test.sql("update words set last_used_at = null, clue_used_at = null", &[]).await;
    }
}

fn names(people: &[&str]) -> Vec<String> {
    people.iter().map(|&p| p.into()).collect()
}

fn used(grid: &str, clue: &str) -> Used {
    Used { grid: grid.into(), clue: clue.into() }
}

fn shown<'a>(list: impl IntoIterator<Item = &'a Entry>) -> Vec<Used> {
    list.into_iter().map(|e| used(&e.grid, &e.clue)).collect()
}

fn assert_close(a: f64, b: f64, within: f64) {
    assert!((a - b).abs() < within, "{a} está longe de {b}");
}

#[tokio::test]
async fn migrar_de_novo_nao_falha() {
    let test = TestDb::new().await;
    Db::connect(&test.url).await.unwrap();
}

#[tokio::test]
async fn carga_repetida_nao_duplica_e_respeita_edicao_manual() {
    let desk = Desk::new().await;
    assert_eq!(desk.seed(&desk.files).await, desk.total());
    // Mais de cinco letras: só há uma dica no arquivo, e a edição não esbarra em outra.
    desk.test
        .sql("update words set clue = 'editada', origin = 'manual' where theme = 'dev' and grid = 'DEPLOY'", &[])
        .await;
    assert_eq!(desk.seed(&desk.files).await, desk.total());
    let rows = desk.test.sql("select clue from words where theme = 'dev' and grid = 'DEPLOY'", &[]).await;
    assert_eq!(rows[0].get::<_, &str>(0), "editada");
}

#[tokio::test]
async fn desativa_o_que_saiu_do_arquivo() {
    let desk = Desk::new().await;
    let mut less = desk.files.clone();
    less.get_mut("qa").unwrap().remove(0);
    assert_eq!(desk.seed(&less).await, desk.total() - 1);
    assert_eq!(desk.seed(&desk.files).await, desk.total());
}

#[tokio::test]
async fn separa_as_palavras_do_tema_das_que_so_completam_a_grade() {
    let desk = Desk::new().await;
    let dealt = desk.deal(&["dev"], 2, &[]).await;
    assert!(dealt.main.iter().all(|e| e.theme == "dev"));
    assert!(!dealt.filler.iter().any(|e| e.theme == "dev"));
    let mix = desk.deal(&[MIX], 2, &[]).await;
    let craft = mix.main.iter().filter(|e| CRAFT_THEMES.contains(&e.theme.as_str())).count();
    assert_close(craft as f64 / mix.main.len() as f64, 1.0 / 3.0, 0.05);
    let two = desk.deal(&["dev", "arte"], 2, &[]).await;
    let themes: HashSet<&str> = two.main.iter().map(|e| e.theme.as_str()).collect();
    assert_eq!(themes, HashSet::from(["dev", "arte"]));
}

#[tokio::test]
async fn o_nivel_decide_quais_palavras_entram_e_qual_dica_da_mesma_palavra_vale() {
    let desk = Desk::new().await;
    let easy = desk.deal(&["dev"], 1, &[]).await;
    assert!(!easy.main.iter().chain(&easy.filler).any(|e| e.level == 3));
    let mut levels: HashMap<&str, Vec<u8>> = HashMap::new();
    for e in desk.files.values().flatten() {
        levels.entry(&e.grid).or_default().push(e.level);
    }
    for level in [1, 3] {
        let filler = desk.deal(&["dev"], level, &[]).await.filler;
        assert!(filler.len() >= 300);
        for e in &filler[..300] {
            let all = levels[e.grid.as_str()].iter().copied();
            let best = if level == 1 { all.min() } else { all.max() };
            assert_eq!(Some(e.level), best, "{} no nível {level}", e.grid);
        }
    }
}

#[tokio::test]
async fn continua_montando_grades_depois_de_muitas_partidas() {
    // Já aconteceu: as curtas iam para o fim da fila e, da segunda partida em diante, nada fechava.
    let desk = Desk::new().await;
    desk.touch(&shown(desk.files.values().flatten()), US).await;
    let words = Words::new(desk.test.db.clone(), desk.test.db.clues().await.unwrap());
    for themes in [vec![MIX], vec!["dev"], vec!["arte", "natureza"]] {
        let order = Order { themes: themes.clone(), pages: vec![PageKind::Inteira], level: 2, people: names(US) };
        let round = words.clone().round(order, Hurry::default()).await;
        assert!(round.expect("nenhuma grade fechou").words.len() > 40, "{themes:?}");
    }
}

#[tokio::test]
async fn o_que_saiu_perde_a_preferencia_e_a_recupera_em_dois_meses_sem_sumir_da_partida() {
    let desk = Desk::new().await;
    let word = desk.files["arte"].iter().find(|e| e.grid.len() == 9).unwrap();
    let before = desk.fit("arte", &word.grid).await;
    desk.touch(&shown([word]), US).await;
    let tired = desk.fit("arte", &word.grid).await;
    // Cinco semanas: quem joga uma vez por semana ainda se lembra dela.
    desk.age("grid", &[&word.grid], 35 * DAY).await;
    let halfway = desk.fit("arte", &word.grid).await;
    desk.age("grid", &[&word.grid], 61 * DAY).await;
    assert!(tired < halfway && halfway < before, "{tired} < {halfway} < {before}");
    assert_eq!(desk.fit("arte", &word.grid).await, before);
}

#[tokio::test]
async fn entre_as_que_ja_sairam_volta_antes_a_que_saiu_ha_mais_tempo() {
    // Numa noite de várias rodadas, o dia não separa quem saiu há uma de quem saiu há dez: a fila de saída separa.
    let desk = Desk::new().await;
    let mut count: HashMap<&str, usize> = HashMap::new();
    for e in desk.files.values().flatten() {
        *count.entry(&e.grid).or_default() += 1;
    }
    let list = &desk.files["palavras"];
    // Com uma dica só e o mesmo nível, a preferência das duas parte do mesmo ponto.
    let mut alone = list.iter().filter(|e| e.grid.len() == 9 && e.level == 2 && count[e.grid.as_str()] == 1);
    let (old, recent) = (alone.next().unwrap(), alone.next().unwrap());
    let between: Vec<&Entry> = list.iter().filter(|e| e.grid.len() < 9).take(500).collect();
    let rest = desk.fit("palavras", &old.grid).await;
    assert_eq!(desk.fit("palavras", &recent.grid).await, rest);
    desk.touch(&shown([old]), US).await;
    desk.touch(&shown(between.iter().copied()), US).await;
    desk.touch(&shown([recent]), US).await;
    // Afastadas, para a ordem de saída não depender da pressa do teste.
    desk.age("grid", &[&old.grid], 2).await;
    desk.age("grid", &between.iter().map(|e| e.grid.as_str()).collect::<Vec<_>>(), 1).await;
    let far = desk.fit("palavras", &old.grid).await;
    let near = desk.fit("palavras", &recent.grid).await;
    assert!(far < rest);
    assert!(rest - far < (rest - near) * 0.9, "{far} e {near}, de {rest}");
}

#[tokio::test]
async fn palavra_que_volta_traz_outra_dica_ate_esgotar_todas() {
    let desk = Desk::new().await;
    let own = [("Primeira dica", 2), ("Segunda dica", 2), ("Terceira dica", 2)];
    desk.plant("curtas", &own).await;
    let mut seen = vec![];
    // Duas voltas: na segunda, as dicas saem na mesma ordem, da mais antiga para a mais recente.
    for _ in 0..own.len() * 2 {
        let filler = desk.deal(&[MIX], 2, US).await.filler;
        let all: Vec<&Dealt> = filler.iter().filter(|e| e.grid == "ZZZ").collect();
        assert_eq!(all.len(), 1);
        desk.touch(&[used("ZZZ", &all[0].clue)], US).await;
        seen.push(all[0].clue.clone());
    }
    let (first, second) = seen.split_at(own.len());
    assert_eq!(first.iter().collect::<HashSet<_>>().len(), own.len());
    assert_eq!(second, first);
}

#[tokio::test]
async fn dica_ja_vista_cede_a_vez_a_inedita_mesmo_depois_do_descanso_mas_nao_a_de_outro_tema() {
    let desk = Desk::new().await;
    desk.plant("dev", &[("Vista", 2), ("Inédita", 2)]).await;
    desk.plant("qa", &[("De fora", 2)]).await;
    desk.seen_ago("Vista", 90).await;
    // O sorteio embaralha as candidatas: com empate, em doze vezes a já vista sairia ao menos uma.
    for _ in 0..12 {
        assert_eq!(desk.pick("dev", 2).await, "Inédita");
    }
    desk.seen_ago("Inédita", 70).await;
    for _ in 0..12 {
        assert_eq!(desk.pick("dev", 2).await, "Vista");
    }
}

/// Até o 60º dia, a dica vista do tema perde para a de fora; depois, só se a de fora combinar melhor com a dificuldade.
#[tokio::test]
async fn ate_o_60o_dia_a_dica_vista_do_tema_perde_para_a_de_fora_depois_so_se_a_de_fora_combinar_melhor() {
    let desk = Desk::new().await;
    desk.plant("dev", &[("Do tema", 2)]).await;
    desk.plant("qa", &[("De fora", 2)]).await;
    desk.seen_ago("Do tema", 59).await;
    assert_eq!(desk.pick("dev", 2).await, "De fora");
    desk.seen_ago("Do tema", 60).await;
    assert_eq!(desk.pick("dev", 2).await, "Do tema");
    // No médio, a de nível 1 vale menos que a de nível 2.
    desk.plant("dev", &[("Do tema", 1)]).await;
    assert_eq!(desk.pick("dev", 2).await, "De fora");
    desk.rested().await;
    assert_eq!(desk.pick("dev", 2).await, "Do tema");
}

#[tokio::test]
async fn depois_do_descanso_a_dica_que_combina_mais_com_a_dificuldade_ganha_ate_da_inedita_e_da_dica_do_tema() {
    let desk = Desk::new().await;
    desk.plant("curtas", &[("Fácil e vista", 1), ("Inédita", 2)]).await;
    desk.seen_ago("Fácil e vista", 90).await;
    assert_eq!(desk.pick(MIX, 1).await, "Fácil e vista");
    desk.plant("curtas", &[]).await;
    desk.plant("dev", &[("Do tema", 1)]).await;
    desk.plant("qa", &[("De fora", 3)]).await;
    desk.seen_ago("Do tema", 90).await;
    desk.seen_ago("De fora", 70).await;
    assert_eq!(desk.pick("dev", 3).await, "De fora");
}

#[tokio::test]
async fn so_descansa_o_que_alguem_da_mesa_viu_a_partida_de_estranhos_nao_gasta_as_palavras_de_ninguem() {
    let desk = Desk::new().await;
    desk.plant("curtas", &[("Uma", 2), ("Outra", 2)]).await;
    let (fit, _) = desk.drawn("ZZZ", &["Ana"]).await;
    desk.touch(&[used("ZZZ", "Uma")], &["estranho"]).await;
    assert_eq!(desk.drawn("ZZZ", &["Ana"]).await.0, fit);
    assert_eq!(desk.drawn("ZZZ", &[]).await.0, fit);
    // Basta uma pessoa ter visto: a palavra cansa, e vem a outra dica.
    let (mixed, clue) = desk.drawn("ZZZ", &["Ana", "estranho"]).await;
    assert!(mixed < fit);
    assert_eq!(clue, "Outra");
}

#[tokio::test]
async fn com_varias_pessoas_conta_quem_viu_por_ultimo() {
    let desk = Desk::new().await;
    let word = desk.files["arte"].iter().find(|e| e.grid.len() == 9).unwrap();
    let (fit, _) = desk.drawn(&word.grid, &["Ana", "Bia"]).await;
    desk.touch(&shown([word]), &["Ana", "Bia"]).await;
    let (tired, _) = desk.drawn(&word.grid, &["Bia"]).await;
    desk.age("person", &["Ana"], 61 * DAY).await;
    assert_eq!(desk.drawn(&word.grid, &["Ana"]).await.0, fit);
    assert_close(desk.drawn(&word.grid, &["Ana", "Bia"]).await.0, tired, 0.005);
}

#[tokio::test]
async fn o_historico_de_antes_dos_codigos_vale_para_todos_ate_vencer() {
    let desk = Desk::new().await;
    let word = desk.files["arte"].iter().find(|e| e.grid.len() == 9).unwrap();
    let (fit, _) = desk.drawn(&word.grid, &["Ana"]).await;
    let old = async |days: i32| {
        let sql = "update words set last_used_at = now() - make_interval(days => $2), clue_used_at = now() - make_interval(days => $2) where grid = $1";
        desk.test.sql(sql, &[&word.grid, &days]).await;
    };
    old(10).await;
    assert!(desk.drawn(&word.grid, &["Ana"]).await.0 < fit);
    old(61).await;
    assert_eq!(desk.drawn(&word.grid, &["Ana"]).await.0, fit);
}

#[tokio::test]
async fn grava_as_dicas_que_travaram_a_mesa_e_um_voto_por_pessoa() {
    let desk = Desk::new().await;
    let list = shown(desk.files["arte"].iter().filter(|e| e.grid.len() >= 8).take(4));
    let [stuck, bad, good, gone] = &list[..] else { panic!("faltam palavras longas em arte") };
    let db = &desk.test.db;
    db.opened(stuck).await.unwrap();
    db.opened(stuck).await.unwrap();
    let rewritten = used(&gone.grid, "Já reescrita");
    // Quem muda de ideia tem um voto só.
    for (who, word, themes, rating) in [
        ("Ana", bad, &["arte", "brasil"][..], "ruim"),
        ("Ana", bad, &["arte", "brasil"], "confusa"),
        // O voto sem motivo não apaga o motivo que ela já deu.
        ("Ana", bad, &["arte"], "ruim"),
        ("Bia", bad, &["arte"], "errada"),
        ("Bia", bad, &["arte"], "boa"),
        ("Ana", good, &["arte"], "confusa"),
        ("Ana", good, &["arte"], "boa"),
        ("Bia", good, &["arte"], "boa"),
        ("Bia", good, &["arte"], "ruim"),
        ("Ana", &rewritten, &["arte"], "errada"),
    ] {
        db.rate(who, word, themes, rating).await.unwrap();
    }

    let opened = desk.test.sql("select grid, clue, times from opened_clues", &[]).await;
    let opened: Vec<(&str, &str, i32)> = opened.iter().map(|r| (r.get(0), r.get(1), r.get(2))).collect();
    assert_eq!(opened, [(stuck.grid.as_str(), stuck.clue.as_str(), 2)]);

    let votes = desk.test.sql("select grid, clue, person, themes, rating from clue_votes", &[]).await;
    assert_eq!(votes.len(), 5);
    let votes: HashSet<[&str; 5]> = votes.iter().map(|r| std::array::from_fn(|k| r.get(k))).collect();
    assert_eq!(
        votes,
        HashSet::from([
            [&bad.grid, &bad.clue, "Ana", "arte+brasil", "confusa"],
            [&bad.grid, &bad.clue, "Bia", "arte", "boa"],
            [&good.grid, &good.clue, "Ana", "arte", "boa"],
            [&good.grid, &good.clue, "Bia", "arte", "ruim"],
            [&gone.grid, "Já reescrita", "Ana", "arte", "errada"],
        ])
    );

    // Para rever: as que travaram a mesa ou receberam voto ruim, e só enquanto estão no arquivo.
    let review = |word: &Used, opened, votes: &[(&str, &str)]| Review {
        themes: vec!["arte".into()],
        answer: desk.files["arte"].iter().find(|e| e.grid == word.grid).unwrap().answer.clone(),
        clue: word.clue.clone(),
        opened,
        seen: 0,
        votes: votes.iter().map(|&(id, asked)| (id.into(), [(asked.into(), 1)].into())).collect(),
    };
    let list = db.to_review().await.unwrap();
    assert_eq!(list.len(), 3);
    assert_eq!(list[0], review(stuck, 2, &[]));
    assert!(list.contains(&review(bad, 0, &[("confusa", "arte+brasil"), ("boa", "arte")])));
    assert!(list.contains(&review(good, 0, &[("ruim", "arte"), ("boa", "arte")])));
}

#[tokio::test]
async fn quem_muda_de_ideia_depressa_fica_com_o_ultimo_voto() {
    let desk = Desk::new().await;
    let list = shown(desk.files["arte"].iter().take(200));
    let words = Words::new(desk.test.db.clone(), vec![]);
    let vote = |who: &str, word: &Used, rating: &str| words.rate(who.into(), word.clone(), vec!["arte"], rating.into());
    for word in &list {
        vote("Ana", word, "errada");
        vote("Ana", word, "boa");
    }
    vote("Bia", &list[0], "tema");
    // As gravações correm por fora, e o voto de Bia é o último da fila.
    let count = "select count(*)::int from clue_votes where person = $1 and rating = $2";
    let count = async |who: &str, rating: &str| desk.test.sql(count, &[&who, &rating]).await[0].get::<_, i32>(0);
    for _ in 0..200 {
        if count("Bia", "tema").await == 1 {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert_eq!(count("Ana", "errada").await, 0);
    assert_eq!(count("Ana", "boa").await, 200);
}

#[tokio::test]
async fn a_dica_a_rever_diz_em_quantos_navegadores_apareceu() {
    let desk = Desk::new().await;
    let list = shown(desk.files["arte"].iter().filter(|e| e.grid.len() >= 8).take(1));
    let db = &desk.test.db;
    db.opened(&list[0]).await.unwrap();
    // Quem viu duas vezes conta uma, e quem viu outra dica da mesma palavra não conta.
    let people = ["Ana", "Bia", "Caio"].map(String::from);
    db.touch(&list, &people).await.unwrap();
    db.touch(&list, from_ref(&people[0])).await.unwrap();
    db.touch(&[used(&list[0].grid, "Outra dica")], &["Davi".into()]).await.unwrap();
    let seen: Vec<i32> = db.to_review().await.unwrap().iter().map(|r| r.seen).collect();
    assert_eq!(seen, [3]);
}

#[tokio::test]
async fn a_dica_a_rever_soma_os_votos_por_pedido_de_temas() {
    let desk = Desk::new().await;
    let word = &shown(desk.files["arte"].iter().take(1))[0];
    for (who, themes, rating) in [
        ("Ana", &["dev", "arte"][..], "tema"),
        ("Bia", &["dev", "arte"], "tema"),
        ("Caio", &[MIX], "tema"),
        ("Davi", &["arte"], "confusa"),
    ] {
        desk.test.db.rate(who, word, themes, rating).await.unwrap();
    }
    let list = desk.test.db.to_review().await.unwrap();
    let tema = [("dev+arte".into(), 2), (MIX.into(), 1)].into();
    assert_eq!(list[0].votes, [("tema".into(), tema), ("confusa".into(), [("arte".into(), 1)].into())].into());
}

/// Pontos, palavras e erros de uma pessoa em cada tema.
type Tally = (&'static str, usize, usize, usize);

fn player(name: &str, score: usize, topics: &[Tally]) -> Record {
    let topic = |&(theme, points, words, misses): &Tally| (theme.to_string(), Topic { points, words, misses });
    let topics: Topics = topics.iter().map(topic).collect();
    Record { name: name.into(), color: 0, avatar: 7, score, words: 2, assists: 1, misses: 1, topics }
}

#[tokio::test]
async fn acumula_o_ranking_geral_e_por_tema_reconhecendo_a_pessoa_pelo_nome() {
    let test = TestDb::new().await;
    for players in [
        vec![player("Ana", 90, &[("qa", 60, 1, 0), ("arte", 30, 1, 1)]), player("Bia", 40, &[("qa", 40, 2, 1)])],
        vec![player("ana", 10, &[("qa", 10, 1, 0)]), player("Bia", 70, &[("qa", 70, 1, 0)])],
        vec![player("Bia", 20, &[])], // sozinha não vence ninguém
    ] {
        let (themes, pages) = (vec![MIX], vec![PageKind::Inteira]);
        let record = MatchRecord { room: "MESA".into(), themes, pages, level: 2, elapsed: 1234, players };
        test.db.record(&record).await.unwrap();
    }

    let rows = test.db.ranking(None).await.unwrap();
    let all: Vec<_> = rows.iter().map(|r| (r.name.as_str(), r.points, r.matches, r.wins)).collect();
    assert_eq!(all, [("Bia", 130, 3, 1), ("ana", 100, 2, 1)]);
    assert_eq!((rows[0].avatar, rows[0].misses), (7, 3));

    let qa = test.db.ranking(Some("qa")).await.unwrap();
    let qa: Vec<_> = qa.iter().map(|r| (r.name.as_str(), r.points, r.words)).collect();
    assert_eq!(qa, [("Bia", 110, 3), ("ana", 70, 2)]);
    let art = test.db.ranking(Some("arte")).await.unwrap();
    let art: Vec<_> = art.iter().map(|r| (r.name.as_str(), r.points, r.misses)).collect();
    assert_eq!(art, [("ana", 30, 1)]);
}

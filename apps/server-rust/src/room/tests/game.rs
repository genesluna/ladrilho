//! A partida com as palavras de verdade. Porte de `room.test.ts`, teste a teste e na mesma ordem.
use super::*;

/// Ana, que é a anfitriã, e Bia, que pediu a mesma cor e o mesmo bicho.
fn table() -> Table {
    let mut table = Table::empty();
    table.add("ana", "Ana", Some(0), Some(5));
    table.add("bia", "Bia", Some(0), Some(5));
    options(&mut table, "ana", &["dev", "qa", "gestao"], &["dividida"]);
    table
}

fn playing() -> Table {
    let mut table = table();
    table.start();
    table
}

fn options(table: &mut Table, who: &str, themes: &[&str], pages: &[&str]) {
    table.handle(who, json!({ "t": "options", "themes": themes, "pages": pages, "level": 2 }));
}

/// A posição da primeira casa da palavra que também é de outra, ou que é só dela.
fn place(w: &Answer, all: &[Answer], crossed: bool) -> Option<usize> {
    w.cells.iter().position(|i| all.iter().any(|x| x.id != w.id && x.cells.contains(i)) == crossed)
}

/// Troca uma letra da palavra por outra errada.
fn spoil(table: &mut Table, who: &str, w: &Answer, at: usize) {
    table.write(who, &w.cells[at..=at], other_than(&w.grid[at..=at]));
}

#[test]
fn nao_repete_cor_nem_bicho_e_so_o_anfitriao_comeca() {
    let mut table = table();
    assert_like(&table.player("bia"), &json!({ "color": 1, "avatar": 6 }));
    table.handle("bia", json!({ "t": "start" }));
    assert_eq!(table.room.phase(), Phase::Lobby);
    assert!(table.asked.is_empty());
    table.handle("ana", json!({ "t": "start" }));
    table.deal();
    assert_eq!(table.room.phase(), Phase::Playing);
}

#[test]
fn sorteia_o_cenario_na_criacao_da_mesa_e_entre_as_partidas_nunca_durante() {
    let mut table = table();
    let drawn = table.room.view().options.draw;
    table.start();
    assert_eq!(table.room.view().options.draw, drawn);
    table.finish_page(0);
    assert_eq!(table.room.phase(), Phase::Finished);
    assert_eq!(table.room.view().options.draw, drawn);

    table.handle("ana", json!({ "t": "lobby" }));
    let next = table.room.view().options.draw;
    assert_ne!(next % SCENERIES.len(), drawn % SCENERIES.len());
    assert_eq!(table.last("bia", "options")["draw"], next);

    table.start();
    assert_eq!(table.room.view().options.draw, next);
    table.finish_page(0);
    table.start();
    assert_ne!(table.room.view().options.draw, next);
}

#[test]
fn nunca_envia_a_solucao_ao_cliente() {
    let table = playing();
    let sent = table.sent();
    for w in table.solution() {
        assert!(!sent.contains(&format!("\"{}\"", w.grid)), "{} vazou", w.grid);
    }
    assert!(!sent.contains("\"grid\""));
    assert!(!sent.contains("\"full\""));
}

#[test]
fn aceita_palpite_errado_sem_avisar_ninguem() {
    let mut table = playing();
    let w = table.longest();
    table.log.clear();
    table.write("ana", &w.cells, &misspelled(&w.grid));
    table.write("ana", &w.cells, &w.grid);
    let kinds: BTreeSet<&str> = table.log.iter().map(|(_, msg)| msg["t"].as_str().unwrap()).collect();
    assert_eq!(kinds, BTreeSet::from(["cell"]));
    assert_eq!(table.player("ana")["score"], 0);
    assert!(!table.game().cells.iter().any(|c| c.locked));
}

#[test]
fn confere_por_maioria_pontua_o_dono_do_palpite_e_da_assistencia() {
    let mut table = playing();
    let w = table.longest();
    table.write("bia", &w.cells[..2], &w.grid);
    table.write("ana", &w.cells[2..], &w.grid[2..]);
    table.handle("ana", json!({ "t": "check" }));
    assert_like(&table.last("bia", "vote")["vote"], &json!({ "ids": ["ana"], "need": 2, "full": false }));
    assert!(table.got("bia", "verdict").is_empty());
    table.handle("bia", json!({ "t": "check" }));
    assert_like(&table.got("bia", "verdict")[0]["items"], &json!([{ "word": w.id, "ok": true, "by": "ana" }]));
    assert_eq!(table.player("ana")["score"], w.grid.len() * 10);
    assert_like(&table.player("bia"), &json!({ "score": 10, "assists": 2 }));
    // Casa confirmada não muda mais.
    table.handle("bia", json!({ "t": "set", "cell": w.cells[0], "ch": "" }));
    assert_eq!(table.cell(w.cells[0]).ch, w.grid[..1]);
}

#[test]
fn no_empate_o_palpite_e_de_quem_tem_a_primeira_letra_mais_adiante_na_palavra_nao_de_quem_escreveu_por_ultimo() {
    let mut table = playing();
    let w = table.solution().into_iter().find(|w| w.grid.len() % 2 == 0).unwrap();
    let half = w.grid.len() / 2;
    table.write("bia", &w.cells[half..], &w.grid[half..]);
    table.write("ana", &w.cells[..half], &w.grid);
    table.check();
    assert_like(
        &table.got("ana", "verdict")[0]["items"],
        &json!([{ "word": w.id, "ok": true, "by": "bia", "color": 1 }]),
    );
    assert_like(&table.player("bia"), &json!({ "words": 1, "score": w.grid.len() * 10, "assists": 0 }));
    assert_like(&table.player("ana"), &json!({ "words": 0, "score": half * 5, "assists": half }));
}

#[test]
fn derruba_o_palpite_errado_diz_de_quem_era_e_deixa_corrigir() {
    let mut table = playing();
    let w = table.longest();
    let bad = misspelled(&w.grid);
    table.write("bia", &w.cells, &bad);
    table.check();
    assert_like(
        &table.got("ana", "verdict")[0]["items"][0],
        &json!({ "ok": false, "text": bad, "by": "bia", "name": "Bia" }),
    );
    assert!(!serde_json::to_string(&table.got("ana", "verdict")).unwrap().contains(&w.grid));
    assert_like(&table.player("bia"), &json!({ "misses": 1, "score": 0 }));
    assert_eq!(table.game().wrong, [w.id]);
    // Conferir de novo sem mudar nada não conta outra vez.
    table.check();
    assert_eq!(table.player("bia")["misses"], 1);
    let last = w.cells.len() - 1;
    table.write("ana", &w.cells[last..], &w.grid[last..]);
    assert!(table.game().wrong.is_empty());
    table.check();
    assert_eq!(table.player("bia")["words"], 1);
}

#[test]
fn se_alguem_sai_a_maioria_e_recontada() {
    let mut table = playing();
    let w = table.longest();
    table.write("ana", &w.cells, &w.grid);
    table.handle("ana", json!({ "t": "check" }));
    table.set_online("bia", false);
    assert_eq!(table.got("ana", "verdict").len(), 1);
}

#[test]
fn limita_as_revelacoes_e_nao_paga_por_letra_revelada() {
    let mut table = playing();
    let w = table.longest();
    table.handle("ana", json!({ "t": "hint", "cell": w.cells[0] }));
    table.write("ana", &w.cells[1..], &w.grid[1..]);
    table.check();
    assert_eq!(table.player("ana")["score"], (w.grid.len() - 1) * 10);
    for c in table.game().cells.iter().filter(|c| !c.locked).take(5) {
        table.handle("bia", json!({ "t": "hint", "cell": c.i }));
    }
    assert_eq!(table.game().hints, 0);
    assert_eq!(table.got("ana", "hint").len(), 4);
}

#[test]
fn a_mesa_ve_a_resposta_de_uma_palavra_so_com_a_maioria_e_ninguem_pontua_por_ela() {
    let mut table = playing();
    let w = table.longest();
    let open = json!({ "t": "open", "word": w.id });
    table.handle("ana", open.clone());
    assert_like(&table.last("bia", "vote")["vote"], &json!({ "ids": ["ana"], "need": 2, "word": w.id }));
    assert!(table.got("bia", "verdict").is_empty());
    // Um voto é para uma coisa só: pedir outra palavra ou a conferência não conta como apoio.
    let another = table.solution().into_iter().find(|x| x.id != w.id).unwrap();
    table.handle("bia", json!({ "t": "open", "word": another.id }));
    table.write("bia", &w.cells, &"X".repeat(w.grid.len()));
    table.handle("bia", json!({ "t": "check" }));
    assert_eq!(table.game().puzzle.words[w.id].answer, None);
    table.handle("bia", open);
    assert_like(
        &table.last("bia", "verdict")["items"],
        &json!([{ "word": w.id, "ok": true, "opened": true, "gains": [] }]),
    );
    assert_eq!(table.game().puzzle.words[w.id].opened, Some(true));
    let cells: Vec<CellView> = w.cells.iter().map(|i| table.cell(*i)).collect();
    assert_eq!(cells.iter().map(|c| c.ch.as_str()).collect::<String>(), w.grid);
    assert!(cells.iter().all(|c| c.locked));
    assert!(table.room.players.iter().all(|p| (p.score, p.words, p.misses) == (0, 0, 0)));
}

#[test]
fn so_da_para_opinar_sobre_a_dica_de_uma_palavra_ja_resolvida_e_a_mesa_nao_fica_sabendo() {
    let mut table = playing();
    let w = table.longest();
    let puzzle = table.game().puzzle;
    let word = Used { grid: w.grid.clone(), clue: puzzle.words[w.id].clue.clone() };
    let rate = |word: Value, rating: &str| json!({ "t": "rate", "word": word, "rating": rating });
    table.handle("ana", rate(json!(w.id), "confusa"));
    assert!(table.rated.is_empty());
    table.open(w.id);
    assert_eq!(table.opened, std::slice::from_ref(&word));
    let sent = table.log.len();
    table.handle("ana", rate(json!(w.id), "confusa"));
    table.handle("ana", rate(json!(w.id), "pessima"));
    table.handle("ana", rate(json!("__proto__"), "boa"));
    assert_eq!(table.rated, [("ana".into(), word, puzzle.themes, "confusa".into())]);
    assert_eq!(table.log.len(), sent);
}

#[test]
fn com_a_opcao_desligada_ninguem_ve_a_resposta_nem_com_todos_os_votos() {
    let mut table = table();
    let off = json!({ "t": "options", "themes": ["dev"], "pages": ["dividida"], "level": 2, "allowOpen": false });
    table.handle("ana", off);
    assert_like(table.last("bia", "options"), &json!({ "allowOpen": false }));
    table.start();
    let w = table.longest();
    table.open(w.id);
    assert!(table.got("bia", "verdict").is_empty());
    assert_eq!(table.game().puzzle.words[w.id].answer, None);
}

#[test]
fn abrir_uma_palavra_com_a_grade_cheia_so_chama_a_conferencia_se_sobrou_palpite_para_julgar() {
    let mut table = playing();
    let all = table.solution();
    // Duas palavras erradas, cada uma numa casa que é só dela.
    let mut own = all.iter().filter_map(|w| Some((w, place(w, &all, false)?)));
    let ((w, at), (other, other_at)) = (own.next().unwrap(), own.next().unwrap());
    for x in &all {
        table.write("ana", &x.cells, &x.grid);
    }
    spoil(&mut table, "ana", w, at);
    spoil(&mut table, "ana", other, other_at);
    table.advance(6000);
    assert_eq!(table.game().wrong, [w.id, other.id]);
    table.open(w.id);
    assert_like(&table.view()["game"], &json!({ "wrong": [other.id], "vote": null }));
}

#[test]
fn com_a_grade_cheia_a_mesa_ve_a_resposta_aberta_e_ainda_tem_a_pausa_para_corrigir_os_cruzamentos() {
    let mut table = playing();
    let all = table.solution();
    // A casa trocada derruba as duas palavras que passam por ela.
    let (w, at) = all.iter().find_map(|w| Some((w, place(w, &all, true)?))).unwrap();
    for x in &all {
        table.write("ana", &x.cells, &x.grid);
    }
    spoil(&mut table, "ana", w, at);
    table.advance(6000);
    table.open(w.id);
    table.advance(7000);
    assert_like(&table.view()["game"]["vote"], &json!({ "full": true }));
    table.advance(1000);
    assert_eq!(table.room.phase(), Phase::Finished);
}

#[test]
fn uma_palavra_que_ninguem_acerta_nao_prende_a_rodada() {
    let mut table = playing();
    let w = table.longest();
    table.open(w.id);
    table.finish_page(0);
    assert_eq!(table.room.phase(), Phase::Finished);
    assert_eq!(table.finished.len(), 1);
    assert_eq!(table.player("ana")["words"], table.solution().len() - 1);
}

#[test]
fn com_a_grade_cheia_confere_sozinha_depois_de_uma_pausa_que_qualquer_mudanca_adia() {
    let mut table = playing();
    let all = table.solution();
    for w in &all {
        table.write("bia", &w.cells, &w.grid);
    }
    assert_like(&table.last("ana", "vote")["vote"], &json!({ "full": true }));
    table.advance(3000);
    table.handle("ana", json!({ "t": "set", "cell": all[0].cells[0], "ch": "" }));
    table.advance(10_000);
    assert_eq!(table.room.phase(), Phase::Playing);
    table.write("ana", &all[0].cells[..1], &all[0].grid);
    table.advance(6000);
    assert_eq!(table.room.phase(), Phase::Finished);
    assert_eq!(table.got("ana", "finished").len(), 1);
    assert_eq!(table.finished.len(), 1);
    assert!(table.game().cells.iter().all(|c| c.locked && c.color.is_some()));
}

#[test]
fn monta_a_rodada_com_as_paginas_pedidas_sem_repetir_palavra_entre_as_grades() {
    let mut table = table();
    // Só o anfitrião escolhe.
    options(&mut table, "bia", &["dev"], &["inteira"]);
    assert_eq!(table.room.options.pages, [PageKind::Dividida]);
    options(&mut table, "ana", &["qa", "dev", "qa", "nada"], &["dividida"]);
    assert_eq!(table.room.options.themes, ["dev", "qa"]);
    options(&mut table, "ana", &["dev", "mistura"], &["dividida"]);
    assert_eq!(table.room.options.themes, ["mistura"]);
    options(&mut table, "ana", &["dev"], &["inteira", "dividida"]);
    table.start();
    table.finish_page(0);
    let PuzzleView { grids, words, .. } = table.game().puzzle;
    let shape: Vec<_> = grids.iter().map(|g| (g.page, g.w, g.h, g.at)).collect();
    assert_eq!(shape, [(0, 11, 15, 0), (1, 11, 7, 165), (1, 11, 7, 242)]);
    assert_eq!(words.iter().map(|w| w.on).collect::<BTreeSet<_>>(), BTreeSet::from([0, 1, 2]));
    let all = table.solution();
    assert_eq!(all.iter().map(|w| &w.grid).collect::<BTreeSet<_>>().len(), all.len());
    // As casas de grades diferentes nunca se misturam.
    let grid = |i: &usize| if *i < 165 { 0 } else { 1 + usize::from(*i >= 242) };
    for w in &all {
        assert_eq!(w.cells.iter().map(grid).collect::<BTreeSet<_>>().len(), 1);
    }
}

/// Nada da segunda página saiu, a não ser que ela existe.
#[track_caller]
fn assert_hidden(table: &Table, later: &[Answer]) {
    let sent = table.sent();
    for w in later {
        assert!(!sent.contains(&json!(w.clue).to_string()), "{} vazou", w.clue);
    }
    let GameView { puzzle, cells, .. } = table.game();
    assert_eq!(puzzle.pages, [PageKind::Dividida, PageKind::Inteira]);
    assert_eq!(puzzle.grids.iter().map(|g| g.page).collect::<Vec<_>>(), [0, 0]);
    assert!(!cells.iter().any(|c| later[0].cells.contains(&c.i)));
}

#[test]
fn abre_uma_pagina_por_vez_so_quando_a_atual_esta_toda_certa_e_nada_da_proxima_vaza_antes() {
    let mut table = table();
    options(&mut table, "ana", &["dev"], &["dividida", "inteira"]);
    table.log.clear();
    table.start();
    let (first, later): (Vec<Answer>, Vec<Answer>) = table.solution().into_iter().partition(|w| w.page == 0);
    assert_hidden(&table, &later);
    // Mexer na página fechada não faz nada.
    let before = table.log.len();
    table.handle("bia", json!({ "t": "set", "cell": later[0].cells[0], "ch": "A" }));
    table.handle("bia", json!({ "t": "hint", "cell": later[0].cells[0] }));
    table.handle("bia", json!({ "t": "help", "word": later[0].id }));
    assert_eq!(table.log.len(), before);
    assert_eq!(table.game().hints, 4);

    // Página cheia com um erro: confere, mas não vira.
    for w in &first {
        table.write("bia", &w.cells, &w.grid);
    }
    spoil(&mut table, "bia", &first[0], 0);
    table.advance(6000);
    assert!(table.last("ana", "verdict")["items"].as_array().unwrap().iter().any(|i| i["ok"] == false));
    assert_hidden(&table, &later);
    table.write("bia", &first[0].cells[..1], &first[0].grid);
    table.advance(6000);

    assert_eq!(table.got("ana", "page").len(), 1);
    assert_eq!(table.room.phase(), Phase::Playing);
    assert_eq!(table.game().puzzle.grids.iter().map(|g| g.page).collect::<Vec<_>>(), [0, 0, 1]);
    assert_eq!(table.game().hints, 7);
    let sent = serde_json::to_string(&table.log).unwrap();
    for w in &later {
        assert!(!sent.contains(&format!("\"{}\"", w.grid)), "{} vazou", w.grid);
    }
    table.finish_page(1);
    assert_eq!(table.room.phase(), Phase::Finished);
    assert_eq!(table.finished.len(), 1);
}

#[test]
fn troca_de_bicho_so_fora_da_partida_e_sem_roubar_o_de_ninguem() {
    let mut table = table();
    table.handle("bia", json!({ "t": "look", "color": 0, "avatar": 5 }));
    assert_like(&table.player("bia"), &json!({ "color": 1, "avatar": 6 }));
    table.handle("bia", json!({ "t": "look", "color": 7, "avatar": 99 }));
    assert_like(&table.player("bia"), &json!({ "color": 7, "avatar": 99 }));
    table.start();
    table.handle("bia", json!({ "t": "look", "color": 3, "avatar": 1 }));
    assert_like(&table.player("bia"), &json!({ "color": 7, "avatar": 99 }));
}

#[test]
fn quem_chega_no_meio_da_partida_recebe_a_grade_como_esta() {
    let mut table = playing();
    let w = table.longest();
    table.write("ana", &w.cells, &w.grid);
    table.add("caio", "Caio", None, None);
    table.handle("caio", json!({ "t": "set", "cell": w.cells[0], "ch": "Z" }));
    assert_like(table.last("ana", "cell"), &json!({ "cell": w.cells[0], "ch": "Z", "by": "caio" }));
}

#[test]
fn comeca_com_um_tema_com_varios_ou_com_a_mistura() {
    for themes in [&["dev"][..], &["dev", "qa"], &["mistura"]] {
        let mut table = Table::empty();
        table.add("ana", "Ana", None, None);
        options(&mut table, "ana", themes, &["dividida"]);
        table.handle("ana", json!({ "t": "start" }));
        assert_eq!(table.got("ana", "dealing").len(), 1);
        table.deal();
        assert!(table.got("ana", "error").is_empty());
    }
}

#[test]
fn o_nivel_vai_para_o_sorteio_e_para_o_historico_e_so_vale_um_que_exista() {
    let mut table = Table::empty();
    table.add("ana", "Ana", None, None);
    for level in [3, 9] {
        table.handle("ana", json!({ "t": "options", "themes": ["dev"], "pages": ["dividida"], "level": level }));
    }
    assert_eq!(table.room.view().options.level, 3);
    table.start();
    assert_eq!(table.asked.iter().map(|a| a.level).collect::<Vec<_>>(), [3]);
    // O teste em TypeScript promete o histórico no nome, mas não o confere.
    table.finish_page(0);
    assert_eq!(table.finished[0].level, 3);
}

#[test]
fn o_convite_diz_de_quem_e_a_mesa_e_quem_esta_nela_sem_nada_da_partida() {
    let mut table = playing();
    table.set_online("bia", false);
    let want = json!({
        "host": "Ana",
        "phase": "playing",
        "full": false,
        "players": [{ "name": "Ana", "color": 0, "avatar": 5 }],
    });
    assert_eq!(serde_json::to_value(table.room.invitation()).unwrap(), want);
}

#[test]
fn passa_a_vez_de_anfitriao_quando_ele_cai() {
    let mut table = table();
    table.set_online("ana", false);
    assert_eq!(table.room.host, "bia");
}

#[test]
fn quem_chega_a_uma_mesa_sem_ninguem_conectado_vira_anfitriao() {
    let mut table = table();
    table.room.remove(table.now, "ana");
    table.room.remove(table.now, "bia");
    table.add("caio", "Caio", None, None);
    assert_eq!(table.room.host, "caio");

    table.set_online("caio", false);
    table.add("duda", "Duda", None, None);
    assert_eq!(table.room.host, "duda");
    // Quem volta depois não toma a vez de quem chegou.
    table.set_online("caio", true);
    assert_eq!(table.room.host, "duda");
}

#[test]
fn resiste_a_mensagens_malformadas() {
    let mut table = playing();
    for bad in [
        json!({ "t": "set" }),
        json!({ "t": "set", "cell": "x", "ch": 5 }),
        json!({ "t": "cursor", "cell": -1, "dir": "Z" }),
        json!({ "t": "help", "word": "__proto__" }),
        json!({ "t": "chat", "text": {} }),
        json!({ "t": "options", "themes": "x", "pages": ["toString"] }),
        json!({ "t": "options", "themes": ["dev"], "pages": vec!["inteira"; 9] }),
        json!({ "t": "options", "themes": ["dev"], "pages": ["toString"] }),
        json!({ "t": "look", "color": "a", "avatar": 1e9 }),
    ] {
        table.handle("ana", bad);
    }
    // Um tipo que não existe nem chega à mesa: a conexão ignora o que não consegue ler.
    assert!(serde_json::from_value::<ClientMsg>(json!({ "t": "??" })).is_err());
}

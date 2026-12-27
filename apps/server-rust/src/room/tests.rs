use super::*;

/// CASA e COR, cruzadas no C: a menor rodada em que dá para testar as regras. Outra palavra abre a segunda página.
fn round(pages: usize) -> Round {
    let word = |id, on, dir, len, clue: &str, full: &str| Word {
        view: WordView { id, dir, row: 0, col: 0, len, on, clue: clue.into(), answer: None, color: None, opened: None },
        grid: plain(full),
        full: full.into(),
        topic: "dev".into(),
    };
    let mut words = vec![word(0, 0, Dir::A, 4, "Lar", "Casa"), word(1, 0, Dir::D, 3, "Azul, por exemplo", "Cor")];
    let mut grids = vec![GridView { w: 4, h: 3, page: 0, at: 0 }];
    if pages == 2 {
        words.push(word(2, 1, Dir::A, 3, "Pôr do", "Sol"));
        grids.push(GridView { w: 4, h: 3, page: 1, at: 12 });
    }
    Round { pages: vec![PageKind::Inteira; pages], themes: vec!["dev"], grids, words }
}

fn playing(pages: usize) -> Room {
    let mut room = Room::new("XKQZ".into(), 1);
    room.add(0, "ana", Some("Ana"), Some(0), Some(5));
    room.add(0, "bia", Some("Bia"), Some(0), Some(5));
    room.handle(0, "ana", ClientMsg::Start);
    room.dealt(0, Some(round(pages)));
    room.take_effects();
    room
}

fn write(room: &mut Room, who: &str, cells: &[usize], text: &str) {
    for (cell, ch) in cells.iter().zip(text.chars()) {
        room.handle(0, who, ClientMsg::Set { cell: Some(*cell), ch: Some(ch.into()) });
    }
}

fn sent(room: &mut Room) -> Vec<ServerMsg> {
    room.take_effects()
        .into_iter()
        .filter_map(|e| if let Effect::Send { msg, .. } = e { Some(msg) } else { None })
        .collect()
}

#[test]
fn nao_repete_cor_nem_bicho_e_so_o_anfitriao_comeca() {
    let mut room = Room::new("XKQZ".into(), 1);
    room.add(0, "ana", Some("Ana"), Some(0), Some(5));
    room.add(0, "bia", Some("Bia"), Some(0), Some(5));
    assert_eq!((room.players[1].color, room.players[1].avatar), (1, 6));
    room.take_effects();
    room.handle(0, "bia", ClientMsg::Start);
    assert!(room.take_effects().is_empty());
    room.handle(0, "ana", ClientMsg::Start);
    assert!(room.take_effects().iter().any(|e| matches!(e, Effect::Deal { .. })));
}

#[test]
fn nenhuma_letra_e_avisada_antes_da_conferencia() {
    let mut room = playing(1);
    write(&mut room, "ana", &[0, 1, 2, 3], "CASO");
    write(&mut room, "ana", &[0, 1, 2, 3], "CASA");
    assert!(sent(&mut room).iter().all(|m| matches!(m, ServerMsg::Cell { .. })));
    assert_eq!(room.players[0].score, 0);
}

#[test]
fn a_solucao_nao_sai_antes_da_hora() {
    let mut room = playing(2);
    let view = serde_json::to_string(&room.view()).unwrap();
    assert!(!view.contains("Casa") && !view.contains("CASA") && !view.contains("Pôr do"));
    write(&mut room, "ana", &[0, 1, 2, 3], "CASA");
    room.handle(0, "ana", ClientMsg::Check);
    room.handle(0, "bia", ClientMsg::Check);
    let view = serde_json::to_string(&room.view()).unwrap();
    assert!(view.contains("Casa") && !view.contains("\"Cor\""));
}

#[test]
fn confere_por_maioria_e_paga_a_assistencia() {
    let mut room = playing(1);
    write(&mut room, "bia", &[0], "C");
    write(&mut room, "ana", &[1, 2, 3], "ASA");
    room.handle(0, "ana", ClientMsg::Check);
    assert_eq!(room.players[0].score, 0);
    room.handle(0, "bia", ClientMsg::Check);
    assert_eq!((room.players[0].score, room.players[0].words), (40, 1));
    assert_eq!((room.players[1].score, room.players[1].assists), (5, 1));
}

#[test]
fn no_empate_o_palpite_e_de_quem_comecou_mais_adiante() {
    let mut room = playing(1);
    write(&mut room, "bia", &[2, 3], "SA");
    write(&mut room, "ana", &[0, 1], "CA");
    room.handle(0, "ana", ClientMsg::Check);
    room.handle(0, "bia", ClientMsg::Check);
    assert_eq!((room.players[0].words, room.players[1].words), (0, 1));
}

#[test]
fn grade_cheia_confere_sozinha_e_a_pagina_seguinte_so_abre_depois() {
    let mut room = playing(2);
    write(&mut room, "ana", &[0, 1, 2, 3], "CASA");
    write(&mut room, "ana", &[4, 8], "OR");
    assert_eq!(room.deadline(), Some(FULL_MS));
    room.tick(FULL_MS - 1);
    assert_eq!(room.view().game.unwrap().puzzle.words.len(), 2);
    room.tick(FULL_MS);
    assert_eq!(room.view().game.unwrap().puzzle.words.len(), 3);
    assert_eq!(room.phase(), Phase::Playing);
}

#[test]
fn o_cenario_nunca_repete_entre_partidas() {
    let mut room = playing(1);
    for _ in 0..50 {
        let before = room.options.draw % SCENERIES.len();
        room.handle(0, "ana", ClientMsg::Lobby);
        assert_ne!(room.options.draw % SCENERIES.len(), before);
        room.start();
        room.dealt(0, Some(round(1)));
    }
}

#[test]
fn limpa_o_texto() {
    assert_eq!(clean("  a\u{202e}b \n\t c  ", 16), "a b c");
    assert_eq!(clean("çãé😀x", 4), "çãé😀");
}

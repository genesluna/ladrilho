//! O que a mesa combina antes da partida: dicas, cenário e lugares. Porte de `hints`, `scenery` e `seats.test.ts`.
use super::*;

/// Ana, que é a anfitriã, e Bia.
fn table() -> Table {
    let mut table = Table::empty();
    table.add("ana", "Ana", None, None);
    table.add("bia", "Bia", None, None);
    table
}

/// Pede as opções de sempre, mais uma.
fn ask(table: &mut Table, who: &str, key: &str, value: Value) {
    let mut msg = json!({ "t": "options", "themes": ["dev"], "pages": ["dividida"], "level": 2 });
    msg[key] = value;
    table.handle(who, msg);
}

/// As mesmas opções, sem o campo que o `undefined` do JavaScript não chega a mandar.
fn ask_without(table: &mut Table, who: &str) {
    table.handle(who, json!({ "t": "options", "themes": ["dev"], "pages": ["dividida"], "level": 2 }));
}

#[test]
fn as_letras_reveladas_comecam_permitidas_so_o_anfitriao_muda_e_valor_estranho_e_ignorado() {
    let mut table = table();
    assert_eq!(table.view()["allowHints"], true);
    ask(&mut table, "bia", "allowHints", json!(false));
    assert_eq!(table.view()["allowHints"], true);
    ask(&mut table, "ana", "allowHints", json!(false));
    assert_like(&table.log.last().unwrap().1, &json!({ "t": "options", "allowHints": false }));
    for bad in [json!("true"), json!(1), Value::Null] {
        ask(&mut table, "ana", "allowHints", bad);
    }
    ask_without(&mut table, "ana");
    assert_eq!(table.view()["allowHints"], false);
}

#[test]
fn sem_permissao_o_servidor_nao_revela_letra_nem_para_quem_pede_direto_e_a_escolha_nao_muda_com_a_partida_em_curso() {
    let mut table = table();
    ask(&mut table, "ana", "allowHints", json!(false));
    table.start();
    let hint = json!({ "t": "hint", "cell": table.game().cells[0].i });
    table.handle("ana", hint.clone());
    ask(&mut table, "ana", "allowHints", json!(true));
    table.handle("ana", hint);
    assert_like(&table.view(), &json!({ "allowHints": false, "game": { "hints": 0 } }));
    assert!(!table.log.iter().any(|(_, msg)| msg["t"] == "hint"));
}

#[test]
fn o_cenario_comeca_no_automatico_so_muda_pelo_anfitriao_e_recusa_o_que_nao_existe() {
    let mut table = table();
    assert_eq!(table.view()["scenery"], "auto");
    ask(&mut table, "bia", "scenery", json!("madeira"));
    assert_eq!(table.view()["scenery"], "auto");
    ask(&mut table, "ana", "scenery", json!("madeira"));
    assert_eq!(table.view()["scenery"], "madeira");
    assert_like(&table.log.last().unwrap().1, &json!({ "t": "options", "scenery": "madeira" }));
    for bad in [json!("toString"), json!(7), json!({})] {
        ask(&mut table, "ana", "scenery", bad);
    }
    ask_without(&mut table, "ana");
    assert_eq!(table.view()["scenery"], "madeira");
}

#[test]
fn a_mesa_enche_com_uma_cor_e_um_bicho_para_cada_pessoa_mesmo_que_todas_pecam_os_mesmos() {
    const { assert!(GLAZES >= MAX_PLAYERS) };
    let mut table = Table::empty();
    for i in 0..MAX_PLAYERS {
        assert!(!table.room.is_full());
        table.add(&format!("p{i}"), &format!("P{i}"), Some(3), Some(7));
    }
    assert!(table.room.is_full());
    let players = table.room.view().players;
    assert_eq!(players.iter().map(|p| p.color).collect::<BTreeSet<_>>().len(), MAX_PLAYERS);
    assert_eq!(players.iter().map(|p| p.avatar).collect::<BTreeSet<_>>().len(), MAX_PLAYERS);
}

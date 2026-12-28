use std::sync::LazyLock;

use ladrilho_server::contract::{MIX, THEMES};
use ladrilho_server::words::files;

use super::*;
use crate::load;
use crate::testing::{list, one};

static BANK: LazyLock<Themes> = LazyLock::new(|| load(&files::dir()).unwrap());

/// Quantos problemas há num arquivo inventado.
fn count(text: &str) -> usize {
    problems(&list("x", text)).len()
}

#[test]
fn nenhum_tema_tem_repeticao_dica_fora_de_medida_ou_resposta_entregue() {
    for (theme, list) in BANK.iter() {
        assert_eq!(problems(list), [], "{theme}");
    }
}

#[test]
fn nao_da_a_mesma_dica_a_duas_respostas_do_mesmo_tamanho_nem_em_temas_diferentes() {
    assert_eq!(clashes(BANK.iter().flat_map(|(_, list)| list)), []);
}

#[test]
fn tem_um_arquivo_farto_para_cada_tema_do_jogo() {
    for theme in THEMES.into_iter().filter(|theme| *theme != MIX) {
        let size = BANK.iter().find(|(name, _)| name == theme).map_or(0, |(_, list)| list.len());
        assert!(size > 500, "{theme}: {size}");
    }
}

#[test]
fn acusa_o_que_deve_acusar() {
    assert_eq!(count("Rio|O rio que passa"), 1);
    assert_eq!(count("Correr|O que o corredor faz"), 1);
    assert_eq!(count("Pintura|Obra de quem pintou"), 0);
    assert_eq!(count("Pintura|Arte de Tarsila\nPintura|Tela pronta"), 1);
    assert_eq!(count("Gato|Bichano\nGato|Mia no telhado"), 0);
    assert_eq!(count("Gato|Mia no telhado\nGato|Mia no telhado"), 1);
    assert_eq!(count(&format!("Lua|{}", "x".repeat(60))), 1);
    assert_eq!(count("Fada|A do dente paga por unidade"), 1);
    assert_eq!(count("Fada|A (?) do dente paga por unidade"), 0);
}

#[test]
fn conta_letras_e_nao_bytes_no_tamanho_da_dica() {
    assert_eq!(count(&format!("Lua|{}", "é".repeat(46))), 0);
    assert_eq!(count(&format!("Lua|{}", "é".repeat(47))), 1);
    assert_eq!(count("Lua|éèêéè"), 1);
}

#[test]
fn acusa_a_mesma_dica_para_respostas_do_mesmo_tamanho() {
    let clash = [one("brasil", "Duro|Sem um tostão no bolso"), one("curtas", "Liso|sem um tostão, no bolso")];
    let found = clashes(&clash);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].entries, [&clash[0], &clash[1]]);

    for fine in [
        "Bios|Vida, em grego\nZoe|Vida, em grego",
        "Manga|Fruta da camisa\nManga|Fruta da camisa",
        "Açaí|Roxo na tigela\nAcai|Roxo na tigela",
    ] {
        assert_eq!(clashes(&list("x", fine)), [], "{fine}");
    }
}

#[test]
fn nao_confunde_dicas_que_so_um_numero_um_acento_um_simbolo_ou_a_lacuna_separa() {
    for fine in [
        "Ac|Elemento 89 da tabela\nNi|Elemento 28 da tabela",
        "Ana|Casa da avó\nRui|Casa da avô",
        "Qt|Feito em C++\nVs|Feito em C#",
        "Mata|Quem (?) cobra\nPica|Quem cobra (?)",
    ] {
        assert_eq!(clashes(&list("x", fine)), [], "{fine}");
    }
}

#[test]
fn le_igual_o_acento_junto_da_letra_ou_separado_dela() {
    assert_eq!(reading("Casa da avo\u{301}!"), reading("casa da av\u{f3}"));
}

#[test]
fn avisa_quando_o_mesmo_par_tem_niveis_diferentes_sem_reprovar() {
    let brasil = || one("brasil", "Donga|Registrou \"Pelo Telefone\"|2");
    let pair = [brasil(), one("musica", "Donga|Registrou Pelo Telefone|3")];
    let what = "mesmo par com níveis diferentes".into();
    assert_eq!(doubts(&pair), [Finding { entries: vec![&pair[0], &pair[1]], what }]);
    assert_eq!(doubts(&[brasil(), one("musica", "Donga|Registrou Pelo Telefone|2")]), []);
    assert_eq!(doubts(&[brasil(), one("musica", "Donga|Pioneiro do samba gravado|3")]), []);

    let [brasil, musica] = pair;
    let (_, errors) = report(&vec![("brasil".into(), vec![brasil]), ("musica".into(), vec![musica])], &[]);
    assert_eq!(errors, 0);
}

#[test]
fn avisa_quando_a_resposta_esta_dentro_de_uma_palavra_da_dica() {
    for inside in
        ["Coxa|Vem com a sobrecoxa", "Título|Costuma ganhar subtítulo", "Coxa|Vem com a sobrecoxa, a outra sobrecoxa"]
    {
        assert_eq!(doubts(&list("x", inside)).len(), 1, "{inside}");
    }
    // Curta demais, ou só juntando palavras vizinhas ou as duas metades do hífen.
    let fine = "Par|Soma de dois ímpares\nCaro|Fica rouco\nRosa|Mar o salgou\nArca|Beira-mar cabe nela";
    assert_eq!(doubts(&list("x", fine)), []);
}

#[test]
fn nao_avisa_do_que_ja_e_erro() {
    for wrong in ["Coxa|Vem com a sobre-coxa", "Pintura|O que as pinturas são"] {
        let list = list("x", wrong);
        assert_eq!(problems(&list).len(), 1, "{wrong}");
        assert_eq!(doubts(&list), [], "{wrong}");
    }
}

#[test]
fn ao_conferir_um_tema_mostra_o_conflito_dele_com_outro_arquivo_e_cala_os_alheios() {
    let bank = [
        ("dev", "#\n#\nPipe|Leva de um lado a outro"),
        ("cozinha", "#\n#\n#\n#\nCano|Leva de um lado a outro"),
        ("qa", "Log|Diário do servidor"),
    ]
    .map(|(theme, text)| (theme.to_string(), list(theme, text)))
    .into();
    let (lines, errors) = report(&bank, &["dev".into()]);
    assert_eq!(errors, 1);
    assert!(lines.join("\n").contains("dev.txt:3  Pipe"));
    assert!(lines.join("\n").contains("cozinha.txt:5  Cano"));
    assert_eq!(report(&bank, &["qa".into()]).1, 0);
    assert_eq!(report(&bank, &[]).1, 1);
}

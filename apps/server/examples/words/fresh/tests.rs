use std::env;

use super::*;
use crate::testing::{list, one};

const WAITS: &str = "Onda|O surfista espera por ela|1";
const PERFECT: &str = "Onda|O surfista espera a perfeita|1";

fn old() -> Vec<Source> {
    vec![one("dev", WAITS), one("dev", PERFECT)]
}

#[test]
fn nao_cobra_o_que_ja_estava_no_banco_nem_se_mudou_de_tema_ou_de_nivel() {
    let now = [one("dev", WAITS), one("natureza", "Onda|O surfista espera a perfeita|2")];
    assert_eq!(echoes(&old(), &now), []);
}

#[test]
fn acusa_a_nova_que_repete_a_ideia_de_outra() {
    let mut now = old();
    now.push(one("qa", "Onda|Espera de todo surfista|1"));
    let what = "parecida com \"O surfista espera por ela\"".into();
    assert_eq!(echoes(&old(), &now), [Finding { entries: vec![&now[2]], what }]);
}

#[test]
fn deixa_reescrever_uma_dica_a_antiga_ja_nao_esta_no_banco() {
    assert_eq!(echoes(&[one("dev", WAITS)], &[one("dev", "Onda|O surfista espera, o rádio usa|1")]), []);
}

#[test]
fn deixa_retocar_uma_dica_antiga_que_ja_era_parecida_com_outra() {
    let mut now = vec![one("dev", WAITS), one("dev", "Onda|O surfista espera pela perfeita|1")];
    assert_eq!(echoes(&old(), &now), []);
    // Um retoque só perdoa uma dica: a outra é nova mesmo.
    now.push(one("dev", "Onda|Surfista espera sentado|1"));
    assert_eq!(echoes(&old(), &now).len(), 1);
}

#[test]
fn deixa_retocar_num_tema_a_dica_que_esta_igual_em_outro() {
    let before = [one("dev", WAITS), one("natureza", WAITS)];
    let now = [one("dev", WAITS), one("natureza", "Onda|O surfista espera sempre por ela|1")];
    assert_eq!(echoes(&before, &now), []);
}

#[test]
fn acusa_a_copia_de_uma_dica_que_ja_esta_em_outro_tema() {
    let now = [one("natureza", WAITS), one("dev", WAITS)];
    let what = "já está em dev.txt".into();
    assert_eq!(echoes(&[one("dev", WAITS)], &now), [Finding { entries: vec![&now[0]], what }]);
    // Retocar até ficar igual a outra também é copiar.
    assert_eq!(echoes(&old(), &[one("dev", WAITS), one("natureza", WAITS)]).len(), 1);
}

#[test]
fn para_em_vez_de_tratar_todas_as_dicas_como_novas_quando_nao_acha_a_base() {
    let dir = env::temp_dir().join(format!("ladrilho-base-{}", std::process::id()));
    let missing = || base(&dir).unwrap_err().to_string();
    assert!(missing().starts_with("Não achei o banco de palavras da base"));
    std::fs::create_dir(&dir).unwrap();
    std::fs::write(dir.join("GUIA.md"), "# Guia\n").unwrap();
    assert!(missing().starts_with("Não achei o banco de palavras da base"));
    std::fs::write(dir.join("dev.txt"), "Onda|Vai e vem|1\n").unwrap();
    assert_eq!(base(&dir).unwrap(), list("dev", "Onda|Vai e vem|1"));
    std::fs::remove_dir_all(&dir).unwrap();
}

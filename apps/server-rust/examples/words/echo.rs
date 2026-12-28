//! Reconhece a dica que repete a ideia de outra.
use std::collections::HashSet;

use crate::check::{reading, words_of};

/// Palavras de ligação e avisos do guia, que não dizem nada sobre a ideia da dica. Sem acentos, como `plain` as deixa.
const EMPTY: &str = "\
    PARA COMO QUEM ONDE PELO PELA PELOS PELAS MAIS MENOS DEPOIS ANTES ASSIM ENTRE SOBRE ESSE ESSA ESTE ESTA ISSO \
    DELE DELA SEUS SUAS QUANDO CADA TODO TODA TODOS TODAS AINDA MUITO MUITA OUTRO OUTRA TAMBEM NUNCA SEMPRE INGLES \
    SIGLA ABREV SIMBOLO";

/// Começo de cada palavra cheia: junta "tela" e "telas", "surfista" e "surfar".
fn stems(clue: &str) -> HashSet<String> {
    let full = words_of(clue).filter(|w| w.len() > 3 && !EMPTY.split(' ').any(|empty| empty == w));
    full.map(|w| w.chars().take(5).collect()).collect()
}

/// A primeira dica de `others` igual a esta ou com pelo menos `shared` palavras cheias em comum: costuma ser a mesma
/// ideia.
pub fn echo<'a>(clue: &str, others: impl IntoIterator<Item = &'a str>, shared: usize) -> Option<&'a str> {
    let (mine, read) = (stems(clue), reading(clue));
    others.into_iter().find(|other| reading(other) == read || stems(other).intersection(&mine).count() >= shared)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconhece_a_mesma_ideia_pelas_palavras_cheias_ainda_que_flexionadas() {
        let perfect = "O surfista espera a perfeita";
        assert_eq!(echo("Surfistas esperam por ela", ["Vai e vem", perfect], 2), Some(perfect));
        assert_eq!(echo("Surfistas esperam por ela", [perfect], 3), None);
    }

    #[test]
    fn nao_conta_palavra_de_ligacao_nem_o_aviso_de_lingua() {
        assert_eq!(echo("Casa em inglês, para quem volta", ["Botão em inglês, para quem sai"], 1), None);
    }

    #[test]
    fn acusa_a_dica_igual_mesmo_sem_palavra_cheia() {
        assert_eq!(echo("Vai e vem", ["vai e vem!"], 1), Some("vai e vem!"));
    }
}

//! O que as medidas têm em comum: as palavras dos arquivos e uma rodada como a do servidor, só na memória.
use std::collections::HashMap;
use std::time::{Duration, Instant};

use ladrilho_server::contract::{MIX, THEMES, ThemeId, theme};
use ladrilho_server::engine::Rng;
use ladrilho_server::room::Word;
use ladrilho_server::words::files::read_words;
use ladrilho_server::words::{Ask, Bank, Clue};

pub fn bank() -> Bank {
    let files = read_words().expect("sem os arquivos de palavras");
    let clues = files.into_iter().flat_map(|(theme, list)| {
        list.into_iter().map(move |e| Clue {
            answer: e.answer,
            grid: e.grid,
            clue: e.clue,
            theme: theme.clone(),
            level: e.level,
            word_at: None,
            clue_at: None,
        })
    });
    Bank::new(clues.collect())
}

/// Os temas de uma mesa, como em `dev+qa`. O nome errado seguiria até o fim, medindo uma mesa que não existe.
pub fn themes(line: &str) -> Vec<ThemeId> {
    let known = |id| theme(id).unwrap_or_else(|| panic!("Tema desconhecido: \"{id}\". Use: {}", THEMES.join(", ")));
    let themes: Vec<ThemeId> = line.split('+').map(known).collect();
    assert!(themes.len() == 1 || !themes.contains(&MIX), "A Mistura já é de todos os temas: peça só \"{MIX}\"");
    themes
}

/// Monta uma rodada, com a melhor de `grids` grades em cada lugar, e diz quanto demorou. Cada palavra vem com um aviso: é das
/// preferidas do pedido? Nada, se alguma grade não fechou.
pub fn play<'a>(bank: &'a Bank, ask: &Ask, seed: u32, grids: usize) -> (Option<Vec<(&'a Clue, bool)>>, Duration) {
    let start = Instant::now();
    let round = bank.round(ask, &mut Rng::new(seed), &|ready| ready < grids);
    let time = start.elapsed();
    // A rodada não diz o nível nem a preferência. A mesma semente repete o sorteio dela, que diz.
    let drawn: HashMap<&str, (&Clue, bool)> = bank
        .draw(ask, &mut Rng::new(seed))
        .iter()
        .map(|p| (&bank.clues[p.clue], p.main))
        .map(|(clue, main)| (clue.grid.as_str(), (clue, main)))
        .collect();
    let words = round.map(|round| {
        let word = |w: &Word| {
            let (clue, main) = drawn[w.grid.as_str()];
            assert_eq!(clue.clue, w.view.clue, "o sorteio não se repetiu");
            (clue, main)
        };
        round.words.iter().map(word).collect()
    });
    (words, time)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aceita_os_temas_do_jogo() {
        assert_eq!(themes("dev+qa"), ["dev", "qa"]);
        assert_eq!(themes("mistura"), [MIX]);
    }

    #[test]
    #[should_panic(expected = "Tema desconhecido: \"curtas\"")]
    fn recusa_o_tema_que_a_mesa_nao_pode_pedir() {
        themes("dev+curtas");
    }

    #[test]
    #[should_panic(expected = "peça só \"mistura\"")]
    fn recusa_a_mistura_com_outro_tema() {
        themes("mistura+dev");
    }
}

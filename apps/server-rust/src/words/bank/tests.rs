use std::collections::HashSet;

use super::*;
use crate::words::files::read_words;

fn bank() -> Bank {
    let clue = |theme: &str, e: crate::words::files::Entry| Clue {
        answer: e.answer,
        grid: e.grid,
        clue: e.clue,
        theme: theme.into(),
        level: e.level,
        word_at: None,
        clue_at: None,
    };
    let files = read_words().unwrap().into_iter();
    Bank::new(files.flat_map(|(theme, list)| list.into_iter().map(move |e| clue(&theme, e))).collect())
}

fn ask(themes: Vec<ThemeId>, level: u8, seen: Vec<Seen>) -> Ask {
    Ask { themes, pages: vec![PageKind::Inteira, PageKind::Dividida], level, seen }
}

#[test]
fn a_rodada_enche_o_retangulo_e_nao_repete_palavra() {
    let bank = bank();
    for (seed, themes) in [vec!["dev", "qa", "gestao"], vec![MIX], vec!["cozinha"]].into_iter().enumerate() {
        let round = bank.round(&ask(themes, 2, vec![]), &mut Rng::new(seed as u32)).unwrap();
        let unique: HashSet<&str> = round.words.iter().map(|w| w.grid.as_str()).collect();
        assert_eq!((round.grids.len(), unique.len()), (3, round.words.len()));
        for (on, g) in round.grids.iter().enumerate() {
            let mut cells = vec![' '; g.w * g.h];
            for w in round.words.iter().filter(|w| w.view.on == on) {
                let (v, down) = (&w.view, w.view.dir == Dir::D);
                let start = v.row * g.w + v.col;
                // A dica fica antes da primeira letra ou, na borda, dobra a esquina.
                let left = if down { v.row == 0 } else { v.col > 0 };
                let clue = if left { start - 1 } else { start - g.w };
                assert!(!cells[clue].is_ascii_uppercase());
                cells[clue] = '#';
                for (k, ch) in w.grid.chars().enumerate() {
                    let i = start + k * if down { g.w } else { 1 };
                    assert!(cells[i] == ' ' || cells[i] == ch, "{} não cruza", w.grid);
                    cells[i] = ch;
                }
            }
            assert!(!cells.contains(&' '), "casa vazia");
            assert!((0..g.w).all(|c| (cells[c] == '#') == (c % 2 == 0)), "a primeira linha alterna");
            assert!((0..g.h).all(|r| (cells[r * g.w] == '#') == (r % 2 == 0)), "a primeira coluna alterna");
        }
    }
}

use std::collections::HashSet;

use super::*;
use crate::words::testing::BANK;

fn ask(themes: Vec<ThemeId>, level: u8, seen: Vec<Seen>) -> Ask {
    Ask { themes, pages: vec![PageKind::Inteira, PageKind::Dividida], level, seen }
}

#[test]
fn a_rodada_enche_o_retangulo_e_nao_repete_palavra() {
    for (seed, themes) in [vec!["dev", "qa", "gestao"], vec![MIX], vec!["cozinha"]].into_iter().enumerate() {
        let round = BANK.round(&ask(themes, 2, vec![]), &mut Rng::new(seed as u32), &|_| false).unwrap();
        let unique: HashSet<&str> = round.words.iter().map(|w| w.grid.as_str()).collect();
        assert_eq!((round.grids.len(), unique.len()), (3, round.words.len()));
        for (on, g) in round.grids.iter().enumerate() {
            let mut cells = vec![' '; g.w * g.h];
            for w in round.words.iter().filter(|w| w.view.on == on) {
                let (v, down) = (&w.view, w.view.dir == Dir::D);
                let start = v.row * g.w + v.col;
                // A dica fica antes da primeira letra ou, na borda, dobra a esquina. A de quem segue pela borda
                // a partir do canto fica do outro lado da palavra.
                let clue = match (start, down) {
                    (0, false) => g.w,
                    (_, true) if v.col == 0 => start + 1,
                    (_, true) if v.row > 0 => start - g.w,
                    (_, false) if v.col == 0 => start - g.w,
                    _ => start - 1,
                };
                assert!(!cells[clue].is_ascii_uppercase());
                cells[clue] = '#';
                for (k, ch) in w.grid.chars().enumerate() {
                    let i = start + k * if down { g.w } else { 1 };
                    assert!(cells[i] == ' ' || cells[i] == ch, "{} não cruza", w.grid);
                    cells[i] = ch;
                }
            }
            assert!(!cells.contains(&' '), "casa vazia");
            let alternates = |line: Vec<char>| {
                // As palavras do canto vêm antes da alternância.
                let from = usize::from(line[1] != '#' && line[2] != '#');
                let edge = line.into_iter().skip(from).skip_while(|&x| x != '#');
                edge.enumerate().all(|(k, x)| (x == '#') == (k % 2 == 0))
            };
            assert!(alternates(cells[..g.w].to_vec()), "a primeira linha alterna");
            assert!(alternates(cells.iter().step_by(g.w).copied().collect()), "a primeira coluna alterna");
        }
    }
}

#[test]
fn linha_estragada_no_postgres_fica_de_fora_e_as_outras_continuam() {
    let clue = |grid: &str, level| Clue {
        answer: grid.into(),
        grid: grid.into(),
        clue: "Escrita à mão".into(),
        theme: "dev".into(),
        level,
        word_at: None,
        clue_at: None,
    };
    let bank = Bank::new(vec![clue("SOL", 4), clue("LUA", 1), clue("MAR", 0), clue("açaí", 2), clue("", 2)]);
    assert_eq!(bank.clues.iter().map(|c| c.grid.as_str()).collect::<Vec<_>>(), ["LUA"]);
    assert_eq!(bank.draw(&ask(vec!["dev"], 2, vec![]), &mut Rng::new(1)).len(), 1);
}

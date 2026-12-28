use std::collections::HashSet;

use super::*;
use crate::words::testing::BANK;

fn ask(themes: Vec<ThemeId>, level: u8, seen: Vec<Seen>) -> Ask {
    Ask { themes, pages: vec![PageKind::Inteira, PageKind::Dividida], level, seen }
}

fn cells_of(v: &WordView, w: usize) -> impl Iterator<Item = usize> {
    let (start, step) = (v.row * w + v.col, if v.dir == Dir::D { w } else { 1 });
    (0..v.len).map(move |k| start + k * step)
}

/// A dica fica antes da primeira letra ou, na borda, dobra a esquina. Sem casa ali, ou com uma letra nela, fica do outro lado.
fn clue_cell(v: &WordView, letters: &HashSet<usize>, w: usize) -> usize {
    let (start, down) = (v.row * w + v.col, v.dir == Dir::D);
    let edge = if down { v.row == 0 } else { v.col == 0 };
    let above = down != edge;
    let inside = if above { v.row > 0 } else { v.col > 0 };
    let before = start.wrapping_sub(if above { w } else { 1 });
    if inside && !letters.contains(&before) && !(down && v.col == 0) {
        return before;
    }
    start + if down { 1 } else { w }
}

/// Depois das palavras do canto, se houver, a borda alterna dica e letra?
fn alternates(line: &[char]) -> bool {
    let from = usize::from(line[1] != '#' && line[2] != '#');
    let edge = line.iter().skip(from).skip_while(|&&x| x != '#');
    edge.enumerate().all(|(k, &x)| (x == '#') == (k % 2 == 0))
}

#[test]
fn a_rodada_enche_o_retangulo_e_nao_repete_palavra() {
    for (seed, themes) in [vec!["dev", "qa", "gestao"], vec![MIX], vec!["cozinha"]].into_iter().enumerate() {
        let round = BANK.round(&ask(themes, 2, vec![]), &mut Rng::new(seed as u32), &|_| false).unwrap();
        let unique: HashSet<&str> = round.words.iter().map(|w| w.grid.as_str()).collect();
        assert_eq!((round.grids.len(), unique.len()), (3, round.words.len()));
        for (on, g) in round.grids.iter().enumerate() {
            let words: Vec<_> = round.words.iter().filter(|w| w.view.on == on).collect();
            let mut cells = vec![' '; g.w * g.h];
            for w in &words {
                for (i, ch) in cells_of(&w.view, g.w).zip(w.grid.chars()) {
                    assert!(cells[i] == ' ' || cells[i] == ch, "{} não cruza", w.grid);
                    cells[i] = ch;
                }
            }
            let letters = cells.iter().enumerate().filter(|(_, x)| **x != ' ').map(|(i, _)| i).collect();
            for w in &words {
                cells[clue_cell(&w.view, &letters, g.w)] = '#';
            }
            assert!(letters.iter().all(|&i| cells[i] != '#'), "dica sobre letra");
            assert!(!cells.contains(&' '), "casa vazia");
            assert!(alternates(&cells[..g.w]), "a primeira linha alterna");
            assert!(alternates(&cells.iter().step_by(g.w).copied().collect::<Vec<_>>()), "a primeira coluna alterna");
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

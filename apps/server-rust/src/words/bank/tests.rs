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

/// `levels` e `repeat` ainda medem o sorteio em TypeScript: com outros números, diriam uma coisa e o jogo faria outra.
#[test]
fn os_pesos_do_sorteio_sao_os_que_as_ferramentas_medem() {
    let theirs = include_str!("../../../../nest-server/src/words/words.service.ts");
    for (name, ours) in
        [("TIRED", TIRED), ("REST_DAYS", REST_DAYS), ("HALF", HALF), ("ON_THEME", ON_THEME), ("SEEN", SEEN)]
    {
        assert!(theirs.contains(&format!("\nconst {name} = {ours};")), "{name} mudou só de um lado");
    }
    for (row, party) in FIT.iter().zip(1..) {
        let cell =
            |(fit, word): (&Option<f64>, u8)| format!("{word}: {}", fit.map_or("null".into(), |f| f.to_string()));
        let row: Vec<String> = row.iter().zip(1..).map(cell).collect();
        let line = format!("  {party}: {{ {} }},", row.join(", "));
        assert!(theirs.contains(&line), "FIT mudou só de um lado: {line}");
    }
}

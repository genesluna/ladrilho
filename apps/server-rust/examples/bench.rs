//! Quanto o gerador demora e o que põe na grade, com as palavras de verdade, uma folha cheia e uma dividida, no nível médio.
//!
//!   cargo run --release --example bench 60 5    # rodadas, e quantas grades comparar em cada lugar
use std::env;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::time::Instant;

use ladrilho_server::contract::{PageKind, theme};
use ladrilho_server::engine::Rng;
use ladrilho_server::words::files::read_words;
use ladrilho_server::words::{Ask, Bank, Clue, GRIDS};

const TABLES: [&[&str]; 4] =
    [&["dev", "qa", "gestao"], &["cinema", "musica", "brasil"], &["cozinha", "historia"], &["mistura"]];

fn bank() -> Bank {
    let files = read_words().expect("sem os arquivos de palavras");
    let clues = files.into_iter().flat_map(|(theme, list)| {
        list.into_iter().map(move |x| Clue {
            answer: x.answer,
            grid: x.grid,
            clue: x.clue,
            theme: theme.clone(),
            level: x.level,
            word_at: None,
            clue_at: None,
        })
    });
    Bank::new(clues.collect())
}

fn main() {
    let number =
        |at, usual| env::args().nth(at).map_or(usual, |n| n.parse::<usize>().expect("os argumentos são números"));
    let (rounds, grids) = (number(1, 60), number(2, GRIDS));
    let bank = bank();
    let mut times = Vec::with_capacity(rounds);
    let (mut words, mut themed, mut two, mut three) = (0, 0, 0, 0);
    // Muda se qualquer grade mudar: compara duas versões do gerador.
    let mut print = DefaultHasher::new();
    for seed in 0..rounds {
        let names = TABLES[seed % TABLES.len()];
        let themes = names.iter().filter_map(|name| theme(name)).collect();
        let ask = Ask { themes, pages: vec![PageKind::Inteira, PageKind::Dividida], level: 2, seen: vec![] };
        let start = Instant::now();
        let round = bank.round(&ask, &mut Rng::new(seed as u32), &|ready| ready < grids).expect("nenhuma grade fechou");
        times.push(start.elapsed().as_secs_f64() * 1000.0);
        for word in &round.words {
            (&word.grid, word.view.on, word.view.row, word.view.col).hash(&mut print);
            words += 1;
            themed += usize::from(names.contains(&word.topic.as_ref()));
            two += usize::from(word.grid.len() == 2);
            three += usize::from(word.grid.len() == 3);
        }
    }
    times.sort_by(f64::total_cmp);
    let each = |n: usize| n as f64 / rounds as f64;
    println!(
        "tempo      média {:.0} ms, mediana {:.0} ms",
        times.iter().sum::<f64>() / rounds as f64,
        times[rounds / 2]
    );
    println!("palavras   {:.0} por rodada, {:.1} do tema", each(words), each(themed));
    println!("curtas     {:.1} de duas letras, {:.1} de três", each(two), each(three));
    println!("impressão  {:016x}", print.finish());
}

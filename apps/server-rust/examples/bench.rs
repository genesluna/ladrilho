//! Quanto o gerador demora e o que põe na grade, com as palavras de verdade, uma folha cheia e uma dividida, no nível médio.
//!
//!   cargo run --release --example bench 60 5    # rodadas, e quantas grades comparar em cada lugar
mod common;

use std::env;
use std::hash::{DefaultHasher, Hash, Hasher};

use ladrilho_server::contract::PageKind;
use ladrilho_server::words::{Ask, GRIDS};

const TABLES: [&str; 4] = ["dev+qa+gestao", "cinema+musica+brasil", "cozinha+historia", "mistura"];

fn main() {
    let number =
        |at, usual| env::args().nth(at).map_or(usual, |n| n.parse::<usize>().expect("os argumentos são números"));
    let (rounds, grids) = (number(1, 60), number(2, GRIDS));
    let bank = common::bank();
    let mut times = Vec::with_capacity(rounds);
    let (mut all, mut themed, mut two, mut three) = (0, 0, 0, 0);
    // Muda se qualquer grade mudar: compara duas versões do gerador.
    let mut print = DefaultHasher::new();
    for (seed, table) in (0..).zip(TABLES.iter().cycle().take(rounds)) {
        let pages = vec![PageKind::Inteira, PageKind::Dividida];
        let ask = Ask { themes: common::themes(table), pages, level: 2, seen: vec![] };
        let (words, time) = common::play(&bank, &ask, seed, grids);
        times.push(time.as_secs_f64() * 1000.0);
        for (clue, main) in words.expect("nenhuma grade fechou") {
            clue.grid.hash(&mut print);
            all += 1;
            themed += usize::from(main);
            two += usize::from(clue.grid.len() == 2);
            three += usize::from(clue.grid.len() == 3);
        }
    }
    times.sort_by(f64::total_cmp);
    let each = |n: usize| n as f64 / rounds as f64;
    let mean = times.iter().sum::<f64>() / rounds as f64;
    println!("tempo      média {mean:.0} ms, mediana {:.0} ms", times[rounds / 2]);
    println!("palavras   {:.0} por rodada, {:.1} do tema", each(all), each(themed));
    println!("curtas     {:.1} de duas letras, {:.1} de três", each(two), each(three));
    println!("impressão  {:016x}", print.finish());
}

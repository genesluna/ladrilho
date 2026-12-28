//! O que cada nível de partida põe na grade, e em quanto tempo. Cada argumento é uma mesa à parte.
//!
//!   cargo run --release --example levels dev qa
mod common;

use std::env;
use std::time::Duration;

use ladrilho_server::contract::{MIX, PageKind};
use ladrilho_server::words::{Ask, Bank, GRIDS};

const RUNS: usize = 3;

fn measure(bank: &Bank, table: &str, level: u8, name: &str) {
    let ask = Ask { themes: common::themes(table), pages: vec![PageKind::Inteira], level, seen: vec![] };
    let mut count = [0; 3];
    let (mut own, mut failed) = (0, 0);
    let mut slowest = Duration::ZERO;
    for _ in 0..RUNS {
        let (words, time) = common::play(bank, &ask, rand::random(), GRIDS);
        slowest = slowest.max(time);
        failed += usize::from(words.is_none());
        for (clue, main) in words.unwrap_or_default() {
            count[usize::from(clue.level) - 1] += 1;
            own += usize::from(main);
        }
    }
    let all = count.iter().sum::<usize>().max(1);
    let part = |n: usize| format!("{:3.0}%", n as f64 / all as f64 * 100.0);
    println!(
        "{table:<11} {name:<8} leves {}  médias {}  difíceis {}  do tema {}  falhas {failed}/{RUNS}  até {:.1} s",
        part(count[0]),
        part(count[1]),
        part(count[2]),
        part(own),
        slowest.as_secs_f64()
    );
}

fn main() {
    let mut tables: Vec<String> = env::args().skip(1).collect();
    if tables.is_empty() {
        tables.push(MIX.into());
    }
    // O nome errado no fim da lista não deve esperar as outras mesas.
    for table in &tables {
        common::themes(table);
    }
    let bank = common::bank();
    for table in &tables {
        for (level, name) in (1..).zip(["Leve", "Médio", "Difícil"]) {
            measure(&bank, table, level, name);
        }
    }
}

//! Joga várias rodadas seguidas, como um grupo que volta sempre, e mostra quanto as palavras se repetem.
//!
//!   cargo run --release --example repeat [temas] [nível] [rodadas] [horas entre rodadas] [grades por lugar]
//!   cargo run --release --example repeat dev+qa+gestao 2 20 168
//!
//! O intervalo muda tudo, porque o descanso é contado em dias: compare 2 (várias numa noite), 72 e 168 (uma por semana).
mod common;

use std::collections::{BTreeMap, HashMap, HashSet};
use std::env;
use std::time::Duration;

use ladrilho_server::contract::{MIX, PageKind};
use ladrilho_server::words::{Ask, Bank, GRIDS, Seen};

/// Quem joga nota a palavra que volta em poucas rodadas.
const SOON: usize = 5;
/// Tetos das faixas de intervalo, em rodadas.
const GAPS: [usize; 3] = [SOON, 10, 20];

/// Uma palavra que foi à mesa, com a dica que levou.
#[derive(Clone, Copy)]
struct Use<'a> {
    grid: &'a str,
    clue: &'a str,
}

/// Uma palavra que já tinha saído.
#[derive(Debug, PartialEq)]
struct Return<'a> {
    grid: &'a str,
    round: usize,
    /// Rodadas desde a última vez.
    gap: usize,
    /// Saiu dentro da janela recente, a que quem joga percebe.
    soon: bool,
    /// Voltou com uma dica que já tinha levado dentro da janela, e não só com a última.
    same_clue: bool,
    /// Voltou com uma dica que já tinha levado, em qualquer época.
    old_clue: bool,
}

/// As voltas de uma sequência de rodadas.
fn returns<'a>(history: &[Vec<Use<'a>>]) -> Vec<Return<'a>> {
    let mut past: HashMap<&str, Vec<(usize, &str)>> = HashMap::new();
    let mut out = vec![];
    for (round, uses) in history.iter().enumerate() {
        for &Use { grid, clue } in uses {
            let before = past.entry(grid).or_default();
            if let Some(&(last, _)) = before.last() {
                let recent = |at: usize| round - at <= SOON;
                out.push(Return {
                    grid,
                    round,
                    gap: round - last,
                    soon: recent(last),
                    same_clue: before.iter().any(|&(at, worn)| recent(at) && worn == clue),
                    old_clue: before.iter().any(|&(_, worn)| worn == clue),
                });
            }
            before.push((round, clue));
        }
    }
    out
}

/// Quantos valores caem em cada faixa de `GAPS`; o que passa do último teto fica na faixa final.
fn spread(gaps: impl Iterator<Item = usize>) -> [usize; GAPS.len() + 1] {
    let mut out = [0; GAPS.len() + 1];
    for gap in gaps {
        out[GAPS.partition_point(|&top| top < gap)] += 1;
    }
    out
}

struct Played<'a> {
    history: Vec<Vec<Use<'a>>>,
    /// Parte das palavras de cada rodada que é do tema pedido: o rodízio também a gasta.
    themed: Vec<f64>,
    slowest: Duration,
    failed: usize,
}

/// As rodadas em sequência. O que saiu em cada uma volta para o sorteio com a idade em dias, como `Db::seen` a daria.
fn play<'a>(bank: &'a Bank, mut ask: Ask, rounds: usize, hours: f64, grids: usize) -> Played<'a> {
    let mut out = Played { history: vec![], themed: vec![], slowest: Duration::ZERO, failed: 0 };
    for round in 0..rounds {
        let seen = |(at, uses): (usize, &Vec<Use>)| {
            let age = (round - at) as f64 * hours / 24.0;
            uses.iter().map(|u| Seen { grid: u.grid.into(), clue: u.clue.into(), age }).collect::<Vec<_>>()
        };
        ask.seen = out.history.iter().enumerate().flat_map(seen).collect();
        let (words, time) = common::play(bank, &ask, rand::random(), grids);
        out.slowest = out.slowest.max(time);
        out.failed += usize::from(words.is_none());
        let words = words.unwrap_or_default();
        out.themed.push(ratio(words.iter().filter(|(_, main)| *main).count(), words.len()));
        out.history.push(words.iter().map(|(c, _)| Use { grid: &c.grid, clue: &c.clue }).collect());
    }
    out
}

fn ratio(n: usize, all: usize) -> f64 {
    n as f64 / all.max(1) as f64
}

fn pct(x: f64) -> String {
    format!("{:.0}%", x * 100.0)
}

fn of(n: usize, all: usize) -> String {
    format!("{n} de {all} ({})", pct(ratio(n, all)))
}

/// Um valor de cada item, separados.
fn join<T>(items: impl IntoIterator<Item = T>, by: &str, show: impl FnMut(T) -> String) -> String {
    items.into_iter().map(show).collect::<Vec<_>>().join(by)
}

/// O tamanho da palavra, com as de `last` letras ou mais juntas.
fn size(grid: &str, last: usize) -> usize {
    grid.len().min(last)
}

fn letters(n: usize, last: usize) -> String {
    format!("{n}{} letras", if n == last { "+" } else { "" })
}

fn print_sizes(bank: &Bank, history: &[Vec<Use>]) {
    let mut clues: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    for u in history.iter().flatten() {
        clues.entry(u.grid).or_default().push(u.clue);
    }
    for n in 2..=6 {
        let mut list: Vec<(&str, &Vec<&str>)> =
            clues.iter().filter(|(grid, _)| size(grid, 6) == n).map(|(grid, at)| (*grid, at)).collect();
        list.sort_by_key(|(_, at)| std::cmp::Reverse(at.len()));
        let uses: usize = list.iter().map(|(_, at)| at.len()).sum();
        let pool: HashSet<&str> = bank.clues.iter().map(|c| c.grid.as_str()).filter(|g| size(g, 6) == n).collect();
        println!(
            "{}: {:.1} por rodada, {} diferentes de {} no banco, {} repetidas",
            letters(n, 6),
            ratio(uses, history.len()),
            list.len(),
            pool.len(),
            list.iter().filter(|(_, at)| at.len() > 1).count()
        );
        let top = join(list.iter().filter(|(_, at)| at.len() > 2).take(10), "; ", |(grid, at)| {
            format!("{grid}×{}, {} dicas", at.len(), at.iter().collect::<HashSet<_>>().len())
        });
        if !top.is_empty() {
            println!("  mais repetidas: {top}");
        }
    }
}

fn print_returns(back: &[Return], total: usize) {
    let soon: Vec<&Return> = back.iter().filter(|b| b.soon).collect();
    let same = soon.iter().filter(|b| b.same_clue).count();
    println!("voltaram em até {SOON} rodadas: {} palavras", of(soon.len(), total));
    println!(
        "  com dica já vista nessas rodadas: {}; com outra: {}",
        of(same, soon.len()),
        of(soon.len() - same, soon.len())
    );
    let by_size = |n| format!("{} {}", letters(n, 5), soon.iter().filter(|b| size(b.grid, 5) == n).count());
    println!("  por tamanho: {}", join(2..=5, ", ", by_size));
    println!("já vistas desde o começo: {} palavras", of(back.len(), total));
    let old = back.iter().filter(|b| b.old_clue).count();
    println!("  com dica já vista em qualquer época: {}", of(old, back.len()));
    let band = |(k, n): (usize, usize)| match GAPS.get(k) {
        Some(top) => format!("{} a {top}: {n}", if k == 0 { 1 } else { GAPS[k - 1] + 1 }),
        None => format!("mais de {}: {n}", GAPS[k - 1]),
    };
    let bands = join(spread(back.iter().map(|b| b.gap)).into_iter().enumerate(), ", ", band);
    let mean = ratio(back.iter().map(|b| b.gap).sum(), back.len());
    println!("  rodadas até voltar: {mean:.1} em média ({bands})");
}

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let arg = |at: usize, default| args.get(at).map_or(default, String::as_str);
    let table = arg(0, MIX);
    let themes = common::themes(table);
    let level: u8 = arg(1, "2").parse().ok().filter(|n| (1..=3).contains(n)).expect("o nível vai de 1 a 3");
    let rounds: usize = arg(2, "20").parse().expect("quantas rodadas?");
    let hours: f64 = arg(3, "2").parse().expect("quantas horas entre as rodadas?");
    let grids = args.get(4).map_or(GRIDS, |n| n.parse().expect("quantas grades por lugar?"));

    let bank = common::bank();
    let ask = Ask { themes, pages: vec![PageKind::Inteira, PageKind::Dividida], level, seen: vec![] };
    let Played { history, themed, slowest, failed } = play(&bank, ask, rounds, hours, grids);
    let back = returns(&history);
    let total = history.iter().map(Vec::len).sum();
    println!(
        "{table}, nível {level}: {rounds} rodadas a cada {hours} h, {:.0} palavras por rodada, rodada mais lenta em {:.1} s, {failed} sem fechar",
        ratio(total, rounds),
        slowest.as_secs_f64()
    );
    let whose = if table == MIX { "preferidas da Mistura" } else { "do tema" };
    println!("{whose}, por rodada: {}", join(themed, " ", pct));
    let again = |(k, uses): (usize, &Vec<Use>)| pct(ratio(back.iter().filter(|b| b.round == k).count(), uses.len()));
    println!("já vistas, por rodada: {}", join(history.iter().enumerate(), " ", again));
    let soon = |k| back.iter().filter(|b| b.soon && b.round == k).count().to_string();
    println!("vistas nas {SOON} rodadas anteriores: {}", join(0..rounds, " ", soon));
    print_sizes(&bank, &history);
    print_returns(&back, total);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Uma rodada por letra, com AR levando a dica de mesmo nome; no espaço, AR não sai.
    fn last(rounds: &str) -> Option<Return<'_>> {
        let round = |k: usize| match &rounds[k..=k] {
            " " => vec![],
            clue => vec![Use { grid: "AR", clue }],
        };
        returns(&(0..rounds.len()).map(round).collect::<Vec<_>>()).pop()
    }

    fn back(round: usize, gap: usize, [soon, same_clue, old_clue]: [bool; 3]) -> Option<Return<'static>> {
        Some(Return { grid: "AR", round, gap, soon, same_clue, old_clue })
    }

    #[test]
    fn nao_conta_a_primeira_vez() {
        assert_eq!(last("A"), None);
        assert_eq!(last("   A"), None);
    }

    #[test]
    fn a_quinta_rodada_ainda_e_recente_e_a_sexta_nao() {
        assert_eq!(last("A    A"), back(5, 5, [true, true, true]));
        assert_eq!(last("A     A"), back(6, 6, [false, false, true]));
    }

    #[test]
    fn compara_com_todas_as_dicas_da_janela_e_nao_so_com_a_ultima() {
        assert_eq!(last("ABA"), back(2, 1, [true, true, true]));
        assert_eq!(last("ABC"), back(2, 1, [true, false, false]));
    }

    #[test]
    fn esquece_a_dica_que_saiu_da_janela_mesmo_que_a_palavra_tenha_voltado_depois() {
        assert_eq!(last("A   B A"), back(6, 2, [true, false, true]));
    }

    #[test]
    fn reparte_os_intervalos_em_faixas_com_o_teto_dentro_da_faixa() {
        assert_eq!(spread([1, 5, 6, 10, 20, 21, 40].into_iter()), [2, 2, 1, 2]);
        assert_eq!(spread([].into_iter()), [0; 4]);
    }
}

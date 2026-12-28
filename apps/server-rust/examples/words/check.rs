//! Confere o banco: o que reprova uma dica e o que pede a decisão de uma pessoa.
use std::collections::{HashMap, HashSet};

use ladrilho_server::contract::plain;
use unicode_normalization::UnicodeNormalization;

use crate::{Source, Themes};

const CLUE_MAX: usize = 46;
const GRID_MAX: usize = 14;
/// Até este tamanho a resposta volta sempre, e por isso pode ter várias dicas no mesmo arquivo.
const MANY_CLUES: usize = 5;
/// Menor resposta procurada dentro das palavras da dica. Com menos letras, quase todo achado é coincidência.
const INSIDE_MIN: usize = 4;

/// O que há de errado, e em que entradas.
#[derive(Debug, PartialEq)]
pub struct Finding<'a> {
    pub entries: Vec<&'a Source>,
    pub what: String,
}

pub fn words_of(clue: &str) -> impl Iterator<Item = String> {
    clue.split(|c: char| !c.is_alphabetic() && !c.is_ascii_digit()).map(plain).filter(|word| !word.is_empty())
}

/// Entrega a resposta: a própria palavra ou, nas maiores, o mesmo radical.
fn gives_away(word: &str, grid: &str) -> bool {
    word == grid || (grid.len() >= 6 && word.starts_with(&grid[..5]))
}

/// "O de Aquiles…": sem a lacuna, o artigo solto parece letra ou símbolo.
fn loose_article(clue: &str) -> bool {
    const LINKS: [&str; 13] = ["da", "de", "do", "das", "des", "dos", "em", "na", "no", "nas", "nos", "com", "sem"];
    let mut words = clue.split(' ');
    words.next().is_some_and(|w| ["O", "A", "Os", "As"].contains(&w))
        && words.next().is_some_and(|w| LINKS.contains(&w))
        && words.next().is_some()
}

/// O que se vê olhando só a entrada.
fn flaws(Source { grid, clue, .. }: &Source) -> Vec<String> {
    let mut out = vec![];
    if !(2..=GRID_MAX).contains(&grid.len()) {
        out.push(format!("resposta deve ter de 2 a {GRID_MAX} letras"));
    }
    let size = clue.chars().count();
    if !(6..=CLUE_MAX).contains(&size) {
        out.push(format!("dica com {size} caracteres (de 6 a {CLUE_MAX})"));
    }
    if clue.ends_with(['.', ';']) {
        out.push("dica não termina com ponto".into());
    }
    if loose_article(clue) {
        out.push("marque com (?) o lugar da resposta".into());
    }
    let given = words_of(clue).filter(|w| gives_away(w, grid));
    out.extend(given.map(|w| format!("\"{w}\" entrega a resposta")));
    out
}

/// Problemas de uma lista, cada um com a entrada a corrigir.
pub fn problems<'a>(list: impl IntoIterator<Item = &'a Source>) -> Vec<Finding<'a>> {
    let mut out = vec![];
    let mut seen: HashMap<&str, &str> = HashMap::new();
    let mut clues = HashSet::new();
    for e in list {
        let mut found = flaws(e);
        if !clues.insert((&e.grid, plain(&e.clue))) {
            found.push("dica repetida".into());
        }
        if let Some(old) = seen.insert(&e.grid, &e.clue)
            && e.grid.len() > MANY_CLUES
        {
            found.push(format!("repetida (já existe \"{old}\")"));
        }
        out.extend(found.into_iter().map(|what| Finding { entries: vec![e], what }));
    }
    out
}

/// A dica como se lê: sem caixa nem pontuação. Ficam os acentos, os números, os símbolos e a lacuna, que mudam o
/// sentido.
pub fn reading(clue: &str) -> String {
    let clue = clue.nfc().collect::<String>().to_lowercase().replace("(?)", "_");
    let words = clue.split(|c: char| c.is_whitespace() || "\"'“”‘’«».,;:!?()…–—-".contains(c));
    words.filter(|word| !word.is_empty()).collect::<Vec<_>>().join(" ")
}

/// Grupos de entradas com a mesma chave em que `pick` dá mais de um valor, na ordem em que aparecem.
fn split<'a, K: PartialEq>(
    bank: impl IntoIterator<Item = &'a Source>,
    key: impl Fn(&Source) -> String,
    pick: impl Fn(&'a Source) -> K,
) -> impl Iterator<Item = Vec<&'a Source>> {
    let mut groups: Vec<Vec<&Source>> = vec![];
    let mut at = HashMap::new();
    for e in bank {
        let group = *at.entry(key(e)).or_insert(groups.len());
        if group == groups.len() {
            groups.push(vec![]);
        }
        groups[group].push(e);
    }
    groups.into_iter().filter(move |g| g.iter().any(|e| pick(e) != pick(g[0])))
}

/// Mesma dica para respostas do mesmo tamanho: quem erra não tinha como saber. Só aparece olhando o banco inteiro.
pub fn clashes<'a>(bank: impl IntoIterator<Item = &'a Source>) -> Vec<Finding<'a>> {
    split(bank, |e| format!("{}|{}", e.grid.len(), reading(&e.clue)), |e| &e.grid)
        .map(|entries| Finding { entries, what: "mesma dica para respostas do mesmo tamanho".into() })
        .collect()
}

/// O que pede a decisão de uma pessoa, e por isso não reprova.
pub fn doubts<'a>(bank: impl IntoIterator<Item = &'a Source> + Clone) -> Vec<Finding<'a>> {
    let uneven = split(bank.clone(), |e| format!("{}|{}", e.grid, reading(&e.clue)), |e| e.level)
        .map(|entries| Finding { entries, what: "mesmo par com níveis diferentes".into() });
    let inside = bank.into_iter().filter(|e| e.grid.len() >= INSIDE_MIN).filter_map(|e| {
        let word = words_of(&e.clue).find(|w| w.contains(&e.grid) && !gives_away(w, &e.grid))?;
        Some(Finding { entries: vec![e], what: format!("a resposta aparece dentro de \"{word}\"") })
    });
    uneven.chain(inside).collect()
}

fn show(mark: char, Finding { entries, what }: &Finding) -> Vec<String> {
    let place = |e: &&Source| format!("      {}.txt:{}  {} | {} | {}", e.theme, e.line, e.answer, e.clue, e.level);
    [format!("  {mark} {what}")].into_iter().chain(entries.iter().map(place)).collect()
}

fn summary(theme: &str, list: &[Source]) -> String {
    let size = |n| {
        let count = list.iter().filter(|e| e.grid.len().min(8) == n).count();
        format!("{n}{}:{count}", if n == 8 { "+" } else { "" })
    };
    let level = |(n, name)| format!("{name} {}", list.iter().filter(|e| e.level == n).count());
    let sizes = (2..=8).map(size).collect::<Vec<_>>().join(" ");
    let levels = (1..).zip(["leve", "médio", "difícil"]).map(level).collect::<Vec<_>>().join(", ");
    format!("{theme}: {} entradas ({sizes}; {levels})", list.len())
}

/// O relatório e quantos erros há. Os temas pedidos filtram o que se mostra, mas a comparação é sempre com o banco
/// inteiro.
fn report(bank: &Themes, only: &[String]) -> (Vec<String>, usize) {
    let all: Vec<&Source> = bank.iter().flat_map(|(_, list)| list).collect();
    let wanted = |theme: &String| only.is_empty() || only.contains(theme);
    let asked = |f: &Finding| f.entries.iter().any(|e| wanted(&e.theme));
    let mut lines = vec![];
    let mut errors = 0;
    for (theme, list) in bank.iter().filter(|(theme, _)| wanted(theme)) {
        let found = problems(list);
        errors += found.len();
        lines.push(summary(theme, list));
        lines.extend(found.iter().flat_map(|f| show('!', f)));
    }
    let shared: Vec<Finding> = clashes(all.iter().copied()).into_iter().filter(asked).collect();
    let unsure: Vec<Finding> = doubts(all.iter().copied()).into_iter().filter(asked).collect();
    errors += shared.len();
    for (title, mark, found) in [("entre arquivos:", '!', &shared), ("avisos, para decidir caso a caso:", '?', &unsure)]
    {
        if !found.is_empty() {
            lines.push(title.into());
            lines.extend(found.iter().flat_map(|f| show(mark, f)));
        }
    }
    let grids: HashSet<&str> = all.iter().map(|e| e.grid.as_str()).collect();
    lines.push(format!("total: {} respostas diferentes, {errors} problemas, {} avisos", grids.len(), unsure.len()));
    (lines, errors)
}

/// Mostra o relatório e diz se está tudo certo.
pub fn run(bank: &Themes, only: &[String]) -> bool {
    let (lines, errors) = report(bank, only);
    println!("{}", lines.join("\n"));
    errors == 0
}

#[cfg(test)]
mod tests;

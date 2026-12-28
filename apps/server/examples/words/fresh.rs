//! Confere só as dicas novas: as que não estavam no banco quando a branch saiu da base.
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::{io, ptr};

use crate::check::{Finding, reading};
use crate::echo::echo;
use crate::{Source, Themes, load};

/// Mais folgado que o do lote: aqui não há candidata de sobra para pôr no lugar.
const SHARED: usize = 2;

fn pair(e: &Source) -> (&str, String) {
    (&e.grid, reading(&e.clue))
}

/// O que `list` tem a mais que `other`, contando as cópias: o mesmo par em dois temas são duas entradas.
fn extra<'a>(list: impl IntoIterator<Item = &'a Source>, other: &'a [Source]) -> Vec<&'a Source> {
    let mut left: HashMap<_, usize> = HashMap::new();
    for e in other {
        *left.entry(pair(e)).or_default() += 1;
    }
    let is_extra = |e: &&'a Source| match left.get_mut(&pair(e)) {
        Some(n) if *n > 0 => {
            *n -= 1;
            false
        }
        _ => true,
    };
    list.into_iter().filter(is_extra).collect()
}

/// Dicas que não estavam em `before` e repetem outra da mesma resposta, ou a ideia dela, em qualquer tema.
fn echoes<'a>(before: &'a [Source], now: &'a [Source]) -> Vec<Finding<'a>> {
    let home: HashSet<_> = before.iter().map(|e| (&e.theme, pair(e))).collect();
    // Quem ficou no lugar vem antes: numa cópia, a que sobra é a do outro tema.
    let (stayed, moved): (Vec<_>, Vec<_>) = now.iter().partition(|e| home.contains(&(&e.theme, pair(e))));
    let mut gone = extra(before, now);
    let mut fault = |e: &Source| {
        let others: Vec<&Source> = now.iter().filter(|o| !ptr::eq(*o, e) && o.grid == e.grid).collect();
        if let Some(twin) = others.iter().find(|o| pair(o) == pair(e)) {
            return Some(format!("já está em {}.txt", twin.theme));
        }
        let like = |clue: &str, other: &str| echo(clue, [other], SHARED).is_some();
        let alike: Vec<&str> = others.iter().map(|o| o.clue.as_str()).filter(|clue| like(&e.clue, clue)).collect();
        let first = alike.first()?;
        // Retoque: a versão que saiu já tinha as mesmas semelhanças. Cada uma que saiu perdoa uma só.
        let old = gone.iter().position(|g| g.grid == e.grid && alike.iter().all(|clue| like(&g.clue, clue)));
        if let Some(old) = old {
            gone.remove(old);
            return None;
        }
        Some(format!("parecida com \"{first}\""))
    };
    let added = extra(stayed.into_iter().chain(moved), before);
    added.into_iter().filter_map(|e| Some(Finding { entries: vec![e], what: fault(e)? })).collect()
}

/// O banco como era na base. Sem ele, todas as dicas pareceriam novas.
fn base(dir: &Path) -> io::Result<Vec<Source>> {
    let themes = if dir.is_dir() { load(dir)? } else { vec![] };
    let list: Vec<Source> = themes.into_iter().flat_map(|(_, list)| list).collect();
    if list.is_empty() {
        return Err(io::Error::other(format!("Não achei o banco de palavras da base em {}", dir.display())));
    }
    Ok(list)
}

/// Mostra as novas que repetem outra e diz se não há nenhuma.
pub fn run(dir: &Path, bank: Themes) -> io::Result<bool> {
    let before = base(dir)?;
    let now: Vec<Source> = bank.into_iter().flat_map(|(_, list)| list).collect();
    let found = echoes(&before, &now);
    for Finding { entries, what } in &found {
        for e in entries {
            println!("! {}.txt:{}  {} | {}\n    {what}", e.theme, e.line, e.answer, e.clue);
        }
    }
    println!("{} dicas novas repetem a ideia de outra", found.len());
    Ok(found.is_empty())
}

#[cfg(test)]
mod tests;

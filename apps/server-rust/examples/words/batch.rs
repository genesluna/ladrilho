//! Passa um lote de candidatas pelos três filtros e pela releitura do GUIA.md. O comando é o mesmo todas as vezes: ele
//! olha o que já há na pasta e escreve o arquivo seguinte.
use std::collections::HashMap;
use std::path::Path;
use std::{fs, io, ptr};

use ladrilho_server::contract::plain;
use ladrilho_server::words::files;

use crate::check::{clashes, doubts, problems, reading};
use crate::echo::echo;
use crate::{Source, Themes, sources};

/// Uma palavra cheia em comum já reprova: barra algumas boas, e por isso se escreve com sobra.
const SHARED: usize = 1;

/// As perguntas do GUIA.md, na ordem em que o leitor responde.
const QUESTIONS: [&str; 5] = ["fato", "resposta única", "nível", "interesse", "respeito"];

/// O que saiu do lote, e por quê.
#[derive(Debug, PartialEq)]
struct Out<'a> {
    entry: &'a Source,
    why: String,
}

#[derive(Debug, Default)]
struct Sorted<'a> {
    kept: Vec<&'a Source>,
    out: Vec<Out<'a>>,
}

fn sort<'a>(
    list: impl IntoIterator<Item = &'a Source>,
    mut fault: impl FnMut(&'a Source) -> Option<String>,
) -> Sorted<'a> {
    let mut sorted = Sorted::default();
    for entry in list {
        match fault(entry) {
            Some(why) => sorted.out.push(Out { entry, why }),
            None => sorted.kept.push(entry),
        }
    }
    sorted
}

/// O que reprova a candidata, a última de `all`.
fn fault(e: &Source, all: &[&Source]) -> Option<String> {
    let near = || all.iter().copied();
    let mut found = problems(near().filter(|o| o.theme == e.theme));
    found.extend(clashes(near()));
    found.extend(doubts(near()));
    if let Some(found) = found.into_iter().find(|f| f.entries.iter().any(|o| ptr::eq(*o, e))) {
        return Some(found.what);
    }
    let others = near().filter(|o| !ptr::eq(*o, e) && o.grid == e.grid).map(|o| o.clue.as_str());
    echo(&e.clue, others, SHARED).map(|same| format!("parecida com \"{same}\""))
}

/// Filtro 1, só com regras: o mesmo lote e o mesmo banco dão sempre o mesmo resultado. Cada candidata se mede com o
/// banco e com as que já passaram, porque a reprovada não entra e não pode derrubar outra.
fn sift<'a>(list: &'a [Source], bank: &'a Themes) -> Sorted<'a> {
    // Só pode haver conflito com quem tem a mesma resposta ou a mesma dica; olhar o banco todo a cada uma seria lento.
    let mut near: HashMap<String, Vec<&Source>> = HashMap::new();
    let keys = |e: &Source| [e.grid.clone(), reading(&e.clue)];
    for e in bank.iter().flat_map(|(_, list)| list) {
        keys(e).into_iter().for_each(|key| near.entry(key).or_default().push(e));
    }
    sort(list, |e| {
        let mut all: Vec<&Source> = vec![];
        for &o in keys(e).iter().filter_map(|key| near.get(key)).flatten() {
            if !all.iter().any(|a| ptr::eq(*a, o)) {
                all.push(o);
            }
        }
        all.push(e);
        let why = fault(e, &all);
        if why.is_none() {
            keys(e).into_iter().for_each(|key| near.entry(key).or_default().push(e));
        }
        why
    })
}

/// Letras que os cruzamentos já teriam dado: uma sim, uma não. Na leve, a dica tem de bastar sozinha.
fn crossed(e: &Source) -> String {
    e.grid.char_indices().map(|(k, c)| if e.level > 1 && k % 2 == 1 { c } else { '_' }).collect()
}

fn lines<'a>(list: &[&'a Source], show: impl FnMut(&'a Source) -> String) -> String {
    list.iter().copied().map(show).collect::<Vec<_>>().join("\n")
}

/// A prova às cegas: tudo o que a mesa vê, e nada da resposta.
fn exam(list: &[&Source]) -> String {
    lines(list, |e| format!("{}|{}|{}|{}", e.line, e.clue, e.grid.len(), crossed(e)))
}

fn row(e: &Source) -> String {
    format!("{}|{}|{}", e.answer, e.clue, e.level)
}

/// A folha dos critérios, com as dicas que a resposta já tem.
fn sheet(list: &[&Source], bank: &Themes) -> String {
    lines(list, |e| {
        let mut out = vec![format!("{}|{}", e.line, row(e))];
        for old in bank.iter().flat_map(|(_, list)| list).filter(|o| o.grid == e.grid) {
            let old = format!("    já tem: {}", old.clue);
            if !out.contains(&old) {
                out.push(old);
            }
        }
        out.join("\n")
    })
}

/// O número da entrada e o que se disse dela.
fn fields(row: &str) -> [&str; 2] {
    let mut parts = row.split('|').map(str::trim);
    [(); 2].map(|()| parts.next().unwrap_or_default())
}

/// `número|a, b, c` por linha.
fn replies(text: &str) -> HashMap<usize, Vec<&str>> {
    let reply = |row| {
        let [line, said] = fields(row);
        Some((line.parse().ok()?, said.split(',').map(str::trim).collect()))
    };
    text.lines().filter(|row| row.contains('|')).filter_map(reply).collect()
}

/// A palavra entra no lugar da resposta, com as letras que a prova mostrou?
fn fits(word: &str, e: &Source) -> bool {
    word.len() == e.grid.len() && crossed(e).chars().zip(word.chars()).all(|(c, w)| c == '_' || c == w)
}

/// Filtro 2: quem não viu a resposta tem de chegar a ela, e só a ela.
fn solved<'a>(list: &[&'a Source], text: &str) -> Sorted<'a> {
    let said = replies(text);
    sort(list.iter().copied(), |e| {
        let mut guesses = said.get(&e.line).into_iter().flatten().filter(|guess| !guess.is_empty());
        let Some(first) = guesses.next() else {
            return Some("às cegas, sem resposta".into());
        };
        if plain(first) != e.grid {
            return Some(format!("às cegas, deu \"{first}\""));
        }
        let other = guesses.find(|guess| plain(guess) != e.grid && fits(&plain(guess), e))?;
        Some(format!("às cegas, \"{other}\" também cabe"))
    })
}

/// Filtro 3: só passa quem tem "sim" em tudo. Dúvida, voto faltando ou voto fora do formato reprovam.
fn voted<'a>(list: &[&'a Source], text: &str) -> Sorted<'a> {
    let said = replies(text);
    sort(list.iter().copied(), |e| {
        let Some(votes) = said.get(&e.line).filter(|votes| votes.len() == QUESTIONS.len()) else {
            return Some("sem os cinco votos".into());
        };
        let no = QUESTIONS.into_iter().zip(votes).filter(|(_, vote)| vote.to_lowercase() != "sim");
        let no: Vec<&str> = no.map(|(question, _)| question).collect();
        (!no.is_empty()).then(|| format!("critério: {}", no.join(", ")))
    })
}

/// Releitura: quem cuida do lote tira o que passou nos filtros, mas ficou abaixo do que o banco já tem.
fn reread<'a>(list: &[&'a Source], text: &str) -> io::Result<Sorted<'a>> {
    let mut cuts = HashMap::new();
    for cut in text.lines().filter(|cut| !cut.trim().is_empty()) {
        let [number, why] = fields(cut);
        let line = number.parse().ok().filter(|n: &usize| list.iter().any(|e| e.line == *n));
        let Some(line) = line.filter(|_| !why.is_empty()) else {
            let text = format!("cortes.txt: {number} não está em finalistas.txt ou não diz o motivo.");
            return Err(io::Error::other(text));
        };
        cuts.insert(line, why);
    }
    Ok(sort(list.iter().copied(), |e| cuts.get(&e.line).map(|why| (*why).into())))
}

/// O que vai na descrição do PR.
fn summary(total: usize, kept: &[&Source], stages: [(&str, &[Out]); 4]) -> String {
    let mut out = format!("{total} candidatas, {} aprovadas.\n", kept.len());
    for (name, fallen) in stages {
        out += &format!("\n## {name}: {} fora\n\n", fallen.len());
        out.extend(fallen.iter().map(|Out { entry, why }| format!("- {} ({why})\n", row(entry))));
    }
    out
}

/// Um arquivo da pasta, se já existe. O Bloco de Notas e o PowerShell podem pôr uma marca invisível no começo.
fn read(path: &Path) -> io::Result<Option<String>> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text.trim_start_matches('\u{feff}').into())),
        Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(err) => Err(io::Error::new(err.kind(), format!("{}: {err}", path.display()))),
    }
}

/// Quem já respondeu viu estes números: se a lista mudou, as respostas são de outra.
fn freeze(dir: &Path, name: &str, text: &str) -> io::Result<()> {
    if read(&dir.join(name))?.is_some_and(|old| old != text) {
        return Err(io::Error::other(format!("{name} é de outra versão do lote ou do banco. Comece outra pasta.")));
    }
    fs::write(dir.join(name), text)
}

/// Leva o lote até onde os arquivos da pasta permitem e diz o próximo passo.
fn advance(theme: &str, dir: &Path, bank: &Themes) -> io::Result<String> {
    let missing = || io::Error::other(format!("Falta candidatas.txt em {}", dir.display()));
    let text = read(&dir.join("candidatas.txt"))?.ok_or_else(missing)?;
    let list = sources(theme, files::entries(&format!("{theme}.txt"), &text)?);
    let rules = sift(&list, bank);
    freeze(dir, "prova.txt", &exam(&rules.kept))?;
    let Some(answers) = read(&dir.join("respostas.txt"))? else {
        return Ok(format!(
            "regras: {} de {} passaram. Falta respostas.txt, às cegas, a partir de prova.txt.",
            rules.kept.len(),
            list.len()
        ));
    };
    let blind = solved(&rules.kept, &answers);
    freeze(dir, "leitura.txt", &sheet(&blind.kept, bank))?;
    let Some(votes) = read(&dir.join("votos.txt"))? else {
        return Ok(format!(
            "às cegas: {} de {} passaram. Falta votos.txt, a partir de leitura.txt.",
            blind.kept.len(),
            rules.kept.len()
        ));
    };
    let judged = voted(&blind.kept, &votes);
    freeze(dir, "finalistas.txt", &lines(&judged.kept, |e| format!("{}|{}", e.line, row(e))))?;
    let Some(cuts) = read(&dir.join("cortes.txt"))? else {
        return Ok(format!(
            "critérios: {} de {} passaram. Falta cortes.txt, da releitura de finalistas.txt.",
            judged.kept.len(),
            blind.kept.len()
        ));
    };
    let last = reread(&judged.kept, &cuts)?;
    fs::write(dir.join("aprovadas.txt"), last.kept.iter().map(|e| row(e) + "\n").collect::<String>())?;
    let stages =
        [("Regras", &rules.out[..]), ("Às cegas", &blind.out), ("Critérios", &judged.out), ("Releitura", &last.out)];
    fs::write(dir.join("resumo.md"), summary(list.len(), &last.kept, stages))?;
    Ok(format!("releitura: ficaram {} de {}. Veja aprovadas.txt e resumo.md.", last.kept.len(), judged.kept.len()))
}

/// Diz o próximo passo do lote.
pub fn run(theme: &str, dir: &Path, bank: &Themes) -> io::Result<bool> {
    if !bank.iter().any(|(known, _)| known == theme) {
        return Err(io::Error::other(format!("Não há arquivo de palavras do tema \"{theme}\"")));
    }
    println!("{}", advance(theme, dir, bank)?);
    Ok(true)
}

#[cfg(test)]
mod tests;

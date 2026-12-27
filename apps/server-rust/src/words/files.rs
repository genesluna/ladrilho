use std::path::{Path, PathBuf};
use std::{env, fs, io};

use crate::contract::plain;

/// Uma linha de `words/<tema>.txt`.
#[derive(Debug, PartialEq, Eq)]
pub struct Entry {
    pub answer: String,
    pub grid: String,
    pub clue: String,
    pub level: u8,
}

/// Uma `Resposta|Dica|nível`, ou nada se a linha não tem essa forma. Sem nível, é médio.
fn parse(line: &str) -> Option<Entry> {
    let parts: Vec<&str> = line.split('|').map(str::trim).collect();
    let (answer, clue, level) = match parts[..] {
        [answer, clue] => (answer, clue, "2"),
        [answer, clue, level] => (answer, clue, level),
        _ => return None,
    };
    let level = level.parse().ok().filter(|n| (1..=3).contains(n))?;
    let some = !answer.is_empty() && !clue.is_empty();
    some.then(|| Entry { answer: answer.into(), grid: plain(answer), clue: clue.into(), level })
}

fn read(path: &Path) -> io::Result<Vec<Entry>> {
    let text = fs::read_to_string(path)?;
    let lines = text.lines().enumerate().filter(|(_, l)| !l.trim().is_empty() && !l.starts_with('#'));
    let odd = |k, l| io::Error::other(format!("{}:{}: linha fora do formato: \"{l}\"", path.display(), k + 1));
    lines.map(|(k, line)| parse(line).ok_or_else(|| odd(k, line))).collect()
}

/// Lê `words/<tema>.txt` de todos os temas.
pub fn read_words() -> io::Result<Vec<(String, Vec<Entry>)>> {
    let near = concat!(env!("CARGO_MANIFEST_DIR"), "/../server/words");
    let dir = env::var_os("WORDS_DIR").map_or_else(|| near.into(), PathBuf::from);
    let files = fs::read_dir(dir)?.map(|f| Ok(f?.path())).collect::<io::Result<Vec<PathBuf>>>()?;
    let mut files: Vec<PathBuf> = files.into_iter().filter(|p| p.extension().is_some_and(|x| x == "txt")).collect();
    files.sort();
    files.iter().map(|p| Ok((p.file_stem().unwrap_or_default().to_string_lossy().into(), read(p)?))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_a_linha_com_e_sem_nivel() {
        let entry = parse(" Açaí | Roxo na tigela ").unwrap();
        assert_eq!((entry.grid.as_str(), entry.level), ("ACAI", 2));
        assert_eq!(parse("Sol|Astro|3").unwrap().level, 3);
        for odd in ["Sol", "Sol|", "Sol|Astro|4", "Sol|Astro|1|x"] {
            assert_eq!(parse(odd), None, "{odd}");
        }
    }

    #[test]
    fn todas_as_palavras_do_jogo_estao_no_formato() {
        assert!(read_words().unwrap().iter().map(|(_, list)| list.len()).sum::<usize>() > 30_000);
    }
}

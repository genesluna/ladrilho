use std::path::{Path, PathBuf};
use std::{env, fs, io};

use crate::contract::plain;

/// Uma linha de `words/<tema>.txt`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    pub answer: String,
    pub grid: String,
    pub clue: String,
    pub level: u8,
}

/// As entradas de um arquivo, cada uma com o número da linha, para quem confere achá-la.
pub type Lines = Vec<(usize, Entry)>;

/// Uma `Resposta|Dica|nível`, ou nada se a linha não tem essa forma. Sem nível, é médio.
fn parse(line: &str) -> Option<Entry> {
    let parts: Vec<&str> = line.split('|').map(str::trim).collect();
    let (answer, clue, level) = match parts[..] {
        [answer, clue] => (answer, clue, "2"),
        [answer, clue, level] => (answer, clue, level),
        _ => return None,
    };
    // `str::parse` aceitaria "+1" e "01".
    let level = match level {
        "1" => 1,
        "2" => 2,
        "3" => 3,
        _ => return None,
    };
    let some = !answer.is_empty() && !clue.is_empty();
    some.then(|| Entry { answer: answer.into(), grid: plain(answer), clue: clue.into(), level })
}

/// As linhas com conteúdo, com o número de cada uma no arquivo; `#` inicia comentário.
fn rows(text: &str) -> impl Iterator<Item = (usize, &str)> {
    (1..).zip(text.lines()).filter(|(_, row)| !row.trim().is_empty() && !row.starts_with('#'))
}

pub fn entries(name: &str, text: &str) -> io::Result<Lines> {
    let odd = |line, row| io::Error::other(format!("{name}:{line}: linha fora do formato: \"{row}\""));
    rows(text).map(|(line, row)| Ok((line, parse(row).ok_or_else(|| odd(line, row))?))).collect()
}

fn read(path: &Path) -> io::Result<Lines> {
    entries(&path.display().to_string(), &fs::read_to_string(path)?)
}

pub fn dir() -> PathBuf {
    let near = concat!(env!("CARGO_MANIFEST_DIR"), "/../nest-server/words");
    env::var_os("WORDS_DIR").map_or_else(|| near.into(), PathBuf::from)
}

/// Lê `<tema>.txt` de todos os temas de uma pasta.
pub fn read_dir(dir: &Path) -> io::Result<Vec<(String, Lines)>> {
    let files = fs::read_dir(dir)?.map(|f| Ok(f?.path())).collect::<io::Result<Vec<PathBuf>>>()?;
    let mut files: Vec<PathBuf> = files.into_iter().filter(|p| p.extension().is_some_and(|x| x == "txt")).collect();
    files.sort();
    files.iter().map(|p| Ok((p.file_stem().unwrap_or_default().to_string_lossy().into(), read(p)?))).collect()
}

/// As palavras do jogo.
pub fn read_words() -> io::Result<Vec<(String, Vec<Entry>)>> {
    let bare = |list: Lines| list.into_iter().map(|(_, entry)| entry).collect();
    Ok(read_dir(&dir())?.into_iter().map(|(theme, list)| (theme, bare(list))).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_a_linha_com_ou_sem_nivel_e_recusa_a_que_nao_tem_a_forma_certa() {
        let entry = Entry { answer: "Açaí".into(), grid: "ACAI".into(), clue: "Roxo na tigela".into(), level: 1 };
        assert_eq!(parse("Açaí|Roxo na tigela|1"), Some(entry.clone()));
        assert_eq!(parse(" Açaí | Roxo na tigela | 1 "), Some(entry));
        assert_eq!(parse("Açaí|Roxo na tigela").unwrap().level, 2);
        for bad in [
            "Açaí",
            "Açaí|",
            "|Roxo na tigela",
            "Açaí|Roxo na tigela|4",
            "Açaí|Roxo na tigela|",
            "Açaí|Roxo|na tigela|1",
            "Açaí|Roxo na tigela|+1",
            "Açaí|Roxo na tigela|01",
        ] {
            assert_eq!(parse(bad), None, "{bad}");
        }
    }

    #[test]
    fn aponta_a_linha_certa_do_arquivo() {
        let path = dir().join("dev.txt");
        let text = fs::read_to_string(&path).unwrap();
        let lines: Vec<&str> = text.split('\n').map(|row| row.trim_end_matches('\r')).collect();
        let dev = read(&path).unwrap();
        let ((at, first), (end, last)) = (&dev[0], &dev[dev.len() - 1]);
        assert_eq!(lines[at - 1], format!("{}|{}|{}", first.answer, first.clue, first.level));
        assert!(lines[end - 1].contains(&last.clue));

        let odd = entries("dev.txt", "# Tema\r\n\r\nSol|Astro|1\r\nLua\r\n").unwrap_err();
        assert_eq!(odd.to_string(), "dev.txt:4: linha fora do formato: \"Lua\"");
    }

    #[test]
    fn todas_as_palavras_do_jogo_estao_no_formato() {
        assert!(read_words().unwrap().iter().map(|(_, list)| list.len()).sum::<usize>() > 30_000);
    }
}

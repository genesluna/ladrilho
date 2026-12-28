//! As ferramentas de quem escreve palavras e dicas. O padrão que elas cobram está no GUIA.md da pasta das palavras.
//!
//!   cargo run --release --example words check [tema…]        confere o banco e conta as palavras de cada tamanho
//!   cargo run --release --example words new [pasta]          confere só as dicas que não estavam nesta pasta
//!   cargo run --release --example words batch <tema> <pasta> passa um lote pelos filtros
mod batch;
mod check;
mod echo;
mod fresh;

use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::{env, io};

use ladrilho_server::words::files::{self, Entry, Lines};

const USAGE: &str = "Uso: pnpm words check [tema…]
     pnpm words new [pasta com os arquivos da base]
     pnpm words batch <tema> <pasta com candidatas.txt>";

/// Onde o `scripts/words-base.mjs` deixa os arquivos como eram na base.
const BASE: &str = ".data/words-base";

/// Uma entrada com o lugar dela, para quem confere achá-la.
#[derive(Debug, PartialEq)]
struct Source {
    theme: String,
    line: usize,
    answer: String,
    grid: String,
    clue: String,
    level: u8,
}

/// Os temas, na ordem dos arquivos.
type Themes = Vec<(String, Vec<Source>)>;

fn sources(theme: &str, list: Lines) -> Vec<Source> {
    let source = |(line, Entry { answer, grid, clue, level })| {
        let theme = theme.into();
        Source { theme, line, answer, grid, clue, level }
    };
    list.into_iter().map(source).collect()
}

fn load(dir: &Path) -> io::Result<Themes> {
    let themes = files::read_dir(dir)?.into_iter();
    Ok(themes.map(|(theme, list)| (theme.clone(), sources(&theme, list))).collect())
}

/// O cargo roda dentro do pacote, mas quem chama está na raiz do repositório. A barra invertida vem do PowerShell.
fn from_root(path: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(2).unwrap().join(path.replace('\\', "/"))
}

fn run(command: &str, args: &[String]) -> io::Result<ExitCode> {
    let bank = || load(&files::dir());
    let clean = match (command, args) {
        ("check", only) => check::run(&bank()?, only),
        ("new", _) => fresh::run(&from_root(args.first().map_or(BASE, String::as_str)), bank()?)?,
        ("batch", [theme, dir, ..]) => batch::run(theme, &from_root(dir), &bank()?)?,
        _ => {
            eprintln!("{USAGE}");
            return Ok(ExitCode::from(2));
        }
    };
    Ok(if clean { ExitCode::SUCCESS } else { ExitCode::FAILURE })
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let (command, rest) = args.split_first().map_or(("", &[][..]), |(command, rest)| (command.as_str(), rest));
    run(command, rest).unwrap_or_else(|err| {
        eprintln!("{err}");
        ExitCode::FAILURE
    })
}

#[cfg(test)]
mod testing {
    use super::*;

    /// As entradas de um arquivo inventado: a primeira está na linha 1.
    pub fn list(theme: &str, text: &str) -> Vec<Source> {
        sources(theme, files::entries(theme, text).unwrap())
    }

    pub fn one(theme: &str, row: &str) -> Source {
        list(theme, row).remove(0)
    }

    #[test]
    fn a_pasta_pedida_e_a_partir_da_raiz_do_repositorio() {
        assert!(from_root("apps/server-rust/Cargo.toml").exists());
        assert_eq!(from_root(r"apps\server-rust"), from_root("apps/server-rust"));
        assert_eq!(from_root("/tmp/lote"), Path::new("/tmp/lote"));
    }
}

//! As palavras de verdade, lidas uma vez para todos os testes.
use std::sync::LazyLock;

use super::files::read_words;
use super::{Bank, Clue};

pub static BANK: LazyLock<Bank> = LazyLock::new(|| {
    let mut clues = vec![];
    for (theme, list) in read_words().unwrap() {
        clues.extend(list.into_iter().map(|e| Clue {
            answer: e.answer,
            grid: e.grid,
            clue: e.clue,
            theme: theme.clone(),
            level: e.level,
            word_at: None,
            clue_at: None,
        }));
    }
    Bank::new(clues)
});

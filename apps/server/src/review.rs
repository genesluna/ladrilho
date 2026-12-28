//! `ladrilho-server votes`: as dicas que travaram uma mesa ou receberam voto ruim, das piores para as melhores.
use std::fmt::Write;

use crate::db::Review;

/// Como cada opinião aparece, na ordem da lista.
const NAMES: [(&str, &str); 5] =
    [("ruim", "ruim"), ("confusa", "confusa"), ("errada", "errada"), ("tema", "fora do tema"), ("boa", "boa")];

pub fn report(list: &[Review]) -> String {
    if list.is_empty() {
        return "Nenhuma dica para rever.\n".into();
    }
    let mut out = format!("Dicas para rever: {}\n\n", list.len());
    for r in list {
        let opened = (r.opened > 0).then(|| format!("aberta {}", r.opened));
        let votes = NAMES.iter().filter_map(|(id, name)| r.votes.get(*id).map(|n| format!("{name} {n}")));
        let why: Vec<String> = opened.into_iter().chain(votes).collect();
        let _ = writeln!(out, "{}: {} | {}\n    {}", r.themes.join(", "), r.answer, r.clue, why.join(", "));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mostra_o_motivo_de_cada_dica() {
        let review = Review {
            themes: vec!["arte".into(), "brasil".into()],
            answer: "Aquarela".into(),
            clue: "Tinta diluída em água".into(),
            opened: 2,
            votes: [("boa".into(), 1), ("tema".into(), 3)].into(),
        };
        let text = "Dicas para rever: 1\n\narte, brasil: Aquarela | Tinta diluída em água\n    aberta 2, fora do tema 3, boa 1\n";
        assert_eq!(report(&[review]), text);
        assert_eq!(report(&[]), "Nenhuma dica para rever.\n");
    }
}

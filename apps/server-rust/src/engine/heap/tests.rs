use std::collections::HashSet;

use super::*;

/// Notas embaralhadas sem acaso: o passo e o tamanho são primos entre si, e nenhuma se repete.
fn shuffled(n: u32) -> Vec<Rank> {
    (0..n).map(|id| Rank { id, rank: f64::from(id * 7919 % n) - f64::from(n) / 2.0 }).collect()
}

/// Cada candidata inteira, para a comparação pegar tanto a nota quanto a posição.
fn pairs(list: impl IntoIterator<Item = Rank>) -> Vec<(u32, f64)> {
    list.into_iter().map(|x| (x.id, x.rank)).collect()
}

fn sorted(list: &[Rank]) -> Vec<(u32, f64)> {
    let mut list = list.to_vec();
    list.sort_by(|a, b| b.rank.total_cmp(&a.rank));
    pairs(list)
}

/// O que a fila entrega. Ela devolve a posição na lista, que aqui é o próprio `id`.
fn served(list: &[Rank], most: usize) -> Vec<(u32, f64)> {
    pairs(ranked(&mut list.to_vec()).take(most).map(|id| list[id as usize]))
}

#[test]
fn entrega_na_mesma_ordem_que_ordenar_a_lista_inteira() {
    for n in [0, 1, 2, 3, 4, 5, 10, 100, 5000] {
        let list = shuffled(n);
        assert_eq!(served(&list, usize::MAX), sorted(&list), "{n} candidatas");
    }
}

#[test]
fn entrega_as_melhores_mesmo_quando_a_busca_para_no_meio() {
    let list = shuffled(5000);
    assert_eq!(served(&list, 700), sorted(&list)[..700]);
}

#[test]
fn nao_perde_nem_repete_candidata_quando_as_notas_empatam() {
    let list: Vec<Rank> = (0..200).map(|id| Rank { id, rank: f64::from(id % 3) }).collect();
    let out = served(&list, usize::MAX);
    let ranks = |list: &[(u32, f64)]| list.iter().map(|x| x.1).collect::<Vec<_>>();
    assert_eq!(ranks(&out), ranks(&sorted(&list)));
    assert_eq!(out.iter().map(|x| x.0).collect::<HashSet<_>>().len(), 200);
}

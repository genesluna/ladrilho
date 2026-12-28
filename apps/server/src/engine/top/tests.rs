use std::collections::HashSet;

use super::*;

/// Notas embaralhadas sem acaso: o passo e o tamanho são primos entre si, e nenhuma se repete.
fn shuffled(n: usize) -> Vec<f64> {
    (0..n).map(|id| (id * 7919 % n) as f64 / 8.0 - n as f64 / 16.0).collect()
}

/// As posições na ordem em que saem, pedindo no máximo `most`.
fn served(ranks: &[f64], most: usize) -> Vec<usize> {
    let mut list: Vec<u64> = ranks.iter().enumerate().map(|(id, &rank)| ranked(rank, id)).collect();
    top(&mut list, 64).take(most).collect()
}

fn sorted(ranks: &[f64]) -> Vec<usize> {
    let mut list: Vec<usize> = (0..ranks.len()).collect();
    list.sort_by(|&a, &b| ranks[b].total_cmp(&ranks[a]));
    list
}

#[test]
fn entrega_na_mesma_ordem_que_ordenar_a_lista_inteira() {
    for n in [0, 1, 2, 63, 64, 65, 128, 5000] {
        let ranks = shuffled(n);
        assert_eq!(served(&ranks, usize::MAX), sorted(&ranks), "{n} candidatas");
    }
}

#[test]
fn entrega_as_melhores_mesmo_quando_a_busca_para_no_meio() {
    let ranks = shuffled(5000);
    assert_eq!(served(&ranks, 700), sorted(&ranks)[..700]);
}

#[test]
fn nao_perde_nem_repete_candidata_quando_as_notas_empatam() {
    let ranks: Vec<f64> = (0..200).map(|id| f64::from(id % 3)).collect();
    let out = served(&ranks, usize::MAX);
    assert_eq!(out, sorted(&ranks));
    assert_eq!(out.iter().collect::<HashSet<_>>().len(), 200);
}

#[test]
fn nota_fora_do_limite_fica_na_ponta_sem_trocar_a_posicao() {
    assert_eq!(served(&[0.0, -1e9, 1e9, -8000.0, 8000.0], usize::MAX), [2, 4, 0, 3, 1]);
}

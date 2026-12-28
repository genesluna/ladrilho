/// As assinaturas que já passaram nesta casa. Uma tabela só para a busca inteira: a cada casa muda o número da vez, e o que
/// ficou das anteriores conta como vazio, sem apagar nem alocar nada.
pub struct Seen {
    slots: Vec<(u32, u64)>,
    turn: u32,
}

impl Seen {
    /// `most` é quantas assinaturas cabem por casa. Com folga de quatro vezes, quase toda procura acerta de primeira.
    pub fn new(most: usize) -> Self {
        Seen { slots: vec![(0, 0); (most * 4).next_power_of_two()], turn: 0 }
    }

    pub fn clear(&mut self) {
        self.turn += 1;
    }

    /// Guarda a assinatura e diz se ela é nova.
    #[inline]
    pub fn insert(&mut self, hash: u64) -> bool {
        let last = self.slots.len() - 1;
        let mut at = hash as usize & last;
        loop {
            match self.slots[at] {
                (turn, old) if turn == self.turn && old == hash => return false,
                (turn, _) if turn == self.turn => at = (at + 1) & last,
                _ => {
                    self.slots[at] = (self.turn, hash);
                    return true;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reconhece_a_repetida_mesmo_entre_vizinhas_que_disputam_o_lugar() {
        let mut seen = Seen::new(4);
        seen.clear();
        // Todas caem na mesma casa da tabela.
        for hash in [3, 3 + 16, 3 + 32, 3 + 48] {
            assert!(seen.insert(hash));
        }
        for hash in [3 + 48, 3, 3 + 32, 3 + 16] {
            assert!(!seen.insert(hash));
        }
    }

    #[test]
    fn na_casa_seguinte_a_tabela_esta_vazia() {
        let mut seen = Seen::new(4);
        for _ in 0..3 {
            seen.clear();
            assert!(seen.insert(0));
            assert!(!seen.insert(0));
        }
    }
}

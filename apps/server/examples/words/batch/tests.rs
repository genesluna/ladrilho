use std::env;
use std::path::PathBuf;

use super::*;
use crate::testing::{list, one};

/// Os motivos de quem sai no primeiro filtro.
fn why(text: &str, bank: &Themes) -> Vec<String> {
    sift(&list("dev", text), bank).out.into_iter().map(|out| out.why).collect()
}

fn whys(sorted: &Sorted) -> Vec<String> {
    sorted.out.iter().map(|out| out.why.clone()).collect()
}

fn answers<'a>(sorted: &Sorted<'a>) -> Vec<&'a str> {
    sorted.kept.iter().map(|e| e.answer.as_str()).collect()
}

fn theme(name: &str, text: &str) -> (String, Vec<Source>) {
    (name.into(), list(name, text))
}

#[test]
fn compara_com_o_banco_inteiro_e_nao_so_com_o_tema() {
    let bank = vec![theme("dev", "Bit|Zero ou um"), theme("curtas", "Onda|O surfista espera por ela")];
    assert_eq!(why("Onda|Leva o rádio e o surfista", &bank), ["parecida com \"O surfista espera por ela\""]);
    assert!(why("Onda|Leva o Wi-Fi pelo ar", &bank).is_empty());
}

/// O que passa e o que sai de um par de candidatas, sem banco.
fn sift_pair(text: &str) -> (Vec<usize>, Vec<(usize, String)>) {
    let (list, bank) = (list("dev", text), vec![]);
    let Sorted { kept, out } = sift(&list, &bank);
    (kept.iter().map(|e| e.line).collect(), out.into_iter().map(|out| (out.entry.line, out.why)).collect())
}

#[test]
fn compara_as_candidatas_entre_si_e_fica_com_a_primeira() {
    let (kept, out) = sift_pair("Fio|O mouse perdeu o dele\nFio|Rabo que o mouse perdeu");
    assert_eq!(kept, [1]);
    assert_eq!(out, [(2, "parecida com \"O mouse perdeu o dele\"".into())]);
}

#[test]
fn uma_candidata_reprovada_nao_derruba_a_seguinte() {
    for text in [
        "Fio|O mouse perdeu o dele.\nFio|Rabo que o mouse perdeu",
        // Nem quando a resposta é longa ou a dica é a mesma.
        "Monitor|Mostra tudo na mesa.\nMonitor|Segunda tela de quem programa",
        "Pipe|Leva de um lado a outro.\nCano|Leva de um lado a outro",
    ] {
        assert_eq!(sift_pair(text), (vec![2], vec![(1, "dica não termina com ponto".into())]), "{text}");
    }
}

#[test]
fn entre_candidatas_boas_a_resposta_longa_e_a_dica_valem_para_a_primeira() {
    let long = "Monitor|Mostra tudo na mesa\nMonitor|Segunda tela de quem programa";
    assert_eq!(why(long, &vec![]), ["repetida (já existe \"Mostra tudo na mesa\")"]);
    let same = "Pipe|Leva de um lado a outro\nCano|Leva de um lado a outro";
    assert_eq!(why(same, &vec![]), ["mesma dica para respostas do mesmo tamanho"]);
}

#[test]
fn reprova_tambem_o_que_o_conferidor_so_avisa() {
    assert_eq!(why("Coxa|Vem com a sobrecoxa", &vec![]), ["a resposta aparece dentro de \"SOBRECOXA\""]);
}

#[test]
fn reprova_a_dica_que_ja_e_de_outra_resposta_do_mesmo_tamanho() {
    let bank = vec![theme("brasil", "Duro|Sem um tostão")];
    assert_eq!(why("Liso|Sem um tostão", &bank).len(), 1);
}

#[test]
fn a_prova_nao_mostra_a_resposta_e_so_da_letras_fora_do_nivel_leve() {
    assert_eq!(crossed(&one("dev", "Cache|x|2")), "_A_H_");
    assert_eq!(crossed(&one("dev", "Cache|x|1")), "_____");
    let list = list("dev", "#\n#\n#\n#\n#\n#\nCache|Guarda para não buscar de novo|1");
    assert_eq!(exam(&[&list[0]]), "7|Guarda para não buscar de novo|5|_____");
}

#[test]
fn so_passa_quem_chega_a_resposta_e_so_a_ela() {
    let list = list("dev", "Email|x|1\nRede|x|1\nCabo|x|1\nSite|x|1\nVoz|x|1");
    let list: Vec<&Source> = list.iter().collect();
    let sorted = solved(&list, "1|EMAIL\n2|rede, Cabo\n3|Fios\n4|\n");
    assert_eq!(answers(&sorted), ["Email"]);
    let wrong = [
        "às cegas, \"Cabo\" também cabe",
        "às cegas, deu \"Fios\"",
        "às cegas, sem resposta",
        "às cegas, sem resposta",
    ];
    assert_eq!(whys(&sorted), wrong);
}

#[test]
fn aceita_a_grafia_com_ou_sem_acento() {
    assert_eq!(solved(&[&one("dev", "Vídeo|x|1")], "1|video, Vídeo").kept.len(), 1);
}

#[test]
fn so_conta_a_alternativa_que_cabe_na_grade() {
    assert_eq!(solved(&[&one("dev", "Email|x|1")], "1|email, correio eletrônico").kept.len(), 1);
    // Cache médio mostra _A_H_: "Tacho" respeita as letras, e "Pilha" não.
    let cache = one("dev", "Cache|x|2");
    assert_eq!(solved(&[&cache], "1|cache, pilha").kept.len(), 1);
    assert_eq!(whys(&solved(&[&cache], "1|cache, tacho")), ["às cegas, \"tacho\" também cabe"]);
}

#[test]
fn so_passa_quem_tem_sim_nas_cinco() {
    let list = list("dev", "Bit|x\nBit|x\nBit|x\nBit|x");
    let list: Vec<&Source> = list.iter().collect();
    let votes = "1|sim, Sim, sim, sim, sim\n2|sim, não, sim, dúvida, sim\n3|sim, sim, sim, sim\n";
    let sorted = voted(&list, votes);
    assert_eq!(sorted.kept, [list[0]]);
    assert_eq!(whys(&sorted), ["critério: resposta única, interesse", "sem os cinco votos", "sem os cinco votos"]);
}

#[test]
fn mostra_ao_leitor_as_dicas_que_a_resposta_ja_tem_sem_repetir() {
    let bank = vec![theme("a", "Onda|Vai e vem"), theme("b", "Onda|Vai e vem\nMar|Azul")];
    let sheet = sheet(&[&one("dev", "Onda|Leva o Wi-Fi|1")], &bank);
    assert_eq!(sheet, "1|Onda|Leva o Wi-Fi|1\n    já tem: Vai e vem");
}

#[test]
fn a_releitura_tira_o_que_foi_cortado_com_o_motivo() {
    let list = list("dev", "Fio|x\nVoz|x");
    let list: Vec<&Source> = list.iter().collect();
    let sorted = reread(&list, "2|definição\n").unwrap();
    assert_eq!(sorted.kept, [list[0]]);
    assert_eq!(sorted.out, [Out { entry: list[1], why: "definição".into() }]);
    assert_eq!(reread(&list, "").unwrap().kept, list);
}

#[test]
fn a_releitura_recusa_corte_sem_motivo_ou_de_numero_que_nao_esta_na_lista() {
    let voz = one("dev", "Voz|x");
    for (cut, number) in [("1", "1"), ("1| ", "1"), ("5|definição", "5"), ("voz|definição", "voz")] {
        let err = reread(&[&voz], cut).unwrap_err().to_string();
        assert!(err.starts_with(&format!("cortes.txt: {number} não está")), "{err}");
    }
}

/// Uma pasta de lote só deste teste, apagada no fim.
struct Folder(PathBuf);

impl Folder {
    fn new(name: &str) -> Self {
        let dir = env::temp_dir().join(format!("ladrilho-lote-{}-{name}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let folder = Folder(dir);
        let list = "Email|Carta que chega em segundos|1\nCabo|Liga as coisas|1\n\
            Voz|A Alexa obedece a ela|1\nFio|Acaba com ponto.|1\n";
        folder.put("candidatas.txt", list);
        folder
    }
    fn put(&self, name: &str, text: &str) {
        fs::write(self.0.join(name), text).unwrap();
    }
    fn get(&self, name: &str) -> String {
        fs::read_to_string(self.0.join(name)).unwrap()
    }
    fn advance(&self) -> io::Result<String> {
        advance("dev", &self.0, &vec![])
    }
    /// Avança e confere o começo do que o comando diz.
    fn says(&self, start: &str) {
        let said = self.advance().unwrap();
        assert!(said.starts_with(start), "{said}");
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn avanca_um_filtro_de_cada_vez_e_termina_com_as_aprovadas_e_o_resumo() {
    let folder = Folder::new("avanca");
    folder.says("regras: 3 de 4");
    folder.put("respostas.txt", "1|email\n2|fios\n3|voz\n");
    folder.says("às cegas: 2 de 3");
    assert!(!folder.get("leitura.txt").contains("Cabo"));
    folder.put("votos.txt", "1|sim, sim, sim, sim, sim\n3|sim, sim, sim, não, sim\n");
    folder.says("critérios: 1 de 2");
    assert_eq!(folder.get("finalistas.txt"), "1|Email|Carta que chega em segundos|1");
    folder.put("cortes.txt", "");
    folder.says("releitura: ficaram 1 de 1");
    assert_eq!(folder.get("aprovadas.txt"), "Email|Carta que chega em segundos|1\n");
    assert!(folder.get("resumo.md").starts_with("4 candidatas, 1 aprovadas.\n"));
}

#[test]
fn recusa_respostas_dadas_a_outra_versao_do_lote() {
    let folder = Folder::new("versao");
    folder.advance().unwrap();
    folder.put("candidatas.txt", "Email|Substitui a reunião|1\n");
    assert!(folder.advance().unwrap_err().to_string().contains("outra versão"));
}

#[test]
fn aceita_a_marca_que_o_windows_poe_no_comeco_do_arquivo() {
    let folder = Folder::new("marca");
    folder.advance().unwrap();
    folder.put("respostas.txt", "\u{feff}1|email\r\n3|voz\r\n");
    folder.says("às cegas: 2 de 3");
}

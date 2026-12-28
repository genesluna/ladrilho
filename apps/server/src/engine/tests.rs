use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

use super::*;
use crate::words::files::{Entry, read_words};

/// O banco de verdade, lido uma vez para todos os testes.
static BANK: LazyLock<Vec<(String, Vec<Entry>)>> = LazyLock::new(|| read_words().unwrap());

struct Layout<'a> {
    w: usize,
    h: usize,
    words: Vec<(Candidate<'a>, Placement)>,
}

/// As candidatas de um tema, ou de todos na mistura, as do tema primeiro. As curtas só completam a grade.
fn deal_of(theme: &str) -> Vec<Candidate<'static>> {
    let main = |t: &str| if theme == "mistura" { t != "curtas" } else { t == theme };
    let mut list: Vec<Candidate> = BANK
        .iter()
        .flat_map(|(t, list)| list.iter().map(move |e| Candidate { grid: e.grid.as_bytes(), fit: 0.0, main: main(t) }))
        .collect();
    list.sort_by_key(|c| !c.main);
    list
}

fn make<'a>(list: &[Candidate<'a>], w: usize, h: usize, seed: u32) -> Layout<'a> {
    let grid =
        generate(list, w, h, &mut Rng::new(seed), &|_| false).expect("nenhuma grade possível com essas palavras");
    Layout { w, h, words: grid.words.into_iter().map(|p| (list[p.word], p)).collect() }
}

fn text(grid: &[u8]) -> &str {
    str::from_utf8(grid).unwrap()
}

fn cells(p: &Placement) -> impl Iterator<Item = (usize, usize)> {
    let (dr, dc) = if p.down { (1, 0) } else { (0, 1) };
    let (row, col) = (p.row, p.col);
    (0..p.len).map(move |k| (row + dr * k, col + dc * k))
}

/// A dica fica depois da primeira letra, com a seta que volta? É o caso de quem nasce no canto ou na última letra de uma palavra
/// que segue pela borda.
fn goes_back(g: &Layout, p: &Placement) -> bool {
    let on_edge = |o: &Placement| if o.down { o.col == 0 } else { o.row == 0 };
    let crosses_last = |o: &Placement| o.down != p.down && on_edge(o) && cells(o).last() == Some((p.row, p.col));
    (p.row, p.col) == (0, 0) || (p.down && p.col == 0) || g.words.iter().any(|(_, o)| crosses_last(o))
}

/// Onde fica a dica: antes da primeira letra ou, na borda, dobrando a esquina. A da seta que volta fica
/// do outro lado da palavra: embaixo da deitada e à direita da que está em pé. Nada, se ela cairia fora da grade.
fn clue_spot(g: &Layout, p: &Placement) -> Option<(usize, usize)> {
    if goes_back(g, p) {
        return Some(if p.down { (p.row, p.col + 1) } else { (p.row + 1, p.col) });
    }
    let left = if p.down { p.row == 0 } else { p.col > 0 };
    if left { Some((p.row, p.col.checked_sub(1)?)) } else { Some((p.row.checked_sub(1)?, p.col)) }
}

/// A grade em texto: letras e `#` para dica. Um espaço seria uma casa vazia, que não deve existir.
fn sketch(g: &Layout) -> Vec<String> {
    let mut rows = vec![vec![' '; g.w]; g.h];
    for (word, p) in &g.words {
        let (row, col) = clue_spot(g, p).unwrap();
        rows[row][col] = '#';
        for ((r, c), &letter) in cells(p).zip(word.grid) {
            rows[r][c] = letter.into();
        }
    }
    rows.into_iter().map(String::from_iter).collect()
}

/// Confere a grade só pelo desenho e pela lista, sem confiar no motor.
fn audit(g: &Layout) {
    let mut letters: HashMap<(usize, usize), u8> = HashMap::new();
    let mut owners: HashMap<(usize, usize), Vec<usize>> = HashMap::new();
    let mut exits: HashMap<(usize, usize), Vec<&str>> = HashMap::new();
    for (id, (word, p)) in g.words.iter().enumerate() {
        let name = text(word.grid);
        assert_eq!(p.len, word.grid.len(), "{name} com o tamanho errado");
        for (at, &letter) in cells(p).zip(word.grid) {
            assert!(at.0 < g.h && at.1 < g.w, "{name} sai da grade");
            assert_eq!(*letters.entry(at).or_insert(letter), letter, "{name} conflita");
            owners.entry(at).or_default().push(id);
        }
        let clue = clue_spot(g, p).unwrap_or_else(|| panic!("{name} sem casa de dica"));
        // A seta que volta usa a saída que o contorno deixa livre: a da deitada, a da direita; a da em pé, a de baixo.
        let right = if goes_back(g, p) { !p.down } else { clue.0 == p.row };
        exits.entry(clue).or_default().push(if right { "direita" } else { "baixo" });
    }
    for (at, list) in &exits {
        assert!(!letters.contains_key(at), "dica sobre letra em {at:?}");
        let unique: HashSet<_> = list.iter().collect();
        assert_eq!(unique.len(), list.len(), "duas dicas na mesma saída em {at:?}");
    }
    assert_eq!(letters.len() + exits.len(), g.w * g.h, "há casa que não é letra nem dica");
    let unique: HashSet<_> = g.words.iter().map(|(word, _)| word.grid).collect();
    assert_eq!(unique.len(), g.words.len(), "palavra repetida");

    lines_are_known(g);
    all_cross(g, &owners);
}

/// Toda palavra cruza com alguma outra, e juntas elas formam um corpo só.
fn all_cross(g: &Layout, owners: &HashMap<(usize, usize), Vec<usize>>) {
    assert_eq!(reached(g, owners), g.words.len(), "grade em pedaços");
    for (id, (word, p)) in g.words.iter().enumerate() {
        assert!(cells(p).any(|at| owners[&at].iter().any(|&o| o != id)), "{} não cruza com nenhuma", text(word.grid));
    }
}

/// O que ficou no canto, lido da grade pronta.
fn corner(g: &Layout) -> Corner {
    let has = |down, row, col| g.words.iter().any(|(_, p)| (p.down, p.row, p.col) == (down, row, col));
    match (has(false, 0, 0), has(true, 0, 0), has(false, 0, 1), has(true, 1, 0)) {
        (true, false, false, false) => Corner::Across,
        (false, true, false, false) => Corner::Down,
        (false, false, true, true) => Corner::Both,
        (false, false, false, false) => Corner::Clue,
        _ => panic!("canto que não existe"),
    }
}

/// Depois das palavras do canto, se houver, as bordas alternam dica e letra. E toda sequência de letras é uma palavra da lista,
/// no lugar em que a lista diz.
fn lines_are_known(g: &Layout) {
    let known: HashSet<_> = g.words.iter().map(|(word, p)| (p.down, p.row, p.col, text(word.grid))).collect();
    let rows = sketch(g);
    let cols: Vec<String> = (0..g.w).map(|c| rows.iter().map(|row| char::from(row.as_bytes()[c])).collect()).collect();
    // Na borda a dica dobra a esquina: duas letras seguidas deixariam uma sem dica, e duas dicas fogem do desenho de revista.
    for (name, line) in [("linha", &rows[0]), ("coluna", &cols[0])] {
        let from = usize::from(corner(g) == Corner::Both);
        let start = from + line[from..].find('#').unwrap();
        assert!([0, 1, 3, 4].contains(&(start - from)), "palavra do canto com tamanho estranho: {line}");
        let alternates = line.bytes().skip(start).enumerate().all(|(k, x)| (x == b'#') == (k % 2 == 0));
        assert!(alternates, "primeira {name} sem alternar dica e letra: {line}");
    }
    for (down, lines) in [(false, &rows), (true, &cols)] {
        for (a, line) in lines.iter().enumerate() {
            let mut b = 0;
            for run in line.split(|c: char| !c.is_ascii_uppercase()) {
                let (row, col) = if down { (b, a) } else { (a, b) };
                assert!(run.len() < 2 || known.contains(&(down, row, col, run)), "sequência sem dica: {run}");
                b += run.len() + 1;
            }
        }
    }
}

/// A quantas palavras se chega pelos cruzamentos, partindo da primeira.
fn reached(g: &Layout, owners: &HashMap<(usize, usize), Vec<usize>>) -> usize {
    let mut seen = HashSet::from([0]);
    let mut todo = vec![0];
    while let Some(id) = todo.pop() {
        for &other in cells(&g.words[id].1).flat_map(|at| &owners[&at]) {
            if seen.insert(other) {
                todo.push(other);
            }
        }
    }
    seen.len()
}

/// Retângulo cheio, válido e conectado, com o tema presente.
fn fills(theme: &str, w: usize, h: usize) {
    let deal = deal_of(theme);
    for seed in 1..=2 {
        let g = make(&deal, w, h, seed);
        audit(&g);
        let own = g.words.iter().filter(|(word, _)| word.main).count();
        assert!(theme == "mistura" || own as f64 / g.words.len() as f64 > 0.25, "poucas palavras do tema");
    }
}

/// Um teste por tema e formato, para a falha dizer qual e todos rodarem em paralelo.
macro_rules! each_theme {
    ($($theme:ident)*) => {
        mod retangulo_cheio_valido_e_conectado {
            $(mod $theme {
                #[test]
                fn em_pe_11x15() {
                    super::super::fills(stringify!($theme), 11, 15);
                }
                #[test]
                fn deitada_11x7() {
                    super::super::fills(stringify!($theme), 11, 7);
                }
            })*
        }

        /// Um arquivo novo de palavras precisa entrar na lista abaixo.
        #[test]
        fn todo_tema_do_banco_tem_a_sua_grade_conferida() {
            let files = BANK.iter().map(|(theme, _)| theme.as_str()).filter(|t| *t != "curtas");
            let themes: Vec<&str> = std::iter::once("mistura").chain(files).collect();
            assert_eq!(themes, [$(stringify!($theme)),*]);
        }
    };
}

each_theme! {
    mistura arte brasil ciencia cinema cozinha design dev esportes filosofia geografia gestao historia historiabr
    literatura musica natureza palavras qa
}

#[test]
fn alterna_a_primeira_linha_mesmo_quando_todas_as_respostas_comecam_pela_mesma_letra() {
    // Com uma inicial só, a busca não tem duas letras para pôr no lugar da dica: saía #P##P na primeira linha.
    let main = ["PPPPP", "PABC", "PPP", "PA", "PPB", "PC", "PB", "PPC"].map(|grid| Candidate {
        grid: grid.as_bytes(),
        fit: 0.0,
        main: true,
    });
    audit(&make(&main, 5, 3, 1));
}

#[test]
fn aceita_outros_formatos() {
    let deal = deal_of("mistura");
    for (w, h) in [(7, 7), (8, 6), (13, 9), (9, 13)] {
        audit(&make(&deal, w, h, 3));
    }
}

#[test]
fn a_grade_comeca_de_varios_jeitos_e_nenhum_domina() {
    let deal = deal_of("mistura");
    // As duas palavras na borda só cabem na folha inteira.
    for (h, kinds) in [(7, 3), (15, 4)] {
        let mut count = [0; 4];
        for seed in 0..80 {
            count[corner(&make(&deal, 11, h, seed)) as usize] += 1;
        }
        assert!(count[..kinds].iter().all(|&n| n >= 10), "{count:?}");
        assert_eq!(count[kinds..].iter().sum::<usize>(), 0, "{count:?}");
    }
}

#[test]
fn a_borda_prefere_o_nivel_pedido() {
    let mut deal = deal_of("mistura");
    // Metade do banco é do nível pedido, e a outra metade, de um que só completa.
    for (k, word) in deal.iter_mut().enumerate() {
        word.fit = if k % 2 == 0 { 3.0 } else { 0.0 };
    }
    let (mut wanted, mut all) = (0, 0);
    for seed in 0..60 {
        for (word, p) in make(&deal, 11, 7, seed).words {
            if if p.down { p.col == 0 } else { p.row == 0 } {
                all += 1;
                wanted += usize::from(word.fit > 0.0);
            }
        }
    }
    assert!(all >= 20 && wanted * 4 >= all * 3, "{wanted} de {all}");
}

/// Em cem letras, quantas fazem parte de duas palavras.
fn crossed(g: &Layout) -> f64 {
    let mut passes: HashMap<(usize, usize), usize> = HashMap::new();
    for at in g.words.iter().flat_map(|(_, p)| cells(p)) {
        *passes.entry(at).or_default() += 1;
    }
    100.0 * passes.values().filter(|&&n| n == 2).count() as f64 / passes.len() as f64
}

#[test]
fn quase_toda_letra_cruza_em_qualquer_comeco() {
    let deal = deal_of("mistura");
    for (h, least) in [(7, 77.0), (15, 82.0)] {
        let share = (0..40).map(|seed| crossed(&make(&deal, 11, h, seed))).sum::<f64>() / 40.0;
        assert!(share >= least, "11 × {h}: {share:.1}%");
    }
}

#[test]
fn e_deterministico_para_a_mesma_semente() {
    let deal = deal_of("qa");
    assert_eq!(sketch(&make(&deal, 11, 7, 42)), sketch(&make(&deal, 11, 7, 42)));
}

#[test]
fn usa_as_palavras_de_duas_letras_so_onde_a_grade_nao_fecha_sem_elas() {
    // Já foram até 17 numa grade em pé: voltavam em toda partida, cada vez com outra dica.
    let deal = deal_of("mistura");
    let tiny = [1, 2, 3, 4]
        .map(|seed| make(&deal, 11, 15, seed).words.iter().filter(|(word, _)| word.grid.len() == 2).count());
    assert!(tiny.iter().sum::<usize>() as f64 / tiny.len() as f64 <= 6.0, "{tiny:?}");
}

#[test]
fn palavra_em_baixa_cede_o_lugar_as_outras() {
    let mut deal = deal_of("mistura");
    let out: HashSet<&[u8]> = make(&deal, 11, 15, 5).words.iter().map(|(word, _)| word.grid).collect();
    for word in deal.iter_mut().filter(|word| out.contains(word.grid)) {
        word.fit = -40.0;
    }
    let again = make(&deal, 11, 15, 5);
    assert!(again.words.iter().filter(|(word, _)| out.contains(word.grid)).count() <= 3);
}

#[test]
fn avisa_quando_nao_ha_palavras_que_caibam() {
    assert!(generate(&[], 11, 7, &mut Rng::new(1), &|_| true).is_none());
}

#[test]
fn fica_com_a_melhor_das_grades_que_montou() {
    let deal = deal_of("qa");
    // A mesma semente repete as primeiras grades: com mais uma na disputa, a nota só pode subir.
    let gains = [7, 8, 9, 10].map(|seed| {
        let scores = [1, 2, 3, 4, 5].map(|most| {
            let grid = generate(&deal, 11, 7, &mut Rng::new(seed), &|ready| ready < most).unwrap();
            let words = grid.words.into_iter().map(|p| (deal[p.word], p)).collect();
            audit(&Layout { w: 11, h: 7, words });
            grid.score
        });
        assert!(scores.is_sorted(), "{scores:?}");
        scores[4] - scores[0]
    });
    // Numa semente só, a primeira grade pode já ser a melhor.
    assert!(gains.iter().filter(|&&gain| gain > 0.0).count() >= 2, "{gains:?}");
}

#[test]
fn a_arvore_diz_de_cada_comeco_o_mesmo_que_a_lista() {
    const SPAN: usize = 11;
    let mut deal = deal_of("qa");
    deal.truncate(300);
    // Repetida, e longa demais: as duas ficam de fora.
    deal.extend([deal[0], Candidate { grid: b"PARALELEPIPEDO", fit: 0.0, main: true }]);
    let tree = lexicon(&deal, SPAN);
    let unique: HashSet<&[u8]> = deal.iter().map(|word| word.grid).filter(|grid| grid.len() <= SPAN).collect();
    assert_eq!(tree.words.len(), unique.len());

    let mut todo = vec![(lexicon::ROOT, Vec::new())];
    while let Some((n, start)) = todo.pop() {
        let node = tree.nodes[n];
        let ends: Vec<_> = tree.words.iter().filter(|word| deal[word.id as usize].grid.starts_with(&start)).collect();
        let left = |word: &lexicon::Word| deal[word.id as usize].grid.len() - start.len();
        assert_eq!(usize::from(node.depth), start.len());
        assert_eq!(ends.iter().map(|word| left(word)).min(), Some(usize::from(node.least)));
        let here = usize::try_from(node.end).ok().map(|word| deal[tree.words[word].id as usize].grid);
        assert_eq!(here, unique.get(&start[..]).copied());
        for space in 0..=SPAN {
            let fit: f64 = ends.iter().filter(|word| left(word) <= space).map(|word| word.weight).sum();
            assert!((tree.room(n, space) - fit.ln_1p()).abs() < 1e-3, "{} com {space} casas", text(&start));
        }
        for ch in (0..26).filter(|ch| node.mask & (1 << ch) != 0) {
            todo.push((tree.child(n, ch), [&start[..], &[b'A' + ch as u8]].concat()));
        }
    }
}

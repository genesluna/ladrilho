//! Passa pela mesa em Rust as partidas gravadas por `parity/record.ts` e acusa a primeira diferença de cada uma.
//!
//!   cargo run --release --example replay partidas.jsonl
use std::io::{BufRead, BufReader};
use std::{env, fs, process};

use ladrilho_server::contract::{ClientMsg, Dir, GridView, Join, PageKind, WordView, theme};
use ladrilho_server::room::{Effect, Room, Round, Word};
use serde_json::{Value, json};

fn int(v: &Value) -> usize {
    v.as_u64().unwrap_or_default() as usize
}

fn text(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_owned()
}

fn round(v: &Value) -> Round {
    let list = |key: &str| v[key].as_array().unwrap().iter();
    let word = |w: &Value| Word {
        view: WordView {
            id: int(&w["id"]),
            dir: serde_json::from_value::<Dir>(w["dir"].clone()).unwrap(),
            row: int(&w["row"]),
            col: int(&w["col"]),
            len: int(&w["len"]),
            on: int(&w["on"]),
            clue: text(&w["clue"]),
            answer: None,
            color: None,
            opened: None,
        },
        grid: text(&w["grid"]),
        full: text(&w["full"]),
        topic: text(&w["topic"]),
    };
    let grid = |g: &Value| GridView { w: int(&g["w"]), h: int(&g["h"]), page: int(&g["page"]), at: int(&g["at"]) };
    Round {
        pages: list("pages").map(|p| serde_json::from_value::<PageKind>(p.clone()).unwrap()).collect(),
        themes: list("themes").map(|t| theme(t.as_str().unwrap()).unwrap()).collect(),
        grids: list("grids").map(grid).collect(),
        words: list("words").map(word).collect(),
    }
}

/// No formato do gravador: um envio por pessoa.
fn flat(effects: Vec<Effect>) -> Vec<Value> {
    let mut out = vec![];
    for effect in effects {
        match effect {
            Effect::Send { to, msg } => out.extend(to.iter().map(|id| json!(["send", id, msg]))),
            Effect::Deal { themes, level, .. } => out.push(json!(["deal", themes, level])),
            Effect::Shown(used) => out.push(json!(["shown", used])),
            Effect::Finished(record) => out.push(json!(["finished", record])),
            Effect::Opened(word) => out.push(json!(["opened", word])),
            Effect::Rated { player, word, themes, rating } => out.push(json!(["rated", player, word, themes, rating])),
        }
    }
    out
}

/// Tira o que pode ser diferente: o sorteio do cenário, que cada mesa faz por conta própria, e a ordem das casas e das
/// palavras erradas, que o cliente guarda por número.
fn blind(v: &mut Value) {
    match v {
        Value::Object(map) => {
            map.remove("draw");
            if let Some(Value::Array(cells)) = map.get_mut("cells") {
                cells.sort_by_key(|c| int(&c["i"]));
            }
            if let Some(Value::Array(wrong)) = map.get_mut("wrong") {
                wrong.sort_by_key(int);
            }
            map.values_mut().for_each(blind);
        }
        Value::Array(list) => list.iter_mut().for_each(blind),
        _ => {}
    }
}

/// Onde está a primeira diferença, e os dois valores.
fn differ(at: &str, theirs: &Value, ours: &Value) -> Option<String> {
    match (theirs, ours) {
        (Value::Array(a), Value::Array(b)) if a.len() == b.len() => {
            a.iter().zip(b).enumerate().find_map(|(k, (a, b))| differ(&format!("{at}[{k}]"), a, b))
        }
        (Value::Object(a), Value::Object(b)) if a.keys().eq(b.keys()) => {
            a.iter().find_map(|(key, a)| differ(&format!("{at}.{key}"), a, &b[key]))
        }
        _ if theirs == ours => None,
        _ => {
            let short = |v: &Value| v.to_string().chars().take(600).collect::<String>();
            Some(format!("em {at}\n  TypeScript: {}\n  Rust:       {}", short(theirs), short(ours)))
        }
    }
}

fn act(room: &mut Room, step: &Value) -> Vec<Value> {
    let now = step["now"].as_u64().unwrap();
    let id = step["id"].as_str().unwrap_or_default();
    match step["do"].as_str().unwrap() {
        "add" => {
            let join: Join = serde_json::from_value(step["join"].clone()).unwrap();
            room.add(now, id, join.name.as_deref(), join.color, join.avatar);
        }
        "online" => room.set_online(now, id, step["online"] == true),
        "remove" => room.remove(now, id),
        "play" => {
            if let Ok(msg) = serde_json::from_value::<ClientMsg>(step["msg"].clone()) {
                room.handle(now, id, msg);
            }
        }
        "advance" => {
            while let Some(at) = room.deadline().filter(|at| *at <= now) {
                room.tick(at);
            }
        }
        "dealt" => room.dealt(now, Some(round(&step["round"]))),
        "view" => {
            room.tick(now);
            return vec![json!(room.view()), json!(room.invitation()), json!(room.shown())];
        }
        other => panic!("passo desconhecido: {other}"),
    }
    flat(room.take_effects())
}

fn main() {
    let path = env::args().nth(1).expect("diga o arquivo das partidas");
    let (mut games, mut finished, mut steps, mut messages, mut odd) = (0, 0, 0, 0, 0);
    for line in BufReader::new(fs::File::open(path).unwrap()).lines() {
        let game: Value = serde_json::from_str(&line.unwrap()).unwrap();
        let mut room = Room::new("XKQZ".into(), 1);
        games += 1;
        finished += usize::from(game["finished"] == true);
        for (k, step) in game["steps"].as_array().unwrap().iter().enumerate() {
            let (mut ours, mut theirs) = (json!(act(&mut room, step)), step["out"].clone());
            blind(&mut ours);
            blind(&mut theirs);
            steps += 1;
            messages += theirs.as_array().unwrap().len();
            if let Some(what) = differ("saída", &theirs, &ours) {
                let mut input = step.clone();
                input.as_object_mut().unwrap().retain(|key, _| key != "out" && key != "round");
                println!(
                    "partida {}, passo {k}: {input}
  {what}",
                    game["seed"]
                );
                odd += 1;
                break;
            }
        }
    }
    println!(
        "{games} partidas ({finished} até o fim), {steps} passos, {messages} saídas comparadas, {odd} partidas diferentes"
    );
    process::exit(i32::from(odd > 0));
}

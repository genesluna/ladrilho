// Um exemplo de cada mensagem, com todos os campos, conferido dos dois lados: aqui, o `satisfies` acusa o que foge dos tipos do
// cliente; em `apps/server/src/contract/samples.rs`, o `cargo test` acusa o que o servidor envia ou entende de outro jeito.
// O servidor lê cada lista como JSON: chaves entre aspas, sem comentário nem vírgula no fim.
import type { ClientMsg, Invitation, RankRow, ServerMsg } from '../src/index.ts';

// prettier-ignore
export const SERVER = [
  { "t": "welcome", "you": "p1", "token": "segredo",
    "room": {
      "code": "BSGS", "host": "p1", "phase": "playing",
      "themes": ["dev", "qa"], "pages": ["inteira", "dividida"], "level": 2, "scenery": "auto", "draw": 7,
      "allowHints": true, "allowOpen": false,
      "players": [
        { "id": "p1", "name": "Ana", "color": 3, "avatar": 41, "score": 90, "words": 4, "assists": 2, "misses": 1,
          "online": true, "voice": "muted", "cursor": { "cell": 12, "dir": "A" } },
        { "id": "p2", "name": "Bia", "color": 5, "avatar": 0, "score": 0, "words": 0, "assists": 0, "misses": 0,
          "online": false, "voice": "off", "cursor": null }
      ],
      "chat": [
        { "id": 1, "kind": "chat", "from": "p1", "name": "Ana", "color": 3, "text": "oi" },
        { "id": 2, "kind": "help", "from": "p1", "name": "Ana", "color": 3, "text": "Ajuda aqui?", "word": 0 },
        { "id": 3, "kind": "event", "from": null, "name": "A mesa", "color": 0, "text": "Bia saiu" }
      ],
      "game": {
        "puzzle": {
          "pages": ["inteira", "dividida"],
          "grids": [{ "w": 11, "h": 15, "page": 0, "at": 0 }],
          "themes": ["dev", "qa"],
          "words": [
            { "id": 0, "dir": "A", "row": 1, "col": 0, "len": 3, "on": 0, "clue": "Abre o arquivo e não mia" },
            { "id": 1, "dir": "D", "row": 0, "col": 1, "len": 4, "on": 0, "clue": "Pão de (?)",
              "answer": "Açúcar", "color": 3, "opened": true }
          ]
        },
        "cells": [
          { "i": 11, "ch": "C", "locked": true, "color": 3, "pen": 5, "hint": false },
          { "i": 12, "ch": "", "locked": false, "color": null, "pen": null, "hint": true }
        ],
        "elapsed": 1234, "hints": 3, "wrong": [0],
        "vote": { "ids": ["p1"], "need": 2, "full": true, "ms": 8000 }
      }
    },
    "ice": [
      { "urls": "stun:exemplo.dev:3478" },
      { "urls": ["turn:exemplo.dev:3478"], "username": "ana", "credential": "senha" }
    ] },
  { "t": "error", "code": "not-found", "text": "Não encontramos essa mesa." },
  { "t": "player",
    "player": { "id": "p1", "name": "Ana", "color": 3, "avatar": 41, "score": 90, "words": 4, "assists": 2, "misses": 1,
      "online": true, "voice": "on", "cursor": null } },
  { "t": "left", "id": "p2" },
  { "t": "host", "id": "p1" },
  { "t": "options", "themes": ["mistura"], "pages": ["inteira"], "level": 3, "scenery": "madeira", "draw": 7,
    "allowHints": false, "allowOpen": true },
  { "t": "dealing", "on": true },
  { "t": "game",
    "game": {
      "puzzle": { "pages": ["dividida"], "grids": [], "themes": ["mistura"], "words": [] },
      "cells": [], "elapsed": 0, "hints": 0, "wrong": [], "vote": null } },
  { "t": "page",
    "game": {
      "puzzle": { "pages": ["dividida"], "grids": [], "themes": ["mistura"], "words": [] },
      "cells": [], "elapsed": 0, "hints": 0, "wrong": [], "vote": null } },
  { "t": "lobby" },
  { "t": "cursor", "id": "p1", "cell": 12, "dir": "D" },
  { "t": "cell", "cell": 12, "ch": "A", "by": "p1" },
  { "t": "hint", "cell": 12, "ch": "A", "by": "p1", "hints": 2 },
  { "t": "vote", "vote": { "ids": ["p1", "p2"], "need": 2, "full": false, "word": 1, "ms": 8000 } },
  { "t": "verdict",
    "items": [
      { "word": 0, "ok": false, "text": "CAO", "by": "p1", "name": "Ana", "color": 3, "gains": [{ "id": "p1", "points": 30 }] },
      { "word": 1, "ok": true, "text": "Açúcar", "by": null, "name": "A mesa", "color": 0, "gains": [], "opened": true }
    ] },
  { "t": "finished", "elapsed": 1234 },
  { "t": "help", "word": 1, "by": "p1" },
  { "t": "chat", "msg": { "id": 4, "kind": "chat", "from": "p1", "name": "Ana", "color": 3, "text": "oi" } },
  { "t": "signal", "from": "p1", "data": { "sdp": "v=0" } }
] satisfies ServerMsg[];

// prettier-ignore
export const CLIENT = [
  { "t": "join", "v": 2, "code": "BSGS", "name": "Ana", "color": 3, "avatar": 41, "token": "segredo", "person": "navegador" },
  { "t": "leave" },
  { "t": "look", "color": 3, "avatar": 41 },
  { "t": "options", "themes": ["dev", "qa"], "pages": ["inteira", "dividida"], "level": 2, "scenery": "auto",
    "allowHints": true, "allowOpen": false },
  { "t": "start" },
  { "t": "lobby" },
  { "t": "cursor", "cell": 12, "dir": "D" },
  { "t": "set", "cell": 12, "ch": "A" },
  { "t": "hint", "cell": 12 },
  { "t": "help", "word": 1 },
  { "t": "check" },
  { "t": "open", "word": 1 },
  { "t": "rate", "word": 1, "rating": "confusa" },
  { "t": "chat", "text": "oi" },
  { "t": "voice", "state": "muted" },
  { "t": "signal", "to": "p2", "data": { "sdp": "v=0" } }
] satisfies ClientMsg[];

// prettier-ignore
export const INVITATION = [
  { "host": "Ana", "phase": "lobby", "full": false, "players": [{ "name": "Ana", "color": 3, "avatar": 41 }] }
] satisfies Invitation[];

// prettier-ignore
export const RANKING = [
  { "name": "Ana", "color": 3, "avatar": 41, "matches": 9, "wins": 4, "points": 700, "words": 60, "misses": 5 }
] satisfies RankRow[];

/** `true` se todo tipo tem exemplo; senão, os que faltam, e o nome deles aparece no erro da última linha. */
type Covered<All extends string, Seen extends string> = [All] extends [Seen]
  ? true
  : Exclude<All, Seen>;
export const covered: [
  Covered<ServerMsg['t'], (typeof SERVER)[number]['t']>,
  Covered<ClientMsg['t'], (typeof CLIENT)[number]['t']>,
] = [true, true];

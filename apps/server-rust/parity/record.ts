/**
 * Joga mesas sorteadas no servidor em TypeScript e grava, passo a passo, o que entrou e tudo o que saiu.
 * Quem confere é `examples/replay.rs`, que passa as mesmas entradas pela mesa em Rust.
 *
 *   pnpm --filter @ladrilho/nest-server exec tsx ../server-rust/parity/record.ts 60 > partidas.jsonl
 */
import { SCENERIES, THEMES, type ClientMsg } from '../../../packages/shared/src/index.ts';
import { Room, type Used } from '../../nest-server/src/game/room.ts';
import { readWords } from '../../nest-server/src/words/files.ts';

type Json = Record<string, unknown>;
interface Timer {
  at: number;
  run: () => void;
  unref: () => Timer;
}

const bank = Object.values(readWords()).flat();
const main = bank.filter((e) => ['dev', 'qa'].includes(e.theme));
const deal = { main, filler: bank.filter((e) => !main.includes(e)) };

/** O mesmo sorteio com semente do motor: a mesma semente grava as mesmas partidas. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// O relógio é nosso: o tempo só anda quando o roteiro manda.
let now = 0;
let timers: Timer[] = [];
const fake = {
  setTimeout: (run: () => void, ms: number) => {
    const timer: Timer = { at: now + ms, run, unref: () => timer };
    timers.push(timer);
    return timer;
  },
  clearTimeout: (timer: Timer) => (timers = timers.filter((t) => t !== timer)),
};

function advance(to: number) {
  for (;;) {
    const next = timers.filter((t) => t.at <= to).sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    timers = timers.filter((t) => t !== next);
    now = next.at;
    next.run();
  }
  now = to;
}

interface Inside {
  dealing: boolean;
  game: {
    round: { words: Word[]; grids: Json[] };
    solved: Set<number>;
    puzzle: { words: Word[] };
  } | null;
}
type Word = Used & { id: number; on: number; dir: 'A' | 'D'; row: number; col: number };

async function play(seed: number): Promise<string> {
  const rnd = seeded(seed);
  const dice = (n: number) => Math.floor(rnd() * n);
  const pick = <T>(list: readonly T[]): T => list[dice(list.length)];
  now = 0;
  timers = [];
  let out: unknown[] = [];
  let release: (() => void) | null = null;
  const steps: Json[] = [];

  const room = new Room('XKQZ', {
    send: (to, msg) => out.push(['send', to, JSON.parse(JSON.stringify(msg))]),
    deal: (themes, level) => {
      out.push(['deal', themes, level]);
      return new Promise((done) => (release = () => done(deal)));
    },
    onDealt: (used) => out.push(['shown', used]),
    onFinished: (match) => out.push(['finished', match]),
    onOpened: (word) => out.push(['opened', word]),
    onRated: (id, word, themes, rating) => out.push(['rated', id, word, themes, rating]),
    now: () => now,
    rnd,
  });
  const inside = room as unknown as Inside;

  function step(input: Json, run: () => void) {
    out = [];
    run();
    steps.push({ ...input, now, out: JSON.parse(JSON.stringify(out)) });
    if (dice(8) === 0)
      steps.push({
        do: 'view',
        now,
        out: JSON.parse(JSON.stringify([room.view(), room.invitation(), room.shown])),
      });
  }
  const say = (id: string, msg: unknown) =>
    step({ do: 'play', id, msg }, () => room.handle(id, msg as ClientMsg));
  const pass = (ms: number) => step({ do: 'advance', to: now + ms }, () => advance(now + ms));

  async function finishDeal() {
    if (!release) return;
    out = [];
    release();
    release = null;
    while (inside.dealing) await new Promise((done) => setImmediate(done));
    steps.push({
      do: 'dealt',
      round: JSON.parse(JSON.stringify(inside.game!.round)),
      now,
      out: JSON.parse(JSON.stringify(out)),
    });
  }

  // Falta aqui '3': no JavaScript `words['3']` é `words[3]`, e o servidor em Rust recusa o texto. O cliente só manda números.
  const odd = [undefined, null, -1, 1.5, 'três', 999, 'AB', {}, [], true, 1e300];
  const maybe = <T>(value: T): unknown => (dice(12) === 0 ? pick(odd) : value);
  let next = 0;
  function sit() {
    const id = `p${next++}`;
    const join = {
      name: maybe(pick(['Ana', '  Zé \u202e do\tBar ', 'Um nome comprido demais 😀😀', ''])),
      color: maybe(dice(12)),
      avatar: maybe(dice(100)),
    };
    step({ do: 'add', id, join }, () => room.add(id, join.name, join.color, join.avatar));
  }
  const someone = () => pick([...room.players.keys()]);

  /** Escreve numa palavra aberta, quase sempre a certa. */
  function write() {
    const words = inside.game?.puzzle.words.filter((w) => !inside.game!.solved.has(w.id)) ?? [];
    if (!words.length) return;
    const word = pick(words);
    const cells = room.solution().find((w) => w.id === word.id)!.cells;
    const right = dice(6) > 0;
    const [one, other] = [someone(), someone()];
    cells.forEach((cell, k) => {
      const ch = right || dice(3) ? word.grid[k] : pick(['A', 'é', '', 'ÇX', ' ']);
      say(dice(3) ? one : other, { t: 'set', cell: maybe(cell), ch: maybe(ch) });
    });
  }

  const vote = () => {
    const word = maybe(dice(60));
    const msg = dice(3) ? { t: 'check' } : { t: 'open', word };
    for (const id of room.players.keys()) if (dice(4)) say(id, msg);
  };
  const options = () => ({
    t: 'options',
    themes: maybe([pick(THEMES).id, pick(THEMES).id, maybe('dev')]),
    pages: maybe(Array.from({ length: dice(6) }, () => (dice(15) ? 'dividida' : 'outra'))),
    level: maybe(1 + dice(4)),
    scenery: maybe(pick([...SCENERIES.map((s) => s.id), 'auto', 'lua'])),
    allowHints: maybe(dice(4) > 0),
    allowOpen: maybe(dice(4) > 0),
  });
  const actions: [number, () => void][] = [
    [40, write],
    [12, vote],
    [8, () => say(someone(), { t: 'hint', cell: maybe(dice(230)) })],
    [3, () => say(someone(), { t: 'help', word: maybe(dice(50)) })],
    [
      4,
      () => say(someone(), { t: 'cursor', cell: maybe(dice(230)), dir: maybe(pick(['A', 'D'])) }),
    ],
    [
      3,
      () =>
        say(someone(), {
          t: 'chat',
          text: maybe(pick(['oi', '  a \n b ', 'x'.repeat(300), '😀'.repeat(200), '\u2066'])),
        }),
    ],
    [
      4,
      () =>
        say(someone(), {
          t: 'rate',
          word: maybe(dice(40)),
          rating: maybe(pick(['boa', 'ruim', 'outra'])),
        }),
    ],
    [2, () => say(someone(), { t: 'voice', state: maybe(pick(['on', 'off', 'muted'])) })],
    [
      2,
      () => say(someone(), { t: 'signal', to: maybe(someone()), data: { sdp: pick(odd) ?? null } }),
    ],
    [2, () => say(someone(), { t: 'look', color: maybe(dice(12)), avatar: maybe(dice(100)) })],
    [2, () => say(someone(), options())],
    [
      1,
      () =>
        say(
          someone(),
          pick([{ t: 'nada' }, { t: 'set' }, { t: 'leave' }, { t: 'lobby' }, { t: 'start' }]),
        ),
    ],
    [8, () => pass(pick([200, 1000, 4000, 31_000]))],
    [2, () => room.players.size < 12 && sit()],
    [
      3,
      () => {
        const id = someone();
        const online = !room.players.get(id)!.online;
        step({ do: 'online', id, online }, () => room.setOnline(id, online));
      },
    ],
    [
      1,
      () => {
        const id = someone();
        step({ do: 'remove', id }, () => room.remove(id));
        // A mesa vazia espera alguém: quem chega assume.
        if (!room.players.size) sit();
      },
    ],
  ];
  const total = actions.reduce((sum, [n]) => sum + n, 0);
  function act() {
    let left = dice(total);
    actions.find(([n]) => (left -= n) < 0)![1]();
  }

  sit();
  for (let k = dice(4); k > 0; k--) sit();
  for (let match = 0; match < 2; match++) {
    if (room.phase !== 'lobby' && dice(2)) say(room.host, { t: 'lobby' });
    say(room.host, options());
    say(room.host, {
      t: 'options',
      themes: ['dev', 'qa'],
      pages: pick([['dividida'], ['dividida', 'dividida'], ['inteira']]),
    });
    say(room.host, { t: 'start' });
    for (let k = dice(3); k > 0; k--) act();
    await finishDeal();
    for (let k = 0; k < 400 && room.phase === 'playing'; k++) {
      act();
      await finishDeal();
    }
  }
  return JSON.stringify({ seed, finished: room.phase === 'finished', steps });
}

Object.assign(globalThis, fake);
const count = Number(process.argv[2] ?? 40);
const from = Number(process.argv[3] ?? 0);
for (let seed = from; seed < from + count; seed++) process.stdout.write(`${await play(seed)}\n`);

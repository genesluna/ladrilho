/**
 * Passa o mesmo roteiro por dois servidores no ar, pelo WebSocket e pelo HTTP, e compara o formato de tudo o que respondem.
 * As grades são sorteadas, então letras, códigos e números viram só o tipo deles.
 *
 *   pnpm --filter @ladrilho/nest-server exec tsx ../server-rust/parity/live.ts http://localhost:3101 http://localhost:3102
 */
import type { ClientMsg, GameView, ServerMsg } from '../../../packages/shared/src/index.ts';

type Json = Record<string, unknown>;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Campos cujo texto é do protocolo, e não do sorteio. */
const LITERAL = new Set([
  't',
  'phase',
  'kind',
  'voice',
  'text',
  'name',
  'scenery',
  'pages',
  'themes',
]);

function shape(value: unknown, key = ''): unknown {
  if (Array.isArray(value))
    return [...new Set(value.map((v) => JSON.stringify(shape(v, key))))].sort();
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, shape((value as Json)[k], k)]),
    );
  return LITERAL.has(key) || value === null || typeof value === 'boolean' ? value : typeof value;
}

/** Os caminhos de uma mensagem com o tipo de cada um: juntam-se os de uma partida inteira sem que o sorteio apareça. */
function paths(value: unknown, at: string, all: Set<string>) {
  if (Array.isArray(value)) for (const v of value) paths(v, `${at}[]`, all);
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) paths(v, `${at}.${k}`, all);
  else all.add(`${at}: ${value === null ? null : typeof value}`);
}

class Client {
  log: ServerMsg[] = [];
  closed: number | null = null;
  game: GameView | null = null;
  private constructor(readonly socket: WebSocket) {
    socket.onmessage = (e) => {
      const msg = JSON.parse(String(e.data)) as ServerMsg;
      if (msg.t === 'game' || msg.t === 'page') this.game = msg.game;
      this.log.push(msg);
    };
    socket.onclose = (e) => (this.closed = e.code);
  }
  static async open(base: string): Promise<Client> {
    const socket = new WebSocket(`${base.replace('http', 'ws')}/ws`);
    const client = new Client(socket);
    await new Promise((done, fail) => ((socket.onopen = done), (socket.onerror = fail)));
    return client;
  }
  say(msg: ClientMsg | Json) {
    this.socket.send(JSON.stringify(msg));
  }
  async wait<T extends ServerMsg['t']>(t: T, ms = 20_000): Promise<Extract<ServerMsg, { t: T }>> {
    for (const end = Date.now() + ms; Date.now() < end; await pause(5)) {
      const found = this.log.find((m) => m.t === t);
      if (found) return found as Extract<ServerMsg, { t: T }>;
    }
    throw new Error(`não chegou nenhum "${t}"`);
  }
  take(): ServerMsg[] {
    return this.log.splice(0);
  }
}

/** Vota nas duas pontas até a mesa abrir a palavra. */
async function openWord(who: Client[], word: number, solved: () => Set<number>) {
  const end = Date.now() + 20_000;
  while (!solved().has(word)) {
    if (Date.now() > end) throw new Error('a partida parou');
    for (const client of who) client.say({ t: 'open', word });
    for (let k = 0; k < 20 && !solved().has(word); k++) await pause(5);
  }
}

/** A partida inteira, abrindo palavra por palavra: é o único jeito de quem está de fora saber as respostas. */
async function playOut(twin: Client, bia: Client) {
  const solved = () =>
    new Set(
      twin.log
        .flatMap((m) => (m.t === 'verdict' ? m.items.filter((i) => i.ok) : []))
        .map((i) => i.word),
    );
  while (!twin.log.some((m) => m.t === 'finished')) {
    const word = bia.game!.puzzle.words.find((w) => !solved().has(w.id));
    if (word) await openWord([twin, bia], word.id, solved);
    else await pause(5);
    if (word?.id === 0) twin.say({ t: 'rate', word: 0, rating: 'boa' });
  }
  const words = solved().size;
  const kinds = new Set<string>();
  // A conferência automática só acontece em algumas partidas: é ela que manda os jogadores outra vez e pinta palavras.
  for (const msg of twin.take()) if (msg.t !== 'player') paths(msg, msg.t, kinds);
  return {
    words,
    kinds: [...kinds].filter((path) => !/^page\..*color: number$/.test(path)).sort(),
  };
}

async function script(base: string) {
  const notes: [string, unknown][] = [];
  const note = (what: string, value: unknown) => notes.push([what, shape(value)]);
  const http = async (path: string) => {
    const res = await fetch(base + path);
    const type = res.ok ? res.headers.get('content-type')?.split(';')[0] : null;
    notes.push([
      `GET ${path}`,
      {
        status: res.status,
        type,
        cache: res.headers.get('cache-control'),
        body: res.ok ? shape(await res.json()) : null,
      },
    ]);
  };

  const lost = await Client.open(base);
  lost.say({ t: 'join', code: 'ZZZZ', name: 'Perdida' });
  await lost.wait('error');
  note('código que não existe', lost.take());
  lost.socket.send('isto não é JSON');
  for (const odd of [null, 7, [], {}, { t: 7 }, { t: 'nada' }, { t: 'set', cell: 0, ch: 'A' }])
    lost.say(odd as unknown as Json);

  const ana = await Client.open(base);
  ana.say({ t: 'join', name: '  Ana ', color: 3, avatar: 200, person: 'pessoa-ana-0123456789' });
  const { token, room } = await ana.wait('welcome');
  note('mesa nova', ana.take());
  lost.say({
    t: 'join',
    code: room.code.toLowerCase(),
    name: 'Bia',
    color: 3,
    person: 'pessoa-bia-0123456789',
  });
  await lost.wait('welcome');
  await pause(80);
  note('quem chega recebe', lost.take());
  note('quem estava vê chegar', ana.take());
  const bia = lost;
  await http(`/api/mesa/${room.code}`);
  await http(`/api/mesa/${room.code.toLowerCase()}`);
  await http('/api/mesa/nada');
  await http('/health');
  await http('/nada');

  ana.say({
    t: 'options',
    themes: ['qa', 'dev'],
    pages: ['dividida', 'dividida'],
    level: 3,
    scenery: 'praia',
    allowHints: true,
    allowOpen: true,
  });
  bia.say({ t: 'options', themes: ['qa'], pages: ['inteira'] });
  ana.say({ t: 'chat', text: '  oi,\n tudo bem? ' });
  bia.say({ t: 'voice', state: 'on' });
  bia.say({ t: 'signal', to: room.host, data: { sdp: 'x', n: [1, null] } });
  await pause(80);
  note('conversa na espera, Ana', ana.take());
  note('conversa na espera, Bia', bia.take());

  ana.say({ t: 'start' });
  await ana.wait('game');
  await pause(80);
  note('começo da partida, Ana', ana.take());
  note('começo da partida, Bia', bia.take());

  const first = ana.game!.puzzle.words[0];
  const cell = ana.game!.cells[0].i;
  ana.say({ t: 'cursor', cell, dir: first.dir });
  ana.say({ t: 'set', cell, ch: 'é' });
  ana.say({ t: 'help', word: first.id });
  bia.say({ t: 'hint', cell });
  bia.say({ t: 'set', cell, ch: 'B' });
  await pause(80);
  note('jogadas, Ana', ana.take());
  note('jogadas, Bia', bia.take());

  // Ana volta com o token por outra conexão; a antiga é fechada.
  const twin = await Client.open(base);
  twin.say({ t: 'join', code: room.code, token, name: 'ignorado' });
  await twin.wait('welcome');
  await pause(80);
  note('a volta de Ana', twin.take());
  note('a aba antiga', { code: `fechou com ${ana.closed}` });
  note('Bia vê a volta', bia.take());

  const { words, kinds } = await playOut(twin, bia);
  notes.push(['formatos até o fim', kinds]);
  notes.push(['a mesa viu todas as palavras', words === bia.game!.puzzle.words.length]);
  await pause(300);
  await http('/api/ranking');
  await http('/api/ranking?tema=dev');
  await http('/api/ranking?tema=mistura');
  await http('/api/ranking?tema=nada');

  bia.say({ t: 'leave' });
  await pause(80);
  note('Bia sai', twin.take());
  bia.take();
  bia.say({ t: 'join', name: 'Bia' });
  await bia.wait('welcome');
  note('e abre outra mesa pela mesma conexão', bia.take());

  for (let k = 0; k < 400; k++) bia.say({ t: 'chat', text: '' });
  await pause(500);
  notes.push(['inundação', bia.closed]);
  const big = await Client.open(base);
  big.socket.send('x'.repeat(70_000));
  await pause(500);
  // O código muda (1009 num, 1006 no outro), e o cliente trata os dois como queda.
  notes.push(['mensagem grande demais fecha', big.closed !== null]);
  twin.socket.close();
  return { notes, words };
}

const [one, two] = process.argv.slice(2);
const [a, b] = await Promise.all([script(one), script(two)]);
let odd = 0;
a.notes.forEach(([what, value], k) => {
  const [x, y] = [JSON.stringify(value, null, 1), JSON.stringify(b.notes[k][1], null, 1)];
  if (x === y) return console.log(`igual      ${what}`);
  odd++;
  const [left, right] = [x.split('\n'), y.split('\n')];
  console.log(`DIFERENTE  ${what}`);
  for (const line of left.filter((l) => !right.includes(l)).slice(0, 6))
    console.log(`   - ${line.slice(0, 300)}`);
  for (const line of right.filter((l) => !left.includes(l)).slice(0, 6))
    console.log(`   + ${line.slice(0, 300)}`);
});
console.log(
  `${a.notes.length} momentos, ${odd} diferentes; palavras jogadas: ${a.words} e ${b.words}`,
);
process.exit(odd ? 1 : 0);

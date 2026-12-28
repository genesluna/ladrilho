// node ask.mjs <tema> <páginas> <nível> — pede uma partida ao servidor e diz se montou.
import { PROTOCOL } from '../packages/shared/src/index.ts';

const [theme = 'mistura', pages = 'inteira,dividida', level = '2', port = '3001'] =
  process.argv.slice(2);
const ws = new WebSocket(`ws://localhost:${port}/ws`);
const say = (m) => ws.send(JSON.stringify(m));
let t0;
ws.onopen = () => say({ t: 'join', v: PROTOCOL, name: 'Teste', color: 0, avatar: 0 });
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.t === 'welcome') {
    say({ t: 'options', themes: theme.split('+'), pages: pages.split(','), level: +level });
    t0 = Date.now();
    say({ t: 'start' });
  }
  if (m.t === 'game' && m.game) {
    console.log(
      theme,
      pages,
      'nível',
      level,
      'ok',
      Date.now() - t0,
      'ms',
      m.game.puzzle.words.length,
      'palavras',
    );
    process.exit(0);
  }
  if (m.t === 'error') {
    console.log(theme, pages, 'ERRO', Date.now() - t0, 'ms', m.text);
    process.exit(1);
  }
};
setTimeout(() => {
  console.log(theme, 'sem resposta');
  process.exit(2);
}, 40000);

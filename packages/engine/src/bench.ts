/** `pnpm --filter @ladrilho/engine bench cozinha 11 15 500 6`: quantas grades fecham de primeira, e em quanto tempo. */
import { readdirSync, readFileSync } from 'node:fs';
import { generate, type Entry } from './index.ts';

const dir = new URL('../../../apps/server/words/', import.meta.url);
const all: Entry[] = readdirSync(dir).filter((f) => f.endsWith('.txt')).flatMap((f) =>
  readFileSync(new URL(f, dir), 'utf8').split(/\r?\n/).filter((l) => l.includes('|') && !l.startsWith('#')).map((l) => {
    const [answer, clue] = l.split('|');
    return { answer, clue, theme: f.replace('.txt', ''), grid: answer.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase() };
  }),
);
const [theme = 'mistura', w = '11', h = '15', beam = '700', runs = '6'] = process.argv.slice(2);
const main = all.filter((e) => (theme === 'mistura' ? e.theme !== 'curtas' : e.theme === theme));
const filler = all.filter((e) => !main.includes(e));
let ok = 0, own = 0, words = 0, tiny = 0, short = 0;
const t = performance.now();
for (let k = 0; k < +runs; k++) {
  try {
    const g = generate({ main, filler }, { w: +w, h: +h, beam: +beam, tries: 1 });
    ok++;
    words += g.words.length;
    own += g.words.filter((p) => main.includes(p.entry)).length;
    tiny += g.words.filter((p) => p.entry.grid.length === 2).length;
    short += g.words.filter((p) => p.entry.grid.length === 3).length;
  } catch { /* conta como falha */ }
}
const per = (n: number) => (n / Math.max(1, ok)).toFixed(0);
console.log(`${theme} ${w}x${h} feixe ${beam}: ${ok}/${runs}, ${per(words)} palavras, ${per(own)} do tema, ${per(tiny)} de duas letras, ${per(short)} de três, ${Math.round((performance.now() - t) / +runs)} ms cada`);

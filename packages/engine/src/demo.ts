/** `pnpm --filter @ladrilho/engine demo 16 12 mistura` desenha uma grade no terminal. */
import { readdirSync, readFileSync } from 'node:fs';
import { generate, sketch, type Entry } from './index.ts';

const dir = new URL('../../../apps/server/words/', import.meta.url);
const all: Entry[] = readdirSync(dir).flatMap((f) =>
  readFileSync(new URL(f, dir), 'utf8').split(/\r?\n/).filter((l) => l.includes('|') && !l.startsWith('#')).map((l) => {
    const [answer, clue] = l.split('|');
    return { answer, clue, theme: f.replace('.txt', ''), grid: answer.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase() };
  }),
);
const [w = 13, h = 10] = process.argv.slice(2, 4).map(Number);
const theme = process.argv[4] ?? 'mistura';
const main = all.filter((e) => (theme === 'mistura' ? e.theme !== 'curtas' : e.theme === theme));
const t = performance.now();
const g = generate({ main, filler: all.filter((e) => !main.includes(e) && e.grid.length <= 6) }, { w, h });
const own = g.words.filter((p) => main.includes(p.entry)).length;
console.log(sketch(g).map((r) => r.join(' ')).join('\n'));
console.log(`${theme}: ${g.words.length} palavras (${own} do tema), densidade ${Math.round(g.density * 100)}%, ${Math.round(performance.now() - t)} ms`);

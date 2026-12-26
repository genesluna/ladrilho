/** `pnpm --filter @ladrilho/engine demo 16 12 mistura` desenha uma grade no terminal. */
import { readdirSync, readFileSync } from 'node:fs';
import { generate, sketch, type Entry } from './index.ts';

const dir = new URL('../../../apps/server/words/', import.meta.url);
const all: Entry[] = readdirSync(dir).filter((f) => f.endsWith('.txt')).flatMap((f) =>
  readFileSync(new URL(f, dir), 'utf8').split(/\r?\n/).filter((l) => l.includes('|') && !l.startsWith('#')).map((l) => {
    const [answer, clue] = l.split('|');
    return { answer, clue, theme: f.replace('.txt', ''), grid: answer.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase() };
  }),
);
const [w = 13, h = 10] = process.argv.slice(2, 4).map(Number);
const theme = process.argv[4] ?? 'mistura';
const beam = Number(process.argv[5] ?? 700);
const main = all.filter((e) => (theme === 'mistura' ? e.theme !== 'curtas' : e.theme === theme));
const t = performance.now();
const g = generate({ main, filler: all.filter((e) => !main.includes(e)) }, { w, h, beam });
const own = g.words.filter((p) => main.includes(p.entry)).length;
const text = sketch(g);
console.log(text.map((r) => r.join(' ')).join('\n'));
const cells = text.flat();
const tiny = g.words.filter((p) => p.entry.grid.length === 2).length;
console.log(`${theme}: ${g.words.length} palavras (${own} do tema, ${tiny} de 2 letras), ${cells.filter((c) => c === '#').length} dicas, ${cells.filter((c) => c === ' ').length} vazias, ${Math.round(performance.now() - t)} ms`);

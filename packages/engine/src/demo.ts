/** `pnpm --filter @ladrilho/engine demo 16 12 mistura` desenha uma grade no terminal. */
import { dealOf } from './bank.ts';
import { generate, sketch } from './index.ts';

const [w = 13, h = 10] = process.argv.slice(2, 4).map(Number);
const theme = process.argv[4] ?? 'mistura';
const beam = Number(process.argv[5] ?? 700);
const { main, filler } = dealOf(theme);
const t = performance.now();
const g = generate({ main, filler }, { w, h, beam });
const own = g.words.filter((p) => main.includes(p.entry)).length;
const text = sketch(g);
console.log(text.map((r) => r.join(' ')).join('\n'));
const cells = text.flat();
const tiny = g.words.filter((p) => p.entry.grid.length === 2).length;
console.log(
  `${theme}: ${g.words.length} palavras (${own} do tema, ${tiny} de 2 letras), ${cells.filter((c) => c === '#').length} dicas, ${cells.filter((c) => c === ' ').length} vazias, ${Math.round(performance.now() - t)} ms`,
);

/** `pnpm --filter @ladrilho/server words [tema…]` confere o banco e mostra quantas palavras há de cada tamanho. */
import { pathToFileURL } from 'node:url';
import { LEVELS, plain } from '@ladrilho/shared';
import { readWords, type Entry } from './files.ts';

export const CLUE_MAX = 46;
export const GRID_MAX = 14;
/** Até este tamanho a resposta volta sempre, e por isso pode ter várias dicas no mesmo arquivo. */
export const MANY_CLUES = 5;

/** Problemas de uma lista, em frases prontas para corrigir. */
export function problems(list: Entry[]): string[] {
  const out: string[] = [];
  const seen = new Map<string, string>();
  const clues = new Set<string>();
  for (const { answer, grid, clue } of list) {
    const say = (what: string) => out.push(`${answer} | ${clue}: ${what}`);
    if (!/^[A-Z]+$/.test(grid) || grid.length < 2 || grid.length > GRID_MAX) say(`resposta deve ter de 2 a ${GRID_MAX} letras`);
    if (clues.has(`${grid}|${plain(clue)}`)) say('dica repetida');
    clues.add(`${grid}|${plain(clue)}`);
    if (seen.has(grid) && grid.length > MANY_CLUES) say(`repetida (já existe "${seen.get(grid)}")`);
    seen.set(grid, clue);
    if (clue.length < 6 || clue.length > CLUE_MAX) say(`dica com ${clue.length} caracteres (de 6 a ${CLUE_MAX})`);
    if (/[.;]$/.test(clue)) say('dica não termina com ponto');
    // "O de Aquiles…": sem a lacuna, o artigo solto parece letra ou símbolo.
    if (/^(O|A|Os|As) (d[aeo]s?|em|n[ao]s?|com|sem) /.test(clue)) say('marque com (?) o lugar da resposta');
    // Entrega a resposta: a própria palavra ou, nas maiores, o mesmo radical.
    const stem = grid.length >= 6 ? grid.slice(0, 5) : grid;
    for (const word of clue.split(/[^\p{L}\d]+/u).map(plain))
      if (word === grid || (grid.length >= 6 && word.startsWith(stem))) say(`"${word}" entrega a resposta`);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2);
  const bank = readWords();
  let bad = 0;
  for (const [theme, list] of Object.entries(bank)) {
    if (only.length && !only.includes(theme)) continue;
    const found = problems(list);
    bad += found.length;
    const sizes = [2, 3, 4, 5, 6, 7, 8].map((n) => `${n}${n === 8 ? '+' : ''}:${list.filter((e) => (n === 8 ? e.grid.length >= 8 : e.grid.length === n)).length}`);
    const levels = LEVELS.map((l) => `${l.name.toLowerCase()} ${list.filter((e) => e.level === l.id).length}`);
    console.log(`${theme}: ${list.length} entradas (${sizes.join(' ')}; ${levels.join(', ')})`);
    for (const p of found) console.log(`  ! ${p}`);
  }
  const grids = new Set(Object.values(bank).flat().map((e) => e.grid));
  console.log(`total: ${grids.size} respostas diferentes, ${bad} problemas`);
  process.exitCode = bad ? 1 : 0;
}

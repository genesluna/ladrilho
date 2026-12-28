/** `pnpm --filter @ladrilho/nest-server words [tema…]` confere o banco e mostra quantas palavras há de cada tamanho. */
import { pathToFileURL } from 'node:url';
import { LEVELS, plain } from '@ladrilho/shared';
import { readWords, type Source } from './files.ts';

export const CLUE_MAX = 46;
export const GRID_MAX = 14;
/** Até este tamanho a resposta volta sempre, e por isso pode ter várias dicas no mesmo arquivo. */
export const MANY_CLUES = 5;
/** Menor resposta procurada dentro das palavras da dica. Com menos letras, quase todo achado é coincidência. */
export const INSIDE_MIN = 4;

/** O que há de errado, e em que entradas. */
export interface Finding {
  entries: Source[];
  what: string;
}

export const wordsOf = (clue: string) => clue.split(/[^\p{L}\d]+/u).map(plain);

/** Entrega a resposta: a própria palavra ou, nas maiores, o mesmo radical. */
const givesAway = (word: string, grid: string) =>
  word === grid || (grid.length >= 6 && word.startsWith(grid.slice(0, 5)));

/** O que se vê olhando só a entrada. */
function flaws({ grid, clue }: Source): string[] {
  const out: string[] = [];
  if (!/^[A-Z]+$/.test(grid) || grid.length < 2 || grid.length > GRID_MAX)
    out.push(`resposta deve ter de 2 a ${GRID_MAX} letras`);
  if (clue.length < 6 || clue.length > CLUE_MAX)
    out.push(`dica com ${clue.length} caracteres (de 6 a ${CLUE_MAX})`);
  if (/[.;]$/.test(clue)) out.push('dica não termina com ponto');
  // "O de Aquiles…": sem a lacuna, o artigo solto parece letra ou símbolo.
  if (/^(O|A|Os|As) (d[aeo]s?|em|n[ao]s?|com|sem) /.test(clue))
    out.push('marque com (?) o lugar da resposta');
  return [
    ...out,
    ...wordsOf(clue)
      .filter((w) => givesAway(w, grid))
      .map((w) => `"${w}" entrega a resposta`),
  ];
}

/** Problemas de uma lista, cada um com a entrada a corrigir. */
export function problems(list: Source[]): Finding[] {
  const out: Finding[] = [];
  const seen = new Map<string, string>();
  const clues = new Set<string>();
  for (const e of list) {
    const { grid, clue } = e;
    const pair = `${grid}|${plain(clue)}`;
    const found = flaws(e);
    if (clues.has(pair)) found.push('dica repetida');
    if (seen.has(grid) && grid.length > MANY_CLUES)
      found.push(`repetida (já existe "${seen.get(grid)}")`);
    clues.add(pair);
    seen.set(grid, clue);
    out.push(...found.map((what) => ({ entries: [e], what })));
  }
  return out;
}

/** A dica como se lê: sem caixa nem pontuação. Ficam os acentos, os números, os símbolos e a lacuna, que mudam o sentido. */
export const reading = (clue: string) =>
  clue
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('(?)', '_')
    .replace(/[\s"'“”‘’«».,;:!?()…–—-]+/g, ' ')
    .trim();

/** Grupos de entradas com a mesma chave em que `pick` dá mais de um valor. */
function split(
  bank: Source[],
  key: (e: Source) => string,
  pick: (e: Source) => unknown,
): Source[][] {
  const groups = new Map<string, Source[]>();
  for (const e of bank) groups.set(key(e), [...(groups.get(key(e)) ?? []), e]);
  return [...groups.values()].filter((g) => new Set(g.map(pick)).size > 1);
}

/** Mesma dica para respostas do mesmo tamanho: quem erra não tinha como saber. Só aparece olhando o banco inteiro. */
export function clashes(bank: Source[]): Finding[] {
  return split(
    bank,
    (e) => `${e.grid.length}|${reading(e.clue)}`,
    (e) => e.grid,
  ).map((entries) => ({ entries, what: 'mesma dica para respostas do mesmo tamanho' }));
}

/** O que pede a decisão de uma pessoa, e por isso não reprova. */
export function doubts(bank: Source[]): Finding[] {
  const uneven = split(
    bank,
    (e) => `${e.grid}|${reading(e.clue)}`,
    (e) => e.level,
  ).map((entries) => ({ entries, what: 'mesmo par com níveis diferentes' }));
  const inside = bank.flatMap((e) => {
    if (e.grid.length < INSIDE_MIN) return [];
    const word = wordsOf(e.clue).find((w) => w.includes(e.grid) && !givesAway(w, e.grid));
    return word ? [{ entries: [e], what: `a resposta aparece dentro de "${word}"` }] : [];
  });
  return [...uneven, ...inside];
}

const show = (mark: string, { entries, what }: Finding) => [
  `  ${mark} ${what}`,
  ...entries.map((e) => `      ${e.theme}.txt:${e.line}  ${e.answer} | ${e.clue} | ${e.level}`),
];

function summary(theme: string, list: Source[]): string {
  const sizes = [2, 3, 4, 5, 6, 7, 8].map(
    (n) =>
      `${n}${n === 8 ? '+' : ''}:${list.filter((e) => (n === 8 ? e.grid.length >= 8 : e.grid.length === n)).length}`,
  );
  const levels = LEVELS.map(
    (l) => `${l.name.toLowerCase()} ${list.filter((e) => e.level === l.id).length}`,
  );
  return `${theme}: ${list.length} entradas (${sizes.join(' ')}; ${levels.join(', ')})`;
}

/** O relatório e quantos erros há. Os temas pedidos filtram o que se mostra, mas a comparação é sempre com o banco inteiro. */
export function report(
  bank: Record<string, Source[]>,
  only: string[] = [],
): { lines: string[]; errors: number } {
  const all = Object.values(bank).flat();
  const asked = ({ entries }: Finding) =>
    !only.length || entries.some((e) => only.includes(e.theme));
  const lines: string[] = [];
  let errors = 0;
  for (const [theme, list] of Object.entries(bank)) {
    if (only.length && !only.includes(theme)) continue;
    const found = problems(list);
    errors += found.length;
    lines.push(summary(theme, list), ...found.flatMap((f) => show('!', f)));
  }
  const shared = clashes(all).filter(asked);
  const unsure = doubts(all).filter(asked);
  errors += shared.length;
  if (shared.length) lines.push('entre arquivos:', ...shared.flatMap((f) => show('!', f)));
  if (unsure.length)
    lines.push('avisos, para decidir caso a caso:', ...unsure.flatMap((f) => show('?', f)));
  lines.push(
    `total: ${new Set(all.map((e) => e.grid)).size} respostas diferentes, ${errors} problemas, ${unsure.length} avisos`,
  );
  return { lines, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { lines, errors } = report(readWords(), process.argv.slice(2));
  console.log(lines.join('\n'));
  process.exitCode = errors ? 1 : 0;
}

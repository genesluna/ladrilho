import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Entry as Candidate } from '@ladrilho/engine';
import { LEVEL_DEFAULT, plain, type Level } from '@ladrilho/shared';

export interface Entry extends Candidate {
  level: Level;
}

/** Entrada como está no arquivo, com a linha, para quem confere achá-la. */
export interface Source extends Entry {
  line: number;
}

const here = dirname(fileURLToPath(import.meta.url));
// `src/words/` em desenvolvimento, `dist/` depois de compilado.
const DIR =
  process.env.WORDS_DIR ??
  [resolve(here, '../../words'), resolve(here, '../words')].find((d) => existsSync(d))!;

/** Uma `Resposta|Dica|nível`, ou nulo se a linha não tem essa forma. Sem nível, é médio. */
export function parse(text: string): Omit<Entry, 'theme'> | null {
  const [answer, clue, level = String(LEVEL_DEFAULT), ...rest] = text
    .split('|')
    .map((part) => part.trim());
  if (!answer || !clue || !/^[123]$/.test(level) || rest.length) return null;
  return { answer, grid: plain(answer), clue, level: +level as Level };
}

/** As entradas de um arquivo, uma por linha; `#` inicia comentário. */
export function entries(theme: string, text: string): Source[] {
  return text
    .split(/\r?\n/)
    .map((row, k) => ({ row, line: k + 1 }))
    .filter(({ row }) => row.trim() && !row.startsWith('#'))
    .map(({ row, line }) => {
      const entry = parse(row);
      if (!entry) throw new Error(`${theme}.txt:${line}: linha fora do formato: "${row}"`);
      return { ...entry, theme, line };
    });
}

/** Lê `words/<tema>.txt` de todos os temas. */
export function readWords(): Record<string, Source[]> {
  const files = readdirSync(DIR)
    .filter((f) => f.endsWith('.txt'))
    .sort();
  return Object.fromEntries(
    files.map((file) => {
      const theme = basename(file, '.txt');
      return [theme, entries(theme, readFileSync(join(DIR, file), 'utf8'))];
    }),
  );
}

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
const DIR = process.env.WORDS_DIR ?? [resolve(here, '../../words'), resolve(here, '../words')].find((d) => existsSync(d))!;

/** Uma `Resposta|Dica|nível`, ou nulo se a linha não tem essa forma. Sem nível, é médio. */
export function parse(text: string): Omit<Entry, 'theme'> | null {
  const [answer, clue, level = String(LEVEL_DEFAULT), ...rest] = text.split('|').map((part) => part.trim());
  if (!answer || !clue || !/^[123]$/.test(level) || rest.length) return null;
  return { answer, grid: plain(answer), clue, level: +level as Level };
}

/** Lê `words/<tema>.txt`, uma entrada por linha; `#` inicia comentário. */
export function readWords(): Record<string, Source[]> {
  const out: Record<string, Source[]> = {};
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.txt')).sort()) {
    const theme = basename(file, '.txt');
    out[theme] = readFileSync(join(DIR, file), 'utf8')
      .split(/\r?\n/)
      .map((text, k) => ({ text, line: k + 1 }))
      .filter(({ text }) => text.trim() && !text.startsWith('#'))
      .map(({ text, line }) => {
        const entry = parse(text);
        if (!entry) throw new Error(`${file}:${line}: linha fora do formato: "${text}"`);
        return { ...entry, theme, line };
      });
  }
  return out;
}

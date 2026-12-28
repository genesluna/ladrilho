import { readdirSync, readFileSync } from 'node:fs';
import type { Deal, Entry } from './index.ts';

const dir = new URL('../../../apps/nest-server/words/', import.meta.url);

function read(file: string): Entry[] {
  const theme = file.replace('.txt', '');
  return readFileSync(new URL(file, dir), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.includes('|') && !l.startsWith('#'))
    .map((l) => {
      const [answer, clue] = l.split('|');
      const grid = answer
        .normalize('NFD')
        .replace(/[^A-Za-z]/g, '')
        .toUpperCase();
      return { answer, clue, theme, grid };
    });
}

/** O banco de verdade, para a medida, a demonstração e os testes. O jogo tem a sua própria leitura, que confere cada linha. */
export const bank: Entry[] = readdirSync(dir)
  .filter((f) => f.endsWith('.txt'))
  .flatMap(read);

/** As candidatas de um tema, ou de todos na mistura. As curtas só completam a grade. */
export function dealOf(theme: string): Deal {
  const main = (e: Entry) => (theme === 'mistura' ? e.theme !== 'curtas' : e.theme === theme);
  return { main: bank.filter(main), filler: bank.filter((e) => !main(e)) };
}

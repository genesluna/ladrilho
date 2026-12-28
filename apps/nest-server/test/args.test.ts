import { expect, it } from 'vitest';
import { asThemes } from '../src/words/args.ts';

it('aceita os temas do jogo e recusa o que mediria uma mesa que não existe', () => {
  expect(asThemes(['dev', 'qa'])).toEqual(['dev', 'qa']);
  expect(asThemes(['mistura'])).toEqual(['mistura']);
  expect(() => asThemes(['dev', 'devv'])).toThrow('"devv"');
  expect(() => asThemes(['curtas'])).toThrow('"curtas"');
  expect(() => asThemes([''])).toThrow('Tema desconhecido');
  expect(() => asThemes(['mistura', 'dev'])).toThrow('só "mistura"');
});

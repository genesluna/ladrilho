import { GLAZES } from '@ladrilho/shared';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('cada cor tem no CSS a mesma tinta das peças', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  GLAZES.forEach((g, i) => expect(css).toContain(`--glaze-${i}: ${g.hex};`));
});

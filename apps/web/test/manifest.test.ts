import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));

it('o manifesto está ligado à página e cada ícone tem o tamanho que anuncia', () => {
  expect(file('index.html').toString()).toContain('rel="manifest" href="/manifest.webmanifest"');
  const { icons } = JSON.parse(file('public/manifest.webmanifest').toString()) as {
    icons: { src: string; sizes: string }[];
  };
  for (const { src, sizes } of icons) {
    const png = file(`public${src}`);
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
  }
  // Sem estes dois o Chrome não oferece a instalação.
  expect(icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
});

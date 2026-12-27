// Uso: node icons.mjs — refaz, a partir de icon.svg, os ícones do jogo instalado.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const web = new URL('../apps/web/public/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', web), 'utf8');
/** O aparelho recorta estes ícones: o fundo vai até a beirada e o azulejo encolhe para dentro da área segura. */
const bleed = (scale) =>
  svg
    .replace(' rx="14"', '')
    .replace(
      /(<rect x="8".*)<\/svg>/,
      `<g transform="translate(32 32) scale(${scale}) translate(-32 -31)">$1</g></svg>`,
    );
const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size, art] of [
  ['icon-192', 192, svg],
  ['icon-512', 512, svg],
  ['maskable-192', 192, bleed(0.76)],
  ['maskable-512', 512, bleed(0.76)],
  ['apple-touch-icon', 180, bleed(0.94)],
]) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${art}`);
  await p.screenshot({
    path: decodeURIComponent(new URL(`icons/${name}.png`, web).pathname).replace(/^\/(\w:)/, '$1'),
    omitBackground: true,
  });
}
await browser.close();

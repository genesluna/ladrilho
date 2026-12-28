import { afterEach, expect, it, vi } from 'vitest';
import { person } from '../src/game/person.ts';

afterEach(() => vi.unstubAllGlobals());

function browser() {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => kept.set(k, v),
  });
  return kept;
}

it('o navegador guarda um código só, que o servidor aceita, e outro navegador ganha outro', () => {
  browser();
  const mine = person();
  expect(mine).toMatch(/^[0-9a-f]{32}$/);
  expect(person()).toBe(mine);
  browser();
  expect(person()).not.toBe(mine);
});

it('código estragado no navegador é trocado por um que o servidor aceita', () => {
  const kept = browser();
  kept.set('ladrilho.pessoa', 'undefined');
  const mine = person();
  expect(mine).toMatch(/^[0-9a-f]{32}$/);
  expect(person()).toBe(mine);
});

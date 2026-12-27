import { afterEach, expect, it, vi } from 'vitest';
import { kept, read } from '../src/game/kept.ts';
import { person } from '../src/game/person.ts';

const refuse = () => {
  throw new Error('recusado');
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  for (const key of ['ladrilho.pessoa', 'ladrilho.nome']) kept.remove(key);
  vi.unstubAllGlobals();
});

it('sem espaço para gravar, o jogo segue com o mesmo código e o mesmo nome enquanto a página viver', () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: refuse, removeItem: refuse });
  const mine = person();
  expect(mine).toMatch(/^[0-9a-f]{32}$/);
  expect(person()).toBe(mine);
  kept.set('ladrilho.nome', 'Ana');
  expect(kept.get('ladrilho.nome')).toBe('Ana');
  kept.remove('ladrilho.nome');
  expect(kept.get('ladrilho.nome')).toBeNull();
});

it('com os dados do site bloqueados, até abrir o armazenamento lança, e ninguém percebe', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: refuse });
  expect(kept.get('ladrilho.nome')).toBeNull();
  expect(person()).toBe(person());
  Reflect.deleteProperty(globalThis, 'localStorage');
});

it('valor que não é JSON conta como vazio', () => {
  vi.stubGlobal('localStorage', {
    getItem: () => '{quebrado',
    setItem: () => {},
    removeItem: () => {},
  });
  expect(read(kept, 'ladrilho.som')).toBeNull();
});

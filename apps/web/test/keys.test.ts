import { beforeEach, expect, it, vi } from 'vitest';
import { press } from '../src/game/keys.ts';
import * as play from '../src/game/play.ts';
import { toggleMute } from '../src/game/voice.ts';

vi.mock('../src/game/play.ts', () => ({
  arrow: vi.fn(),
  askCheck: vi.fn(),
  askHelp: vi.fn(),
  cycle: vi.fn(),
  erase: vi.fn(),
  reveal: vi.fn(),
  turn: vi.fn(),
  type: vi.fn(),
}));
vi.mock('../src/game/voice.ts', () => ({ toggleMute: vi.fn() }));

const body = { matches: () => false };
const openChat = vi.fn();
const focus = (el: object | null, dialog = false) =>
  vi.stubGlobal('document', {
    activeElement: el,
    body,
    querySelector: () => (dialog ? {} : null),
  });
const button = { tagName: 'BUTTON', matches: () => false };
const input = { tagName: 'INPUT', matches: () => true };

/** Aperta a tecla e diz se o jogo ficou com ela ou a deixou para o navegador. */
function hit(key: string, more: Partial<KeyboardEvent> = {}) {
  const preventDefault = vi.fn();
  press({ key, preventDefault, ...more } as unknown as KeyboardEvent, openChat);
  return preventDefault.mock.calls.length === 1;
}
const done = () =>
  Object.entries({ ...play, toggleMute, openChat }).flatMap(([name, f]) =>
    vi.mocked(f as (...args: unknown[]) => void).mock.calls.map((args) => [name, ...args]),
  );

beforeEach(() => {
  vi.clearAllMocks();
  focus(body);
});

it.each([
  ['ArrowLeft', 'arrow', -1, 0],
  ['ArrowRight', 'arrow', 1, 0],
  ['ArrowUp', 'arrow', 0, -1],
  ['ArrowDown', 'arrow', 0, 1],
  ['Backspace', 'erase'],
  ['Delete', 'erase'],
  ['1', 'toggleMute'],
  ['2', 'reveal'],
  ['3', 'askHelp'],
  ['4', 'askCheck'],
  ['b', 'type', 'B'],
  ['ç', 'type', 'C'],
])('a tecla %s vale com ou sem um botão focado', (key, ...what) => {
  for (const at of [body, null, { ...button, tagName: 'CANVAS' }, button]) {
    vi.clearAllMocks();
    focus(at);
    expect(hit(key)).toBe(true);
    expect(done()).toEqual([what]);
  }
});

it('Espaço, Tab e Enter são do botão focado; sem ele, são da grade', () => {
  expect([' ', 'Tab', 'Enter'].map((key) => hit(key))).toEqual([true, true, true]);
  expect(hit('Tab', { shiftKey: true })).toBe(true);
  expect(done()).toEqual([['cycle', 1], ['cycle', -1], ['turn'], ['openChat']]);
  vi.clearAllMocks();
  focus(button);
  expect([' ', 'Tab', 'Enter'].map((key) => hit(key))).toEqual([false, false, false]);
  expect(done()).toEqual([]);
});

it('segurar o 2 não conta como segundo toque', () => {
  expect(hit('2', { repeat: true })).toBe(true);
  expect(done()).toEqual([]);
});

it('não rouba tecla de quem escreve, de um diálogo aberto nem de atalho do navegador', () => {
  for (const more of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { isComposing: true },
  ])
    expect(hit('r', more)).toBe(false);
  focus(input);
  expect(hit('a')).toBe(false);
  focus(body, true);
  expect(hit('a')).toBe(false);
  focus(body);
  for (const key of ['5', '-', 'Shift', 'Escape', 'F5']) expect(hit(key)).toBe(false);
  expect(done()).toEqual([]);
});

import { plain } from '@ladrilho/shared';
import {
  arrow,
  askCheck,
  askHelp,
  cycle,
  erase,
  reveal,
  turn,
  type as typeLetter,
} from './play.ts';
import { toggleMute } from './voice.ts';

type Act = (e: KeyboardEvent) => void;

/** Valem mesmo com um botão focado. */
const ALWAYS: Partial<Record<string, Act>> = {
  ArrowLeft: () => arrow(-1, 0),
  ArrowRight: () => arrow(1, 0),
  ArrowUp: () => arrow(0, -1),
  ArrowDown: () => arrow(0, 1),
  Backspace: () => erase(),
  Delete: () => erase(),
  1: () => toggleMute(),
  // Segurar a tecla não conta como segundo toque.
  2: (e) => {
    if (!e.repeat) reveal();
  },
  3: () => askHelp(),
  4: () => askCheck(),
};

/** O botão focado continua respondendo a Espaço, Enter e Tab. */
const UNFOCUSED: Partial<Record<string, Act>> = {
  ' ': () => turn(),
  Tab: (e) => cycle(e.shiftKey ? -1 : 1),
};

/** A tecla é de quem escreve num campo, do diálogo aberto ou do próprio navegador. */
function taken(e: KeyboardEvent, at: Element | null): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return true;
  return !!at?.matches('input, textarea, select') || !!document.querySelector('dialog[open]');
}

function actOf(key: string, free: boolean, openChat: () => void): Act | undefined {
  if (ALWAYS[key]) return ALWAYS[key];
  if (free && key === 'Enter') return () => openChat();
  if (free && UNFOCUSED[key]) return UNFOCUSED[key];
  const letter = key.length === 1 ? plain(key) : '';
  return letter ? () => typeLetter(letter) : undefined;
}

/** Atalhos globais da partida. */
export function press(e: KeyboardEvent, openChat: () => void) {
  const at = document.activeElement;
  if (taken(e, at)) return;
  const free = !at || at === document.body || at.tagName === 'CANVAS';
  const act = actOf(e.key, free, openChat);
  if (!act) return;
  e.preventDefault();
  act(e);
}

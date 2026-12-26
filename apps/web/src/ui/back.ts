import { useEffect, useRef } from 'react';
import { useStore } from '../game/store.ts';

/**
 * O botão de voltar do celular sairia do jogo. Duas entradas a mais no histórico o recebem no lugar disso:
 * uma para fechar o que estiver aberto, outra para perguntar se a pessoa quer sair.
 */
const DEPTH = 2;
const handlers: (() => void)[] = [];
const depth = () => (history.state as { back?: number } | null)?.back ?? 0;
const seated = () => !!useStore.getState().code;

/** O navegador pula entradas criadas sem um toque da pessoa, por isso elas só nascem num toque. */
function arm() {
  if (!seated()) return;
  for (let k = depth() + 1; k <= DEPTH; k++) history.pushState({ back: k }, '');
}

function onPop() {
  if (!seated()) return history.replaceState(null, '', location.pathname);
  const dialog = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
  if (dialog) dialog.close();
  else handlers.at(-1)?.();
}

export function guardBack() {
  const taps = ['pointerup', 'click', 'keydown'] as const;
  for (const t of taps) window.addEventListener(t, arm);
  window.addEventListener('popstate', onPop);
  // Ao sair da mesa, o endereço dela e as entradas extras vão embora.
  const off = useStore.subscribe((s, old) => {
    if (s.code || !old.code) return;
    if (depth()) history.go(-depth());
    else history.replaceState(null, '', location.pathname);
  });
  return () => {
    for (const t of taps) window.removeEventListener(t, arm);
    window.removeEventListener('popstate', onPop);
    off();
  };
}

/** O que o botão de voltar faz enquanto `on`. O registrado por último responde primeiro. */
export function useBack(on: boolean, run: () => void) {
  const now = useRef(run);
  now.current = run;
  useEffect(() => {
    if (!on) return;
    const f = () => now.current();
    handlers.push(f);
    return () => void handlers.splice(handlers.indexOf(f), 1);
  }, [on]);
}

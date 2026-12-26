import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { leave } from '../game/net.ts';
import { sound } from '../game/sound.ts';
import { dismissNotice, joinVoice, leaveVoice, toggleMute, useVoice } from '../game/voice.ts';
import { Close, Exit, HangUp, Headset, Keys, Mic, MicOff, Muted, Volume } from './icons.tsx';

export function VoiceControl({ compact }: { compact?: boolean }) {
  const { state, joining, listenOnly } = useVoice();
  if (state === 'off')
    return (
      <button className={compact ? 'icon-btn' : 'btn quiet'} onClick={() => void joinVoice()} disabled={joining} aria-label={compact ? 'Entrar na voz' : undefined}>
        <Headset /> {!compact && (joining ? 'Conectando…' : 'Entrar na voz')}
      </button>
    );
  const on = state === 'on';
  return (
    <span className="joined">
      <button className={`icon-btn ${on ? 'live' : 'off'}`} onClick={toggleMute} disabled={listenOnly} aria-pressed={!on} aria-label={on ? 'Desligar microfone' : 'Ligar microfone'} title={listenOnly ? 'Sem microfone: só ouvindo' : on ? 'Desligar microfone (1)' : 'Ligar microfone (1)'}>
        {on ? <Mic /> : <MicOff />}
      </button>
      <button className="icon-btn" onClick={leaveVoice} aria-label="Sair da voz" title="Sair da voz">
        <HangUp />
      </button>
    </span>
  );
}

export function VoiceNotice() {
  const notice = useVoice((v) => v.notice);
  if (!notice) return null;
  return (
    <div className="banner" role="alert">
      {notice}
      <button className="icon-btn" onClick={dismissNotice} aria-label="Fechar aviso"><Close size={18} /></button>
    </div>
  );
}

export function SoundControl() {
  const prefs = useSyncExternalStore(sound.watch, () => sound.prefs);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);
  const silent = prefs.muted || prefs.volume === 0;
  return (
    <span className="popover-host" ref={box}>
      <button className="icon-btn" aria-expanded={open} aria-label="Sons do jogo" title="Sons do jogo" onClick={() => setOpen(!open)}>
        {silent ? <Muted /> : <Volume />}
      </button>
      {open && (
        <div className="popover">
          <label>
            Volume dos sons
            <input
              type="range" min="0" max="1" step="0.05" value={prefs.muted ? 0 : prefs.volume}
              onChange={(e) => sound.set({ volume: +e.target.value, muted: false })}
              onPointerUp={() => sound.sample()} onKeyUp={() => sound.sample()}
            />
          </label>
          <button className="btn quiet" onClick={() => sound.set({ muted: !prefs.muted })}>{prefs.muted ? 'Ligar sons' : 'Silenciar'}</button>
        </div>
      )}
    </span>
  );
}

export function LeaveButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="icon-btn" onClick={() => dialog.current?.showModal()} aria-label="Sair da mesa" title="Sair da mesa"><Exit /></button>
      <dialog ref={dialog} className="dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <h2>Sair da mesa?</h2>
        <p>Seus pontos nesta partida se perdem. Quem ficou continua jogando.</p>
        <div className="row end">
          <button className="btn quiet" onClick={() => dialog.current?.close()}>Continuar jogando</button>
          <button className="btn primary" onClick={() => { leaveVoice(); leave(); }}>Sair da mesa</button>
        </div>
      </dialog>
    </>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Letras', 'preenchem a casa'],
  ['Setas', 'mudam de casa ou de direção'],
  ['Espaço', 'troca horizontal e vertical'],
  ['Tab', 'próxima palavra em aberto'],
  ['Enter', 'abre o chat; Esc volta à grade'],
  ['1', 'liga e desliga o microfone'],
  ['2', 'revela uma letra'],
  ['3', 'pede ajuda com a palavra'],
  ['4', 'propõe conferir os palpites'],
];

export function ShortcutsButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button className="icon-btn only-fine" onClick={() => dialog.current?.showModal()} aria-label="Atalhos do teclado" title="Atalhos do teclado"><Keys /></button>
      <dialog ref={dialog} className="dialog" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <h2>Atalhos do teclado</h2>
        <dl className="shortcuts">
          {SHORTCUTS.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
        </dl>
        <div className="row end"><button className="btn primary" onClick={() => dialog.current?.close()}>Entendi</button></div>
      </dialog>
    </>
  );
}

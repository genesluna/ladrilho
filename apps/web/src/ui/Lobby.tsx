import { MAX_PLAYERS, SIZES, THEMES, type Size } from '@ladrilho/shared';
import { useState } from 'react';
import { send } from '../game/net.ts';
import { sound } from '../game/sound.ts';
import { player, useStore } from '../game/store.ts';
import { touch } from '../scene/view.ts';
import { Chat } from './Chat.tsx';
import { LeaveButton, SoundControl, VoiceControl } from './Controls.tsx';
import { Check, Copy } from './icons.tsx';
import { PlayerList } from './Players.tsx';

export function Invite() {
  const code = useStore((s) => s.code);
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = `${location.origin}${location.pathname}?mesa=${code}`;
    try {
      if (touch.matches && navigator.share) await navigator.share({ title: 'Ladrilho', text: `Vem para a mesa ${code}`, url });
      else await navigator.clipboard.writeText(url);
      setDone(true);
      setTimeout(() => setDone(false), 2200);
    } catch {
      // A pessoa fechou o compartilhamento, ou o navegador bloqueou a cópia: o código segue visível.
    }
  };
  return (
    <button className="btn quiet" onClick={() => void share()}>
      {done ? <Check /> : <Copy />} {done ? 'Convite copiado' : 'Copiar convite'}
    </button>
  );
}

export function Setup() {
  const theme = useStore((s) => s.theme);
  const size = useStore((s) => s.size);
  const isHost = useStore((s) => s.host === s.me);
  const dealing = useStore((s) => s.dealing);
  const error = useStore((s) => s.error);
  const again = useStore((s) => s.phase === 'finished');
  const host = useStore((s) => player(s.host)?.name);
  const pick = (next: { theme?: typeof theme; size?: Size }) => {
    sound.press();
    send({ t: 'options', theme, size, ...next });
  };
  if (!isHost) {
    const t = THEMES.find((x) => x.id === theme)!;
    return (
      <div className="setup">
        <p className="chosen"><b>{t.name}</b> {t.blurb}. Grade {SIZES[size].label.toLowerCase()}, {SIZES[size].blurb}.</p>
        <p className="waiting" role="status">{dealing ? 'Montando a grade…' : `Esperando ${host ?? 'alguém'} começar`}</p>
      </div>
    );
  }
  return (
    <div className="setup">
      <fieldset className="themes">
        <legend>Tema</legend>
        {THEMES.map((t) => (
          <label key={t.id}>
            <input type="radio" name="theme" checked={theme === t.id} onChange={() => pick({ theme: t.id })} />
            <span><b>{t.name}</b><small>{t.blurb}</small></span>
          </label>
        ))}
      </fieldset>
      <fieldset className="sizes">
        <legend>Tamanho</legend>
        {(Object.keys(SIZES) as Size[]).map((k) => (
          <label key={k}>
            <input type="radio" name="size" checked={size === k} onChange={() => pick({ size: k })} />
            <span><b>{SIZES[k].label}</b><small>{SIZES[k].blurb}</small></span>
          </label>
        ))}
      </fieldset>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn primary big" disabled={dealing} onClick={() => send({ t: 'start' })}>
        {dealing ? 'Montando a grade…' : again ? 'Jogar de novo' : 'Começar'}
      </button>
    </div>
  );
}

export function Lobby() {
  const count = useStore((s) => s.players.length);
  const code = useStore((s) => s.code);
  return (
    <section className="panel side-panel lobby">
      <header className="panel-head">
        <h1>Mesa {code}</h1>
        <SoundControl />
        <LeaveButton />
      </header>
      <div className="scroll">
        <div className="row">
          <Invite />
          <VoiceControl />
        </div>
        <h2>À mesa <small>{count} de {MAX_PLAYERS}</small></h2>
        <PlayerList />
        <Setup />
        <details className="talk">
          <summary>Conversa</summary>
          <Chat />
        </details>
      </div>
    </section>
  );
}

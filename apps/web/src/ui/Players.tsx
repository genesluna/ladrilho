import { ANIMALS, type Player } from '@ladrilho/shared';
import type { ReactNode } from 'react';
import { useStore } from '../game/store.ts';
import { useVoice } from '../game/voice.ts';
import { Crown, Headset, MicOff } from './icons.tsx';

/** Ouro velho: a palavra que a mesa abriu não é de ninguém. */
export const goldVar = { '--glaze': 'var(--gold)' } as React.CSSProperties;
export const glazeVar = (color: number) =>
  ({ '--glaze': `var(--glaze-${color})` }) as React.CSSProperties;

export const portrait = (avatar: number) => `/avatars/${avatar}.webp`;

export function Avatar({
  p,
  small,
}: {
  p: Pick<Player, 'id' | 'color' | 'avatar' | 'online'>;
  small?: boolean;
}) {
  const speaking = useVoice((v) => !!v.speaking[p.id]);
  return (
    <span
      className={`avatar${small ? ' small' : ''}${speaking ? ' speaking' : ''}${p.online ? '' : ' away'}`}
      style={glazeVar(p.color)}
      title={ANIMALS[p.avatar]}
      aria-hidden="true"
    >
      <img src={portrait(p.avatar)} alt="" draggable={false} />
    </span>
  );
}

export function VoiceMark({ p }: { p: Player }) {
  const trouble = useVoice((v) => !!v.troubled[p.id]);
  if (p.voice === 'off') return null;
  if (trouble)
    return (
      <span className="mark warn" title="A conexão de voz com esta pessoa falhou">
        sem áudio
      </span>
    );
  return (
    <span className="mark" title={p.voice === 'on' ? 'Na voz' : 'Na voz, com microfone desligado'}>
      {p.voice === 'on' ? <Headset size={16} /> : <MicOff size={16} />}
      <span className="sr">{p.voice === 'on' ? 'na voz' : 'microfone desligado'}</span>
    </span>
  );
}

export function PlayerList({ scores, children }: { scores?: boolean; children?: ReactNode }) {
  const players = useStore((s) => s.players);
  const host = useStore((s) => s.host);
  const me = useStore((s) => s.me);
  // Na varredura os pontos mudam várias vezes por segundo: o número só pula no fim, já com o total.
  const rolling = useStore((s) => !!s.reveal?.quick);
  const list = scores ? [...players].sort((a, b) => b.score - a.score) : players;
  return (
    <ul className={`players${scores && list.length > 6 ? ' dense' : ''}`}>
      {list.map((p) => (
        <li key={p.id} className={p.online ? '' : 'away'} title={scores ? p.name : undefined}>
          <Avatar p={p} small={scores && list.length > 6} />
          <span className="who">
            <b>{p.name}</b>
            {p.id === me && <small>você</small>}
            {p.id === host && (
              <span className="mark" title="Quem conduz a mesa">
                <Crown size={15} />
                <span className="sr">conduz a mesa</span>
              </span>
            )}
            {!p.online && <small>reconectando</small>}
          </span>
          {p.id === me && children}
          <VoiceMark p={p} />
          {scores && (
            <output key={p.score} className={`score${rolling ? ' rolling' : ''}`}>
              {p.score}
            </output>
          )}
        </li>
      ))}
    </ul>
  );
}

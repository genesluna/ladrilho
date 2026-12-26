import type { Player } from '@ladrilho/shared';
import { useStore } from '../game/store.ts';
import { useVoice } from '../game/voice.ts';
import { Crown, Headset, MicOff } from './icons.tsx';

export const glazeVar = (color: number) => ({ '--glaze': `var(--glaze-${color})` }) as React.CSSProperties;

export function Avatar({ p, small }: { p: Pick<Player, 'id' | 'name' | 'color' | 'online'>; small?: boolean }) {
  const speaking = useVoice((v) => !!v.speaking[p.id]);
  return (
    <span className={`avatar${small ? ' small' : ''}${speaking ? ' speaking' : ''}${p.online ? '' : ' away'}`} style={glazeVar(p.color)} aria-hidden="true">
      {[...p.name][0]?.toLocaleUpperCase('pt-BR')}
    </span>
  );
}

export function VoiceMark({ p }: { p: Player }) {
  const trouble = useVoice((v) => !!v.troubled[p.id]);
  if (p.voice === 'off') return null;
  if (trouble) return <span className="mark warn" title="A conexão de voz com esta pessoa falhou">sem áudio</span>;
  return (
    <span className="mark" title={p.voice === 'on' ? 'Na voz' : 'Na voz, com microfone desligado'}>
      {p.voice === 'on' ? <Headset size={16} /> : <MicOff size={16} />}
      <span className="sr">{p.voice === 'on' ? 'na voz' : 'microfone desligado'}</span>
    </span>
  );
}

export function PlayerList({ scores }: { scores?: boolean }) {
  const players = useStore((s) => s.players);
  const host = useStore((s) => s.host);
  const me = useStore((s) => s.me);
  const list = scores ? [...players].sort((a, b) => b.score - a.score) : players;
  return (
    <ul className="players">
      {list.map((p) => (
        <li key={p.id} className={p.online ? '' : 'away'}>
          <Avatar p={p} />
          <span className="who">
            <b>{p.name}</b>
            {p.id === me && <small>você</small>}
            {p.id === host && <span className="mark" title="Quem conduz a mesa"><Crown size={15} /><span className="sr">conduz a mesa</span></span>}
            {!p.online && <small>reconectando</small>}
          </span>
          <VoiceMark p={p} />
          {scores && <output key={p.score} className="score">{p.score}</output>}
        </li>
      ))}
    </ul>
  );
}

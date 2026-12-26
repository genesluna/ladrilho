import { useStore } from '../game/store.ts';
import { LeaveButton, SoundControl, VoiceControl } from './Controls.tsx';
import { Setup } from './Lobby.tsx';
import { clock } from './Play.tsx';
import { Avatar } from './Players.tsx';

const s = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Finish() {
  const game = useStore((x) => x.game!);
  const players = useStore((x) => x.players);
  const rank = [...players].sort((a, b) => b.score - a.score || b.words - a.words);
  const top = Math.max(1, rank[0]?.score ?? 1);
  return (
    <section className="panel side-panel finish">
      <header className="panel-head">
        <h1>Mosaico completo</h1>
        <SoundControl />
        <LeaveButton />
      </header>
      <div className="scroll">
        <p className="lead">{s(game.puzzle.words.length, 'palavra', 'palavras')} em {clock(game.took ?? 0)}.</p>
        <ol className="rank">
          {rank.map((p, i) => (
            <li key={p.id} style={{ '--glaze': `var(--glaze-${p.color})`, '--w': p.score / top, '--i': i } as React.CSSProperties}>
              <Avatar p={p} />
              <div>
                <b>{p.name}</b>
                <small>{s(p.words, 'palavra', 'palavras')}, {s(p.assists, 'assistência', 'assistências')}, {s(p.misses, 'palpite furado', 'palpites furados')}</small>
                <i className="bar" />
              </div>
              <output className="score">{p.score}</output>
            </li>
          ))}
        </ol>
        <div className="row"><VoiceControl /></div>
        <Setup />
      </div>
    </section>
  );
}

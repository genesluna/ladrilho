import { lazy, Suspense, useEffect, useState } from 'react';
import { useStore } from './game/store.ts';
import { sceneTurn } from './scene/ready.ts';
import { guardBack } from './ui/back.ts';
import { LeaveDialog, VoiceNotice } from './ui/Controls.tsx';
import { Finish } from './ui/Finish.tsx';
import { Home, profile } from './ui/Home.tsx';
import { Lobby } from './ui/Lobby.tsx';
import type { Look } from './ui/Look.tsx';
import { Play } from './ui/Play.tsx';
import { Stage } from './ui/Stage.tsx';

const Scene = lazy(() => sceneTurn().then(() => import('./scene/Scene.tsx')));
const wideQuery = matchMedia('(min-width: 1080px) and (min-height: 560px)');

interface SideProps {
  seated: boolean;
  finished: boolean;
  look: Look;
  setLook: (look: Look) => void;
}

/** Fora da partida, o painel ao lado do tabuleiro. */
function Side({ seated, finished, look, setLook }: SideProps) {
  if (!seated) return <Home look={look} setLook={setLook} />;
  return finished ? <Finish /> : <Lobby />;
}

export function App() {
  const [look, setLook] = useState<Look>({ color: profile.color, avatar: profile.avatar });
  const [wide, setWide] = useState(wideQuery.matches);
  const seated = useStore((s) => !!s.code);
  const phase = useStore((s) => s.phase);
  const lost = useStore((s) => s.conn === 'lost');
  const hasGame = useStore((s) => !!s.game);

  useEffect(guardBack, []);
  useEffect(() => {
    const on = () => setWide(wideQuery.matches);
    wideQuery.addEventListener('change', on);
    // Clique com mouse não deve prender o foco no botão: as letras voltam para a grade.
    const release = (e: PointerEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el?.tagName === 'BUTTON' && el.contains(e.target as Node)) setTimeout(() => el.blur());
    };
    window.addEventListener('click', release as EventListener);
    return () => (
      wideQuery.removeEventListener('change', on),
      window.removeEventListener('click', release as EventListener)
    );
  }, []);

  return (
    <>
      <Suspense fallback={null}>
        <Scene glaze={look.color} avatar={look.avatar} />
      </Suspense>
      <div id="labels" aria-hidden="true" />
      <div className="ui">
        {seated && phase === 'playing' && hasGame ? (
          <Play wide={wide} />
        ) : (
          <main className="split">
            <Stage />
            <Side
              seated={seated}
              finished={phase === 'finished' && hasGame}
              look={look}
              setLook={setLook}
            />
          </main>
        )}
        {seated && <LeaveDialog />}
        <div className="banners">
          {lost && (
            <div className="banner" role="alert">
              Conexão perdida. Voltando para a mesa…
            </div>
          )}
          <VoiceNotice />
        </div>
      </div>
    </>
  );
}

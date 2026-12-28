import { THEMES, type RankRow } from '@ladrilho/shared';
import { useEffect, useRef, useState } from 'react';
import { sound } from '../game/sound.ts';
import { Close, Trophy } from './icons.tsx';
import { Avatar, glazeVar } from './Players.tsx';

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`;
const TOPICS = THEMES.filter((t) => t.id !== 'mistura');

export function RankingButton({ label }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {label ? (
        <button type="button" className="btn quiet" onClick={() => setOpen(true)}>
          <Trophy /> {label}
        </button>
      ) : (
        <button
          type="button"
          className="icon-btn"
          onClick={() => setOpen(true)}
          aria-label="Ranking histórico"
          title="Ranking histórico"
        >
          <Trophy />
        </button>
      )}
      {open && <Ranking close={() => setOpen(false)} />}
    </>
  );
}

/** `rows` é nulo enquanto a primeira resposta não chega. */
function HallOfFame({ rows, topic }: { rows: RankRow[] | null; topic: string }) {
  if (rows?.length === 0)
    return (
      <p className="empty">
        {topic
          ? 'Ninguém pontuou neste tema ainda.'
          : 'Terminem a primeira partida e o placar começa aqui.'}
      </p>
    );
  return (
    <ol className="halloffame" key={topic} aria-busy={!rows}>
      {rows?.map((r, i) => (
        <li key={r.name} style={{ ...glazeVar(r.color), '--i': i } as React.CSSProperties}>
          <span className="place">{i + 1}</span>
          <Avatar p={{ id: '', avatar: r.avatar, color: r.color, online: true }} small />
          <div>
            <b>{r.name}</b>
            <small>
              {[
                count(r.matches, 'partida', 'partidas'),
                !topic && r.wins > 0 && count(r.wins, 'vitória', 'vitórias'),
                count(r.words, 'palavra', 'palavras'),
                r.misses > 0 && count(r.misses, 'furo', 'furos'),
              ]
                .filter(Boolean)
                .join(', ')}
            </small>
          </div>
          <output className="score">{r.points.toLocaleString('pt-BR')}</output>
        </li>
      ))}
    </ol>
  );
}

/** Tudo o que já se jogou aqui, no geral ou contando só as palavras de um tema. */
function Ranking({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [topic, setTopic] = useState('');
  const [rows, setRows] = useState<RankRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => ref.current?.showModal(), []);
  useEffect(() => {
    const stop = new AbortController();
    setFailed(false);
    const query = topic && `?tema=${topic}`;
    fetch(`/api/ranking${query}`, { signal: stop.signal })
      .then((r) =>
        r.ok ? (r.json() as Promise<RankRow[]>) : Promise.reject(new Error(String(r.status))),
      )
      .then(setRows)
      .catch(() => !stop.signal.aborted && setFailed(true));
    return () => stop.abort();
  }, [topic, attempt]);

  const pick = (id: string) => {
    sound.press();
    setTopic(id);
  };
  const chip = (id: string, name: string) => (
    <button
      key={id}
      type="button"
      className="chip"
      aria-pressed={topic === id}
      onClick={() => pick(id)}
    >
      {name}
    </button>
  );
  return (
    <dialog
      ref={ref}
      className="dialog ranking"
      onClose={close}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="ranking-title"
    >
      <header className="panel-head">
        <h2 id="ranking-title">Ranking histórico</h2>
        <button
          type="button"
          className="icon-btn"
          onClick={() => ref.current?.close()}
          aria-label="Fechar"
        >
          <Close />
        </button>
      </header>
      <div className="topics" role="group" aria-label="Tema das palavras">
        {chip('', 'Geral')}
        {TOPICS.map((t) => chip(t.id, t.name))}
      </div>
      {failed ? (
        <div className="empty" role="alert">
          <p>Não deu para carregar o ranking.</p>
          <button type="button" className="btn quiet" onClick={() => retry((n) => n + 1)}>
            Tentar de novo
          </button>
        </div>
      ) : (
        <HallOfFame rows={rows} topic={topic} />
      )}
    </dialog>
  );
}

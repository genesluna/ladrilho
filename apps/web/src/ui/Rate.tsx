import type { Rating, WordView } from '@ladrilho/shared';
import { useState } from 'react';
import { rate } from '../game/play.ts';
import { set, troubled, useStore, type Trouble } from '../game/store.ts';
import { Close, ThumbDown, ThumbUp } from './icons.tsx';

const REASONS: { id: Exclude<Rating, 'boa' | 'ruim'>; name: string }[] = [
  { id: 'confusa', name: 'Confusa' },
  { id: 'errada', name: 'Errada' },
  { id: 'tema', name: 'Fora do tema' },
];

/** O voto na dica. Só aparece depois que a resposta está na mesa: antes, diria algo sobre ela. */
function Rate({ word, done }: { word: number; done?: () => void }) {
  const given = useStore((s) => s.ratings[word]);
  const [asking, setAsking] = useState(false);
  const pick = (r: Rating, ask = false) => {
    rate(word, r);
    setAsking(ask);
    if (!ask) done?.();
  };
  return (
    <>
      <button
        type="button"
        className="btn quiet thumb"
        aria-pressed={given === 'boa'}
        onClick={() => pick('boa')}
        aria-label="Boa dica"
        title="Boa dica"
      >
        <ThumbUp />
      </button>
      <button
        type="button"
        className="btn quiet thumb"
        aria-pressed={!!given && given !== 'boa'}
        onClick={() => pick('ruim', !asking)}
        aria-label="Dica ruim"
        title="Dica ruim"
      >
        <ThumbDown />
      </button>
      {asking && (
        <div className="why" role="group" aria-label="O que houve com a dica?">
          <small>O que houve com a dica?</small>
          {REASONS.map((r) => (
            <button key={r.id} type="button" className="btn quiet" onClick={() => pick(r.id)}>
              {r.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Logo depois de a mesa ver a resposta: é quando dá para julgar se o problema era a dica. */
export function AskCard() {
  const word = useStore((s) =>
    s.asking === null || s.reveal || s.vote ? null : (s.game?.puzzle.words[s.asking] ?? null),
  );
  if (!word) return null;
  const close = () => set({ asking: null });
  return (
    <div key={word.id} className="panel vote ask" role="group" aria-label="A dica era boa?">
      <p>
        “{word.clue}” era <b className="was">{word.answer}</b>.<br />
        <b>A dica era boa?</b>
      </p>
      <Rate word={word.id} done={close} />
      <button type="button" className="icon-btn" onClick={close} aria-label="Fechar sem votar">
        <Close />
      </button>
    </div>
  );
}

const n = (x: number, one: string, many: string) => x > 0 && `${x} ${x === 1 ? one : many}`;
/** Por que a palavra está na lista. */
const why = (w: WordView, t?: Trouble) =>
  [
    w.opened && 'aberta pela mesa',
    t && n(t.misses, 'erro', 'erros'),
    t && n(t.hints, 'letra revelada', 'letras reveladas'),
    t && n(t.helps, 'pedido de ajuda', 'pedidos de ajuda'),
  ]
    .filter(Boolean)
    .join(', ');

function Row({ w }: { w: WordView }) {
  const trouble = useStore((s) => s.trouble[w.id]);
  const rated = useStore((s) => !!s.ratings[w.id]);
  const lost = useStore((s) => s.conn === 'lost');
  const thanks = lost ? 'vai quando a conexão voltar' : 'anotado, obrigado';
  return (
    <li>
      <div>
        <b>{w.answer}</b>
        <span>{w.clue}</span>
        <small aria-live="polite">{rated ? thanks : why(w, trouble)}</small>
      </div>
      <Rate word={w.id} />
    </li>
  );
}

/** No fim da rodada: primeiro o que travou a mesa, e o resto para quem quiser. */
export function RateRound() {
  const { words } = useStore((s) => s.game!.puzzle);
  const [hard] = useState(() => troubled(useStore.getState()));
  const [all, setAll] = useState(false);
  return (
    <section className="hardest">
      <h2>{hard.length ? 'Estas deram trabalho. A dica era boa?' : 'O que achou das dicas?'}</h2>
      <small>Não vale pontos, e ninguém na mesa vê. Serve para melhorar as dicas.</small>
      <ul>
        {hard.map((id) => (
          <Row key={id} w={words[id]} />
        ))}
        {all && words.filter((w) => !hard.includes(w.id)).map((w) => <Row key={w.id} w={w} />)}
      </ul>
      <button type="button" className="btn quiet" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'Mostrar menos' : 'Votar em outra dica'}
      </button>
    </section>
  );
}

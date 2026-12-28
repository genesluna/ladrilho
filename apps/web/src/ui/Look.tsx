import { ANIMALS, GLAZES } from '@ladrilho/shared';
import { useEffect, useRef, useState } from 'react';
import { kept } from '../game/kept.ts';
import { send } from '../game/net.ts';
import { sound } from '../game/sound.ts';
import { player, useStore } from '../game/store.ts';
import { Close, Dice } from './icons.tsx';
import { glazeVar, portrait } from './Players.tsx';

export interface Look {
  color: number;
  avatar: number;
}

export function saveLook({ color, avatar }: Look) {
  kept.set('ladrilho.cor', String(color));
  kept.set('ladrilho.bicho', String(avatar));
}

export function GlazePicker({
  value,
  pick,
  taken,
}: {
  value: number;
  pick: (color: number) => void;
  taken?: ReadonlySet<number>;
}) {
  return (
    <div className="glazes">
      {GLAZES.map((g, i) => (
        <label
          key={g.name}
          style={glazeVar(i)}
          title={taken?.has(i) ? `${g.name}, em uso` : g.name}
        >
          <input
            type="radio"
            name="glaze"
            checked={value === i}
            disabled={taken?.has(i)}
            onChange={() => {
              pick(i);
              sound.color(i);
            }}
          />
          <span>
            <span className="sr">{g.name}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/** Cem bichos para escolher. Na mesa, os que já têm dono ficam apagados. */
function LookDialog({
  look,
  pick,
  taken,
  colors,
  close,
}: {
  look: Look;
  pick: (l: Look) => void;
  taken?: ReadonlySet<number>;
  colors?: ReadonlySet<number>;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    ref.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'center' });
  }, []);
  const choose = (avatar: number) => {
    sound.press();
    pick({ ...look, avatar });
  };
  const surprise = () => {
    const free = ANIMALS.map((_, i) => i).filter((i) => i !== look.avatar && !taken?.has(i));
    const next = free[Math.floor(Math.random() * free.length)];
    choose(next);
    ref.current
      ?.querySelectorAll('.zoo button')
      [next]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  return (
    <dialog
      ref={ref}
      className="dialog looks"
      style={glazeVar(look.color)}
      onClose={close}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="looks-title"
    >
      <header className="panel-head">
        <h2 id="looks-title">Quem você vai ser?</h2>
        <button type="button" className="btn quiet" onClick={surprise}>
          <Dice /> Sortear
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => ref.current?.close()}
          aria-label="Fechar"
        >
          <Close />
        </button>
      </header>
      {colors && (
        <GlazePicker value={look.color} taken={colors} pick={(color) => pick({ ...look, color })} />
      )}
      <div className="zoo" role="group" aria-label="Bichos">
        {ANIMALS.map((name, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={look.avatar === i}
            disabled={taken?.has(i)}
            onClick={() => choose(i)}
            onDoubleClick={() => ref.current?.close()}
          >
            <img src={portrait(i)} alt="" loading="lazy" draggable={false} />
            {name}
          </button>
        ))}
      </div>
      <button type="button" className="btn primary big" onClick={() => ref.current?.close()}>
        Ficar com {ANIMALS[look.avatar]}
      </button>
    </dialog>
  );
}

export function LookButton({ look, pick }: { look: Look; pick: (l: Look) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="look-btn"
        style={glazeVar(look.color)}
        onClick={() => setOpen(true)}
        aria-label={`Seu bicho: ${ANIMALS[look.avatar]}. Trocar`}
      >
        <img key={look.avatar} src={portrait(look.avatar)} alt="" draggable={false} />
        <em>Trocar</em>
      </button>
      {open && <LookDialog look={look} pick={pick} close={() => setOpen(false)} />}
    </>
  );
}

/** Na sala de espera a troca vale para a mesa toda, sem repetir bicho nem cor. */
export function LobbyLook() {
  const [open, setOpen] = useState(false);
  const me = useStore((s) => player(s.me));
  const players = useStore((s) => s.players);
  if (!me) return null;
  const others = players.filter((p) => p.id !== me.id);
  const pick = (look: Look) => {
    saveLook(look);
    send({ t: 'look', ...look });
  };
  return (
    <>
      <button type="button" className="chip" onClick={() => setOpen(true)}>
        Trocar bicho
      </button>
      {open && (
        <LookDialog
          look={{ color: me.color, avatar: me.avatar }}
          pick={pick}
          taken={new Set(others.map((p) => p.avatar))}
          colors={new Set(others.map((p) => p.color))}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

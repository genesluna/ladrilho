import { GLAZES, NAME_MAX } from '@ladrilho/shared';
import { useState } from 'react';
import { join, resume } from '../game/net.ts';
import { sound } from '../game/sound.ts';
import { useStore } from '../game/store.ts';
import { SoundControl } from './Controls.tsx';
import { glazeVar } from './Players.tsx';

const invited = new URLSearchParams(location.search).get('mesa')?.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || null;

export const profile = {
  name: localStorage.getItem('ladrilho.nome') ?? '',
  color: Number(localStorage.getItem('ladrilho.cor') ?? Math.floor(Math.random() * GLAZES.length)),
};
if (!GLAZES[profile.color]) profile.color = 0;
// Recarregar a página devolve a pessoa ao lugar dela.
if (invited && profile.name) resume(profile.name, profile.color, invited);

export function Home({ glaze, setGlaze }: { glaze: number; setGlaze: (g: number) => void }) {
  const conn = useStore((s) => s.conn);
  const error = useStore((s) => s.error);
  const [name, setName] = useState(profile.name);
  const [code, setCode] = useState(invited ?? '');
  const [missing, setMissing] = useState<'name' | 'code' | null>(null);
  const busy = conn === 'connecting';

  const go = (target?: string) => {
    if (!name.trim()) {
      setMissing('name');
      return document.getElementById('name')?.focus();
    }
    if (target !== undefined && target.length !== 4) {
      setMissing('code');
      return document.getElementById('code')?.focus();
    }
    setMissing(null);
    localStorage.setItem('ladrilho.nome', name.trim());
    localStorage.setItem('ladrilho.cor', String(glaze));
    join(name.trim(), glaze, target);
  };

  return (
    <section className="panel side-panel home">
      <header className="panel-head">
        <h1>{invited ? `Guardaram um lugar para você na mesa ${invited}` : 'Palavras cruzadas a muitas mãos'}</h1>
        <SoundControl />
      </header>
      <form onSubmit={(e) => { e.preventDefault(); go(code ? code : undefined); }}>
        <label className="field">
          Seu nome
          <input id="name" value={name} maxLength={NAME_MAX} autoComplete="nickname" onChange={(e) => { setName(e.target.value); setMissing(null); }} aria-invalid={missing === 'name'} aria-describedby="name-err" />
          {missing === 'name' && <small id="name-err" className="err">Diga como quer ser chamado.</small>}
        </label>
        <fieldset className="field">
          <legend>Seu esmalte</legend>
          <div className="glazes">
            {GLAZES.map((g, i) => (
              <label key={g.name} style={glazeVar(i)} title={g.name}>
                <input type="radio" name="glaze" checked={glaze === i} onChange={() => { setGlaze(i); sound.press(); }} />
                <span><span className="sr">{g.name}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {invited ? (
          <>
            <button className="btn primary big" disabled={busy}>{busy ? 'Entrando…' : `Entrar na mesa ${invited}`}</button>
            <button type="button" className="btn quiet" disabled={busy} onClick={() => go()}>Abrir outra mesa</button>
          </>
        ) : (
          <>
            <button type="button" className="btn primary big" disabled={busy} onClick={() => go()}>{busy ? 'Entrando…' : 'Abrir uma mesa'}</button>
            <div className="join">
              <label className="field">
                Tem um código?
                <input id="code" className="code-input" value={code} placeholder="ABCD" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)); setMissing(null); }} aria-invalid={missing === 'code'} aria-describedby="code-err" />
              </label>
              <button type="button" className="btn quiet" disabled={busy} onClick={() => go(code)}>Entrar</button>
            </div>
            {missing === 'code' && <small id="code-err" className="err">O código tem quatro letras.</small>}
          </>
        )}
        {error && <p className="err" role="alert">{error}</p>}
      </form>
    </section>
  );
}

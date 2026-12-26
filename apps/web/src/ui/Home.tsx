import { ANIMALS, GLAZES, MAX_PLAYERS, NAME_MAX, type Invitation } from '@ladrilho/shared';
import { useEffect, useState } from 'react';
import { join, resume } from '../game/net.ts';
import { seatLeft, type Seat } from '../game/seat.ts';
import { get, useStore } from '../game/store.ts';
import { touch } from '../scene/view.ts';
import { AudioControl } from './Controls.tsx';
import { GlazePicker, LookButton, saveLook, type Look } from './Look.tsx';
import { glazeVar, portrait } from './Players.tsx';
import { RankingButton } from './Ranking.tsx';

const link = new URLSearchParams(location.search).get('mesa')?.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || null;

export const profile = {
  name: localStorage.getItem('ladrilho.nome') ?? '',
  color: Number(localStorage.getItem('ladrilho.cor') ?? Math.floor(Math.random() * GLAZES.length)),
  avatar: Number(localStorage.getItem('ladrilho.bicho') ?? Math.floor(Math.random() * ANIMALS.length)),
};
if (!GLAZES[profile.color]) profile.color = 0;
if (!ANIMALS[profile.avatar]) profile.avatar = 0;
// Recarregar a página devolve a pessoa ao lugar dela.
const resumed = !!link && !!profile.name && resume(profile, link);

const askTable = (code: string): Promise<Invitation | null> =>
  fetch(`/api/mesa/${code}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((r: { table: Invitation | null }) => r.table);

let looked = resumed;
/** Quem fechou o jogo sem sair da mesa volta direto para ela; passado o tempo do lugar, ela aparece como convite. */
async function comeBack(offer: (seat: Seat) => void) {
  if (looked || !profile.name) return;
  looked = true;
  const seat = await seatLeft(touch.matches);
  if (!seat) return;
  // Um convite para outra mesa vale mais que a lembrança, a menos que essa mesa já tenha fechado.
  if (link && link !== seat.code && (await askTable(link))) return;
  if (!(await askTable(seat.code)) || get().conn !== 'idle') return;
  if (seat.fresh) join(profile, seat.code, seat);
  else offer(seat);
}

/** Como está a mesa do convite: `undefined` enquanto não se sabe, `null` se ela não existe mais. */
function useInvitation(code: string | null) {
  const [table, setTable] = useState<Invitation | null>();
  useEffect(() => {
    if (!code) return;
    let live = true;
    const ask = () =>
      askTable(code).then((t) => live && setTable(t), () => {});
    void ask();
    const t = setInterval(ask, 4000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [code]);
  return table;
}

const names = (list: string[]) => (list.length > 3 ? `${list.slice(0, 2).join(', ')} e mais ${list.length - 2}` : list.join(', ').replace(/, ([^,]*)$/, ' e $1'));

/** De quem é a mesa, quem já está nela e se dá para entrar. */
function Invite({ code, table }: { code: string; table: Invitation | null | undefined }) {
  if (table === null) return <h1>Esta mesa já fechou <small>Peça um convite novo ou abra a sua.</small></h1>;
  const here = table?.players ?? [];
  const state = !table ? 'Você foi convidado para jogar'
    : table.full ? `Os ${MAX_PLAYERS} lugares estão ocupados`
    : !here.length ? 'Ninguém na mesa agora'
    : `${names(here.map((p) => p.name))} ${here.length > 1 ? 'estão' : 'está'} ${table.phase === 'playing' ? 'jogando; dá para entrar no meio' : 'à sua espera'}`;
  return (
    <h1>
      {table?.host ? `Mesa de ${table.host}` : `Mesa ${code}`}
      <small>{state}</small>
      {here.length > 0 && <span className="guests" aria-hidden="true">{here.map((p, i) => <img key={i} src={portrait(p.avatar)} alt="" style={glazeVar(p.color)} />)}</span>}
    </h1>
  );
}

export function Home({ look, setLook }: { look: Look; setLook: (l: Look) => void }) {
  const conn = useStore((s) => s.conn);
  const error = useStore((s) => s.error);
  const [name, setName] = useState(profile.name);
  const [invited, setInvited] = useState(link);
  const [code, setCode] = useState(link ?? '');
  const [left, setLeft] = useState<Seat>();
  useEffect(() => {
    comeBack((seat) => (setLeft(seat), setInvited(seat.code), setCode(seat.code))).catch(() => {});
  }, []);
  const [missing, setMissing] = useState<'name' | 'code' | null>(null);
  const busy = conn === 'connecting';
  const table = useInvitation(invited);
  const closed = table === null;
  const ready = code.length === 4;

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
    saveLook(look);
    join({ name: name.trim(), ...look }, target, left);
  };

  return (
    <section className="panel side-panel home">
      <header className="panel-head">
        {invited ? <Invite code={invited} table={table} /> : <h1 className="brand">Ladrilho <small>Palavras cruzadas a muitas mãos</small></h1>}
        <RankingButton />
        <AudioControl />
      </header>
      <form
        onSubmit={(e) => { e.preventDefault(); go(closed || !code ? undefined : code); }}
        // Com dois campos e nenhum botão de envio, o navegador ignora o Enter.
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); e.currentTarget.requestSubmit(); } }}
      >
        <div className="you">
        <LookButton look={look} pick={setLook} />
        <label className="field">
          Seu nome
          <input id="name" value={name} maxLength={NAME_MAX} autoComplete="nickname" onChange={(e) => { setName(e.target.value); setMissing(null); }} aria-invalid={missing === 'name'} aria-describedby="name-err" />
          {missing === 'name' && <small id="name-err" className="err">Diga como quer ser chamado.</small>}
        </label>
        </div>
        <fieldset className="field">
          <legend>Sua cor</legend>
          <GlazePicker value={look.color} pick={(color) => setLook({ ...look, color })} />
        </fieldset>
        {closed ? (
          <button className="btn primary big" disabled={busy}>{busy ? 'Abrindo…' : 'Abrir uma mesa'}</button>
        ) : invited ? (
          <>
            <button className="btn primary big" disabled={busy || table?.full}>{busy ? 'Entrando…' : table?.full ? 'Mesa cheia' : 'Entrar na mesa'}</button>
            <button type="button" className="btn quiet" disabled={busy} onClick={() => go()}>Abrir outra mesa</button>
          </>
        ) : (
          <>
            <button type="button" className={`btn big ${ready ? 'quiet' : 'primary'}`} disabled={busy} onClick={() => go()}>{busy && !ready ? 'Abrindo…' : 'Abrir uma mesa'}</button>
            <div className="join">
              <label className="field">
                Recebeu um código?
                <input id="code" className="code-input" value={code} placeholder="ABCD" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)); setMissing(null); }} aria-invalid={missing === 'code'} aria-describedby="code-err" />
              </label>
              <button type="button" className={`btn ${ready ? 'primary' : 'quiet'}`} disabled={busy} onClick={() => go(code)}>{busy && ready ? 'Entrando…' : 'Entrar'}</button>
            </div>
            {missing === 'code' && <small id="code-err" className="err">O código tem quatro letras.</small>}
          </>
        )}
        {error && !closed && <p className="err" role="alert">{error}</p>}
      </form>
    </section>
  );
}

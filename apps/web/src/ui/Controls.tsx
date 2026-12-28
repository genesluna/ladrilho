import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  canRoute,
  hearMyself,
  listDevices,
  setAudio,
  startTest,
  stopTest,
  testLevel,
  useAudio,
} from '../game/audio.ts';
import { leave } from '../game/net.ts';
import { sound } from '../game/sound.ts';
import { useStore } from '../game/store.ts';
import { dismissNotice, joinVoice, leaveVoice, toggleMute, useVoice } from '../game/voice.ts';
import { useBack } from './back.ts';
import { Close, Exit, HangUp, Headset, Keys, Mic, MicOff, Muted, Tune, Volume } from './icons.tsx';

function micTitle(on: boolean, listenOnly: boolean) {
  if (listenOnly) return 'Sem microfone: só ouvindo';
  return on ? 'Desligar microfone (1)' : 'Ligar microfone (1)';
}

export function VoiceControl({ compact }: { compact?: boolean }) {
  const { state, joining, listenOnly } = useVoice();
  if (state === 'off')
    return (
      <button
        className={compact ? 'icon-btn' : 'btn quiet'}
        onClick={() => void joinVoice()}
        disabled={joining}
        aria-label="Entrar na voz"
      >
        <Headset />{' '}
        {!compact &&
          (joining ? (
            'Conectando…'
          ) : (
            <span>
              Entrar<span className="long"> na voz</span>
            </span>
          ))}
      </button>
    );
  const on = state === 'on';
  return (
    <span className="joined">
      <button
        className={`icon-btn ${on ? 'live' : 'off'}`}
        onClick={toggleMute}
        disabled={listenOnly}
        aria-pressed={!on}
        aria-label={on ? 'Desligar microfone' : 'Ligar microfone'}
        title={micTitle(on, listenOnly)}
      >
        {on ? <Mic /> : <MicOff />}
      </button>
      {!compact && (
        <button
          className="icon-btn"
          onClick={leaveVoice}
          aria-label="Sair da voz"
          title="Sair da voz"
        >
          <HangUp />
        </button>
      )}
    </span>
  );
}

export function VoiceNotice() {
  const notice = useVoice((v) => v.notice);
  if (!notice) return null;
  return (
    <div className="banner" role="alert">
      {notice}
      <button className="icon-btn" onClick={dismissNotice} aria-label="Fechar aviso">
        <Close size={18} />
      </button>
    </div>
  );
}

/** Tudo de som num lugar só: microfone, fone, vozes e efeitos. */
export function AudioControl({ label }: { label?: string }) {
  const { muted, volume } = useSyncExternalStore(sound.watch, () => sound.prefs);
  const [open, setOpen] = useState(false);
  const Speaker = muted || volume === 0 ? Muted : Volume;
  return (
    <>
      <button
        type="button"
        className={label ? 'btn quiet' : 'icon-btn'}
        onClick={() => setOpen(true)}
        aria-label={label ? undefined : 'Áudio: microfone, fone e volumes'}
        title="Microfone, fone e volumes"
      >
        {label ? <Tune /> : <Speaker />} {label}
      </button>
      {open && <AudioDialog close={() => setOpen(false)} />}
    </>
  );
}

function echoLabel(test: ReturnType<typeof useAudio.getState>['test']) {
  if (test === 'recording') return 'Gravando, fale algo…';
  return test === 'playing' ? 'Tocando de volta…' : 'Gravar 3 segundos e ouvir';
}

const percent = (v: number) => `${Math.round(v * 100)}%`;
const fill = (v: number) => ({ '--fill': percent(v) }) as React.CSSProperties;

function AudioDialog({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const bar = useRef<HTMLElement>(null);
  const a = useAudio();
  const fx = useSyncExternalStore(sound.watch, () => sound.prefs);
  const effects = fx.muted ? 0 : fx.volume;
  const inVoice = useVoice((v) => v.state !== 'off');
  useEffect(() => {
    ref.current?.showModal();
    void listDevices();
    return stopTest;
  }, []);
  const live = a.test === 'on' || a.test === 'recording';
  useEffect(() => {
    if (!live) return;
    let id = 0;
    let shown = 0;
    const tick = () => {
      shown = Math.max(testLevel(), shown * 0.9);
      bar.current?.style.setProperty('--level', String(shown));
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(id);
  }, [live]);
  const pick = (
    value: string,
    list: { id: string; name: string }[],
    change: (id: string) => void,
    id: string,
  ) => (
    <select
      id={id}
      value={list.some((d) => d.id === value) ? value : ''}
      onChange={(e) => change(e.target.value)}
    >
      <option value="">Padrão do sistema</option>
      {list.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name}
        </option>
      ))}
    </select>
  );
  return (
    <dialog
      ref={ref}
      className="dialog audio"
      onClose={close}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="audio-title"
    >
      <header className="panel-head">
        <h2 id="audio-title">Áudio</h2>
        <button
          type="button"
          className="icon-btn"
          onClick={() => ref.current?.close()}
          aria-label="Fechar"
        >
          <Close />
        </button>
      </header>
      <section>
        <label htmlFor="audio-mic">Microfone</label>
        {pick(a.mic, a.mics, (mic) => setAudio({ mic }), 'audio-mic')}
        {a.test === 'off' || a.test === 'starting' ? (
          <button
            type="button"
            className="btn quiet"
            disabled={a.test === 'starting'}
            onClick={() => void startTest()}
          >
            <Mic /> {a.test === 'starting' ? 'Abrindo…' : 'Testar microfone'}
          </button>
        ) : (
          <>
            <div className="meter" role="img" aria-label="Volume captado pelo microfone">
              <i ref={bar} />
            </div>
            <button
              type="button"
              className="btn quiet"
              disabled={a.test !== 'on'}
              onClick={() => void hearMyself()}
            >
              {echoLabel(a.test)}
            </button>
          </>
        )}
        {a.problem && (
          <p className="err" role="alert">
            {a.problem}
          </p>
        )}
        {!a.mics.length && a.test === 'off' && !a.problem && (
          <small>Teste uma vez para o navegador mostrar a lista de aparelhos.</small>
        )}
        <label className="tick">
          <input
            type="checkbox"
            checked={a.clean}
            onChange={(e) => setAudio({ clean: e.target.checked })}
          />{' '}
          Reduzir ruído e eco
        </label>
      </section>
      <section>
        <label htmlFor="audio-out">Fone ou alto-falante</label>
        {canRoute ? (
          pick(a.out, a.outs, (out) => (setAudio({ out }), sound.sample()), 'audio-out')
        ) : (
          <small>Este navegador usa sempre a saída escolhida no sistema.</small>
        )}
        <label className="slide">
          Vozes
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={a.voices}
            style={fill(a.voices)}
            onChange={(e) => setAudio({ voices: +e.target.value })}
          />
          <output>{percent(a.voices)}</output>
        </label>
        <label className="slide">
          Sons do jogo
          <input
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={effects}
            style={fill(effects)}
            onChange={(e) => sound.set({ volume: +e.target.value, muted: false })}
            onPointerUp={() => sound.sample()}
            onKeyUp={() => sound.sample()}
          />
          <output>{percent(effects)}</output>
        </label>
        <div className="row">
          <button type="button" className="btn quiet" onClick={() => sound.sample()}>
            Tocar um som
          </button>
          <button
            type="button"
            className="btn quiet"
            onClick={() => sound.set({ muted: !fx.muted })}
          >
            {fx.muted ? 'Ligar sons do jogo' : 'Silenciar sons do jogo'}
          </button>
        </div>
      </section>
      {inVoice && (
        <button
          type="button"
          className="btn quiet"
          onClick={() => {
            leaveVoice();
            ref.current?.close();
          }}
        >
          <HangUp /> Sair da voz
        </button>
      )}
    </dialog>
  );
}

const askLeave = () => (document.getElementById('sair') as HTMLDialogElement | null)?.showModal();

export function LeaveButton() {
  return (
    <button className="icon-btn" onClick={askLeave} aria-label="Sair da mesa" title="Sair da mesa">
      <Exit />
    </button>
  );
}

/** Vale em qualquer tela da mesa: quem chama é o botão de sair ou o de voltar do celular. */
export function LeaveDialog() {
  const phase = useStore((s) => s.phase);
  useBack(true, askLeave);
  const close = () => (document.getElementById('sair') as HTMLDialogElement).close();
  return (
    <dialog id="sair" className="dialog" onClick={(e) => e.target === e.currentTarget && close()}>
      <h2>Sair da mesa?</h2>
      <p>
        {phase === 'playing'
          ? 'Seus pontos nesta partida se perdem. Quem ficou continua jogando.'
          : 'Seu lugar fica livre. Para voltar, use o convite ou o código da mesa.'}
      </p>
      <div className="row end">
        <button className="btn quiet" onClick={close}>
          {phase === 'playing' ? 'Continuar jogando' : 'Ficar na mesa'}
        </button>
        <button
          className="btn primary"
          onClick={() => {
            leaveVoice();
            leave();
          }}
        >
          Sair da mesa
        </button>
      </div>
    </dialog>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Letras', 'preenchem a casa'],
  ['Setas', 'mudam de casa ou de direção'],
  ['Espaço', 'troca horizontal e vertical'],
  ['Tab', 'próxima palavra em aberto'],
  ['Enter', 'abre o chat; Esc volta à grade'],
  ['1', 'liga e desliga o microfone'],
  ['2', 'revela uma letra'],
  ['3', 'pede ajuda com a palavra'],
  ['4', 'propõe conferir os palpites'],
];

export function ShortcutsButton() {
  const allowed = useStore((s) => s.allowHints);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        className="icon-btn only-fine"
        onClick={() => dialog.current?.showModal()}
        aria-label="Atalhos do teclado"
        title="Atalhos do teclado"
      >
        <Keys />
      </button>
      <dialog
        ref={dialog}
        className="dialog"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <h2>Atalhos do teclado</h2>
        <dl className="shortcuts">
          {SHORTCUTS.filter(([k]) => allowed || k !== '2').map(([k, v]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="row end">
          <button className="btn primary" onClick={() => dialog.current?.close()}>
            Entendi
          </button>
        </div>
      </dialog>
    </>
  );
}

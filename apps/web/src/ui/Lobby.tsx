import {
  hasGroup,
  LEVELS,
  MAX_PLAYERS,
  PAGES,
  PAGES_MAX,
  SCENERIES,
  THEME_GROUPS,
  THEMES,
  tidyThemes,
  toggleGroup,
  type PageKind,
  type ThemeId,
  type Level,
  type SceneryPick,
} from '@ladrilho/shared';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { send } from '../game/net.ts';
import { sound } from '../game/sound.ts';
import { activeScenery, player, useStore } from '../game/store.ts';
import { touch } from '../scene/view.ts';
import { Chat } from './Chat.tsx';
import { LeaveButton, AudioControl, VoiceControl } from './Controls.tsx';
import { Check, Close, Copy, Invite as InviteIcon, Plus } from './icons.tsx';
import { LobbyLook } from './Look.tsx';
import { PlayerList } from './Players.tsx';

/** O link da mesa: vale na espera, no meio da partida e no fim, enquanto houver lugar. */
export function Invite({ compact }: { compact?: boolean }) {
  const code = useStore((s) => s.code);
  const full = useStore((s) => s.players.length >= MAX_PLAYERS);
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = `${location.origin}${location.pathname}?mesa=${code}`;
    try {
      if (touch.matches && navigator.share)
        await navigator.share({ title: 'Ladrilho', text: `Vem para a mesa ${code}`, url });
      else await navigator.clipboard.writeText(url);
      setDone(true);
      setTimeout(() => setDone(false), 2200);
    } catch {
      // A pessoa fechou o compartilhamento, ou o navegador bloqueou a cópia: o código segue visível.
    }
  };
  if (full) return null;
  if (compact)
    return (
      <button
        className={`icon-btn${done ? ' live' : ''}`}
        onClick={() => void share()}
        aria-label={done ? 'Convite copiado' : 'Convidar para a mesa'}
        title={done ? 'Link copiado' : `Copiar o convite da mesa ${code}`}
      >
        {done ? <Check /> : <InviteIcon />}
      </button>
    );
  return (
    <button className="btn quiet" onClick={() => void share()}>
      {done ? <Check /> : <Copy />} {done ? 'Convite copiado' : 'Copiar convite'}
    </button>
  );
}

const GRID_WORDS = { inteira: 60, dividida: 56 };
const summary = (pages: PageKind[]) => {
  const grids = pages.reduce((n, k) => n + PAGES[k].grids, 0);
  const words = pages.reduce((n, k) => n + GRID_WORDS[k], 0);
  return `${pages.length} ${pages.length === 1 ? 'página' : 'páginas'}, ${grids} ${grids === 1 ? 'grade' : 'grades'}, umas ${words} palavras`;
};

/** Desenho da página: uma grade em pé ou duas deitadas. */
function Leaf({ kind }: { kind: PageKind }) {
  return (
    <span className="leaf" aria-hidden="true">
      {Array.from({ length: PAGES[kind].grids }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

function PagesField({ pages, change }: { pages: PageKind[]; change: (p: PageKind[]) => void }) {
  return (
    <fieldset className="pages">
      <legend>Páginas da rodada</legend>
      <ol>
        {pages.map((kind, i) => (
          <li key={i}>
            <b>{i + 1}</b>
            {(Object.keys(PAGES) as PageKind[]).map((k) => (
              <label key={k}>
                <input
                  type="radio"
                  name={`page-${i}`}
                  checked={kind === k}
                  onChange={() => change(pages.map((x, j) => (j === i ? k : x)))}
                />
                <span>
                  <Leaf kind={k} />
                  <span>
                    <b>{PAGES[k].label}</b>
                    <small>{PAGES[k].blurb}</small>
                  </span>
                </span>
              </label>
            ))}
            <button
              type="button"
              className="icon-btn"
              disabled={pages.length === 1}
              onClick={() => change(pages.filter((_, j) => j !== i))}
              aria-label={`Tirar a página ${i + 1}`}
              title="Tirar esta página"
            >
              <Close size={18} />
            </button>
          </li>
        ))}
      </ol>
      <div className="row">
        <button
          type="button"
          className="btn quiet"
          disabled={pages.length >= PAGES_MAX}
          onClick={() => change([...pages, pages.at(-1) === 'inteira' ? 'dividida' : 'inteira'])}
        >
          <Plus size={18} /> Página
        </button>
        <small>
          {summary(pages)}
          {pages.length > 1 && '. A seguinte abre quando a atual estiver completa'}
        </small>
      </div>
    </fieldset>
  );
}

/** Mistura vale por todos: marcá-la limpa os outros, e escolher um tema a desmarca. */
function toggled(themes: ThemeId[], id: ThemeId): ThemeId[] {
  if (id === 'mistura') return [];
  if (themes.includes(id)) return themes.filter((t) => t !== id);
  return [...themes.filter((t) => t !== 'mistura'), id];
}

/** Quantos temas quiserem. */
function ThemesField({ themes, change }: { themes: ThemeId[]; change: (t: ThemeId[]) => void }) {
  const toggle = (id: ThemeId) => change(tidyThemes(toggled(themes, id)));
  const option = (t: (typeof THEMES)[number], full?: boolean) => (
    <label key={t.id} className={full ? 'full' : ''} title={t.blurb}>
      <input type="checkbox" checked={themes.includes(t.id)} onChange={() => toggle(t.id)} />
      <span>
        <b>{t.name}</b>
        {full && <small>{t.blurb}</small>}
      </span>
    </label>
  );
  return (
    <fieldset className="themes">
      <legend>Temas</legend>
      <small>Outras palavras completam os cruzamentos. Com mais temas, a grade varia mais.</small>
      {option(THEMES[0], true)}
      {THEME_GROUPS.map((g) => {
        const all = hasGroup(themes, g.id);
        const own = THEMES.filter((t) => t.group === g.id);
        const chosen = own.filter((t) => themes.includes(t.id));
        return (
          <div key={g.id} role="group" aria-label={g.name}>
            <h3>{g.name}</h3>
            <button
              type="button"
              onClick={() => change(toggleGroup(themes, g.id))}
              aria-label={`${all ? 'Desmarcar' : 'Marcar'} todos de ${g.name}`}
            >
              {all ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
            <div>{own.map((t) => option(t))}</div>
            {/* Embaixo, para o tema tocado não sair do lugar. No celular não há como ver o `title`. */}
            {chosen.length > 0 && (
              <ul>
                {chosen.map((t) => (
                  <li key={t.id}>
                    <b>{t.name}</b> {t.blurb}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

function LevelField({ level, change }: { level: Level; change: (l: Level) => void }) {
  return (
    <fieldset className="levels">
      <legend>Dificuldade</legend>
      <div className="tabs">
        {LEVELS.map((l) => (
          <label key={l.id}>
            <input
              type="radio"
              name="level"
              checked={l.id === level}
              onChange={() => change(l.id)}
            />
            <span>{l.name}</span>
          </label>
        ))}
      </div>
      <small>{LEVELS.find((l) => l.id === level)!.blurb}</small>
    </fieldset>
  );
}

/** As letras que a lâmpada revela, não as definições da grade. */
function HintsField({
  on,
  open,
  pages,
  change,
}: {
  on: boolean;
  open: boolean;
  pages: PageKind[];
  change: (next: { allowHints?: boolean; allowOpen?: boolean }) => void;
}) {
  const total = pages.reduce((n, k) => n + PAGES[k].hints * PAGES[k].grids, 0);
  return (
    <fieldset className="hints">
      <legend>Dicas</legend>
      <label>
        <span>
          <b>Permitir revelar letras</b>
          <small>
            {on
              ? `${total} na rodada, para a mesa toda`
              : 'Ninguém revela nada: só os palpites valem'}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => change({ allowHints: e.target.checked })}
        />
        <i aria-hidden="true" />
      </label>
      <label>
        <span>
          <b>Permitir ver a resposta</b>
          <small>
            {open
              ? 'Se a mesa travar, a maioria pode abrir uma palavra'
              : 'Uma palavra que ninguém acerte trava a rodada'}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={open}
          onChange={(e) => change({ allowOpen: e.target.checked })}
        />
        <i aria-hidden="true" />
      </label>
    </fieldset>
  );
}

/** A mesa inteira joga no mesmo lugar. A lista mostra a cor de cada mesa, o que um `select` comum não faz. */
function SceneryField({
  scenery,
  change,
}: {
  scenery: SceneryPick;
  change: (s: SceneryPick) => void;
}) {
  const now = useStore(activeScenery);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const root = useRef<HTMLFieldSetElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const options: { id: SceneryPick; name: string }[] = [
    { id: 'auto', name: 'Automático' },
    ...SCENERIES,
  ];
  const chosen = options.findIndex((s) => s.id === scenery);
  useEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: 'nearest' });
    const outside = (e: PointerEvent) =>
      !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const show = () => (setAt(chosen), setOpen(true));
  const close = () => (setOpen(false), button.current?.focus());
  const choose = (k: number) => {
    close();
    if (k !== chosen) change(options[k].id);
  };
  const keys = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const to = {
      ArrowDown: Math.min(last, at + 1),
      ArrowUp: Math.max(0, at - 1),
      Home: 0,
      End: last,
    }[e.key];
    if (to !== undefined) setAt(to);
    else if (e.key === 'Enter' || e.key === ' ') choose(at);
    else if (e.key === 'Escape') close();
    else if (e.key === 'Tab') return setOpen(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <fieldset className="scenery" ref={root}>
      <legend id="scenery-label">Cenário</legend>
      <div>
        <button
          ref={button}
          type="button"
          id="scenery-now"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby="scenery-label scenery-now"
          onClick={() => (open ? close() : show())}
          onKeyDown={(e) =>
            ['ArrowDown', 'ArrowUp'].includes(e.key) && (e.preventDefault(), show())
          }
        >
          <i className="swatch" data-of={now} aria-hidden="true" />
          <b>{options[chosen].name}</b>
        </button>
        {open && (
          <ul
            ref={list}
            role="listbox"
            tabIndex={-1}
            aria-labelledby="scenery-label"
            aria-activedescendant={`scenery-${options[at].id}`}
            onKeyDown={keys}
          >
            {options.map((s, k) => (
              <li
                key={s.id}
                id={`scenery-${s.id}`}
                role="option"
                aria-selected={k === chosen}
                className={k === at ? 'at' : ''}
                onClick={() => choose(k)}
                onPointerMove={() => k !== at && setAt(k)}
              >
                <i className="swatch" data-of={s.id} aria-hidden="true" />
                <b>{s.name}</b>
                {k === chosen && <Check size={18} />}
              </li>
            ))}
          </ul>
        )}
      </div>
      <small>
        {scenery === 'auto'
          ? `Combina com os temas, ou sorteia. Agora: ${SCENERIES.find((s) => s.id === now)!.name}`
          : 'Vale para a mesa toda, até alguém trocar'}
      </small>
    </fieldset>
  );
}

function startLabel(dealing: boolean, again: boolean): string {
  if (dealing) return 'Montando a grade…';
  return again ? 'Jogar de novo' : 'Começar';
}

export function Setup() {
  const themes = useStore((s) => s.themes);
  const pages = useStore((s) => s.pages);
  const level = useStore((s) => s.level);
  const scenery = useStore((s) => s.scenery);
  const allowHints = useStore((s) => s.allowHints);
  const allowOpen = useStore((s) => s.allowOpen);
  const isHost = useStore((s) => s.host === s.me);
  const dealing = useStore((s) => s.dealing);
  const error = useStore((s) => s.error);
  const again = useStore((s) => s.phase === 'finished');
  const host = useStore((s) => player(s.host)?.name);
  const pick = (next: {
    themes?: ThemeId[];
    pages?: PageKind[];
    level?: Level;
    scenery?: SceneryPick;
    allowHints?: boolean;
    allowOpen?: boolean;
  }) => {
    sound.press();
    send({ t: 'options', themes, pages, level, scenery, allowHints, allowOpen, ...next });
  };
  if (!isHost) {
    const names = themes.map((id) => THEMES.find((t) => t.id === id)!);
    return (
      <div className="setup">
        <p className="chosen">
          <b>{names.map((t) => t.name).join(', ')}</b>
          {names.length === 1 && ` ${names[0].blurb}`}. Nível{' '}
          {LEVELS.find((l) => l.id === level)!.name.toLowerCase()},{' '}
          {allowHints ? '' : 'sem revelar letras, '}
          {allowOpen ? '' : 'sem ver respostas, '}
          {summary(pages)}.
        </p>
        <p className="waiting" role="status">
          {dealing ? 'Montando a grade…' : `Esperando ${host ?? 'alguém'} começar`}
        </p>
      </div>
    );
  }
  return (
    <div className="setup">
      <LevelField level={level} change={(next) => pick({ level: next })} />
      <HintsField on={allowHints} open={allowOpen} pages={pages} change={pick} />
      <ThemesField themes={themes} change={(next) => pick({ themes: next })} />
      <SceneryField scenery={scenery} change={(next) => pick({ scenery: next })} />
      <PagesField pages={pages} change={(next) => pick({ pages: next })} />
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      <button className="btn primary big" disabled={dealing} onClick={() => send({ t: 'start' })}>
        {startLabel(dealing, again)}
      </button>
    </div>
  );
}

export function Lobby() {
  const count = useStore((s) => s.players.length);
  const code = useStore((s) => s.code);
  return (
    <section className="panel side-panel lobby">
      <header className="panel-head">
        <h1>Mesa {code}</h1>
        <AudioControl />
        <LeaveButton />
      </header>
      <div className="scroll">
        <div className="row">
          <Invite />
          <VoiceControl />
          <AudioControl label="Microfone e fone" />
        </div>
        <h2>
          À mesa{' '}
          <small>
            {count} de {MAX_PLAYERS}
          </small>
        </h2>
        <PlayerList>
          <LobbyLook />
        </PlayerList>
        <Setup />
        <details className="talk">
          <summary>Conversa</summary>
          <Chat />
        </details>
      </div>
    </section>
  );
}

import {
  gridOf,
  plain,
  themeLabel,
  wordCells,
  type Dir,
  type Verdict,
  type WordView,
} from '@ladrilho/shared';
import { useEffect, useRef, useState } from 'react';
import { press } from '../game/keys.ts';
import {
  askCheck,
  askHelp,
  askOpen,
  cycle,
  erase,
  openGrid,
  openWord,
  peek,
  reveal,
  turn,
  type as typeLetter,
} from '../game/play.ts';
import { activeGrid, activeWord, hasGuess, player, set, useStore } from '../game/store.ts';
import { toggleZoom } from '../scene/view.ts';
import { useBack } from './back.ts';
import { Chat } from './Chat.tsx';
import { LeaveButton, ShortcutsButton, AudioControl, VoiceControl } from './Controls.tsx';
import {
  Backspace,
  Chat as ChatIcon,
  Check,
  Close,
  Expand,
  Eye,
  Hand,
  Keys,
  KeysDown,
  Left,
  List,
  Lock,
  Reveal,
  Right,
} from './icons.tsx';
import { Invite } from './Lobby.tsx';
import { Avatar, glazeVar, goldVar, PlayerList, portrait } from './Players.tsx';
import { AskCard } from './Rate.tsx';
import { Stage } from './Stage.tsx';

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, '0');
  const hours = h ? `${h}:` : '';
  return `${hours}${mm}:${String(s % 60).padStart(2, '0')}`;
};

function Timer() {
  const since = useStore((s) => s.game?.since ?? 0);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <time className="timer" aria-label="Tempo de partida">
      {clock(Date.now() - since)}
    </time>
  );
}

/** A cor de quem resolveu a palavra, ou o ouro se a mesa a abriu. */
function solvedVar(w?: WordView) {
  if (!w?.answer) return undefined;
  return w.opened ? goldVar : glazeVar(w.color!);
}

/** Quanto falta para fechar a página aberta por último. */
function Progress() {
  const { words: all, grids } = useStore((s) => s.game!.puzzle);
  const page = grids.at(-1)!.page;
  const words = all.filter((w) => grids[w.on].page === page);
  const done = words.filter((w) => w.answer);
  return (
    <div
      className={`progress${words.length > 40 ? ' dense' : ''}`}
      role="img"
      aria-label={`${done.length} de ${words.length} palavras desta página`}
    >
      {words.map((_, i) => (
        <i key={i} className={done[i] ? 'on' : ''} style={solvedVar(done[i])} />
      ))}
    </div>
  );
}

/** Só a página dividida tem mais de uma grade. */
function gridName(page: number, grids: number, k: number) {
  const name = `Página ${page + 1}`;
  if (grids < 2) return name;
  return k ? `${name}, grade de baixo` : `${name}, grade de cima`;
}

/** As páginas da rodada em miniatura: onde estou, quanto falta, quem está em cada grade e as que ainda vão abrir. */
function PageNav() {
  const { pages, grids, words } = useStore((s) => s.game!.puzzle);
  const now = useStore(activeGrid);
  const players = useStore((s) => s.players);
  const me = useStore((s) => s.me);
  if (pages.length < 2 && grids.length < 2) return null;
  const last = grids.at(-1)!.page;
  return (
    <nav className={`pagenav${grids.length < 2 ? ' lone' : ''}`} aria-label="Páginas da rodada">
      {pages.length > 1 && (
        <span className="count" aria-hidden="true">
          {last + 1} de {pages.length}
        </span>
      )}
      {pages.map((_, page) => {
        if (page > last) {
          const wait = `Página ${page + 1}: abre quando a ${page} estiver completa`;
          return (
            <span className="sheetlet locked" key={page} role="img" aria-label={wait} title={wait}>
              <Lock size={18} />
            </span>
          );
        }
        const mine = grids.map((g, on) => ({ g, on })).filter(({ g }) => g.page === page);
        return (
          <span className="sheetlet" key={page}>
            {mine.map(({ g, on }, k) => {
              const all = words.filter((w) => w.on === on);
              const done = all.filter((w) => w.answer).length;
              const here = players.filter(
                (p) => p.id !== me && p.online && p.cursor && gridOf(p.cursor.cell, grids) === on,
              );
              const company = here.length ? `. Com ${here.map((p) => p.name).join(', ')}` : '';
              const label = `${gridName(page, mine.length, k)}: ${done} de ${all.length} palavras`;
              return (
                <button
                  key={on}
                  className={g.h > g.w ? 'tall' : ''}
                  aria-current={now === on || undefined}
                  onClick={() => openGrid(on)}
                  aria-label={label + company}
                  title={label}
                  style={{ '--done': done / all.length } as React.CSSProperties}
                >
                  <span>
                    {here.slice(0, 4).map((p) => (
                      <img key={p.id} src={portrait(p.avatar)} alt="" style={glazeVar(p.color)} />
                    ))}
                  </span>
                </button>
              );
            })}
          </span>
        );
      })}
    </nav>
  );
}

/** A resposta confirmada, o palpite a lápis ou, na falta dos dois, o tamanho da palavra. */
function Written({ w, guess, wrong }: { w: WordView; guess: string; wrong: boolean }) {
  if (w.answer) return <b>{w.answer}</b>;
  if (/[A-Z]/.test(guess)) return <span className={`guess${wrong ? ' wrong' : ''}`}>{guess}</span>;
  return <small>{w.len} letras</small>;
}

function Clue({ w, active }: { w: WordView; active: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  // O palpite atual, a lápis; riscado depois que a conferência derruba.
  const guess = useStore((s) =>
    w.answer || !s.game
      ? ''
      : wordCells(w, s.game.puzzle.grids)
          .map((i) => s.game!.cells[i].ch || '·')
          .join(''),
  );
  const wrong = useStore((s) => !!s.game?.wrong.includes(w.id));
  const others = useStore((s) =>
    s.players
      .filter(
        (p) =>
          p.id !== s.me &&
          p.online &&
          p.cursor?.dir === w.dir &&
          s.game?.cells[p.cursor.cell]?.words.includes(w.id),
      )
      .map((p) => p.id)
      .join(),
  );
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);
  return (
    <li>
      <button
        ref={ref}
        className={`clue${active ? ' active' : ''}${w.answer ? ' solved' : ''}`}
        style={solvedVar(w)}
        aria-current={active || undefined}
        onClick={() => openWord(w)}
      >
        <span>
          {w.clue}
          <Written w={w} guess={guess} wrong={wrong} />
        </span>
        {others && (
          <span className="here">
            {others.split(',').map((id) => (
              <Dot key={id} id={id} />
            ))}
          </span>
        )}
      </button>
    </li>
  );
}

function Dot({ id }: { id: string }) {
  const p = useStore((s) => s.players.find((x) => x.id === id));
  return p ? <i style={glazeVar(p.color)} title={`${p.name} está aqui`} /> : null;
}

export function Clues({ onPick }: { onPick?: () => void }) {
  const all = useStore((s) => s.game!.puzzle.words);
  const on = useStore(activeGrid);
  const words = all.filter((w) => w.on === on);
  const active = useStore((s) => activeWord(s)?.id);
  const part = (dir: Dir, title: string) => (
    <section>
      <h2>{title}</h2>
      <ol onClick={onPick}>
        {words
          .filter((w) => w.dir === dir)
          .map((w) => (
            <Clue key={w.id} w={w} active={w.id === active} />
          ))}
      </ol>
    </section>
  );
  return (
    <nav className="clues" aria-label="Dicas">
      {part('A', 'Horizontais')}
      {part('D', 'Verticais')}
    </nav>
  );
}

function stateOf(w: WordView) {
  if (w.opened) return 'aberta pela mesa';
  return w.answer ? 'confirmada' : `${w.len} letras`;
}

function ClueBar() {
  const word = useStore(activeWord);
  const hints = useStore((s) => s.game?.hints ?? 0);
  const allowed = useStore((s) => s.allowHints);
  const opens = useStore((s) => s.allowOpen);
  const wrong = useStore((s) => !!word && !!s.game?.wrong.includes(word.id));
  const ready = useStore(hasGuess);
  const asked = useStore((s) => !!s.vote);
  const sureHint = useStore((s) => s.sure?.what === 'hint' && s.sure.at === s.sel?.cell);
  const sureOpen = useStore((s) => s.sure?.what === 'open' && s.sure.at === word?.id);
  if (!word) return null;
  return (
    <div className="panel cluebar">
      <button className="icon-btn" onClick={() => cycle(-1)} aria-label="Palavra anterior">
        <Left />
      </button>
      <button className="now" onClick={turn} title="Trocar a direção">
        <span className="where">
          {word.dir === 'A' ? 'Horizontal' : 'Vertical'}{' '}
          <small className={wrong ? 'err' : ''}>{wrong ? 'não era essa' : stateOf(word)}</small>
        </span>
        <span className="text" aria-live="polite">
          {word.clue}
        </span>
      </button>
      <span className="acts">
        <button
          className="btn quiet"
          onClick={askHelp}
          disabled={!!word.answer}
          aria-label="Pedir ajuda com esta palavra"
          title="Chamar a mesa para esta palavra (3)"
        >
          <Hand />
        </button>
        {allowed && (
          <button
            className={`btn quiet${sureHint ? ' sure' : ''}`}
            onClick={reveal}
            disabled={!hints || !!word.answer}
            aria-label={
              sureHint
                ? 'Toque de novo para revelar a letra'
                : `Revelar a letra desta casa, restam ${hints}`
            }
            title="Revelar a letra desta casa (2)"
          >
            <Reveal />
            {sureHint ? 'Toque de novo' : <b>{hints}</b>}
          </button>
        )}
        {opens && (
          <button
            className={`btn quiet peek-btn${sureOpen ? ' sure' : ''}`}
            onClick={() => peek(word.id)}
            disabled={asked || !!word.answer}
            aria-label={sureOpen ? 'Toque de novo para pedir a resposta à mesa' : 'Ver a resposta'}
            title="Votar para ver a resposta desta palavra"
          >
            <Eye />
            {sureOpen ? 'Toque de novo' : <span>Resposta</span>}
          </button>
        )}
        <button
          className="btn primary check"
          onClick={askCheck}
          disabled={!ready || asked}
          title="Propor que a mesa confira os palpites (4)"
        >
          <Check />
          <span>Conferir</span>
        </button>
      </span>
      <button className="icon-btn" onClick={() => cycle(1)} aria-label="Próxima palavra">
        <Right />
      </button>
    </div>
  );
}

function VoteCard() {
  const vote = useStore((s) => s.vote);
  const me = useStore((s) => s.me);
  const players = useStore((s) => s.players);
  const clues = useStore((s) => s.game!.puzzle.words);
  const [now, setNow] = useState(Date.now());
  const [hidden, setHidden] = useState(false);
  const open = !!vote;
  useEffect(() => {
    if (!open) return;
    setHidden(false);
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [open]);
  if (!vote || hidden) return null;
  const left = Math.max(0, Math.ceil((vote.until - now) / 1000));
  if (vote.full)
    return (
      <div className="panel vote" role="status">
        <b className="count">{left}</b>
        <p>
          <b>A página encheu.</b> A conferência começa sozinha; mude uma letra para adiar.
        </p>
      </div>
    );
  const voted = vote.ids.includes(me);
  const { word } = vote;
  const wants = word === undefined ? 'quer conferir.' : 'quer ver a resposta.';
  const first = players.find((p) => p.id === vote.ids[0]);
  return (
    <div className="panel vote" role="status">
      <span className="stack">
        {vote.ids
          .map((id) => players.find((p) => p.id === id))
          .map((p) => p && <Avatar key={p.id} p={p} small />)}
      </span>
      <p>
        <b>{first?.id === me ? `Você ${wants}` : `${first?.name ?? 'Alguém'} ${wants}`}</b>{' '}
        {word !== undefined && `“${clues[word].clue}” não valerá pontos. `}
        {vote.need - vote.ids.length === 1
          ? 'Falta 1 voto.'
          : `Faltam ${vote.need - vote.ids.length} votos.`}
      </p>
      {!voted && (
        <span className="row">
          <button className="btn quiet" onClick={() => setHidden(true)}>
            Ainda não
          </button>
          <button
            className="btn primary"
            onClick={() => (word === undefined ? askCheck() : askOpen(word))}
          >
            {word === undefined ? 'Conferir' : 'Ver a resposta'}
          </button>
        </span>
      )}
    </div>
  );
}

function opening(items: Verdict[]) {
  if (items[0].opened) return 'A mesa quis ver a resposta…';
  return `Conferindo ${items.length} ${items.length === 1 ? 'palpite' : 'palpites'}…`;
}
const guessOf = (v: Verdict) => (v.opened ? '?' : plain(v.text));
function stampOf(v: Verdict, shown: boolean) {
  if (v.opened) return 'Aberta pela mesa';
  if (!shown) return `Palpite de ${v.name}`;
  return v.ok ? `${v.name} acertou` : `${v.name} jurava que era`;
}

/** Durante a revelação, o lugar da dica vira palco: o palpite, o autor e a verdade. */
function RevealBar() {
  const reveal = useStore((s) => s.reveal!);
  const now = reveal.items[reveal.at];
  const word = useStore((s) => (now ? s.game!.puzzle.words[now.word] : null));
  const left = reveal.items.length;
  const { pages, grids } = useStore((s) => s.game!.puzzle);
  const page = grids.at(-1)!.page + 1;
  // Na varredura é sempre o mesmo painel, senão a entrada dele recomeçaria a cada palavra.
  const key = reveal.quick ? 'quick' : now?.word;
  if (!now || !word)
    return (
      <div key={key} className="panel cluebar reveal" role="status">
        <p className="lead-in">
          {reveal.at < 0
            ? opening(reveal.items)
            : `Página ${page} completa! Vem aí a ${page + 1} de ${pages.length}.`}
        </p>
      </div>
    );
  // Rápido demais para ler uma a uma: só os erros ganham o palco.
  if (reveal.quick && (now.ok || !reveal.shown))
    return (
      <div key={key} className="panel cluebar reveal">
        <p className="lead-in">
          Conferindo {reveal.at + 1} de {left}…
        </p>
      </div>
    );
  const result = now.ok ? 'ok' : 'no';
  return (
    <div
      key={key}
      className={`panel cluebar reveal ${reveal.shown ? result : ''}`}
      style={now.opened ? goldVar : glazeVar(now.color)}
    >
      <span className="text">{word.clue}</span>
      <span className="guess-line">
        <strong>{reveal.shown ? now.text : guessOf(now)}</strong>
        <span className="stamp" role="status">
          {stampOf(now, reveal.shown)}
        </span>
      </span>
      <span className="step">
        {reveal.at + 1} de {left}
      </span>
    </div>
  );
}

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
function Keyboard() {
  const hit = (e: React.PointerEvent, f: () => void) => {
    e.preventDefault();
    navigator.vibrate?.(8);
    f();
  };
  return (
    <div className="keyboard" role="group" aria-label="Teclado">
      {ROWS.map((row, i) => (
        <div key={row}>
          {i === 2 && (
            <button
              className="wide"
              aria-label="Recolher o teclado"
              onClick={() => set({ keys: false })}
            >
              <KeysDown />
            </button>
          )}
          {[...row].map((k) => (
            <button
              key={k}
              onPointerDown={(e) => hit(e, () => typeLetter(k))}
              onClick={(e) => e.detail === 0 && typeLetter(k)}
            >
              {k}
            </button>
          ))}
          {i === 2 && (
            <button
              className="wide"
              aria-label="Apagar"
              onPointerDown={(e) => hit(e, erase)}
              onClick={(e) => e.detail === 0 && erase()}
            >
              <Backspace />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function useKeys(openChat: () => void) {
  const chat = useRef(openChat);
  chat.current = openChat;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => press(e, () => chat.current());
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function ChatToast({ open }: { open: () => void }) {
  const last = useStore((s) => s.chat.at(-1));
  const me = useStore((s) => s.me);
  const [shown, setShown] = useState<number | null>(null);
  const first = useRef(last?.id ?? 0);
  useEffect(() => {
    if (!last || last.id <= first.current || last.kind === 'event' || last.from === me) return;
    setShown(last.id);
    const t = setTimeout(() => setShown(null), 4500);
    return () => clearTimeout(t);
  }, [last, me]);
  const msg = useStore((s) => s.chat.find((m) => m.id === shown));
  if (!msg) return null;
  return (
    <button key={msg.id} className="toast" style={glazeVar(msg.color)} onClick={open}>
      <b>{msg.name}</b> {msg.text}
      {msg.kind === 'help' && ' uma palavra'}
    </button>
  );
}

const SHEETS = { chat: 'Conversa', clues: 'Dicas', people: 'À mesa' };
type Sheet = keyof typeof SHEETS;

function SheetBody({ sheet, onPick }: { sheet: Sheet; onPick: () => void }) {
  if (sheet === 'chat') return <Chat />;
  return sheet === 'people' ? <PlayerList scores /> : <Clues onPick={onPick} />;
}

/** No celular cabem você, com os seus pontos, e uns poucos dos outros; o toque abre a lista inteira. */
const FACES = 2;
function Faces({ open }: { open: () => void }) {
  const players = useStore((s) => s.players);
  const mine = useStore((s) => player(s.me));
  const others = players.filter((p) => p !== mine).sort((a, b) => b.score - a.score);
  // Um lugar a mais só para dizer "+1" seria desperdício: mostra a pessoa.
  const shown = others.length <= FACES + 1 ? others : others.slice(0, FACES);
  return (
    <button
      type="button"
      className="faces"
      onClick={open}
      aria-label={`Ver os pontos de todos. ${players.length} na mesa, você tem ${mine?.score ?? 0}`}
    >
      {mine && (
        <>
          <Avatar p={mine} small />
          <b>{mine.score}</b>
        </>
      )}
      <span className="stack">
        {shown.map((p) => (
          <Avatar key={p.id} p={p} small />
        ))}
        {others.length > shown.length && (
          <span className="more">+{others.length - shown.length}</span>
        )}
      </span>
    </button>
  );
}

export function Play({ wide }: { wide: boolean }) {
  const theme = useStore((s) => themeLabel(s.game!.puzzle.themes));
  const unread = useStore((s) => s.unread);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [tab, setTab] = useState<'chat' | 'clues'>('chat');
  const revealing = useStore((s) => !!s.reveal);
  const keys = useStore((s) => s.keys);
  // Na tela estreita a partida começa com o tabuleiro grande: o teclado vem quando se toca numa casa.
  useEffect(() => {
    set({ keys: wide ? null : false });
    return () => set({ keys: null });
  }, [wide]);
  useEffect(() => {
    if (!revealing) return;
    setSheet(null);
    if (!wide) set({ keys: false });
  }, [revealing, wide]);
  useKeys(() => {
    if (!wide) return setSheet('chat');
    setTab('chat');
    setTimeout(() => document.getElementById('chat-input')?.focus());
  });
  useEffect(() => setSheet(null), [wide]);
  useBack(!!sheet, () => setSheet(null));

  if (wide)
    return (
      <main className="play wide">
        <Stage>
          <PageNav />
          <VoteCard />
          <AskCard />
          <button
            className="icon-btn raised corner"
            onClick={toggleZoom}
            aria-label="Aproximar ou ver a grade inteira"
            title="Aproximar ou ver a grade inteira"
          >
            <Expand />
          </button>
        </Stage>
        {revealing ? <RevealBar /> : <ClueBar />}
        <aside className="right">
          <section className="panel people">
            <header className="panel-head">
              <h1>{theme}</h1>
              <Timer />
            </header>
            <Progress />
            <PlayerList scores />
            <div className="row tools">
              <VoiceControl />
              <span className="grow" />
              <Invite compact />
              <AudioControl />
              <ShortcutsButton />
              <LeaveButton />
            </div>
          </section>
          <section className="panel talkbox">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
                Conversa{tab !== 'chat' && unread > 0 && <em>{Math.min(unread, 9)}</em>}
              </button>
              <button role="tab" aria-selected={tab === 'clues'} onClick={() => setTab('clues')}>
                Dicas
              </button>
            </div>
            {tab === 'chat' ? <Chat /> : <Clues />}
          </section>
        </aside>
      </main>
    );

  return (
    <main className="play narrow">
      <header className="topbar panel">
        <Faces open={() => setSheet('people')} />
        <Timer />
        <VoiceControl compact />
        <AudioControl />
        <LeaveButton />
      </header>
      <Stage>
        <PageNav />
        <ChatToast open={() => setSheet('chat')} />
        <VoteCard />
        <AskCard />
        <div className="float-tools">
          {!keys && !revealing && (
            <button
              className="icon-btn raised"
              onClick={() => set({ keys: true })}
              aria-label="Abrir o teclado"
            >
              <Keys />
            </button>
          )}
          <button
            className="icon-btn raised"
            onClick={toggleZoom}
            aria-label="Aproximar ou ver a grade inteira"
          >
            <Expand />
          </button>
          <button
            className="icon-btn raised"
            onClick={() => setSheet('clues')}
            aria-label="Lista de dicas"
          >
            <List />
          </button>
          <button
            className="icon-btn raised"
            onClick={() => setSheet('chat')}
            aria-label={unread ? `Conversa, ${unread} novas` : 'Conversa'}
          >
            <ChatIcon />
            {unread > 0 && <em>{Math.min(unread, 9)}</em>}
          </button>
        </div>
      </Stage>
      {revealing ? <RevealBar /> : <ClueBar />}
      {keys && <Keyboard />}
      {sheet && (
        <div className="scrim" onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
          <section
            className={`panel sheet${sheet === 'people' ? ' short' : ''}`}
            role="dialog"
            aria-label={SHEETS[sheet]}
          >
            <header className="panel-head">
              <h2>{sheet === 'clues' ? theme : SHEETS[sheet]}</h2>
              {sheet !== 'clues' && <Invite compact />}
              <button className="icon-btn" onClick={() => setSheet(null)} aria-label="Fechar">
                <Close />
              </button>
            </header>
            <SheetBody sheet={sheet} onPick={() => (setSheet(null), set({ keys: true }))} />
          </section>
        </div>
      )}
    </main>
  );
}

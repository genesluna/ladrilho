import { plain, THEMES, wordCells, type Dir, type WordView } from '@ladrilho/shared';
import { useEffect, useRef, useState } from 'react';
import { arrow, askCheck, askHelp, cycle, erase, openWord, reveal, turn, type as typeLetter } from '../game/play.ts';
import { activeWord, hasGuess, useStore } from '../game/store.ts';
import { toggleMute } from '../game/voice.ts';
import { toggleZoom } from '../scene/view.ts';
import { Chat } from './Chat.tsx';
import { LeaveButton, ShortcutsButton, SoundControl, VoiceControl } from './Controls.tsx';
import { Backspace, Chat as ChatIcon, Check, Close, Expand, Hand, Left, List, Reveal, Right } from './icons.tsx';
import { Avatar, glazeVar, PlayerList } from './Players.tsx';
import { Stage } from './Stage.tsx';

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor(s / 60) % 60).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s % 60).padStart(2, '0')}`;
};

function Timer() {
  const since = useStore((s) => s.game?.since ?? 0);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return <time className="timer" aria-label="Tempo de partida">{clock(Date.now() - since)}</time>;
}

function Progress() {
  const words = useStore((s) => s.game!.puzzle.words);
  const done = words.filter((w) => w.answer);
  return (
    <div className="progress" role="img" aria-label={`${done.length} de ${words.length} palavras`}>
      {words.map((_, i) => <i key={i} className={done[i] ? 'on' : ''} style={done[i] ? glazeVar(done[i].color!) : undefined} />)}
    </div>
  );
}

function Clue({ w, active }: { w: WordView; active: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  // O palpite atual, a lápis; riscado depois que a conferência derruba.
  const guess = useStore((s) => (w.answer || !s.game ? '' : wordCells(w, s.game.puzzle.w).map((i) => s.game!.cells[i].ch || '·').join('')));
  const wrong = useStore((s) => !!s.game?.wrong.includes(w.id));
  const others = useStore((s) =>
    s.players.filter((p) => p.id !== s.me && p.online && p.cursor?.dir === w.dir && s.game?.cells[p.cursor.cell]?.words.includes(w.id)).map((p) => p.id).join());
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [active]);
  return (
    <li>
      <button ref={ref} className={`clue${active ? ' active' : ''}${w.answer ? ' solved' : ''}`} style={w.answer ? glazeVar(w.color!) : undefined} aria-current={active || undefined} onClick={() => openWord(w)}>
        <span>{w.clue}{w.answer ? <b>{w.answer}</b> : /[A-Z]/.test(guess) ? <span className={`guess${wrong ? ' wrong' : ''}`}>{guess}</span> : <small>{w.len} letras</small>}</span>
        {others && <span className="here">{others.split(',').map((id) => <Dot key={id} id={id} />)}</span>}
      </button>
    </li>
  );
}

function Dot({ id }: { id: string }) {
  const p = useStore((s) => s.players.find((x) => x.id === id));
  return p ? <i style={glazeVar(p.color)} title={`${p.name} está aqui`} /> : null;
}

export function Clues({ onPick }: { onPick?: () => void }) {
  const words = useStore((s) => s.game!.puzzle.words);
  const active = useStore((s) => activeWord(s)?.id);
  const part = (dir: Dir, title: string) => (
    <section>
      <h2>{title}</h2>
      <ol onClick={onPick}>
        {words.filter((w) => w.dir === dir).map((w) => <Clue key={w.id} w={w} active={w.id === active} />)}
      </ol>
    </section>
  );
  return <nav className="clues" aria-label="Dicas">{part('A', 'Horizontais')}{part('D', 'Verticais')}</nav>;
}

function ClueBar() {
  const word = useStore(activeWord);
  const hints = useStore((s) => s.game?.hints ?? 0);
  const wrong = useStore((s) => !!word && !!s.game?.wrong.includes(word.id));
  const ready = useStore(hasGuess);
  const asked = useStore((s) => !!s.vote);
  if (!word) return null;
  return (
    <div className="panel cluebar">
      <button className="icon-btn" onClick={() => cycle(-1)} aria-label="Palavra anterior"><Left /></button>
      <button className="now" onClick={turn} title="Trocar a direção">
        <span className="where">{word.dir === 'A' ? 'Horizontal' : 'Vertical'} <small className={wrong ? 'err' : ''}>{wrong ? 'não era essa' : `${word.len} letras`}</small></span>
        <span className="text" aria-live="polite">{word.clue}</span>
      </button>
      <span className="acts">
        <button className="btn quiet" onClick={askHelp} disabled={!!word.answer} aria-label="Pedir ajuda com esta palavra" title="Chamar a mesa para esta palavra (3)"><Hand /></button>
        <button className="btn quiet" onClick={reveal} disabled={!hints || !!word.answer} aria-label={`Revelar a letra desta casa, restam ${hints}`} title="Revelar a letra desta casa (2)"><Reveal /><b>{hints}</b></button>
        <button className="btn primary check" onClick={askCheck} disabled={!ready || asked} title="Propor que a mesa confira os palpites (4)"><Check /><span>Conferir</span></button>
      </span>
      <button className="icon-btn" onClick={() => cycle(1)} aria-label="Próxima palavra"><Right /></button>
    </div>
  );
}

function VoteCard() {
  const vote = useStore((s) => s.vote);
  const me = useStore((s) => s.me);
  const players = useStore((s) => s.players);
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
        <p><b>A grade encheu.</b> A conferência começa sozinha; mude uma letra para adiar.</p>
      </div>
    );
  const voted = vote.ids.includes(me);
  const first = players.find((p) => p.id === vote.ids[0]);
  return (
    <div className="panel vote" role="status">
      <span className="stack">{vote.ids.map((id) => players.find((p) => p.id === id)).map((p) => p && <Avatar key={p.id} p={p} small />)}</span>
      <p>
        <b>{first?.id === me ? 'Você quer conferir.' : `${first?.name ?? 'Alguém'} quer conferir.`}</b>{' '}
        {vote.need - vote.ids.length === 1 ? 'Falta 1 voto.' : `Faltam ${vote.need - vote.ids.length} votos.`}
      </p>
      {!voted && (
        <span className="row">
          <button className="btn quiet" onClick={() => setHidden(true)}>Ainda não</button>
          <button className="btn primary" onClick={askCheck}>Conferir</button>
        </span>
      )}
    </div>
  );
}

/** Durante a revelação, o lugar da dica vira palco: o palpite, o autor e a verdade. */
function RevealBar() {
  const reveal = useStore((s) => s.reveal!);
  const now = reveal.items[reveal.at];
  const word = useStore((s) => (now ? s.game!.puzzle.words[now.word] : null));
  const left = reveal.items.length;
  if (!now || !word)
    return (
      <div className="panel cluebar reveal" role="status">
        <p className="lead-in">{reveal.at < 0 ? `Conferindo ${left} ${left === 1 ? 'palpite' : 'palpites'}…` : 'Conferido.'}</p>
      </div>
    );
  return (
    <div key={now.word} className={`panel cluebar reveal ${reveal.shown ? (now.ok ? 'ok' : 'no') : ''}`} style={glazeVar(now.color)}>
      <span className="text">{word.clue}</span>
      <span className="guess-line">
        <strong>{reveal.shown ? now.text : plain(now.text)}</strong>
        <span className="stamp" role="status">{reveal.shown ? (now.ok ? `${now.name} acertou` : `${now.name} jurava que era`) : `Palpite de ${now.name}`}</span>
      </span>
      <span className="step">{reveal.at + 1} de {left}</span>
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
          {[...row].map((k) => <button key={k} onPointerDown={(e) => hit(e, () => typeLetter(k))} onClick={(e) => e.detail === 0 && typeLetter(k)}>{k}</button>)}
          {i === 2 && <button className="wide" aria-label="Apagar" onPointerDown={(e) => hit(e, erase)} onClick={(e) => e.detail === 0 && erase()}><Backspace /></button>}
        </div>
      ))}
    </div>
  );
}

/** Atalhos globais. Botões focados continuam respondendo a Espaço, Enter e Tab. */
function useKeys(openChat: () => void) {
  const chat = useRef(openChat);
  chat.current = openChat;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = document.activeElement as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (at?.matches('input, textarea, select') || document.querySelector('dialog[open]')) return;
      const free = !at || at === document.body || at.tagName === 'CANVAS';
      const run = (f: () => void) => (e.preventDefault(), f());
      if (e.key === 'ArrowLeft') return run(() => arrow(-1, 0));
      if (e.key === 'ArrowRight') return run(() => arrow(1, 0));
      if (e.key === 'ArrowUp') return run(() => arrow(0, -1));
      if (e.key === 'ArrowDown') return run(() => arrow(0, 1));
      if (e.key === 'Backspace' || e.key === 'Delete') return run(erase);
      if (e.key === '1') return run(toggleMute);
      if (e.key === '2') return run(reveal);
      if (e.key === '3') return run(askHelp);
      if (e.key === '4') return run(askCheck);
      if (free && e.key === ' ') return run(turn);
      if (free && e.key === 'Tab') return run(() => cycle(e.shiftKey ? -1 : 1));
      if (free && e.key === 'Enter') return run(() => chat.current());
      const letter = e.key.length === 1 ? plain(e.key) : '';
      if (letter) run(() => typeLetter(letter));
    };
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
      <b>{msg.name}</b> {msg.text}{msg.kind === 'help' && ' uma palavra'}
    </button>
  );
}

export function Play({ wide }: { wide: boolean }) {
  const theme = useStore((s) => THEMES.find((t) => t.id === s.game!.puzzle.theme)!.name);
  const players = useStore((s) => s.players);
  const unread = useStore((s) => s.unread);
  const [sheet, setSheet] = useState<'chat' | 'clues' | null>(null);
  const [tab, setTab] = useState<'chat' | 'clues'>('chat');
  const revealing = useStore((s) => !!s.reveal);
  useEffect(() => {
    if (revealing) setSheet(null);
  }, [revealing]);
  useKeys(() => {
    if (!wide) return setSheet('chat');
    setTab('chat');
    setTimeout(() => document.getElementById('chat-input')?.focus());
  });
  useEffect(() => setSheet(null), [wide]);

  if (wide)
    return (
      <main className="play wide">
        <Stage>
          <VoteCard />
          <button className="icon-btn raised corner" onClick={toggleZoom} aria-label="Aproximar ou ver a grade inteira" title="Aproximar ou ver a grade inteira"><Expand /></button>
        </Stage>
        {revealing ? <RevealBar /> : <ClueBar />}
        <aside className="right">
          <section className="panel people">
            <header className="panel-head"><h1>{theme}</h1><Timer /></header>
            <Progress />
            <PlayerList scores />
            <div className="row tools"><VoiceControl /><span className="grow" /><SoundControl /><ShortcutsButton /><LeaveButton /></div>
          </section>
          <section className="panel talkbox">
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>Conversa{tab !== 'chat' && unread > 0 && <em>{Math.min(unread, 9)}</em>}</button>
              <button role="tab" aria-selected={tab === 'clues'} onClick={() => setTab('clues')}>Dicas</button>
            </div>
            {tab === 'chat' ? <Chat /> : <Clues />}
          </section>
        </aside>
      </main>
    );

  return (
    <main className="play narrow">
      <header className="topbar panel">
        <div className="faces">
          {players.map((p) => <span key={p.id} title={p.name}><Avatar p={p} small /><small>{p.score}</small></span>)}
        </div>
        <Timer />
        <VoiceControl compact />
        <SoundControl />
        <LeaveButton />
      </header>
      <Stage>
        <ChatToast open={() => setSheet('chat')} />
        <VoteCard />
        <div className="float-tools">
          <button className="icon-btn raised" onClick={toggleZoom} aria-label="Aproximar ou ver a grade inteira"><Expand /></button>
          <button className="icon-btn raised" onClick={() => setSheet('clues')} aria-label="Lista de dicas"><List /></button>
          <button className="icon-btn raised" onClick={() => setSheet('chat')} aria-label={unread ? `Conversa, ${unread} novas` : 'Conversa'}>
            <ChatIcon />{unread > 0 && <em>{Math.min(unread, 9)}</em>}
          </button>
        </div>
      </Stage>
      {revealing ? <RevealBar /> : <ClueBar />}
      <Keyboard />
      {sheet && (
        <div className="scrim" onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
          <section className="panel sheet" role="dialog" aria-label={sheet === 'chat' ? 'Conversa' : 'Dicas'}>
            <header className="panel-head">
              <h2>{sheet === 'chat' ? 'Conversa' : theme}</h2>
              <button className="icon-btn" onClick={() => setSheet(null)} aria-label="Fechar"><Close /></button>
            </header>
            {sheet === 'chat' ? <Chat /> : <Clues onPick={() => setSheet(null)} />}
          </section>
        </div>
      )}
    </main>
  );
}

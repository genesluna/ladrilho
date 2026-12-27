import { CHAT_MAX } from '@ladrilho/shared';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { send } from '../game/net.ts';
import { openWord } from '../game/play.ts';
import { set, useStore } from '../game/store.ts';
import { Send } from './icons.tsx';
import { glazeVar } from './Players.tsx';

/** Curtas de propósito: as quatro cabem numa linha só, sem corte. */
const QUICK = ['Boa!', 'Eu sei!', 'Quase lá', 'Sei lá'];

export function WordChip({ id }: { id: number }) {
  const word = useStore((s) => s.game?.puzzle.words[id]);
  if (!word) return null;
  return (
    <button className="chip clue-chip" onClick={() => openWord(word)} title={word.clue}>
      <span>
        {word.dir === 'A' ? '→' : '↓'} {word.clue}
      </span>
    </button>
  );
}

export function Chat({ autoFocus }: { autoFocus?: boolean }) {
  const chat = useStore((s) => s.chat);
  const me = useStore((s) => s.me);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);

  useEffect(() => {
    set({ chatVisible: true, unread: 0 });
    return () => set({ chatVisible: false });
  }, []);
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stuck.current) el.scrollTop = el.scrollHeight;
  }, [chat]);

  const say = (t: string) => {
    if (!t.trim()) return;
    stuck.current = true;
    send({ t: 'chat', text: t });
  };

  return (
    <div className="chat">
      <div
        className="messages"
        ref={list}
        role="log"
        aria-label="Conversa"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {chat.map((m, k) => {
          if (m.kind === 'event')
            return (
              <p key={m.id} className="event" style={glazeVar(m.color)}>
                <b>{m.name}</b> {m.text}
              </p>
            );
          const prev = chat[k - 1];
          const same = prev?.from === m.from && prev.kind === 'chat' && m.kind === 'chat';
          return (
            <div
              key={m.id}
              className={`msg${m.from === me ? ' mine' : ''}${m.kind === 'help' ? ' help' : ''}`}
              style={glazeVar(m.color)}
            >
              {!same && m.from !== me && m.kind === 'chat' && <b>{m.name}</b>}
              {m.kind === 'help' ? (
                <p>
                  {m.from === me ? 'Você' : m.name} {m.text} <WordChip id={m.word!} />
                </p>
              ) : (
                <p>{m.text}</p>
              )}
            </div>
          );
        })}
      </div>
      <div className="quick" role="group" aria-label="Respostas rápidas">
        {QUICK.map((q) => (
          <button key={q} className="chip" onClick={() => say(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        className="say"
        onSubmit={(e) => {
          e.preventDefault();
          say(text);
          setText('');
        }}
      >
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={CHAT_MAX}
          placeholder="Escreva para a mesa"
          aria-label="Mensagem"
          autoComplete="off"
          enterKeyHint="send"
          autoFocus={autoFocus}
          onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
        />
        <button className="icon-btn solid" disabled={!text.trim()} aria-label="Enviar">
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}

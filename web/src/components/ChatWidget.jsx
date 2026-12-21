import { useEffect, useRef, useState } from 'react';
import { getChatQuestions, sendChat } from '../api.js';

// MoveMate Assistant (release 1.2): a chat button in the bottom-right corner.
// Quick-question buttons give instant answers; typed questions are answered by the
// server (built-in answers, or Google Gemini when GEMINI_API_KEY is set on the server).
// onAction(name) runs a button under an answer: 'estimate', 'register', 'track' or 'bookings'.

const ACTION_LABEL = {
  estimate: 'Get an instant estimate',
  register: 'Create an account',
  track: 'Track my move',
  bookings: 'My bookings',
};

const WELCOME = "Hi! I'm the MoveMate Assistant. Ask me about prices, areas, payments or how moving with MoveMate works.";

export default function ChatWidget({ onAction, actions = [] }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ from: 'bot', text: WELCOME }]);
  const [quick, setQuick] = useState([]);
  const [mode, setMode] = useState('faq');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open || quick.length) return;
    getChatQuestions()
      .then((r) => { setQuick(r.questions); setMode(r.mode); })
      .catch(() => {});
  }, [open, quick.length]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  async function ask({ questionId, message, label }) {
    if (busy) return;
    const history = messages.slice(1).slice(-8).map(({ from, text: t }) => ({ from, text: t }));
    setMessages((m) => [...m, { from: 'user', text: label || message }]);
    setBusy(true);
    try {
      const r = await sendChat({ questionId, message, history });
      setMessages((m) => [...m, { from: 'bot', text: r.answer, action: r.action, suggestions: r.suggestions, source: r.source }]);
    } catch (err) {
      setMessages((m) => [...m, { from: 'bot', text: err.status === 429 ? 'You are sending messages quickly. Please wait a minute.' : `Sorry, something went wrong. ${err.message}` }]);
    } finally {
      setBusy(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    const message = text.trim();
    if (!message) return;
    setText('');
    ask({ message });
  }

  const last = messages[messages.length - 1];
  const chips = messages.length === 1 ? quick : (last.from === 'bot' && last.suggestions) || [];

  return (
    <>
      {open && (
        <section className="chat-panel" role="dialog" aria-label="MoveMate Assistant">
          <header className="chat-head">
            <div>
              <strong>MoveMate Assistant</strong>
              <small>{mode === 'ai' ? 'AI answers · may make mistakes' : 'Quick answers'}</small>
            </div>
            <button type="button" className="chat-close" onClick={() => setOpen(false)} aria-label="Close chat">×</button>
          </header>

          <div className="chat-list" ref={listRef} aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`chat-msg ${m.from}`}>
                <p>{m.text}</p>
                {m.from === 'bot' && m.action && actions.includes(m.action) && (
                  <button type="button" className="chat-action" onClick={() => { setOpen(false); onAction(m.action); }}>
                    {ACTION_LABEL[m.action]} →
                  </button>
                )}
              </div>
            ))}
            {busy && <div className="chat-msg bot typing" aria-label="Assistant is typing"><span /><span /><span /></div>}
          </div>

          {chips.length > 0 && !busy && (
            <div className="chat-chips">
              {chips.map((q) => (
                <button key={q.id} type="button" className="chip" onClick={() => ask({ questionId: q.id, label: q.question })}>
                  {q.question}
                </button>
              ))}
            </div>
          )}

          <form className="chat-form" onSubmit={submit}>
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type your question…"
              maxLength={500}
              aria-label="Your question"
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>Send</button>
          </form>
        </section>
      )}
      <button
        type="button"
        className={`chat-fab${open ? ' open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close chat' : 'Ask MoveMate'}
        aria-expanded={open}
      >
        {open ? '×' : <><span aria-hidden="true">💬</span> Ask MoveMate</>}
      </button>
    </>
  );
}

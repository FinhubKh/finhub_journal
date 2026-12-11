import { useEffect, useRef, useState } from 'react';
import { loadCoachThread, sendCoachMessage } from '../../../api/coach';
import { chatErrorMessage, COACH_MAX_CHARS, periodLabel } from '../../../lib/coachView';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Textarea from '../../ui/Textarea';

const THREAD_STARTERS = ['Why this grade?', 'Show me the trades behind the mistake', 'How do I fix this tomorrow?'];
const GENERAL_STARTERS = ['How was my week?', "What's my biggest leak?", 'What should I focus on tomorrow?'];

export default function CoachChat({ accountId, thread, onThreadChange }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const msgsRef = useRef(null);
  const debriefId = thread?.id || null;
  const threadKey = `${accountId}:${debriefId || ''}`;
  const currentKey = useRef(threadKey);
  useEffect(() => { currentKey.current = threadKey; }, [threadKey]);

  useEffect(() => {
    let alive = true;
    setMessages([]);
    setError('');
    loadCoachThread({ accountId, debriefId })
      .then((rows) => alive && setMessages(rows))
      .catch((e) => alive && setError(chatErrorMessage(e)));
    return () => { alive = false; };
  }, [accountId, debriefId]);

  // Scroll the message list itself (scrollIntoView would also scroll the page).
  useEffect(() => {
    const el = msgsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy]);

  async function send(raw) {
    const message = raw.trim();
    if (!message || busy) return;
    const sentKey = threadKey;
    setBusy(true);
    setError('');
    setText('');
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: 'user', content: message }]);
    try {
      const reply = await sendCoachMessage({ accountId, debriefId, message });
      // The reply is saved on the server; if the trader moved to another thread meanwhile it shows when they come back.
      if (currentKey.current === sentKey) {
        setMessages((m) => [...m, { id: `local-${Date.now()}-r`, role: 'assistant', content: reply }]);
      }
    } catch (e) {
      if (currentKey.current === sentKey) {
        setMessages((m) => m.slice(0, -1));
        setText(message);
        setError(chatErrorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  }

  const starters = thread ? THREAD_STARTERS : GENERAL_STARTERS;
  return (
    <GlassCard
      className="co-chatcard"
      title={thread ? `About ${periodLabel(thread)}` : 'Ask your coach'}
      actions={thread ? <Button onClick={() => onThreadChange(null)}>General chat</Button> : null}
    >
      <div ref={msgsRef} className="co-msgs" aria-live="polite">
        {!messages.length && !busy ? (
          <p className="co-hint">Ask anything about your trading. Your coach reads your trades, notes and debriefs.</p>
        ) : null}
        {messages.map((m) => (
          <p key={m.id} className="co-bubble" data-role={m.role}>{m.content}</p>
        ))}
        {busy ? <p className="co-bubble co-typing" data-role="assistant">Coach is typing…</p> : null}
      </div>

      <div className="co-starters">
        {starters.map((s) => (
          <button key={s} type="button" className="co-starter" disabled={busy} onClick={() => send(s)}>{s}</button>
        ))}
      </div>

      {error ? <p className="co-error" role="alert">{error}</p> : null}

      <form className="co-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <Textarea
          rows={2}
          value={text}
          maxLength={COACH_MAX_CHARS}
          placeholder="Message your coach…"
          aria-label="Message your coach"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // isComposing: Enter that confirms a Khmer or other IME word must not send the message.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <div className="co-form__row">
          <span className="co-count">{text.length}/{COACH_MAX_CHARS}</span>
          <Button variant="primary" type="submit" disabled={busy || !text.trim()}>Send</Button>
        </div>
      </form>
    </GlassCard>
  );
}

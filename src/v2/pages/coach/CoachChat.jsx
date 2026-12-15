import { useEffect, useMemo, useRef, useState } from 'react';
import { LuX } from 'react-icons/lu';
import { loadCoachThread, sendCoachMessage } from '../../../api/coach';
import { buildChatStarters, chatErrorMessage, COACH_MAX_CHARS, parseAdvisorBlocks, periodLabel } from '../../../lib/coachView';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Textarea from '../../ui/Textarea';

function MessageBubble({ message }) {
  if (message.role === 'user') {
    return <p className="co-bubble" data-role="user">{message.content}</p>;
  }
  const blocks = parseAdvisorBlocks(message.content);
  return (
    <div className="co-bubble" data-role="assistant">
      {blocks.length ? blocks.map((b, i) => (
        b.type === 'ul'
          ? <ul key={i} className="co-bubble__list">{b.items.map((item, j) => <li key={j}>{item}</li>)}</ul>
          : <p key={i} className="co-bubble__p">{b.text}</p>
      )) : <p className="co-bubble__p">{message.content}</p>}
    </div>
  );
}

/**
 * autoFocus: move focus here (set when a thread is opened from "Ask about this"); onFocused clears it.
 * `wide` is the side-by-side layout: focus goes to the message box there. On a phone it goes to the
 * conversation instead, so the on-screen keyboard does not cover the thread that was just opened.
 */
export default function CoachChat({
  accountId, thread, latestDebrief = null, queuedPrompt = null, onPromptConsumed, onThreadChange, onClose, autoFocus = false, onFocused, wide = false,
}) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busyKey, setBusyKey] = useState(null); // the thread waiting for a reply; sending stays locked everywhere meanwhile
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const msgsRef = useRef(null);
  const inputRef = useRef(null);
  const localSeq = useRef(0);
  const debriefId = thread?.id || null;
  const threadKey = `${accountId}:${debriefId || ''}`;
  const currentKey = useRef(threadKey);
  useEffect(() => { currentKey.current = threadKey; }, [threadKey]);
  const busy = busyKey !== null;
  const typing = busyKey === threadKey;

  useEffect(() => {
    let alive = true;
    setMessages([]);
    setError('');
    setLoading(true);
    loadCoachThread({ accountId, debriefId })
      .then((rows) => alive && setMessages(rows))
      .catch((e) => alive && setError(chatErrorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [accountId, debriefId]);

  // Scroll the message list itself (scrollIntoView would also scroll the page).
  useEffect(() => {
    const el = msgsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, typing]);

  useEffect(() => {
    if (!autoFocus) return;
    (wide ? inputRef : msgsRef).current?.focus();
    onFocused?.();
  }, [autoFocus, wide, onFocused]);

  useEffect(() => {
    if (!queuedPrompt?.text || loading || busy) return;
    const textToSend = queuedPrompt.text;
    onPromptConsumed?.();
    send(textToSend);
  }, [queuedPrompt, loading, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(raw) {
    const message = raw.trim();
    if (!message || busy) return;
    const sentKey = threadKey;
    localSeq.current += 1;
    const localId = `local-${localSeq.current}`;
    setBusyKey(sentKey);
    setError('');
    setText('');
    setMessages((m) => [...m, { id: localId, role: 'user', content: message }]);
    try {
      const reply = await sendCoachMessage({ accountId, debriefId, message });
      // The reply is saved on the server; if the trader moved to another thread meanwhile it shows when they come back.
      if (currentKey.current === sentKey) {
        setMessages((m) => [...m, { id: `${localId}-reply`, role: 'assistant', content: reply }]);
      }
    } catch (e) {
      if (currentKey.current === sentKey) {
        setMessages((m) => m.filter((x) => x.id !== localId));
        setText(message);
        setError(chatErrorMessage(e));
      }
    } finally {
      setBusyKey(null);
    }
  }

  const starters = useMemo(() => buildChatStarters(thread, latestDebrief), [thread, latestDebrief]);
  const actions = (thread || onClose) ? (
    <>
      {thread ? <Button onClick={() => onThreadChange(null)}>General chat</Button> : null}
      {onClose ? <IconButton label="Close AI Advisor chat" onClick={onClose}><LuX /></IconButton> : null}
    </>
  ) : null;
  return (
    <GlassCard
      className="co-chatcard"
      title={thread ? `About ${periodLabel(thread)}` : 'Ask your AI Advisor'}
      actions={actions}
    >
      <div
        ref={msgsRef}
        className="co-msgs"
        role="log"
        aria-label={thread ? `Conversation about ${periodLabel(thread)}` : 'Conversation with your AI Advisor'}
        aria-busy={loading}
        tabIndex={-1}
      >
        {!loading && !messages.length && !typing ? (
          <p className="co-hint">Ask anything about your trading. Your AI Advisor reads your trades, behavioral leaks, notes, and debriefs.</p>
        ) : null}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
        {typing ? <p className="co-bubble co-typing" data-role="assistant">AI Advisor is analyzing…</p> : null}
      </div>

      <div className="co-starters">
        {starters.map((s) => (
          <button key={s} type="button" className="co-starter" disabled={busy} onClick={() => send(s)}>{s}</button>
        ))}
      </div>

      {error ? <p className="co-error" role="alert">{error}</p> : null}

      <form className="co-form" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <Textarea
          ref={inputRef}
          rows={2}
          value={text}
          maxLength={COACH_MAX_CHARS}
          placeholder="Message your AI Advisor…"
          aria-label="Message your AI Advisor"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter that confirms an IME word (Khmer, Japanese…) must not send. Safari reports it with
            // keyCode 229 after the composition has ended, when isComposing is already false.
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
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

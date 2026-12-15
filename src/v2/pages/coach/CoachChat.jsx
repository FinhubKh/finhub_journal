import { useEffect, useMemo, useRef, useState } from 'react';
import { LuCheck, LuCopy, LuX } from 'react-icons/lu';
import { loadCoachThread, sendCoachMessage } from '../../../api/coach';
import { buildChatStarters, chatErrorMessage, COACH_MAX_CHARS, parseAdvisorBlocks, periodLabel } from '../../../lib/coachView';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Textarea from '../../ui/Textarea';

const QUICK_COMMANDS = [
  {
    id: 'today',
    label: 'Check today',
    prompt: 'Review my closed trades today: net PnL, win rate, clustered setups, and whether I should keep trading or stop.',
  },
  {
    id: 'leaks',
    label: 'Top leaks',
    prompt: 'Rank my costliest behavioral execution leaks over the last 30 days with exact dollar impact and the #1 fix.',
  },
  {
    id: 'plan',
    label: 'Next plan',
    prompt: 'Give me a concrete pre-session game plan for my next session using my weekday edge, active focus rule, and upcoming high-impact news blackouts.',
  },
  {
    id: 'prop',
    label: 'Prop check',
    prompt: 'Run a prop-firm survival audit on my last 30 days: which checks pass, which fail, and what to fix first.',
  },
];

function MessageBubble({ message }) {
  const [copied, setCopied] = useState(false);

  if (message.role === 'user') {
    return <p className="co-bubble" data-role="user">{message.content}</p>;
  }

  async function copyReply() {
    try {
      await navigator.clipboard?.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }

  const blocks = parseAdvisorBlocks(message.content);
  return (
    <div className="co-bubble" data-role="assistant">
      <div className="co-bubble__content">
        {blocks.length ? blocks.map((b, i) => (
          b.type === 'ul'
            ? <ul key={i} className="co-bubble__list">{b.items.map((item, j) => <li key={j}>{item}</li>)}</ul>
            : <p key={i} className="co-bubble__p">{b.text}</p>
        )) : <p className="co-bubble__p">{message.content}</p>}
      </div>
      <button
        type="button"
        className="co-bubble__copy"
        aria-label={copied ? 'Copied' : 'Copy reply'}
        title={copied ? 'Copied' : 'Copy reply'}
        onClick={copyReply}
      >
        {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}

/**
 * autoFocus: move focus here (set when opened via trigger / "Ask about this"); onFocused clears it.
 * `wide` is desktop docked side-chat: focus goes to the message box there. On mobile/tablet drawer
 * it goes to the conversation log instead, so the virtual keyboard doesn't immediately cover the thread.
 */
export default function CoachChat({
  accountId,
  accountName = '',
  accounts = null,
  onAccountChange,
  language = 'en',
  onLanguageChange,
  languageBusy = false,
  thread,
  latestDebrief = null,
  queuedPrompt = null,
  onPromptConsumed,
  onThreadChange,
  onClose,
  autoFocus = false,
  onFocused,
  wide = false,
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

  const canSwitchAccounts = Array.isArray(accounts) && accounts.length > 1 && typeof onAccountChange === 'function';
  const scopeLabel = thread ? `Thread · ${periodLabel(thread)}` : '30d + live today';

  return (
    <GlassCard
      className="co-chatcard"
      title={thread ? `About ${periodLabel(thread)}` : 'Ask your AI Advisor'}
      actions={actions}
    >
      <div className="co-scope" aria-label="AI Advisor context">
        <div className="co-scope__left">
          {canSwitchAccounts ? (
            <select
              className="co-scope__select"
              aria-label="Account for AI Advisor chat"
              value={accountId}
              onChange={(e) => onAccountChange(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          ) : (
            accountName ? <span className="co-scope__pill">{accountName}</span> : null
          )}
          <span className="co-scope__meta">{scopeLabel}</span>
        </div>

        {typeof onLanguageChange === 'function' ? (
          <div className="co-lang" role="group" aria-label="Reply language">
            <button
              type="button"
              className="co-lang__opt"
              aria-pressed={language !== 'km'}
              disabled={languageBusy}
              onClick={() => onLanguageChange('en')}
            >
              EN
            </button>
            <button
              type="button"
              className="co-lang__opt"
              aria-pressed={language === 'km'}
              disabled={languageBusy}
              onClick={() => onLanguageChange('km')}
            >
              ខ្មែរ
            </button>
          </div>
        ) : null}
      </div>

      <div
        ref={msgsRef}
        className="co-msgs"
        role="log"
        aria-label={thread ? `Conversation about ${periodLabel(thread)}` : 'Conversation with your AI Advisor'}
        aria-busy={loading}
        tabIndex={-1}
      >
        {!loading && !messages.length && !typing ? (
          <p className="co-hint">Ask anything about your trading. Your AI Advisor reads your live trades today, 30-day behavioral leaks, notes, and debriefs.</p>
        ) : null}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
        {typing ? <p className="co-bubble co-typing" data-role="assistant">AI Advisor is analyzing…</p> : null}
      </div>

      {!messages.length && starters.length ? (
        <div className="co-starters">
          {starters.map((s) => (
            <button key={s} type="button" className="co-starter" disabled={busy} onClick={() => send(s)}>{s}</button>
          ))}
        </div>
      ) : null}

      <div className="co-cmds" role="group" aria-label="Quick AI Advisor checks">
        {QUICK_COMMANDS.map((cmd) => (
          <button
            key={cmd.id}
            type="button"
            className="co-cmd"
            disabled={busy}
            onClick={() => send(cmd.prompt)}
          >
            {cmd.label}
          </button>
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

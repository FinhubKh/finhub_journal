import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  LuArrowUp,
  LuCheck,
  LuCopy,
  LuPlus,
  LuSlash,
  LuSquare,
  LuX,
} from 'react-icons/lu';
import {
  getTradesByIds,
  listCoachThreads,
  loadCoachThread,
  streamCoachMessage,
} from '../../../api/coach';
import { useTradeModal } from '../../../context/TradeModalContext';
import {
  buildChatStarters,
  chatErrorMessage,
  COACH_MAX_CHARS,
  formatSignedUsd,
  periodLabel,
} from '../../../lib/coachView';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import AdvisorMarkdown from './AdvisorMarkdown';

const LOGO_SRC = '/image/logo.png';

const QUICK_COMMANDS = [
  {
    id: 'today',
    label: 'Check today’s session',
    prompt: 'Review my closed trades today: net PnL, win rate, clustered setups, and whether I should keep trading or stop.',
  },
  {
    id: 'leaks',
    label: 'Rank top 30d leaks',
    prompt: 'Rank my costliest behavioral execution leaks over the last 30 days with exact dollar impact and the #1 fix.',
  },
  {
    id: 'plan',
    label: 'Next session game plan',
    prompt: 'Give me a concrete pre-session game plan for my next session using my weekday edge, active focus rule, and upcoming high-impact news blackouts.',
  },
  {
    id: 'prop',
    label: 'Prop-firm survival audit',
    prompt: 'Run a prop-firm survival audit on my last 90 days: which checks pass, which fail, and what to fix first.',
  },
];

function SideRefTrades({ trades }) {
  const { open } = useTradeModal();
  if (!trades?.length) return null;
  async function openTrade(t) {
    try {
      const rows = await getTradesByIds([t.id]);
      if (rows[0]) open(rows[0]);
    } catch {
      /* ignore */
    }
  }
  return (
    <div className="co-reftrades">
      {trades.map((t) => {
        const tone = Number(t.pnl_usd) > 0 ? 'good' : Number(t.pnl_usd) < 0 ? 'bad' : 'neutral';
        return (
          <button key={t.id} type="button" className="co-reftrade" onClick={() => openTrade(t)}>
            <span className="co-reftrade__sym">{t.symbol}</span>
            <span className="co-reftrade__pnl" data-tone={tone}>{formatSignedUsd(t.pnl_usd)}</span>
          </button>
        );
      })}
    </div>
  );
}

function SideBubble({ message }) {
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

  const streaming = Boolean(message.streaming);
  return (
    <div className="co-bubble" data-role="assistant">
      {message.tools?.length ? (
        <div className="co-tools">
          {message.tools.map((t, i) => (
            <span key={`${t.name}:${i}`} className="co-tool-pill" data-state={t.state || 'done'}>
              {t.state === 'start' ? <span className="co-tool-dot" aria-hidden="true" /> : <LuCheck aria-hidden="true" />}
              <span>{t.label}</span>
            </span>
          ))}
        </div>
      ) : null}

      {streaming && !message.content ? (
        <p className="co-msg__status">{message.statusText || 'Thinking…'}</p>
      ) : (
        <AdvisorMarkdown text={message.content} streaming={streaming} />
      )}

      <SideRefTrades trades={message.referencedTrades} />

      {!streaming && message.content ? (
        <button
          type="button"
          className="co-bubble__copy"
          aria-label={copied ? 'Copied' : 'Copy reply'}
          onClick={copyReply}
        >
          {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      ) : null}
    </div>
  );
}

/**
 * Global docked side-chat (`⌘J`) / mobile drawer powered by the streaming tool-calling Copilot engine.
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
  const [threads, setThreads] = useState([]);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const msgsRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);
  const slashRef = useRef(null);
  const slashId = useId();
  const localSeq = useRef(0);
  const debriefId = thread?.id || null;

  useEffect(() => {
    let alive = true;
    setActiveThreadId(null);
    setMessages([]);
    setError('');
    listCoachThreads(accountId).then((rows) => alive && setThreads(rows));
    return () => {
      alive = false;
      abortRef.current?.abort();
    };
  }, [accountId]);

  useEffect(() => {
    if (!activeThreadId && !debriefId) {
      setMessages([]);
      setLoading(false);
      return undefined;
    }
    let alive = true;
    setLoading(true);
    setError('');
    loadCoachThread({ accountId, threadId: activeThreadId, debriefId: activeThreadId ? null : debriefId })
      .then((rows) => alive && setMessages(rows))
      .catch((e) => alive && setError(chatErrorMessage(e)))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [accountId, activeThreadId, debriefId]);

  useEffect(() => {
    const el = msgsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    if (!autoFocus) return;
    (wide ? inputRef : msgsRef).current?.focus();
    onFocused?.();
  }, [autoFocus, wide, onFocused]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setMessages((prev) => prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)));
  }, []);

  const send = useCallback(async (raw) => {
    const message = String(raw || '').trim();
    if (!message || streaming) return;
    const controller = new AbortController();
    abortRef.current = controller;
    localSeq.current += 1;
    const uId = `su-${localSeq.current}`;
    const aId = `sa-${localSeq.current}`;
    const isNew = !activeThreadId && !debriefId;

    setStreaming(true);
    setError('');
    setText('');
    setMessages((prev) => [
      ...prev,
      { id: uId, role: 'user', content: message },
      { id: aId, role: 'assistant', content: '', streaming: true, statusText: 'Thinking…', tools: [], referencedTrades: [] },
    ]);

    try {
      const done = await streamCoachMessage({
        accountId,
        debriefId: activeThreadId ? null : debriefId,
        threadId: activeThreadId,
        newThread: isNew,
        message,
        signal: controller.signal,
        onEvent: (eventName, payload) => {
          if (eventName === 'thread' && payload?.thread?.id) {
            setActiveThreadId(payload.thread.id);
            if (payload.thread.title) {
              setThreads((prev) => (prev.some((t) => t.id === payload.thread.id) ? prev : [payload.thread, ...prev]));
            }
          } else if (eventName === 'status' && payload?.text) {
            setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, statusText: payload.text } : m)));
          } else if (eventName === 'tool' && payload?.name) {
            setMessages((prev) => prev.map((m) => {
              if (m.id !== aId) return m;
              const list = [...(m.tools || [])];
              const idx = list.findIndex((t) => t.name === payload.name && t.label === payload.label);
              if (idx >= 0) list[idx] = { ...list[idx], state: payload.state };
              else list.push({ name: payload.name, label: payload.label, state: payload.state });
              return { ...m, tools: list, statusText: payload.label };
            }));
          } else if (eventName === 'delta' && typeof payload?.text === 'string') {
            setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, content: `${m.content}${payload.text}` } : m)));
          } else if (eventName === 'trades' && Array.isArray(payload?.trades)) {
            setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, referencedTrades: payload.trades } : m)));
          }
        },
      });
      if (done?.threadId && done.threadId !== activeThreadId) {
        setActiveThreadId(done.threadId);
      }
      setMessages((prev) => prev.map((m) => (
        m.id === aId
          ? { ...m, content: done?.reply || m.content, streaming: false, referencedTrades: done?.referencedTrades?.length ? done.referencedTrades : m.referencedTrades }
          : m
      )));
    } catch (e) {
      if (e?.name === 'AbortError') {
        setMessages((prev) => prev.map((m) => (m.id === aId ? { ...m, streaming: false } : m)).filter((m) => !(m.id === aId && !m.content)));
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== uId && m.id !== aId));
        setText(message);
        setError(chatErrorMessage(e));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }, [accountId, activeThreadId, debriefId, streaming]);

  useEffect(() => {
    if (!queuedPrompt?.text || loading || streaming) return;
    const textToSend = queuedPrompt.text;
    onPromptConsumed?.();
    setActiveThreadId(null);
    setMessages([]);
    send(textToSend);
  }, [queuedPrompt, loading, streaming, onPromptConsumed, send]);

  function newChat() {
    if (streaming) stop();
    onThreadChange?.(null);
    setActiveThreadId(null);
    setMessages([]);
    setError('');
    inputRef.current?.focus();
  }

  function pickSlash(prompt) {
    try {
      slashRef.current?.hidePopover?.();
    } catch {
      /* ignore */
    }
    send(prompt);
  }

  const starters = useMemo(() => buildChatStarters(thread, latestDebrief), [thread, latestDebrief]);
  const canSwitchAccounts = Array.isArray(accounts) && accounts.length > 1 && typeof onAccountChange === 'function';

  return (
    <GlassCard
      className="co-chatcard"
      title={(
        <span className="co-sidehead-title">
          <img src={LOGO_SRC} alt="" width={20} height={20} decoding="async" className="co-sidehead-logo" aria-hidden="true" />
          <span>{thread ? periodLabel(thread) : 'AI Copilot'}</span>
        </span>
      )}
      actions={(
        <>
          <IconButton label="New conversation" onClick={newChat}><LuPlus /></IconButton>
          {onClose ? <IconButton label="Close AI Advisor chat" onClick={onClose}><LuX /></IconButton> : null}
        </>
      )}
    >
      <div className="co-scope" aria-label="Copilot context">
        <div className="co-scope__left">
          {canSwitchAccounts ? (
            <select
              className="co-scope__select"
              aria-label="Account for Copilot"
              value={accountId}
              onChange={(e) => onAccountChange(e.target.value)}
            >
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ) : (
            accountName ? <span className="co-scope__pill">{accountName}</span> : null
          )}

          {threads.length ? (
            <select
              className="co-scope__select"
              aria-label="Conversation history"
              value={activeThreadId || ''}
              onChange={(e) => {
                if (streaming) stop();
                onThreadChange?.(null);
                setActiveThreadId(e.target.value || null);
              }}
            >
              <option value="">New chat</option>
              {threads.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          ) : null}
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
        aria-live="polite"
        aria-label="Conversation with AI Copilot"
        aria-busy={loading || streaming}
        tabIndex={-1}
      >
        {!loading && !messages.length ? (
          <div className="co-side-empty">
            <p className="co-hint">Ask anything across any date range, symbol, setup, or execution leak.</p>
            {starters.length ? (
              <div className="co-starters">
                {starters.map((s) => (
                  <button key={s} type="button" className="co-starter" disabled={streaming} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {messages.map((m) => <SideBubble key={m.id} message={m} />)}
      </div>

      {error ? <p className="co-error" role="alert">{error}</p> : null}

      <form className="co-composer co-composer--compact" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <button
          type="button"
          className="co-composer__slash"
          popoverTarget={slashId}
          aria-label="Quick desk checks"
          title="Quick checks"
          disabled={streaming}
        >
          <LuSlash aria-hidden="true" />
        </button>

        <div id={slashId} ref={slashRef} popover="auto" className="co-popover co-slash-pop">
          <p className="co-popover__label">Quick desk checks</p>
          {QUICK_COMMANDS.map((cmd) => (
            <button key={cmd.id} type="button" className="co-popover__item" onClick={() => pickSlash(cmd.prompt)}>
              {cmd.label}
            </button>
          ))}
        </div>

        <textarea
          ref={inputRef}
          rows={1}
          className="co-composer__input"
          value={text}
          maxLength={COACH_MAX_CHARS}
          placeholder="Ask Copilot…"
          aria-label="Message your AI Advisor"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              send(text);
            }
          }}
        />

        <div className="co-composer__right">
          {streaming ? (
            <button type="button" className="co-send co-send--stop" aria-label="Stop generating" onClick={stop}>
              <LuSquare aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className="co-send" aria-label="Send message" disabled={!text.trim()}>
              <LuArrowUp aria-hidden="true" />
            </button>
          )}
        </div>
      </form>
    </GlassCard>
  );
}

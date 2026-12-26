import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  LuActivity,
  LuArrowUp,
  LuCheck,
  LuCompass,
  LuCopy,
  LuMessageSquare,
  LuPanelLeft,
  LuPlus,
  LuRefreshCw,
  LuShieldCheck,
  LuSlash,
  LuSquare,
  LuTrash2,
  LuTriangleAlert,
  LuX,
} from 'react-icons/lu';
import {
  deleteCoachThread,
  getTradesByIds,
  listCoachThreads,
  loadCoachThread,
  streamCoachMessage,
} from '../../../api/coach';
import { useTradeModal } from '../../../context/TradeModalContext';
import {
  chatErrorMessage,
  COACH_MAX_CHARS,
  formatRelativeTime,
  formatSignedUsd,
} from '../../../lib/coachView';
import Skeleton from '../../ui/Skeleton';
import AdvisorMarkdown from './AdvisorMarkdown';

const LOGO_SRC = '/image/logo.png';

const PROMPT_CARDS = [
  {
    id: 'today',
    icon: LuActivity,
    title: 'Review today’s trades',
    subtitle: 'Net PnL, win rate, leaks, and stop/continue check',
    prompt: 'Review my closed trades today: net PnL, win rate, clustered setups, any behavioral leaks, and whether I should keep trading or stop.',
  },
  {
    id: 'leaks',
    icon: LuTriangleAlert,
    title: 'Find my costliest leaks',
    subtitle: 'Revenge entries, overtrading, lot spikes, and news hits',
    prompt: 'Rank my costliest behavioral execution leaks over the last 30 days with exact dollar impact and the #1 concrete fix.',
  },
  {
    id: 'edges',
    icon: LuCompass,
    title: 'Best vs worst setups',
    subtitle: 'What to scale up and what to cut over the last 90 days',
    prompt: 'Compare my best winning setups against my costliest bleeders over the last 90 days in a concise table and tell me what to cut.',
  },
  {
    id: 'prop',
    icon: LuShieldCheck,
    title: 'Prop-firm readiness check',
    subtitle: 'Consistency, drawdown, loss streaks, and risk control',
    prompt: 'Run a prop-firm survival audit on my last 90 days: which checks pass, which fail, and the exact rule to fix first.',
  },
];

const SLASH_COMMANDS = [
  ...PROMPT_CARDS.map(({ id, title, prompt }) => ({ id, label: title, prompt })),
  {
    id: 'plan',
    label: 'Next session game plan',
    prompt: 'Build a concrete pre-session game plan for my next session using my weekday edge, active focus rule, and upcoming high-impact news blackouts.',
  },
  {
    id: 'worst',
    label: 'Inspect my 5 worst losses',
    prompt: 'Pull my 5 worst losing trades from the last 90 days and identify the common execution or risk mistake behind them.',
  },
];

function ReferencedTrades({ trades }) {
  const { open } = useTradeModal();
  const [openingId, setOpeningId] = useState(null);

  if (!trades?.length) return null;

  async function openTrade(summary) {
    setOpeningId(summary.id);
    try {
      const rows = await getTradesByIds([summary.id]);
      if (rows[0]) open(rows[0]);
    } catch {
      /* ignore */
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="co-reftrades" role="group" aria-label="Referenced trades">
      {trades.map((t) => {
        const tone = Number(t.pnl_usd) > 0 ? 'good' : Number(t.pnl_usd) < 0 ? 'bad' : 'neutral';
        return (
          <button
            key={t.id}
            type="button"
            className="co-reftrade"
            disabled={openingId === t.id}
            onClick={() => openTrade(t)}
          >
            <span className="co-reftrade__sym">{t.symbol}</span>
            <span className="co-reftrade__date">{String(t.date || '').slice(5)}</span>
            <span className="co-reftrade__pnl" data-tone={tone}>{formatSignedUsd(t.pnl_usd)}</span>
          </button>
        );
      })}
    </div>
  );
}

function ToolBadges({ tools }) {
  if (!tools?.length) return null;
  return (
    <div className="co-tools" aria-label="Data checked">
      {tools.map((t, idx) => (
        <span key={`${t.name}:${idx}`} className="co-tool-pill" data-state={t.state || 'done'}>
          {t.state === 'start' ? <span className="co-tool-dot" aria-hidden="true" /> : <LuCheck aria-hidden="true" />}
          <span>{t.label}</span>
        </span>
      ))}
    </div>
  );
}

function AssistantMessage({ message, isLast, busy, onRegenerate }) {
  const [copied, setCopied] = useState(false);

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
    <article className="co-msg co-msg--assistant" aria-label="AI Advisor response">
      <div className="co-msg__avatar" aria-hidden="true">
        <img src={LOGO_SRC} alt="" width={30} height={30} decoding="async" />
      </div>
      <div className="co-msg__body">
        <ToolBadges tools={message.tools} />
        {streaming && !message.content ? (
          <p className="co-msg__status">{message.statusText || 'Analyzing your trades…'}</p>
        ) : (
          <AdvisorMarkdown text={message.content} streaming={streaming} />
        )}
        <ReferencedTrades trades={message.referencedTrades} />
        {!streaming && message.content ? (
          <div className="co-msg__actions">
            <button type="button" className="co-msg__act" onClick={copyReply}>
              {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
            {isLast && !busy && onRegenerate ? (
              <button type="button" className="co-msg__act" onClick={onRegenerate}>
                <LuRefreshCw aria-hidden="true" />
                <span>Regenerate</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Pure Chat-Only AI Advisor Workspace:
 * Minimal conversation sidebar + full-height streaming Markdown chat with live tool calling.
 */
export default function CopilotWorkspace({
  accountId,
  accountName = '',
  accounts = null,
  onAccountChange,
  language = 'en',
  onLanguageChange,
  languageBusy = false,
}) {
  const [threads, setThreads] = useState([]);
  const [threadsLoading, setThreadsLoading] = useState(true);
  const [activeThreadId, setActiveThreadId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [text, setText] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [railOpen, setRailOpen] = useState(false);

  const abortRef = useRef(null);
  const msgsRef = useRef(null);
  const inputRef = useRef(null);
  const slashPopoverRef = useRef(null);
  const slashId = useId();
  const seqRef = useRef(0);

  // Load saved threads when account switches
  useEffect(() => {
    let alive = true;
    setThreadsLoading(true);
    setActiveThreadId(null);
    setMessages([]);
    setError('');
    listCoachThreads(accountId).then((rows) => {
      if (!alive) return;
      setThreads(rows);
      setThreadsLoading(false);
    });
    return () => {
      alive = false;
      abortRef.current?.abort();
    };
  }, [accountId]);

  // Load messages when selecting an existing thread
  useEffect(() => {
    if (!activeThreadId) {
      setMessages([]);
      setMsgsLoading(false);
      return undefined;
    }
    let alive = true;
    setMsgsLoading(true);
    setError('');
    loadCoachThread({ accountId, threadId: activeThreadId })
      .then((rows) => alive && setMessages(rows))
      .catch((e) => alive && setError(chatErrorMessage(e)))
      .finally(() => alive && setMsgsLoading(false));
    return () => { alive = false; };
  }, [accountId, activeThreadId]);

  useEffect(() => {
    const el = msgsRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const stopGeneration = useCallback(() => {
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
    seqRef.current += 1;
    const userMsgId = `u-${seqRef.current}`;
    const asstMsgId = `a-${seqRef.current}`;
    const isNewThread = !activeThreadId;

    setStreaming(true);
    setError('');
    setText('');
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: message },
      { id: asstMsgId, role: 'assistant', content: '', streaming: true, statusText: 'Thinking…', tools: [], referencedTrades: [] },
    ]);

    let resolvedThreadId = activeThreadId;

    try {
      const done = await streamCoachMessage({
        accountId,
        threadId: activeThreadId,
        newThread: isNewThread,
        message,
        signal: controller.signal,
        onEvent: (eventName, payload) => {
          if (eventName === 'thread' && payload?.thread?.id) {
            resolvedThreadId = payload.thread.id;
            if (payload.thread.title) {
              setThreads((prev) => (prev.some((t) => t.id === payload.thread.id) ? prev : [payload.thread, ...prev]));
            }
          } else if (eventName === 'status' && payload?.text) {
            setMessages((prev) => prev.map((m) => (m.id === asstMsgId ? { ...m, statusText: payload.text } : m)));
          } else if (eventName === 'tool' && payload?.name) {
            setMessages((prev) => prev.map((m) => {
              if (m.id !== asstMsgId) return m;
              const list = [...(m.tools || [])];
              const idx = list.findIndex((t) => t.name === payload.name && t.label === payload.label);
              if (idx >= 0) list[idx] = { ...list[idx], state: payload.state };
              else list.push({ name: payload.name, label: payload.label, state: payload.state });
              return { ...m, tools: list, statusText: payload.label };
            }));
          } else if (eventName === 'delta' && typeof payload?.text === 'string') {
            setMessages((prev) => prev.map((m) => (
              m.id === asstMsgId ? { ...m, content: `${m.content}${payload.text}` } : m
            )));
          } else if (eventName === 'trades' && Array.isArray(payload?.trades)) {
            setMessages((prev) => prev.map((m) => (
              m.id === asstMsgId ? { ...m, referencedTrades: payload.trades } : m
            )));
          }
        },
      });

      const finalThreadId = done?.threadId || resolvedThreadId;
      if (finalThreadId && finalThreadId !== activeThreadId) {
        setActiveThreadId(finalThreadId);
      }
      setMessages((prev) => prev.map((m) => (
        m.id === asstMsgId
          ? {
              ...m,
              content: done?.reply || m.content,
              streaming: false,
              referencedTrades: done?.referencedTrades?.length ? done.referencedTrades : m.referencedTrades,
            }
          : m
      )));
      if (finalThreadId) {
        setThreads((prev) => {
          const nowIso = new Date().toISOString();
          const exists = prev.find((t) => t.id === finalThreadId);
          if (exists) {
            return [{ ...exists, updated_at: nowIso }, ...prev.filter((t) => t.id !== finalThreadId)];
          }
          if (done?.threadTitle) {
            return [{ id: finalThreadId, title: done.threadTitle, updated_at: nowIso }, ...prev];
          }
          return prev;
        });
      }
    } catch (e) {
      if (e?.name === 'AbortError') {
        setMessages((prev) => prev
          .map((m) => (m.id === asstMsgId ? { ...m, streaming: false } : m))
          .filter((m) => !(m.id === asstMsgId && !m.content)));
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== userMsgId && m.id !== asstMsgId));
        setText(message);
        setError(chatErrorMessage(e));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }, [accountId, activeThreadId, streaming]);

  function startNewChat() {
    if (streaming) stopGeneration();
    setActiveThreadId(null);
    setMessages([]);
    setError('');
    setRailOpen(false);
    inputRef.current?.focus();
  }

  function selectThread(thread) {
    if (streaming) stopGeneration();
    setActiveThreadId(thread.id);
    setRailOpen(false);
  }

  async function removeThread(e, id) {
    e.stopPropagation();
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeThreadId === id) {
      setActiveThreadId(null);
      setMessages([]);
    }
    try {
      await deleteCoachThread(id);
    } catch {
      /* ignore */
    }
  }

  function handleRegenerate() {
    if (streaming) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser?.content) send(lastUser.content);
  }

  function pickSlash(prompt) {
    try {
      slashPopoverRef.current?.hidePopover?.();
    } catch {
      /* ignore */
    }
    send(prompt);
  }

  const lastAssistantIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  }, [messages]);

  const showEmpty = !msgsLoading && messages.length === 0;
  const canSwitchAccounts = Array.isArray(accounts) && accounts.length > 1 && typeof onAccountChange === 'function';

  return (
    <div className="co-copilot">
      {/* Clean Conversation History Rail */}
      <aside className={`co-rail${railOpen ? ' is-open' : ''}`} aria-label="Conversations">
        <div className="co-rail__top">
          <button type="button" className="co-newbtn" onClick={startNewChat}>
            <LuPlus aria-hidden="true" />
            <span>New chat</span>
          </button>
          <button
            type="button"
            className="co-rail__close"
            aria-label="Close sidebar"
            onClick={() => setRailOpen(false)}
          >
            <LuX aria-hidden="true" />
          </button>
        </div>

        <div className="co-threads">
          <p className="co-threads__head">Chats</p>
          {threadsLoading ? (
            <div className="co-threads__skel">
              <Skeleton height={34} />
              <Skeleton height={34} />
            </div>
          ) : !threads.length ? (
            <p className="co-threads__empty">Your conversations will appear here.</p>
          ) : (
            <ul className="co-threads__list">
              {threads.map((t) => (
                <li key={t.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    className={`co-thread${activeThreadId === t.id ? ' is-active' : ''}`}
                    onClick={() => selectThread(t)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectThread(t);
                      }
                    }}
                  >
                    <LuMessageSquare className="co-thread__ic" aria-hidden="true" />
                    <div className="co-thread__text">
                      <span className="co-thread__title">{t.title}</span>
                      <span className="co-thread__time">{formatRelativeTime(t.updated_at || t.created_at)}</span>
                    </div>
                    <button
                      type="button"
                      className="co-thread__del"
                      aria-label={`Delete ${t.title}`}
                      title="Delete conversation"
                      onClick={(e) => removeThread(e, t.id)}
                    >
                      <LuTrash2 aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {railOpen ? <div className="co-rail-scrim" onClick={() => setRailOpen(false)} aria-hidden="true" /> : null}

      {/* Main Chat Canvas */}
      <section className="co-canvas" aria-label="AI Advisor chat">
        <div className="co-canvas__bar">
          <div className="co-canvas__bleft">
            <button
              type="button"
              className="co-rail-toggle"
              aria-label="Toggle chats"
              onClick={() => setRailOpen((v) => !v)}
            >
              <LuPanelLeft aria-hidden="true" />
              <span>Chats</span>
            </button>

            {canSwitchAccounts ? (
              <select
                className="co-scope__select"
                aria-label="Trading account"
                value={accountId}
                onChange={(e) => onAccountChange(e.target.value)}
              >
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            ) : (
              <span className="co-canvas__scope">{accountName || 'Active account'}</span>
            )}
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

        <div ref={msgsRef} className="co-stream" role="log" aria-live="polite" aria-busy={msgsLoading || streaming}>
          <div className="co-stream__inner">
            {msgsLoading ? <Skeleton height={180} /> : null}

            {showEmpty ? (
              <div className="co-welcome">
                <div className="co-welcome__badge" aria-hidden="true">
                  <img src={LOGO_SRC} alt="" width={48} height={48} decoding="async" />
                </div>
                <h2 className="co-welcome__title">Ask your AI Advisor</h2>
                <p className="co-welcome__sub">
                  Ask anything about your trades, win rate, execution leaks, setups, or any date range.
                </p>

                <div className="co-prompt-grid">
                  {PROMPT_CARDS.map((card) => {
                    const Icon = card.icon;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        className="co-prompt-card"
                        disabled={streaming}
                        onClick={() => send(card.prompt)}
                      >
                        <span className="co-prompt-card__ic" aria-hidden="true"><Icon /></span>
                        <span className="co-prompt-card__title">{card.title}</span>
                        <span className="co-prompt-card__sub">{card.subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {messages.map((m, idx) => (
              m.role === 'user' ? (
                <div key={m.id} className="co-msg co-msg--user">
                  <p className="co-user-pill">{m.content}</p>
                </div>
              ) : (
                <AssistantMessage
                  key={m.id}
                  message={m}
                  isLast={idx === lastAssistantIdx}
                  busy={streaming}
                  onRegenerate={handleRegenerate}
                />
              )
            ))}
          </div>
        </div>

        {/* Bottom Unified Composer */}
        <div className="co-composer-wrap">
          <div className="co-composer-inner">
            {error ? <p className="co-error co-composer-err" role="alert">{error}</p> : null}

            <form
              className="co-composer"
              onSubmit={(e) => {
                e.preventDefault();
                send(text);
              }}
            >
              <button
                type="button"
                className="co-composer__slash"
                popoverTarget={slashId}
                aria-label="Quick prompts"
                title="Quick prompts"
                disabled={streaming}
              >
                <LuSlash aria-hidden="true" />
              </button>

              <div id={slashId} ref={slashPopoverRef} popover="auto" className="co-popover co-slash-pop">
                <p className="co-popover__label">Quick checks</p>
                {SLASH_COMMANDS.map((cmd) => (
                  <button
                    key={cmd.id}
                    type="button"
                    className="co-popover__item"
                    onClick={() => pickSlash(cmd.prompt)}
                  >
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
                placeholder="Ask about your trades, leaks, edge, or any date range…"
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
                {text.length > COACH_MAX_CHARS * 0.75 ? (
                  <span className="co-count">{text.length}/{COACH_MAX_CHARS}</span>
                ) : null}
                {streaming ? (
                  <button
                    type="button"
                    className="co-send co-send--stop"
                    aria-label="Stop generating"
                    title="Stop generating"
                    onClick={stopGeneration}
                  >
                    <LuSquare aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="co-send"
                    aria-label="Send message"
                    disabled={!text.trim()}
                  >
                    <LuArrowUp aria-hidden="true" />
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}

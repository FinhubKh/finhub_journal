import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LuActivity, LuArrowUpRight, LuCheck, LuChevronDown, LuCircle, LuEye, LuEyeOff, LuLock, LuLockOpen, LuMagnet, LuMaximize2, LuMinimize2,
  LuMinus, LuMousePointer2, LuPanelRightClose, LuPanelRightOpen, LuPencil, LuPlus, LuRuler, LuSquare, LuTrash2, LuTriangle, LuType, LuX,
} from 'react-icons/lu';
import { getUserId } from '../../../api/auth';
import { useOptionalAppData } from '../../../context/AppDataContext';
import { useTheme } from '../../../context/ThemeContext';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import useKlineChart from '../../../hooks/useKlineChart';
import { CHART_SYMBOLS, DEFAULT_CHART_SYMBOL, DEFAULT_TIMEFRAME, TIMEFRAMES, chartSymbol, isChartSymbol, isLiveSymbol, isTimeframe } from '../../../lib/chart/markets';
import { symbolMatchesChart } from '../../../lib/terminalRisk';
import useChartTokens from '../../lib/useChartTokens';
import { IconButton } from '../../ui/IconButton';
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from '../../ui/Menu';
import Seg from '../../ui/Seg';
import OrderTicketPanel from './OrderTicketPanel';
import PositionsDock from './PositionsDock';
import TerminalUnlockModal from './TerminalUnlockModal';
import useTradingTerminal from './useTradingTerminal';
import './chart.css';

const TOOL_GROUPS = [
  { id: 'lines', label: 'Lines', icon: <LuMinus />, tools: [
    ['segment', 'Trend line'], ['rayLine', 'Ray'], ['straightLine', 'Extended line'], ['horizontalStraightLine', 'Horizontal line'],
    ['verticalStraightLine', 'Vertical line'], ['horizontalRayLine', 'Horizontal ray'], ['priceLine', 'Price line'],
    ['parallelStraightLine', 'Parallel channel'], ['priceChannelLine', 'Price channel'], ['arrow', 'Arrow'],
  ] },
  { id: 'fib', label: 'Fibonacci', icon: <LuRuler />, tools: [['fibonacciLine', 'Fib retracement'], ['fibExtension', 'Fib extension']] },
  { id: 'shapes', label: 'Shapes', icon: <LuSquare />, tools: [
    ['rect', 'Rectangle'], ['circle', 'Circle'], ['ellipse', 'Ellipse'], ['triangle', 'Triangle'],
  ] },
  { id: 'brush', label: 'Brush', icon: <LuPencil />, tools: [['brush', 'Brush']] },
  { id: 'text', label: 'Annotation', icon: <LuType />, tools: [['text', 'Text'], ['simpleAnnotation', 'Annotation'], ['simpleTag', 'Tag']] },
  { id: 'measure', label: 'Position & measure', icon: <LuArrowUpRight />, tools: [
    ['longPosition', 'Long position'], ['shortPosition', 'Short position'], ['priceRange', 'Price range'], ['dateRange', 'Date range'], ['measure', 'Measure'],
  ] },
];

const CHART_TYPES = [
  { id: 'candle_solid', label: 'Candles' },
  { id: 'line', label: 'Line' },
  { id: 'area', label: 'Area' },
];
const INDICATORS = ['MA', 'EMA', 'BOLL', 'RSI', 'MACD'];
const COLORS = ['#0f9f6e', '#2563eb', '#0d9488', '#22a06b', '#f59e0b', '#e5484d', '#ec4899', '#9ca3af'];
const STATUS_TEXT = { idle: '', saving: 'Saving…', saved: 'Saved', local: 'Saved on this device', error: 'Save failed (kept on this device)' };

function readParams() {
  const q = new URLSearchParams(window.location.search);
  const sym = q.get('symbol');
  const tf = q.get('tf');
  return { symbol: isChartSymbol(sym) ? sym : DEFAULT_CHART_SYMBOL, tf: isTimeframe(tf) ? tf : DEFAULT_TIMEFRAME };
}

export default function ChartPage() {
  const initial = useMemo(readParams, []);
  const [symbolId, setSymbolId] = useState(initial.symbol);
  const [tfId, setTfId] = useState(initial.tf);
  const [full, setFull] = useState(false);
  const [openGroup, setOpenGroup] = useState(null);
  const [unlockModal, setUnlockModal] = useState({ open: false, mode: 'unlock', accountId: '' });
  const [ticketOpen, setTicketOpen] = useState(true);
  const [confirmEnabled, setConfirmEnabled] = useState(true);
  const [topSlot, setTopSlot] = useState(null);
  const bodyRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    setTopSlot(document.getElementById('v2-top-terminal-slot'));
  }, []);
  const appData = useOptionalAppData();
  const { isDark } = useTheme();
  const tokens = useChartTokens();
  const c = useKlineChart({ containerRef, symbolId, tfId, userId: getUserId(), tokens, isDark });
  const newsBriefAccountId = appData?.activeAccountId || appData?.tradingAccounts?.[0]?.id || '';
  const term = useTradingTerminal({ symbolId, newsBriefAccountId });
  const sym = chartSymbol(symbolId);

  function openAccountModal(mode = 'unlock', accountId = '') {
    void term.refreshHealth();
    setUnlockModal({ open: true, mode, accountId });
  }

  // Sync live MT5 open positions & pending orders onto KLineChart as non-persistent lines
  const positionLines = useMemo(() => {
    if (!term.connected) return [];
    const lines = [];
    for (const pos of term.positions) {
      if (!symbolMatchesChart(pos.symbol, symbolId)) continue;
      const pnl = Number(pos.profit || 0);
      const pnlStr = `${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)}`;
      lines.push({
        id: `pos_${pos.ticket}_entry`,
        price: pos.price_open,
        color: pos.side === 'buy' ? '#1f8a4c' : '#c2412d',
        dashed: false,
        label: `${pos.side.toUpperCase()} ${Number(pos.volume).toFixed(2)} · ${pnlStr}`,
      });
      if (pos.sl > 0) {
        lines.push({
          id: `pos_${pos.ticket}_sl`,
          price: pos.sl,
          color: '#e5484d',
          dashed: true,
          label: `SL ${pos.sl}`,
        });
      }
      if (pos.tp > 0) {
        lines.push({
          id: `pos_${pos.ticket}_tp`,
          price: pos.tp,
          color: '#22a06b',
          dashed: true,
          label: `TP ${pos.tp}`,
        });
      }
    }
    for (const ord of term.orders) {
      if (!symbolMatchesChart(ord.symbol, symbolId)) continue;
      lines.push({
        id: `ord_${ord.ticket}_entry`,
        price: ord.price_open,
        color: '#d97706',
        dashed: true,
        label: `${String(ord.order_type || '').replace('_', ' ').toUpperCase()} ${Number(ord.volume).toFixed(2)}`,
      });
    }
    return lines;
  }, [term.connected, term.positions, term.orders, symbolId]);

  useEffect(() => {
    if (!c.ready) return;
    c.syncPositionLines(positionLines);
  }, [c.ready, c.syncPositionLines, positionLines, symbolId]);

  // When unlocked on MT5 Trade Terminal, feed live broker Bid into the chart as a fallback
  // if the chart relay is offline or for symbols without a live relay stream.
  useEffect(() => {
    if (!c.ready || !term.connected || c.feedStatus === 'live') return;
    const bid = Number(term.quote?.bid);
    const qSym = term.quote?.symbol || term.quote?.broker_symbol;
    if (bid > 0 && qSym && symbolMatchesChart(qSym, symbolId)) {
      c.pushLiveTick(symbolId, bid, Date.now());
    }
  }, [c.ready, c.feedStatus, c.pushLiveTick, term.connected, term.quote, symbolId]);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('symbol', symbolId);
    url.searchParams.set('tf', tfId);
    window.history.replaceState(null, '', url);
  }, [symbolId, tfId]);

  useEffect(() => {
    if (!openGroup) return undefined;
    const onDown = (e) => {
      if (!e.target.closest?.('.kc__fly, .kc__tools')) setOpenGroup(null);
    };
    const onKey = (e) => e.key === 'Escape' && setOpenGroup(null);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openGroup]);

  useEffect(() => {
    if (!full) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && setFull(false);
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [full]);

  const activeTermAccount = useMemo(
    () => term.terminalAccounts.find((a) => a.id === term.session?.terminalAccountId) || null,
    [term.terminalAccounts, term.session?.terminalAccountId],
  );
  const activeBrokerLogo = useMemo(
    () => resolveBrokerLogo(
      activeTermAccount?.broker || term.account?.company || '',
      term.session?.server || term.account?.server || activeTermAccount?.server || '',
    ),
    [activeTermAccount, term.account, term.session],
  );
  const firstSavedLogo = useMemo(
    () => (term.terminalAccounts[0]
      ? resolveBrokerLogo(term.terminalAccounts[0].broker, term.terminalAccounts[0].server)
      : ''),
    [term.terminalAccounts],
  );

  const floatingProfit = Number(term.account?.profit || 0);
  const liveEquity = Number(term.account?.equity);
  const acctCurrency = term.account?.currency || 'USD';
  const currencyPrefix = acctCurrency === 'USD' ? '$' : `${acctCurrency} `;

  const accountDropdown = (
    <Menu
      label="MT5 Trade Account"
      align="end"
      className="kc__acctmenu"
      trigger={
        term.connected ? (
          <span className="kc__termpill kc__termpill--live">
            <span className="kc-broker-ava kc-broker-ava--sm">
              <img src={activeBrokerLogo} alt="" />
            </span>
            <span className="kc__termpill-name">{term.session?.accountName || `MT5 ${term.account?.login || ''}`}</span>
            <span className="kc__termpill-sep" aria-hidden="true" />
            <strong className={`kc__termpill-pnl ${floatingProfit > 0 ? 'is-good' : floatingProfit < 0 ? 'is-bad' : ''}`}>
              {floatingProfit >= 0 ? '+' : '-'}{currencyPrefix}{Math.abs(floatingProfit).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
            <LuChevronDown className="kc__termpill-chev" aria-hidden="true" />
          </span>
        ) : (
          <span className="kc__termpill">
            {firstSavedLogo ? (
              <span className="kc-broker-ava kc-broker-ava--sm">
                <img src={firstSavedLogo} alt="" />
              </span>
            ) : (
              <LuActivity aria-hidden="true" />
            )}
            <span>Trade MT5</span>
            {term.terminalAccounts.length ? (
              <span className="kc__termpill-count">{term.terminalAccounts.length}</span>
            ) : null}
            <LuChevronDown className="kc__termpill-chev" aria-hidden="true" />
          </span>
        )
      }
    >
      <div className="kc-acct-head">
        <span>MT5 Trade Accounts</span>
        {term.connected ? (
          <span className="kc-acct-head__badge">Connected</span>
        ) : term.poolHealth?.ok ? (
          <span className="kc-acct-head__meta">{term.poolHealth.available_slots}/{term.poolHealth.max_slots} slots</span>
        ) : null}
      </div>
      <div className="kc-acct-list">
        {term.terminalAccounts.length ? (
          term.terminalAccounts.map((acc) => {
            const isCurrent = term.connected && term.session?.terminalAccountId === acc.id;
            const logo = resolveBrokerLogo(acc.broker, acc.server);
            const badgeMode = isCurrent && term.account?.trade_mode && term.account.trade_mode !== 'unknown'
              ? String(term.account.trade_mode).toLowerCase()
              : String(acc.account_type || 'live').toLowerCase();
            return (
              <button
                key={acc.id}
                type="button"
                role="menuitemradio"
                aria-checked={isCurrent}
                className={`v2-menu__item kc-acct-card${isCurrent ? ' is-current' : ''}`}
                onClick={() => {
                  if (isCurrent) {
                    setTicketOpen(true);
                  } else {
                    openAccountModal('unlock', acc.id);
                  }
                }}
              >
                <span className="kc-broker-ava">
                  <img src={logo} alt="" />
                </span>
                <span className="kc-acct-item">
                  <span className="kc-acct-item__top">
                    <strong>{acc.label}</strong>
                    <span className={`kc-mode-pill ${badgeMode === 'demo' ? 'kc-mode-pill--demo' : 'kc-mode-pill--live'}`}>
                      {badgeMode.toUpperCase()}
                    </span>
                  </span>
                  <span className="kc-acct-item__sub">
                    {acc.login} · {acc.server}
                  </span>
                </span>
                <span className="kc-acct-right">
                  {isCurrent ? (
                    <>
                      {Number.isFinite(liveEquity) ? (
                        <span className="kc-acct-right__eq">
                          {currencyPrefix}{liveEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      ) : null}
                      <span className="kc-acct-check" aria-label="Connected">
                        <LuCheck aria-hidden="true" />
                      </span>
                    </>
                  ) : (
                    <span className="kc-acct-right__cta">Connect</span>
                  )}
                </span>
              </button>
            );
          })
        ) : (
          <div className="kc-acct-empty">No MT5 trade accounts saved yet</div>
        )}
      </div>
      <MenuSeparator />
      <div className="kc-acct-actions">
        <button type="button" role="menuitem" className="v2-menu__item kc-acct-act" onClick={() => openAccountModal('add')}>
          <span className="kc-acct-add">
            <LuPlus aria-hidden="true" /> Add MT5 Account
          </span>
        </button>
        {term.connected ? (
          <button type="button" role="menuitem" className="v2-menu__item kc-acct-act" onClick={() => void term.lock()}>
            <span className="kc-acct-lock">
              <LuLock aria-hidden="true" /> Lock &amp; Disconnect
            </span>
          </button>
        ) : null}
      </div>
    </Menu>
  );

  return (
    <div className={`kc${full ? ' kc--full' : ''}`}>
      {!full && topSlot ? createPortal(accountDropdown, topSlot) : null}
      <div className="kc__top">
        <Menu
          label="Symbol"
          align="start"
          className="kc__symmenu"
          trigger={(
            <span className="kc__sym kc__drop">
              {sym.label}
              <LuChevronDown className="kc__drop-chev" aria-hidden="true" />
            </span>
          )}
        >
          {CHART_SYMBOLS.map((s) => (
            <MenuItem key={s.id} onClick={() => setSymbolId(s.id)}>
              <span className="kc__symitem">
                <strong>{s.label}</strong>
                <span className="kc__name">{s.name}</span>
                {s.id === symbolId ? <LuCheck className="kc-acct-item__check" aria-hidden="true" /> : null}
              </span>
            </MenuItem>
          ))}
        </Menu>
        <Seg label="Timeframe" options={TIMEFRAMES.map((t) => ({ id: t.id, label: t.label }))} value={tfId} onChange={setTfId} />
        <Seg label="Chart type" options={CHART_TYPES} value={c.chartType} onChange={c.setChartType} />
        <Menu
          label="Indicators"
          trigger={(
            <span className="kc__drop">
              Indicators{c.indicators.length ? ` (${c.indicators.length})` : ''}
              <LuChevronDown className="kc__drop-chev" aria-hidden="true" />
            </span>
          )}
        >
          {INDICATORS.map((n) => (
            <MenuCheckboxItem key={n} checked={c.indicators.includes(n)} onChange={() => c.toggleIndicator(n)}>{n}</MenuCheckboxItem>
          ))}
          <MenuSeparator />
          <MenuItem onClick={c.toggleVolume}>Toggle volume</MenuItem>
        </Menu>
        <span className="kc__spacer" />
        {(() => {
          const live = isLiveSymbol(symbolId);
          if (!live) {
            return <span className="kc__badge" title="Live feed for this market is not connected yet">Sample data</span>;
          }
          if (chartSymbol(symbolId).provider === 'relay') {
            if (c.feedStatus === 'live') {
              return <span className="kc__badge kc__badge--live" title="Streaming via chart relay">Live</span>;
            }
            if (c.feedStatus === 'connecting' || c.feedStatus === 'idle') {
              return <span className="kc__badge" title="Connecting to chart relay">Connecting…</span>;
            }
            return <span className="kc__badge" title="Chart relay unreachable — showing fallback candles">Relay offline</span>;
          }
          return <span className="kc__badge kc__badge--live" title="Live market data">Live</span>;
        })()}
        {c.limitHit ? <span className="kc__err">Drawing limit reached ({c.maxDrawings} per account). Delete one to add more.</span> : null}
        {c.loadError ? <span className="kc__err">{c.loadError}</span> : null}
        <span className="kc__status" aria-live="polite">{STATUS_TEXT[c.status]}</span>
        {full || !topSlot ? accountDropdown : null}
        {term.connected ? (
          <IconButton
            label={ticketOpen ? 'Hide Order Ticket' : 'Show Order Ticket'}
            active={ticketOpen}
            onClick={() => setTicketOpen((v) => !v)}
          >
            {ticketOpen ? <LuPanelRightClose aria-hidden="true" /> : <LuPanelRightOpen aria-hidden="true" />}
          </IconButton>
        ) : null}
        <IconButton label={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => setFull((v) => !v)}>
          {full ? <LuMinimize2 /> : <LuMaximize2 />}
        </IconButton>
      </div>
      <div className="kc__body" ref={bodyRef}>
        <div className="kc__tools" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
          <IconButton label="Cursor (cancel drawing)" active={!c.activeTool} onClick={c.cancelDrawing}><LuMousePointer2 /></IconButton>
          {TOOL_GROUPS.map((g) => (
            <IconButton
              key={g.id}
              label={g.label}
              active={openGroup === g.id}
              aria-haspopup="true"
              aria-expanded={openGroup === g.id}
              onClick={() => setOpenGroup((cur) => (cur === g.id ? null : g.id))}
            >
              {g.icon}
            </IconButton>
          ))}
          <span className="kc__sep" />
          <IconButton label="Magnet mode" active={c.magnet} onClick={() => c.setMagnet(!c.magnet)}><LuMagnet /></IconButton>
          <IconButton label={c.locked ? 'Unlock drawings' : 'Lock drawings'} active={c.locked} onClick={() => c.setLocked(!c.locked)}>
            {c.locked ? <LuLock /> : <LuLockOpen />}
          </IconButton>
          <IconButton label={c.hidden ? 'Show drawings' : 'Hide drawings'} active={c.hidden} onClick={() => c.setHidden(!c.hidden)}>
            {c.hidden ? <LuEyeOff /> : <LuEye />}
          </IconButton>
          <IconButton label="Remove all drawings" onClick={() => window.confirm('Remove all drawings on this symbol?') && c.removeAll()}><LuTrash2 /></IconButton>
        </div>
        {openGroup ? (
          <div className="kc__fly" role="menu" aria-label={TOOL_GROUPS.find((g) => g.id === openGroup)?.label}>
            {TOOL_GROUPS.find((g) => g.id === openGroup)?.tools.map(([name, label]) => (
              <button
                key={name}
                type="button"
                role="menuitem"
                className="kc__flyitem"
                onClick={() => {
                  setOpenGroup(null);
                  c.startDrawing(name);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="kc__chartwrap">
          <div ref={containerRef} className="kc__chart" data-testid="kline-chart" />
          {c.selected ? (
            <div className="kc__style" role="group" aria-label="Selected drawing">
              {COLORS.map((col) => (
                <button key={col} type="button" className="kc__swatch" style={{ background: col }} aria-label={`Colour ${col}`} onClick={() => c.styleSelected({ color: col })} />
              ))}
              {[1, 2, 3].map((n) => (
                <button key={n} type="button" className="kc__w" aria-label={`Line width ${n}`} onClick={() => c.styleSelected({ size: n })}>{n}px</button>
              ))}
              <IconButton label="Delete drawing" onClick={c.removeSelected}><LuX /></IconButton>
            </div>
          ) : null}
        </div>
        {term.connected && ticketOpen ? (
          <OrderTicketPanel
            symbolId={symbolId}
            account={term.account}
            quote={term.quote}
            spec={term.spec}
            brief={term.brief}
            busy={term.busyAction === 'order'}
            confirmEnabled={confirmEnabled}
            onConfirmEnabledChange={setConfirmEnabled}
            onPlaceOrder={term.placeOrder}
            onClosePanel={() => setTicketOpen(false)}
          />
        ) : null}
      </div>
      {term.connected ? (
        <PositionsDock
          session={term.session}
          wsStatus={term.wsStatus}
          account={term.account}
          positions={term.positions}
          orders={term.orders}
          executions={term.executions}
          busyAction={term.busyAction}
          confirmEnabled={confirmEnabled}
          onSelectSymbol={setSymbolId}
          onModifyPosition={term.modifyPosition}
          onMoveToBreakeven={term.moveToBreakeven}
          onClosePosition={term.closePosition}
          onCancelOrder={term.cancelOrder}
          onSwitchAccount={() => openAccountModal('unlock')}
          onLock={term.lock}
        />
      ) : null}
      <TerminalUnlockModal
        open={unlockModal.open}
        mode={unlockModal.mode}
        initialAccountId={unlockModal.accountId}
        activeSessionAccountId={term.session?.terminalAccountId || ''}
        terminalAccounts={term.terminalAccounts}
        poolHealth={term.poolHealth}
        onClose={() => setUnlockModal((cur) => ({ ...cur, open: false }))}
        onAddAccount={term.addAccount}
        onRemoveAccount={term.removeAccount}
        onUnlock={async (args) => {
          await term.unlock(args);
          setTicketOpen(true);
        }}
      />
    </div>
  );
}

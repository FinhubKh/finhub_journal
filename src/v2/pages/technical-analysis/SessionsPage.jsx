import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LuChartLine, LuRefreshCw } from 'react-icons/lu';
import { useSessionHourlyData } from '../../../hooks/useSessionHourlyData';
import { isChartSymbol } from '../../../lib/chart/markets';
import {
  DEFAULT_ATR_PAIR,
  availableUnitsForPair,
  defaultUnitForPair,
  formatAtrValue,
  formatPct,
  inferPairMeta,
  normalizePairInput,
} from '../../../lib/technicalAnalysis/pairs';
import {
  SESSION_LOOKBACKS,
  TRADING_SESSIONS,
  analyzeSessions,
  displayHourlyProfile,
  formatOffsetLabel,
  formatSessionWindow,
  isUtcHourInSession,
  sessionHourSpans,
} from '../../../lib/technicalAnalysis/sessions';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import BeginnerGuide from './BeginnerGuide';
import PairCombobox from './PairCombobox';
import { useBeginnerGuide } from './useBeginnerGuide';
import './technicalAnalysis.css';
import './sessions.css';

const PAIR_STORAGE_KEY = 'finhub:v2:ta-atr-pair';

const LOOKBACK_OPTIONS = SESSION_LOOKBACKS.map((l) => ({ id: l.id, label: l.label }));

const CLOCK_OPTIONS = [
  { id: 'local', label: 'Local' },
  { id: 'utc', label: 'UTC' },
];

const TIMELINE_SESSIONS = TRADING_SESSIONS.filter((s) => s.id !== 'overlap');

function readStoredPair() {
  try {
    return normalizePairInput(window.localStorage.getItem(PAIR_STORAGE_KEY)) || DEFAULT_ATR_PAIR;
  } catch {
    return DEFAULT_ATR_PAIR;
  }
}

export default function SessionsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const initialPair = normalizePairInput(params.get('pair')) || readStoredPair();

  const [pair, setPair] = useState(initialPair);
  const [lookbackId, setLookbackId] = useState('60');
  const [unitOverride, setUnitOverride] = useState(null);
  const [clock, setClock] = useState('local');
  const [hoveredHour, setHoveredHour] = useState(null);

  const now = useMemo(() => new Date(), []);
  const offsetMinutes = useMemo(() => -now.getTimezoneOffset(), [now]);
  const useLocal = clock === 'local';
  const tzBadge = useLocal ? formatOffsetLabel(offsetMinutes) : 'UTC';

  const { data, loading, error, retry } = useSessionHourlyData(pair);

  const meta = useMemo(
    () => inferPairMeta(pair, { bars: data?.bars, shortName: data?.shortName, yahoo: data?.yahoo }),
    [pair, data?.bars, data?.shortName, data?.yahoo],
  );

  const unitOptions = useMemo(() => availableUnitsForPair(meta), [meta]);
  const unit = useMemo(() => {
    if (unitOverride && unitOptions.some((u) => u.id === unitOverride)) return unitOverride;
    return defaultUnitForPair(meta);
  }, [unitOverride, unitOptions, meta]);

  useEffect(() => {
    try {
      window.localStorage.setItem(PAIR_STORAGE_KEY, pair);
    } catch {
      /* storage unavailable */
    }
    const next = new URLSearchParams();
    if (pair !== DEFAULT_ATR_PAIR) next.set('pair', pair);
    setParams(next, { replace: true });
  }, [pair, setParams]);

  const handleSelectPair = useCallback((nextPair) => {
    const clean = normalizePairInput(nextPair);
    if (!clean) return;
    setPair(clean);
    setUnitOverride(null);
    setHoveredHour(null);
  }, []);

  const lookbackDays = Number(lookbackId) || 60;
  const analysis = useMemo(
    () => analyzeSessions(data?.bars || [], { lookbackDays, now }),
    [data?.bars, lookbackDays, now],
  );

  const hours = useMemo(
    () => displayHourlyProfile(analysis?.hours || [], { useLocal, offsetMinutes }),
    [analysis?.hours, useLocal, offsetMinutes],
  );

  const sessionLanes = useMemo(
    () => TIMELINE_SESSIONS.map((s) => ({
      ...s,
      windowStr: formatSessionWindow(s, { useLocal, offsetMinutes }),
      spans: sessionHourSpans(s, { useLocal, offsetMinutes }),
    })),
    [useLocal, offsetMinutes],
  );

  const guideReady = !loading && !error && Boolean(analysis);
  const guide = useBeginnerGuide('sessions', { ready: guideReady });

  const metricKey = unit === 'pct' ? 'avgRangePct' : 'avgRange';
  const maxHourVal = useMemo(
    () => Math.max(0, ...hours.map((h) => h[metricKey] ?? 0)),
    [hours, metricKey],
  );
  const avgHourVal = unit === 'pct' ? analysis?.avgHourlyRangePct : analysis?.avgHourlyRange;
  const avgLinePct = avgHourVal != null && maxHourVal > 0
    ? Math.min(92, Math.max(8, (avgHourVal / maxHourVal) * 100))
    : null;
  const avgHourStr = analysis?.avgHourlyRange != null
    ? formatAtrValue(analysis.avgHourlyRange, {
      unit,
      meta,
      pctValue: analysis.avgHourlyRangePct,
      compact: true,
    })
    : null;

  const peakHourObj = useMemo(() => hours.find((h) => h.isPeak) || null, [hours]);
  const activeHourObj = hoveredHour != null
    ? hours.find((h) => h.displayHour === hoveredHour) || peakHourObj
    : peakHourObj;

  const activeNowSessions = useMemo(
    () => (analysis?.sessions || []).filter((s) => s.id !== 'overlap' && s.isActiveNow),
    [analysis?.sessions],
  );
  const liveLabel = activeNowSessions.length > 0
    ? activeNowSessions.map((s) => s.label).join(' · ')
    : 'Off-hours';

  const topExtremeSession = useMemo(() => {
    const main = (analysis?.sessions || []).filter((s) => s.id !== 'overlap');
    if (main.length === 0) return null;
    return main.reduce((best, s) => (s.eitherExtremePct > best.eitherExtremePct ? s : best), main[0]);
  }, [analysis?.sessions]);

  const terminalSym = meta?.chartSymbolId || meta?.id;
  const canOpenTerminal = Boolean(terminalSym && isChartSymbol(terminalSym));

  return (
    <div className="ta-page ses-page">
      <header className="ta-toolbar">
        <div className="ta-toolbar__left">
          <PairCombobox value={pair} meta={meta} onSelect={handleSelectPair} />

          <div
            className="ses-live-pill"
            data-guide="live"
            data-active={activeNowSessions.length > 0 || undefined}
            title={`Active trading session right now (${tzBadge})`}
          >
            <span className="ses-live-pill__dot" aria-hidden="true" />
            <span className="ses-live-pill__name">{liveLabel}</span>
            <span className="ta-status__sep" aria-hidden="true">·</span>
            <span className="ses-live-pill__tz ta-num">{tzBadge}</span>
          </div>
        </div>

        <div className="ta-toolbar__right">
          <Seg
            label="Lookback window"
            options={LOOKBACK_OPTIONS}
            value={lookbackId}
            onChange={setLookbackId}
          />

          <Seg
            label="Display unit"
            options={unitOptions}
            value={unit}
            onChange={setUnitOverride}
          />

          <Seg
            label="Clock timezone"
            options={CLOCK_OPTIONS}
            value={clock}
            onChange={setClock}
          />

          <Button onClick={guide.reopen} disabled={!guideReady}>
            How to read this
          </Button>

          {canOpenTerminal ? (
            <IconButton
              label={`Open ${meta?.label || pair} 1H Chart`}
              onClick={() => navigate(`${V2_DASHBOARD}/charts?symbol=${encodeURIComponent(terminalSym)}&tf=1H`)}
            >
              <LuChartLine aria-hidden="true" />
            </IconButton>
          ) : null}

          <IconButton label="Refresh hourly session data" disabled={loading} onClick={retry}>
            <LuRefreshCw className={loading ? 'ta-spin' : undefined} aria-hidden="true" />
          </IconButton>
        </div>
      </header>

      <BeginnerGuide guide={guide} />

      {loading ? (
        <div className="ta-loading" aria-busy="true">
          <Skeleton height={184} />
          <Skeleton height={320} />
          <div className="ta-analytics">
            <Skeleton height={240} />
            <Skeleton height={240} />
          </div>
        </div>
      ) : error ? (
        <GlassCard title={`Could not load session data for ${pair}`} role="alert" className="ta-error">
          <p className="v2-dim">{error}</p>
          <p className="v2-dim">
            Try a standard pair like <strong>XAUUSD</strong>, <strong>EURUSD</strong>, <strong>GBPJPY</strong>,{' '}
            <strong>NAS100</strong>, or <strong>BTCUSD</strong>.
          </p>
          <div className="ta-error__actions">
            <Button variant="primary" onClick={retry}>Retry</Button>
            {pair !== DEFAULT_ATR_PAIR ? (
              <Button variant="ghost" onClick={() => handleSelectPair(DEFAULT_ATR_PAIR)}>
                Back to {DEFAULT_ATR_PAIR}
              </Button>
            ) : null}
          </div>
        </GlassCard>
      ) : !analysis ? (
        <GlassCard className="ta-empty">
          <p className="ta-empty__title">Not enough hourly bars for {pair}</p>
          <p className="ta-empty__sub">Try another liquid FX, metal, index, or crypto pair.</p>
        </GlassCard>
      ) : (
        <>
          <section className="v2-glass ta-hero" data-guide="sessions" aria-label={`Average session moves for ${meta?.label || pair}`}>
            <div className="ses-hero-bar">
              <span className="ses-hero-bar__title">Session Volatility</span>
              <span className="ses-hero-bar__meta ta-num">
                <span>{analysis.analyzedDays} trading days</span>
                <span className="ses-hero-bar__sep" aria-hidden="true">·</span>
                <span>
                  Avg daily move{' '}
                  <strong>
                    {formatAtrValue(analysis.avgDailyRange, { unit, meta, pctValue: analysis.avgDailyRangePct })}
                  </strong>
                </span>
              </span>
            </div>

            <div className="ta-moves__grid">
              {analysis.sessions.map((s) => {
                const avgText = s.avgRange != null
                  ? formatAtrValue(s.avgRange, { unit, meta, pctValue: s.avgRangePct })
                  : '—';
                const sharePct = s.avgShareOfDayPct != null ? Math.round(s.avgShareOfDayPct) : 0;
                const extremePct = Math.round(s.eitherExtremePct);
                const winStr = formatSessionWindow(s, { useLocal, offsetMinutes });
                const isTop = analysis.mostActiveSession?.id === s.id;

                return (
                  <div
                    key={s.id}
                    className="ta-move ses-col"
                    data-active={s.isActiveNow || undefined}
                    data-top={isTop || undefined}
                  >
                    <div className="ta-move__top">
                      <span className="ses-col__name">
                        <span className="ta-move__tf">{s.label}</span>
                        {s.isActiveNow ? <span className="ses-badge-live">Live</span> : null}
                      </span>
                      <span className="ta-move__sample ta-num">{winStr}</span>
                    </div>

                    <div className="ta-move__val-row">
                      <span className="ta-move__val ta-num">{avgText}</span>
                      {unit !== 'pct' && s.avgRangePct != null ? (
                        <span className="ta-move__avgpct ta-num">{formatPct(s.avgRangePct)}</span>
                      ) : null}
                    </div>

                    <div className="ta-move__track" aria-hidden="true">
                      <span
                        className="ta-move__fill"
                        style={{ width: `${Math.min(100, Math.max(4, sharePct))}%` }}
                      />
                    </div>

                    <div className="ta-move__foot ta-num">
                      <span className="ta-move__cur">{sharePct}% of day</span>
                      <span className="ta-move__pct" title="Percent of days this session sets the High or Low of Day">
                        H/L {extremePct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="v2-glass ses-hours-card" data-guide="hours" aria-label={`24-hour volatility profile (${tzBadge})`}>
            <div className="ta-board__head">
              <div className="ta-board__head-left">
                <h2 className="ta-board__title">24-Hour Volatility Profile</h2>
                <span className="ta-board__sub ta-num">{tzBadge}</span>
              </div>

              {activeHourObj ? (
                <div className="ses-hour-readout ta-num" aria-live="polite">
                  <span className="ses-hour-readout__tag">
                    {hoveredHour != null ? 'Hour' : 'Peak'} {activeHourObj.label}
                  </span>
                  <span className="ses-hour-readout__val">
                    {formatAtrValue(activeHourObj.avgRange, {
                      unit,
                      meta,
                      pctValue: activeHourObj.avgRangePct,
                    })}
                  </span>
                  {unit !== 'pct' && activeHourObj.avgRangePct != null ? (
                    <span className="ses-hour-readout__meta">{formatPct(activeHourObj.avgRangePct)}</span>
                  ) : null}
                  <span className="ses-hour-readout__meta">
                    HOD {Math.round(activeHourObj.hodPct)}% · LOD {Math.round(activeHourObj.lodPct)}%
                  </span>
                </div>
              ) : null}
            </div>

            <div className="ses-plot">
              <div className="ses-bars-stage">
                {avgLinePct != null ? (
                  <div className="ses-avg-layer" aria-hidden="true">
                    <div className="ses-avg-line" style={{ bottom: `${avgLinePct}%` }}>
                      {avgHourStr ? <span className="ses-avg-tag ta-num">Avg {avgHourStr}</span> : null}
                    </div>
                  </div>
                ) : null}

                <div
                  className="ses-bars"
                  role="list"
                  aria-label="Average hourly range by hour of day"
                  onMouseLeave={() => setHoveredHour(null)}
                >
                  {hours.map((h) => {
                    const val = h[metricKey];
                    const pctHeight = val != null && maxHourVal > 0
                      ? Math.max(5, Math.round((val / maxHourVal) * 100))
                      : 0;
                    const valStr = val != null
                      ? formatAtrValue(h.avgRange, { unit, meta, pctValue: h.avgRangePct, compact: true })
                      : '—';
                    const isSelected = activeHourObj?.displayHour === h.displayHour;
                    const isAboveAvg = val != null && avgHourVal != null && val >= avgHourVal;

                    return (
                      <button
                        key={h.displayHour}
                        type="button"
                        role="listitem"
                        className="ses-bar"
                        data-peak={h.isPeak || undefined}
                        data-above-avg={isAboveAvg || undefined}
                        data-selected={isSelected || undefined}
                        aria-label={`${h.label} ${tzBadge}: average move ${valStr}, HOD ${Math.round(h.hodPct)}%, LOD ${Math.round(h.lodPct)}%`}
                        onMouseEnter={() => setHoveredHour(h.displayHour)}
                        onFocus={() => setHoveredHour(h.displayHour)}
                        onClick={() => setHoveredHour(h.displayHour)}
                      >
                        <span className="ses-bar__track" aria-hidden="true">
                          <span className="ses-bar__fill" style={{ height: `${pctHeight}%` }} />
                        </span>
                        <span className="ses-bar__lbl ta-num">{h.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="ses-lanes" aria-label={`Trading session windows (${tzBadge})`}>
                {sessionLanes.map((lane) => {
                  const isHit = activeHourObj ? isUtcHourInSession(activeHourObj.utcHour, lane) : false;
                  const maxSpan = Math.max(...lane.spans.map((sp) => sp.span));
                  let labeled = false;
                  return (
                    <div
                      key={lane.id}
                      className="ses-lane"
                      data-session={lane.id}
                      data-hit={isHit || undefined}
                      title={`${lane.label} session (${lane.windowStr} ${tzBadge})`}
                    >
                      {lane.spans.map((seg, idx) => {
                        const showLabel = !labeled && seg.span === maxSpan;
                        if (showLabel) labeled = true;
                        return (
                          <span
                            key={`${lane.id}-${idx}`}
                            className="ses-lane__seg"
                            style={{
                              left: `${(seg.start / 24) * 100}%`,
                              width: `${(seg.span / 24) * 100}%`,
                            }}
                          >
                            {showLabel ? (
                              <span className="ses-lane__text">
                                <span className="ses-lane__name">{lane.label}</span>
                                <span className="ses-lane__time ta-num">{lane.windowStr}</span>
                              </span>
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <div className="ta-analytics">
            <GlassCard
              title="High & Low of Day probability"
              actions={<span className="ta-card-meta">% of {analysis.analyzedDays} days</span>}
              data-guide="extremes"
            >
              <div className="ses-hl-top">
                <div className="ses-hl-legend">
                  <span className="ses-hl-legend__item">
                    <span className="ses-hl-dot ses-hl-dot--hod" aria-hidden="true" />
                    High of Day
                  </span>
                  <span className="ses-hl-legend__item">
                    <span className="ses-hl-dot ses-hl-dot--lod" aria-hidden="true" />
                    Low of Day
                  </span>
                </div>
                {topExtremeSession ? (
                  <span className="ses-hl-note ta-num">
                    {topExtremeSession.label} sets H/L {Math.round(topExtremeSession.eitherExtremePct)}% of days
                  </span>
                ) : null}
              </div>

              <div className="ses-hl-list" role="list">
                {analysis.sessions.map((s) => {
                  const hod = Math.round(s.hodPct);
                  const lod = Math.round(s.lodPct);
                  return (
                    <div key={s.id} className="ses-hl-row" role="listitem">
                      <div className="ses-hl-row__top">
                        <span className="ses-hl-row__name">{s.label}</span>
                        <span className="ses-hl-row__vals ta-num">
                          <span className="ses-hl-row__hod">H {hod}%</span>
                          <span className="ses-hl-row__lod">L {lod}%</span>
                        </span>
                      </div>
                      <div className="ses-hl-bars" aria-hidden="true">
                        <span className="ses-hl-track">
                          <span className="ses-hl-fill ses-hl-fill--hod" style={{ width: `${Math.max(2, hod)}%` }} />
                        </span>
                        <span className="ses-hl-track">
                          <span className="ses-hl-fill ses-hl-fill--lod" style={{ width: `${Math.max(2, lod)}%` }} />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </GlassCard>

            <GlassCard
              title="Session range breakdown"
              actions={<span className="ta-card-meta ta-num">{analysis.firstDate} – {analysis.lastDate}</span>}
            >
              <div className="ses-table-wrap">
                <table className="ses-table">
                  <thead>
                    <tr>
                      <th scope="col">Session</th>
                      <th scope="col" className="ta-num">Avg</th>
                      <th scope="col" className="ta-num">Median</th>
                      <th scope="col" className="ta-num">Peak</th>
                      <th scope="col" className="ta-num">% Day</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.sessions.map((s) => {
                      const isTop = analysis.mostActiveSession?.id === s.id;
                      return (
                        <tr key={s.id} data-top={isTop || undefined}>
                          <td>
                            <span className="ses-table__name">{s.label}</span>
                            <span className="ses-table__win ta-num">
                              {formatSessionWindow(s, { useLocal, offsetMinutes })}
                            </span>
                          </td>
                          <td className="ta-num ses-table__strong">
                            {s.avgRange != null
                              ? formatAtrValue(s.avgRange, { unit, meta, pctValue: s.avgRangePct, compact: true })
                              : '—'}
                          </td>
                          <td className="ta-num">
                            {s.medianRange != null
                              ? formatAtrValue(s.medianRange, {
                                unit,
                                meta,
                                pctValue: s.avgRange && s.avgRangePct ? (s.medianRange / s.avgRange) * s.avgRangePct : null,
                                compact: true,
                              })
                              : '—'}
                          </td>
                          <td className="ta-num">
                            {s.peakRange != null
                              ? formatAtrValue(s.peakRange, {
                                unit,
                                meta,
                                pctValue: s.avgRange && s.avgRangePct ? (s.peakRange / s.avgRange) * s.avgRangePct : null,
                                compact: true,
                              })
                              : '—'}
                          </td>
                          <td className="ta-num">
                            {s.avgShareOfDayPct != null ? `${Math.round(s.avgShareOfDayPct)}%` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          </div>

          <p className="ta-attrib">
            Computed from hourly OHLC candles ({data?.yahoo || pair} · {analysis.analyzedDays} sessions). Windows: Asia 00–08, London 07–16, New York 12–21, Overlap 12–16 UTC (totals exceed 100% because sessions overlap).
          </p>
        </>
      )}
    </div>
  );
}

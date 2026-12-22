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
  analyzeSessions,
  displayHourlyProfile,
  formatOffsetLabel,
  formatSessionWindow,
} from '../../../lib/technicalAnalysis/sessions';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import PairCombobox from './PairCombobox';
import './technicalAnalysis.css';
import './sessions.css';

const PAIR_STORAGE_KEY = 'finhub:v2:ta-atr-pair';

const LOOKBACK_OPTIONS = SESSION_LOOKBACKS.map((l) => ({ id: l.id, label: l.label }));

const CLOCK_OPTIONS = [
  { id: 'local', label: 'Local' },
  { id: 'utc', label: 'UTC' },
];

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

  const metricKey = unit === 'pct' ? 'avgRangePct' : 'avgRange';
  const maxHourVal = useMemo(
    () => Math.max(0, ...hours.map((h) => h[metricKey] ?? 0)),
    [hours, metricKey],
  );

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

  const terminalSym = meta?.chartSymbolId || meta?.id;
  const canOpenTerminal = Boolean(terminalSym && isChartSymbol(terminalSym));

  return (
    <div className="ta-page ses-page">
      <header className="ta-toolbar v2-glass">
        <div className="ta-toolbar__left">
          <PairCombobox value={pair} meta={meta} onSelect={handleSelectPair} />

          <div
            className="ses-live-pill"
            data-active={activeNowSessions.length > 0 || undefined}
            title={`Active trading session right now (${tzBadge})`}
          >
            <span className="ses-live-pill__dot" aria-hidden="true" />
            <span className="ses-live-pill__name">{liveLabel}</span>
            <span className="ses-live-pill__tz num">{tzBadge}</span>
          </div>
        </div>

        <div className="ta-toolbar__right">
          <div className="ta-ctrl">
            <span className="ta-ctrl__label">Window</span>
            <Seg
              label="Lookback window"
              options={LOOKBACK_OPTIONS}
              value={lookbackId}
              onChange={setLookbackId}
            />
          </div>

          <div className="ta-ctrl">
            <Seg
              label="Display unit"
              options={unitOptions}
              value={unit}
              onChange={setUnitOverride}
            />
          </div>

          <div className="ta-ctrl">
            <Seg
              label="Clock timezone"
              options={CLOCK_OPTIONS}
              value={clock}
              onChange={setClock}
            />
          </div>

          {canOpenTerminal ? (
            <Button
              variant="ghost"
              className="ta-chart-btn"
              onClick={() => navigate(`${V2_DASHBOARD}/chart?symbol=${encodeURIComponent(terminalSym)}&tf=1H`)}
            >
              <LuChartLine aria-hidden="true" />
              <span>Chart</span>
            </Button>
          ) : null}

          <IconButton label="Refresh hourly session data" disabled={loading} onClick={retry}>
            <LuRefreshCw className={loading ? 'ta-spin' : undefined} aria-hidden="true" />
          </IconButton>
        </div>
      </header>

      {loading ? (
        <div className="ta-loading" aria-busy="true">
          <Skeleton height={164} />
          <Skeleton height={270} />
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
          <section className="v2-glass ta-moves" aria-label={`Average session moves for ${meta?.label || pair}`}>
            <div className="ta-moves__head">
              <h2 className="ta-moves__title">Session Volatility · {meta?.label || pair}</h2>
              <span className="ta-card-meta">
                {analysis.analyzedDays} trading days · Avg daily move{' '}
                <strong className="num">
                  {formatAtrValue(analysis.avgDailyRange, { unit, meta, pctValue: analysis.avgDailyRangePct })}
                </strong>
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
                      <span className="ta-move__sample num">{winStr}</span>
                    </div>

                    <div className="ta-move__val-row">
                      <span className="ta-move__val num">{avgText}</span>
                      {unit !== 'pct' && s.avgRangePct != null ? (
                        <span className="ta-move__avgpct num">{formatPct(s.avgRangePct)}</span>
                      ) : null}
                    </div>

                    <div className="ta-move__track" aria-hidden="true">
                      <span
                        className="ta-move__fill"
                        style={{ width: `${Math.min(100, Math.max(4, sharePct))}%` }}
                      />
                    </div>

                    <div className="ta-move__foot num">
                      <span className="ta-move__cur">{sharePct}% of day</span>
                      <span className="ta-move__pct" title="Percent of days this session sets the High or Low of Day">
                        HOD/LOD {extremePct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="v2-glass ses-hours-card" aria-label={`24-hour volatility profile (${tzBadge})`}>
            <div className="ta-board__head">
              <div className="ta-board__head-left">
                <h2 className="ta-board__title">24-Hour Volatility Profile</h2>
                <span className="ta-board__sub num">{tzBadge}</span>
              </div>

              {activeHourObj ? (
                <div className="ses-hour-readout num" aria-live="polite">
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

            <div
              className="ses-bars"
              role="list"
              aria-label="Average hourly range by hour of day"
              onMouseLeave={() => setHoveredHour(null)}
            >
              {hours.map((h) => {
                const val = h[metricKey];
                const pctHeight = val != null && maxHourVal > 0
                  ? Math.max(6, Math.round((val / maxHourVal) * 100))
                  : 0;
                const valStr = val != null
                  ? formatAtrValue(h.avgRange, { unit, meta, pctValue: h.avgRangePct, compact: true })
                  : '—';
                const isSelected = activeHourObj?.displayHour === h.displayHour;

                return (
                  <button
                    key={h.displayHour}
                    type="button"
                    role="listitem"
                    className="ses-bar"
                    data-peak={h.isPeak || undefined}
                    data-selected={isSelected || undefined}
                    aria-label={`${h.label} ${tzBadge}: average move ${valStr}, HOD ${Math.round(h.hodPct)}%, LOD ${Math.round(h.lodPct)}%`}
                    onMouseEnter={() => setHoveredHour(h.displayHour)}
                    onFocus={() => setHoveredHour(h.displayHour)}
                    onClick={() => setHoveredHour(h.displayHour)}
                  >
                    <span className="ses-bar__track" aria-hidden="true">
                      <span className="ses-bar__fill" style={{ height: `${pctHeight}%` }} />
                    </span>
                    <span className="ses-bar__lbl num">{h.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="ta-analytics">
            <GlassCard
              title="High & Low of Day probability"
              actions={<span className="ta-card-meta">% of {analysis.analyzedDays} days</span>}
            >
              <div className="ses-hl-legend">
                <span className="ses-hl-legend__item">
                  <span className="ses-hl-dot ses-hl-dot--hod" aria-hidden="true" />
                  High of Day (HOD)
                </span>
                <span className="ses-hl-legend__item">
                  <span className="ses-hl-dot ses-hl-dot--lod" aria-hidden="true" />
                  Low of Day (LOD)
                </span>
              </div>

              <div className="ses-hl-list" role="list">
                {analysis.sessions.map((s) => {
                  const hod = Math.round(s.hodPct);
                  const lod = Math.round(s.lodPct);
                  return (
                    <div key={s.id} className="ses-hl-row" role="listitem">
                      <div className="ses-hl-row__top">
                        <span className="ses-hl-row__name">{s.label}</span>
                        <span className="ses-hl-row__vals num">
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
              actions={<span className="ta-card-meta">{analysis.firstDate} – {analysis.lastDate}</span>}
            >
              <div className="ses-table-wrap">
                <table className="ses-table">
                  <thead>
                    <tr>
                      <th scope="col">Session</th>
                      <th scope="col" className="num">Avg</th>
                      <th scope="col" className="num">Median</th>
                      <th scope="col" className="num">Peak</th>
                      <th scope="col" className="num">% Day</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.sessions.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <span className="ses-table__name">{s.label}</span>
                          <span className="ses-table__win num">
                            {formatSessionWindow(s, { useLocal, offsetMinutes })}
                          </span>
                        </td>
                        <td className="num ses-table__strong">
                          {s.avgRange != null
                            ? formatAtrValue(s.avgRange, { unit, meta, pctValue: s.avgRangePct, compact: true })
                            : '—'}
                        </td>
                        <td className="num">
                          {s.medianRange != null
                            ? formatAtrValue(s.medianRange, {
                              unit,
                              meta,
                              pctValue: s.avgRange && s.avgRangePct ? (s.medianRange / s.avgRange) * s.avgRangePct : null,
                              compact: true,
                            })
                            : '—'}
                        </td>
                        <td className="num">
                          {s.peakRange != null
                            ? formatAtrValue(s.peakRange, {
                              unit,
                              meta,
                              pctValue: s.avgRange && s.avgRangePct ? (s.peakRange / s.avgRange) * s.avgRangePct : null,
                              compact: true,
                            })
                            : '—'}
                        </td>
                        <td className="num">
                          {s.avgShareOfDayPct != null ? `${Math.round(s.avgShareOfDayPct)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          </div>

          <p className="ta-attrib">
            Computed from hourly OHLC candles ({data?.yahoo || pair} · {analysis.analyzedDays} sessions). Windows: Asia 00–08, London 07–16, New York 12–21, Overlap 12–16 UTC (percentages can exceed 100% because sessions overlap).
          </p>
        </>
      )}
    </div>
  );
}

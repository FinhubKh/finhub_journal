import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LuFlame, LuRefreshCw } from 'react-icons/lu';
import { useAtrDailyData } from '../../../hooks/useAtrDailyData';
import { MONTHS_SHORT } from '../../../lib/calendarCells';
import { shiftMonth, todayString } from '../../../lib/calendarView';
import {
  ATR_REGIMES,
  computeDailyAtrSeries,
  summarizeAtrPeriod,
} from '../../../lib/technicalAnalysis/atr';
import {
  ATR_PERIODS,
  DEFAULT_ATR_PAIR,
  DEFAULT_ATR_PERIOD,
  availableUnitsForPair,
  defaultUnitForPair,
  formatAtrValue,
  formatPct,
  inferPairMeta,
  normalizePairInput,
} from '../../../lib/technicalAnalysis/pairs';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import { IconButton } from '../../ui/IconButton';
import Kpi from '../../ui/Kpi';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import AtrDayModal from './AtrDayModal';
import AtrMonthCalendar from './AtrMonthCalendar';
import AtrYearCalendar from './AtrYearCalendar';
import PairCombobox from './PairCombobox';
import WeekdayVolatilityCard from './WeekdayVolatilityCard';
import './technicalAnalysis.css';

const PAIR_STORAGE_KEY = 'finhub:v2:ta-atr-pair';
const PERIOD_STORAGE_KEY = 'finhub:v2:ta-atr-period';

const VIEW_OPTIONS = [
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
];

const PERIOD_OPTIONS = ATR_PERIODS.map((p) => ({ id: String(p), label: `${p}` }));

function readStoredPair() {
  try {
    return normalizePairInput(window.localStorage.getItem(PAIR_STORAGE_KEY)) || DEFAULT_ATR_PAIR;
  } catch {
    return DEFAULT_ATR_PAIR;
  }
}

function readStoredPeriod() {
  try {
    const n = Number(window.localStorage.getItem(PERIOD_STORAGE_KEY));
    return ATR_PERIODS.includes(n) ? n : DEFAULT_ATR_PERIOD;
  } catch {
    return DEFAULT_ATR_PERIOD;
  }
}

function formatShortDate(ds) {
  if (!ds) return '';
  const [, m, d] = ds.split('-').map(Number);
  return `${MONTHS_SHORT[m - 1]} ${d}`;
}

export default function TechnicalAnalysisPage() {
  const [params, setParams] = useSearchParams();
  const initialPair = normalizePairInput(params.get('pair')) || readStoredPair();
  const urlPeriod = Number(params.get('period'));
  const initialPeriod = ATR_PERIODS.includes(urlPeriod) ? urlPeriod : readStoredPeriod();

  const [pair, setPair] = useState(initialPair);
  const [period, setPeriod] = useState(initialPeriod);
  const [view, setView] = useState('month'); // 'month' | 'year'
  const [unitOverride, setUnitOverride] = useState(null); // null => auto default for pair
  const [selectedDay, setSelectedDay] = useState(null);

  const now = useMemo(() => new Date(), []);
  const [year, setYear] = useState(() => now.getFullYear());
  const [month, setMonth] = useState(() => now.getMonth() + 1);

  const { data, loading, error, retry } = useAtrDailyData(pair);

  const meta = useMemo(
    () => inferPairMeta(pair, { bars: data?.bars, shortName: data?.shortName, yahoo: data?.yahoo }),
    [pair, data?.bars, data?.shortName, data?.yahoo],
  );

  const unitOptions = useMemo(() => availableUnitsForPair(meta), [meta]);
  const unit = useMemo(() => {
    if (unitOverride && unitOptions.some((u) => u.id === unitOverride)) return unitOverride;
    return defaultUnitForPair(meta);
  }, [unitOverride, unitOptions, meta]);

  const series = useMemo(
    () => computeDailyAtrSeries(data?.bars || [], { period, timeZone: data?.timezone || 'UTC' }),
    [data?.bars, data?.timezone, period],
  );

  // Sync pair & period into URL and localStorage cleanly.
  useEffect(() => {
    try {
      window.localStorage.setItem(PAIR_STORAGE_KEY, pair);
      window.localStorage.setItem(PERIOD_STORAGE_KEY, String(period));
    } catch {
      /* storage unavailable */
    }
    const next = new URLSearchParams();
    if (pair !== DEFAULT_ATR_PAIR) next.set('pair', pair);
    if (period !== DEFAULT_ATR_PERIOD) next.set('period', String(period));
    setParams(next, { replace: true });
  }, [pair, period, setParams]);

  // Snap to the latest available month whenever a new pair loads with data.
  useEffect(() => {
    if (!series.latest) return;
    const latestYear = Number(series.latest.date.slice(0, 4));
    const latestMonth = Number(series.latest.date.slice(5, 7));
    setYear(latestYear);
    setMonth(latestMonth);
    setSelectedDay(null);
  }, [pair, series.latest?.date]);

  const handleSelectPair = useCallback((nextPair) => {
    const clean = normalizePairInput(nextPair);
    if (!clean) return;
    setPair(clean);
    setUnitOverride(null);
    setSelectedDay(null);
  }, []);

  const includeWeekends = Boolean(meta.tradesWeekends || series.hasWeekends);
  const today = todayString();

  const earliestYm = series.rows.length > 0
    ? Number(series.rows[0].date.slice(0, 4)) * 12 + (Number(series.rows[0].date.slice(5, 7)) - 1)
    : null;
  const latestYm = series.latest
    ? Number(series.latest.date.slice(0, 4)) * 12 + (Number(series.latest.date.slice(5, 7)) - 1)
    : null;
  const currentYm = year * 12 + (month - 1);
  const canPrev = earliestYm != null && currentYm > earliestYm;
  const canNext = latestYm != null && currentYm < latestYm;
  const isLatestMonth = latestYm == null || currentYm === latestYm;

  function stepMonth(delta) {
    const next = shiftMonth(year, month, delta);
    setYear(next.year);
    setMonth(next.month);
  }

  function jumpLatest() {
    if (!series.latest) return;
    setYear(Number(series.latest.date.slice(0, 4)));
    setMonth(Number(series.latest.date.slice(5, 7)));
  }

  // Rows scoped to current Month (in Month view) or current Year (in Year view) for KPI summary.
  const scopePrefix = view === 'month'
    ? `${year}-${String(month).padStart(2, '0')}-`
    : `${year}-`;
  const scopeRows = useMemo(
    () => series.rows.filter((r) => r.date.startsWith(scopePrefix)),
    [series.rows, scopePrefix],
  );
  const yearRows = useMemo(
    () => series.rows.filter((r) => r.date.startsWith(`${year}-`)),
    [series.rows, year],
  );
  const summary = useMemo(
    () => summarizeAtrPeriod(scopeRows, {
      baselineAvg: series.baselineAvg,
      baselineAvgPct: series.baselineAvgPct,
    }),
    [scopeRows, series.baselineAvg, series.baselineAvgPct],
  );

  const latest = series.latest;
  const deltaVs1Y = unit === 'pct' ? summary.vsBaselinePctUnit : summary.vsBaselinePct;
  const scopeTitle = view === 'month' ? `${MONTHS_SHORT[month - 1]} ${year}` : `${year}`;

  return (
    <div className="ta-page">
      <header className="ta-head">
        <div className="ta-head__intro">
          <h2 className="ta-head__title">Daily ATR Calendar</h2>
          <p className="ta-head__sub">
            Wilder&apos;s Average True Range mapped day by day for any forex pair, metal, index, or crypto market.
          </p>
        </div>

        <div className="ta-controls">
          <PairCombobox value={pair} meta={meta} onSelect={handleSelectPair} />

          <div className="ta-controls__group">
            <div className="ta-ctrl">
              <span className="ta-ctrl__label" id="ta-period-label">ATR</span>
              <Seg
                label="ATR period"
                options={PERIOD_OPTIONS}
                value={String(period)}
                onChange={(v) => setPeriod(Number(v))}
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
                label="Calendar view"
                options={VIEW_OPTIONS}
                value={view}
                onChange={setView}
              />
            </div>

            <IconButton label="Refresh daily market data" disabled={loading} onClick={retry}>
              <LuRefreshCw className={loading ? 'ta-spin' : undefined} aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      </header>

      {loading ? (
        <div className="ta-loading" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading daily ATR data for {pair}</span>
          <div className="ta-kpis">
            {[1, 2, 3, 4].map((n) => <Skeleton key={n} height={92} />)}
          </div>
          <Skeleton height={440} />
        </div>
      ) : error ? (
        <GlassCard title={`Could not load daily ATR for ${pair}`} role="alert" className="ta-error">
          <p className="v2-dim">{error}</p>
          <p className="v2-dim">
            Try a standard pair like <strong>XAUUSD</strong>, <strong>EURJPY</strong>, <strong>GBPAUD</strong>,{' '}
            <strong>NAS100</strong>, <strong>BTCUSD</strong>, or a Yahoo ticker like <strong>^GSPC</strong>.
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
      ) : series.rows.length === 0 ? (
        <GlassCard className="ta-empty">
          <p className="ta-empty__title">Not enough daily bars to compute ATR({period})</p>
          <p className="ta-empty__sub">Try a shorter ATR period or another pair.</p>
        </GlassCard>
      ) : (
        <>
          <div className="ta-kpis">
            <Kpi
              label={`Latest ATR(${period})`}
              value={latest ? formatAtrValue(latest.atr, { unit, meta, pctValue: latest.atrPct }) : '—'}
              hint={latest
                ? `${formatShortDate(latest.date)} · ${unit === 'pct'
                  ? formatAtrValue(latest.atr, { unit: defaultUnitForPair(meta), meta })
                  : `${formatPct(latest.atrPct)} of price`}`
                : undefined}
            />
            <Kpi
              label={`${scopeTitle} Avg ATR`}
              value={summary.avgAtr != null
                ? formatAtrValue(summary.avgAtr, { unit, meta, pctValue: summary.avgAtrPct })
                : '—'}
              hint={deltaVs1Y != null
                ? `${formatPct(deltaVs1Y, { signed: true })} vs 1Y avg`
                : `${summary.count} trading days`}
            />
            <Kpi
              label={`${scopeTitle} Peak ATR`}
              value={summary.peakAtrDay
                ? formatAtrValue(summary.peakAtrDay.atr, { unit, meta, pctValue: summary.peakAtrDay.atrPct })
                : '—'}
              hint={summary.peakAtrDay
                ? `${formatShortDate(summary.peakAtrDay.date)} · ${ATR_REGIMES[summary.peakAtrDay.regime]?.label || ''}`
                : undefined}
            />
            <Kpi
              label={`${scopeTitle} Avg Range`}
              value={summary.avgRange != null
                ? formatAtrValue(summary.avgRange, { unit, meta, pctValue: summary.avgRangePct })
                : '—'}
              hint={summary.avgRangeToAtr != null
                ? `${Math.round(summary.avgRangeToAtr)}% of ATR · ${summary.expansionDays} exp. days`
                : undefined}
            />
          </div>

          {view === 'month' ? (
            <AtrMonthCalendar
              year={year}
              month={month}
              dayMap={series.dayMap}
              sortedAtr={series.sortedAtr}
              includeWeekends={includeWeekends}
              today={today}
              period={period}
              unit={unit}
              meta={meta}
              canPrev={canPrev}
              canNext={canNext}
              isLatestMonth={isLatestMonth}
              onPrevMonth={() => stepMonth(-1)}
              onNextMonth={() => stepMonth(1)}
              onJumpLatest={jumpLatest}
              onOpenYear={() => setView('year')}
              onSelectDay={setSelectedDay}
            />
          ) : (
            <AtrYearCalendar
              year={year}
              years={series.years}
              dayMap={series.dayMap}
              includeWeekends={includeWeekends}
              today={today}
              period={period}
              unit={unit}
              meta={meta}
              onYearChange={setYear}
              onSelectMonth={(m) => {
                setMonth(m);
                setView('month');
              }}
            />
          )}

          <div className="ta-legend" aria-label="Volatility regime legend">
            {Object.values(ATR_REGIMES).map((r) => (
              <span key={r.id} className="ta-legend__item">
                <span className="ta-legend__dot" data-regime={r.id} aria-hidden="true" />
                {r.label} ({r.range})
              </span>
            ))}
            <span className="ta-legend__item">
              <LuFlame className="ta-legend__flame" aria-hidden="true" />
              Expansion (&ge;1.25&times; ATR)
            </span>
          </div>

          <WeekdayVolatilityCard
            rows={yearRows.length > 0 ? yearRows : series.rows}
            scopeLabel={`${year} (${yearRows.length || series.rows.length} days)`}
            includeWeekends={includeWeekends}
            period={period}
            unit={unit}
            meta={meta}
          />

          <p className="ta-attrib">
            Wilder&apos;s ATR({period}) computed from daily OHLC candles ({data?.yahoo || pair},{' '}
            {data?.timezone || 'UTC'}). Volatility percentiles compare each day against up to 5 years of history.
          </p>
        </>
      )}

      <AtrDayModal
        row={selectedDay}
        period={period}
        unit={unit}
        meta={meta}
        onClose={() => setSelectedDay(null)}
      />
    </div>
  );
}

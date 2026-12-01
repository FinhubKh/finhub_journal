import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { LuFileCode2, LuLoaderCircle, LuSparkles } from 'react-icons/lu';
import { createBacktest } from '../../../api/backtests';
import {
  getStrategyBacktestStatus,
  uploadStrategyEa,
  waitForStrategyBacktest,
} from '../../../api/strategyAutoBacktest';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import FileButton from '../../ui/FileButton';
import Input from '../../ui/Input';
import Select from '../../ui/Select';

const EA_ACCEPT = '.ex5,.mq5,application/octet-stream';
const TIMEFRAMES = [
  { value: 'M15', label: 'M15' },
  { value: 'M30', label: 'M30' },
  { value: 'H1', label: 'H1' },
  { value: 'H4', label: 'H4' },
  { value: 'D1', label: 'D1' },
];
const DEPOSITS = [
  { value: '1000', label: '$1,000' },
  { value: '5000', label: '$5,000' },
  { value: '10000', label: '$10,000' },
  { value: '50000', label: '$50,000' },
];

function yearsAgoYmd(years) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return d.toISOString().slice(0, 10);
}

function todayYmd() {
  return new Date().toISOString().slice(0, 10);
}

function statusTone(status) {
  if (status === 'done') return 'good';
  if (status === 'error') return 'bad';
  if (status === 'queued' || status === 'running') return 'accent';
  return 'warn';
}

function statusLabel(status, phase) {
  if (phase === 'creating') return 'Creating strategy…';
  if (phase === 'uploading') return 'Uploading EA…';
  if (phase === 'queued' || status === 'queued') return 'Queued on tester…';
  if (phase === 'running' || status === 'running') return 'Running Strategy Tester…';
  if (status === 'done') return 'Done';
  if (status === 'error') return 'Failed';
  return 'Ready';
}

/**
 * Auto backtest form (v2 Strategy Lab).
 * - List page: creates a strategy, uploads EA, queues bridge tester, then opens detail.
 * - Detail page: reuses `backtestId` and refreshes via `onDone`.
 */
export default function AutoBacktestBanner({
  backtestId = null,
  strategyName = '',
  atLimit = false,
  initialAutoStatus = '',
  initialAutoError = '',
  onDone,
}) {
  const titleId = useId();
  const navigate = useNavigate();
  const abortRef = useRef(null);
  const resumeStarted = useRef(false);

  const [name, setName] = useState(strategyName || '');
  const [file, setFile] = useState(null);
  const [symbol, setSymbol] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('H1');
  const [deposit, setDeposit] = useState('10000');
  const [fromDate, setFromDate] = useState(() => yearsAgoYmd(1));
  const [toDate, setToDate] = useState(() => todayYmd());
  const [busy, setBusy] = useState(
    () => initialAutoStatus === 'queued' || initialAutoStatus === 'running',
  );
  const [phase, setPhase] = useState(
    () => (initialAutoStatus === 'running' ? 'running' : initialAutoStatus === 'queued' ? 'queued' : ''),
  );
  const [autoStatus, setAutoStatus] = useState(initialAutoStatus || '');
  const [error, setError] = useState(initialAutoError || '');

  const needsName = !backtestId;
  const canRun = Boolean(file) && !busy && (!needsName || name.trim()) && !atLimit;

  useEffect(() => {
    if (!backtestId) return undefined;
    if (resumeStarted.current) return undefined;
    if (initialAutoStatus !== 'queued' && initialAutoStatus !== 'running') return undefined;
    resumeStarted.current = true;
    let cancelled = false;

    (async () => {
      setBusy(true);
      try {
        for (let i = 0; i < 360; i += 1) {
          if (cancelled) return;
          const status = await getStrategyBacktestStatus({ backtestId });
          if (cancelled) return;
          setAutoStatus(status.auto_status || 'queued');
          setPhase(status.auto_status === 'running' ? 'running' : 'queued');
          if (status.auto_status === 'done') {
            toast.success(
              `Backtest ready · ${status.trade_count ?? 0} trades · ${Number(status.total_pnl || 0).toFixed(2)}`,
            );
            onDone?.(backtestId);
            return;
          }
          if (status.auto_status === 'error') {
            setError(status.auto_error || 'Backtest failed');
            return;
          }
          await new Promise((r) => setTimeout(r, 5000));
        }
        setError('Backtest timed out — refresh in a few minutes.');
        setAutoStatus('error');
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Could not poll backtest status');
          setAutoStatus('error');
        }
      } finally {
        if (!cancelled) {
          setBusy(false);
          setPhase('');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [backtestId, initialAutoStatus, onDone]);

  const badge = useMemo(() => {
    if (busy || autoStatus) {
      return (
        <Badge tone={statusTone(autoStatus || 'queued')}>
          {statusLabel(autoStatus, phase)}
        </Badge>
      );
    }
    return <Badge tone="accent">Cloud tester</Badge>;
  }, [autoStatus, busy, phase]);

  function onPick(e) {
    const next = e.target.files?.[0] || null;
    e.target.value = '';
    if (!next) return;
    const lower = next.name.toLowerCase();
    if (!lower.endsWith('.ex5') && !lower.endsWith('.mq5')) {
      setError('Upload an .ex5 or .mq5 Expert Advisor file.');
      setFile(null);
      return;
    }
    setError('');
    setFile(next);
    if (needsName && !name.trim()) {
      const stem = next.name.replace(/\.(ex5|mq5)$/i, '');
      setName(stem.slice(0, 120));
    }
  }

  async function run() {
    if (!canRun) return;
    setBusy(true);
    setError('');
    setAutoStatus('queued');
    setPhase('creating');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let id = backtestId;
      if (!id) {
        const created = await createBacktest({
          name: name.trim() || file.name.replace(/\.(ex5|mq5)$/i, ''),
          currency: 'usd',
          reportMeta: {},
          dailyRows: [],
        });
        id = created.id;
      }

      setPhase('uploading');
      const eaPath = await uploadStrategyEa(id, file);

      setPhase('queued');
      const result = await waitForStrategyBacktest(
        {
          backtestId: id,
          eaStoragePath: eaPath,
          symbol: symbol.trim().toUpperCase(),
          timeframe,
          deposit: Number(deposit),
          fromDate,
          toDate,
        },
        {
          signal: controller.signal,
          onTick: (status) => {
            setAutoStatus(status.auto_status || 'queued');
            setPhase(status.auto_status === 'running' ? 'running' : 'queued');
          },
        },
      );

      setAutoStatus('done');
      toast.success(
        `Backtest ready · ${result.trade_count ?? 0} trades · ${Number(result.total_pnl || 0).toFixed(2)}`,
      );
      onDone?.(id);
      if (!backtestId) {
        navigate(`${V2_DASHBOARD}/strategy-lab/${id}`);
      }
    } catch (err) {
      const msg = err?.message || 'Backtest failed';
      setError(msg);
      setAutoStatus('error');
      toast.error(msg);
    } finally {
      setBusy(false);
      setPhase('');
      abortRef.current = null;
    }
  }

  return (
    <section className="v2-glass ab-banner ab-banner--form" aria-labelledby={titleId}>
      <div className="ab-banner__intro">
        <span className="ab-banner__icon"><LuSparkles aria-hidden="true" /></span>
        <div className="ab-banner__text">
          <h3 id={titleId} className="ab-banner__title">
            Auto backtest
            {badge}
          </h3>
          <p className="ab-banner__sub">
            Upload your EA, pick symbol, period and deposit — we run MT5 Strategy Tester on the bridge and fill this strategy.
          </p>
        </div>
      </div>

      <form
        className="ab-form"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        {needsName ? (
          <Field label="Strategy name" className="ab-form__name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Gold H1 scalp"
              maxLength={120}
              disabled={busy}
            />
          </Field>
        ) : null}

        <Field label="EA file" className="ab-form__file">
          <div className="ab-file">
            <FileButton accept={EA_ACCEPT} onChange={onPick} disabled={busy}>
              <LuFileCode2 aria-hidden="true" />
              {file ? 'Change file' : 'Choose .ex5 / .mq5'}
            </FileButton>
            <span className="ab-file__name" title={file?.name || undefined}>
              {file ? file.name : 'No file selected'}
            </span>
          </div>
        </Field>

        <Field label="Symbol">
          <Input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder="XAUUSD"
            maxLength={20}
            disabled={busy}
            required
          />
        </Field>

        <Field label="Timeframe">
          <Select
            options={TIMEFRAMES}
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            disabled={busy}
          />
        </Field>

        <Field label="Deposit">
          <Select
            options={DEPOSITS}
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            disabled={busy}
          />
        </Field>

        <Field label="From">
          <Input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            disabled={busy}
            required
          />
        </Field>

        <Field label="To">
          <Input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            disabled={busy}
            required
          />
        </Field>

        <div className="ab-form__actions">
          <Button
            type="submit"
            variant="primary"
            className="ab-banner__run"
            disabled={!canRun}
            title={atLimit ? 'Strategy limit reached' : undefined}
          >
            {busy ? <LuLoaderCircle className="ab-spin" aria-hidden="true" /> : <LuSparkles aria-hidden="true" />}
            {busy ? statusLabel(autoStatus, phase) : 'Run backtest'}
          </Button>
        </div>
      </form>

      {atLimit && needsName ? (
        <p className="ab-banner__hint" role="status">Strategy limit reached — delete one before running a new auto backtest.</p>
      ) : null}
      {error ? <p className="ab-banner__error" role="alert">{error}</p> : null}
    </section>
  );
}

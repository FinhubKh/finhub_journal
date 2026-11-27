import { LuCalendarDays } from 'react-icons/lu';
import { usePlanLog } from '../../../hooks/usePlanLog';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import { SHEET_STATUS_LABELS, sheetRowView, tradesLoggedLabel } from '../../../lib/compounding/planSheet';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';
import Table from '../../ui/Table';
import { pnlTone } from './tones';

function StatusCell({ status }) {
  if (status === 'current') return <Badge tone="accent">{SHEET_STATUS_LABELS.current}</Badge>;
  if (status === 'completed') return <Badge>{SHEET_STATUS_LABELS.completed}</Badge>;
  return <span className="pv-pending">{SHEET_STATUS_LABELS.pending}</span>;
}

function ResultCell({ row, view, isSaving, onLog, onSet }) {
  if (view.actions === 'log') {
    return (
      <div className="pv-log" role="group" aria-label={`Log trade ${row.tradeNumber}`}>
        <div className="pv-log__main">
          <button type="button" className="pv-res pv-res--log" data-tone="good" disabled={isSaving} onClick={() => void onLog('win')}>
            Win
          </button>
          <button type="button" className="pv-res pv-res--log" data-tone="bad" disabled={isSaving} onClick={() => void onLog('loss')}>
            Loss
          </button>
        </div>
        <button type="button" className="pv-be" disabled={isSaving} onClick={() => void onLog('breakeven')}>
          Breakeven
        </button>
      </div>
    );
  }
  if (view.actions === 'edit') {
    return (
      <div className="pv-log__main" role="group" aria-label={`Trade ${row.tradeNumber} result`}>
        <button
          type="button"
          className="pv-res"
          data-tone="good"
          aria-pressed={row.result === 'win'}
          disabled={isSaving}
          onClick={() => void onSet(row.tradeId, 'win')}
        >
          Win
        </button>
        <button
          type="button"
          className="pv-res"
          data-tone="bad"
          aria-pressed={row.result === 'loss'}
          disabled={isSaving}
          onClick={() => void onSet(row.tradeId, 'loss')}
        >
          Loss
        </button>
      </div>
    );
  }
  return <span className="pv-faint">—</span>;
}

/** The plan's "Trading plan" tab: every logged trade, then the projection to the target. */
export default function PlanSheet({
  config,
  trades,
  selectedLogDate,
  onSelectLogDate,
  onOpenPnlTab,
  addTrade,
  updateTrade,
  isSaving,
  title,
}) {
  const { rows, dayByDate, currentBalance, logResult, setResult } = usePlanLog({
    config,
    trades,
    selectedLogDate,
    addTrade,
    updateTrade,
  });

  return (
    <GlassCard className="pv-sheet">
      <header className="pv-sheet__head">
        <h3 className="v2-card__title">{title}</h3>
        <div className="pv-sheet__tools">
          <Field label="Logging for" className="pv-sheet__date">
            <Input type="date" className="num" value={selectedLogDate} onChange={(e) => onSelectLogDate(e.target.value)} />
          </Field>
          <Button onClick={onOpenPnlTab}>
            <LuCalendarDays aria-hidden="true" />
            P&amp;L calendar
          </Button>
        </div>
      </header>

      <Table label="Trading plan" minWidth={980}>
        <thead>
          <tr>
            <th scope="col">Trade #</th>
            <th scope="col">Date</th>
            <th scope="col" className="is-num">Balance before</th>
            <th scope="col" className="is-num">Profit needed ({config.targetProfitPercent}%)</th>
            <th scope="col" className="is-num">Risk amount</th>
            <th scope="col" className="is-num">After win</th>
            <th scope="col" className="is-num">Lot size</th>
            <th scope="col" className="pv-c">Status</th>
            <th scope="col" className="pv-c">Result</th>
            <th scope="col" className="pv-c">Day P&amp;L</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const v = sheetRowView(row, selectedLogDate, dayByDate);
            return (
              <tr key={v.key} className="pv-row" data-tone={v.tone}>
                <td className="num pv-strong">{row.tradeNumber}</td>
                <td className="num">{v.dateText}</td>
                <td className="is-num">{formatMoney(row.balanceBefore)}</td>
                <td className="is-num pv-accent">{formatMoney(row.profitNeeded)}</td>
                <td className="is-num" data-tone="bad">{formatMoney(-row.riskAmount)}</td>
                <td className="is-num pv-strong" data-tone={pnlTone(v.afterChange)}>{formatMoney(v.balanceAfter)}</td>
                <td className="is-num">{row.lotSize.toFixed(2)}</td>
                <td className="pv-c"><StatusCell status={row.status} /></td>
                <td className="pv-c">
                  <ResultCell row={row} view={v} isSaving={isSaving} onLog={logResult} onSet={setResult} />
                </td>
                <td className="pv-c pv-day-pnl">
                  {v.dayPnl ? (
                    <>
                      <span>{v.dayPnl.winTrades}W / {v.dayPnl.lossTrades}L</span>
                      <span className="num" data-tone={pnlTone(v.dayPnl.amount)}>{formatMoney(v.dayPnl.amount)}</span>
                    </>
                  ) : (
                    <span className="pv-faint">—</span>
                  )}
                </td>
              </tr>
            );
          })}
          <tr className="pv-row pv-row--end">
            <td colSpan={10}>End of plan projection steps</td>
          </tr>
        </tbody>
      </Table>

      <footer className="pv-sheet__foot">
        <span>Current: <strong className="num">{formatMoney(currentBalance)}</strong></span>
        <span>Target: <strong className="num pv-accent">{formatMoney(config.targetBalance)}</strong></span>
        <span>{tradesLoggedLabel(trades.length)}</span>
      </footer>
    </GlassCard>
  );
}

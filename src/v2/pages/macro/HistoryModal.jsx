import { useEffect, useMemo, useRef } from 'react';
import Chart from 'chart.js/auto';
import {
  formatIndicatorValue,
  historyAlt,
  historyChart,
  historyRows,
  rowLabel,
  seriesFor,
  seriesNote,
  sourceLabel,
} from '../../../lib/macro';
import { lineChartConfig } from '../../lib/lineChart';
import useChartTokens from '../../lib/useChartTokens';
import Modal from '../../ui/Modal';
import Table from '../../ui/Table';

/** Mounted only while the dialog is open, so the chart tokens are read then. */
function HistoryChart({ series, currency, indicator }) {
  const tokens = useChartTokens();
  const canvasRef = useRef(null);
  const { labels, values } = useMemo(() => historyChart(series, currency, indicator), [series, currency, indicator]);

  useEffect(() => {
    if (!canvasRef.current || labels.length === 0) return undefined;
    const chart = new Chart(canvasRef.current, lineChartConfig({
      labels,
      values,
      tokens,
      formatValue: (v) => formatIndicatorValue(indicator, v),
      // Axis steps can be finer than the value format (4.15 between 4.1 and 4.2), so ticks keep
      // up to two decimals; otherwise neighbouring labels repeat ("4.2%, 4.2%").
      formatTick: (v) => `${Number(v).toFixed(2).replace(/\.?0+$/, '')}%`,
      points: labels.length <= 40,
    }));
    return () => chart.destroy();
  }, [labels, values, tokens, indicator]);

  return (
    <div className="mc-chart">
      <canvas ref={canvasRef} role="img" aria-label={historyAlt(series, currency, indicator)} />
    </div>
  );
}

/** Full history of one currency × indicator: line chart (with a text alternative) and the values. */
export default function HistoryModal({ target, rows, onClose }) {
  const currency = target?.currency;
  const indicator = target?.indicator;
  const series = useMemo(
    () => (target ? seriesFor(rows, currency, indicator) : []),
    [rows, target, currency, indicator],
  );
  const title = target ? `${currency} · ${rowLabel(currency, indicator)}` : '';
  const latest = series[series.length - 1];
  const note = target ? seriesNote(currency, indicator) : null;

  return (
    <Modal open={Boolean(target)} onClose={onClose} title={title} size="lg" className="mc-history">
      {target ? (
        <>
          <HistoryChart series={series} currency={currency} indicator={indicator} />
          <Table label={`${title} values`}>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col" className="is-num">Value</th>
              </tr>
            </thead>
            <tbody>
              {historyRows(series, currency, indicator).map((r) => (
                <tr key={r.period}>
                  <td>{r.label}</td>
                  <td className="is-num">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          {latest ? <p className="mc-source">{`Source: ${sourceLabel(latest.source)}${note ? ` (${note})` : ''}`}</p> : null}
        </>
      ) : null}
    </Modal>
  );
}

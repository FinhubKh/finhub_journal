import { LuTrash2 } from 'react-icons/lu';
import { backtestRowView } from '../../../lib/backtestView';
import { fmtPnlStrict } from '../../../lib/format';
import Badge from '../../ui/Badge';
import { IconButton } from '../../ui/IconButton';
import Table from '../../ui/Table';

/** rows: strategies ranked by net PnL (useBacktests().ranked). */
export default function RankingTable({ rows, onOpen, onDelete }) {
  return (
    <section className="v2-glass bt-rank">
      <Table label="Strategies" minWidth={880}>
        <thead>
          <tr>
            <th data-col="rank">#</th>
            <th data-col="name">Strategy</th>
            <th data-col="symbol">Symbol &amp; range</th>
            <th className="is-num" data-col="wr">Win rate</th>
            <th className="is-num" data-col="pf">Profit factor</th>
            <th className="is-num" data-col="trades">Trades</th>
            <th className="is-num" data-col="pnl">Net profit</th>
            <th className="is-num" data-col="actions" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const v = backtestRowView(row);
            const open = () => onOpen(v.id);
            return (
              <tr
                key={v.id}
                data-clickable="true"
                tabIndex={0}
                onClick={open}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    open();
                  }
                }}
              >
                <td className="bt-rank__n" data-col="rank">#{i + 1}</td>
                <td className="bt-strong" data-col="name">{v.name}</td>
                <td data-col="symbol">
                  {v.hasUpload ? (
                    <span className="bt-rank__sym">
                      <Badge>{v.symbol}</Badge>
                      <span className="v2-dim">{v.range}</span>
                    </span>
                  ) : (
                    <Badge tone="warn">Awaiting report</Badge>
                  )}
                </td>
                <td className="is-num" data-col="wr">
                  {v.hasUpload ? (
                    <>
                      <span className="bt-tone" data-tone={v.winRateTone}>{v.winRate}%</span>
                      <span className="bt-rank__sub">{v.record}</span>
                    </>
                  ) : '—'}
                </td>
                <td className="is-num" data-col="pf">
                  <span className="bt-tone" data-tone={v.hasUpload ? v.pfTone : 'neutral'}>{v.hasUpload ? v.pf : '—'}</span>
                </td>
                <td className="is-num" data-col="trades">{v.hasUpload ? v.trades : '—'}</td>
                <td className="is-num" data-col="pnl">
                  <span className="bt-tone" data-tone={v.hasUpload ? v.pnlTone : 'neutral'}>
                    {v.hasUpload ? fmtPnlStrict(v.pnl, v.currency, { group: true }) : '—'}
                  </span>
                </td>
                <td className="is-num" data-col="actions">
                  <IconButton
                    className="bt-danger"
                    label={`Delete ${v.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(row);
                    }}
                  >
                    <LuTrash2 aria-hidden="true" />
                  </IconButton>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </section>
  );
}

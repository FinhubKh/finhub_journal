import { useMemo } from 'react';
import { usePositioningData } from '../../../../hooks/usePositioningData';
import { analyzeCftc, daysSince, formatInt, formatSigned, REGIME_TEXT } from '../../../../lib/positioning/analysis';
import { marketById } from '../../../../lib/positioning/markets';
import GlassCard from '../../../ui/GlassCard';
import Kpi from '../../../ui/Kpi';
import Table from '../../../ui/Table';
import { DataState, Gauge, NetChart, SplitBar } from './shared';

export default function InstitutionalTab({ market }) {
  const { data, loading, error, retry } = usePositioningData('cftc', market);
  const analysis = useMemo(() => (data ? analyzeCftc(data.rows, data.report) : null), [data]);
  const meta = marketById(market);
  const lead = analysis?.lead;
  const age = analysis ? daysSince(analysis.date) : null;

  return (
    <DataState loading={loading} error={error} retry={retry}>
      {analysis ? (
        <div className="pos-stack">
          {meta?.invert ? (
            <p className="pos-note">
              These are positions in {meta.invert} futures, which move opposite to {meta.label}.
              Funds long the {meta.invert} future are effectively short {meta.label}.
            </p>
          ) : null}

          <div className="pos-kpis">
            <Kpi label={lead.label} value={lead.net === null ? '-' : formatSigned(lead.net)} hint={`${lead.net >= 0 ? 'Net long' : 'Net short'} · contracts`} />
            <Kpi label="Change vs last week" value={formatSigned(lead.change1w)} hint="Net contracts" size="sm" />
            <Kpi label="Change vs 4 weeks ago" value={formatSigned(lead.change4w)} hint="Net contracts" size="sm" />
            <Kpi label="Open interest" value={formatInt(analysis.openInterest)} hint={`As of ${analysis.date}`} size="sm" />
          </div>

          <GlassCard title={`${lead.label} versus their own range`}>
            <Gauge percentile={lead.percentile} regime={lead.regime} label={lead.label} />
            <p className="pos-read">
              <strong>{REGIME_TEXT[lead.regime]}.</strong>{' '}
              {Number.isFinite(lead.percentile)
                ? `Their net position is higher than in ${Math.round(lead.percentile)}% of the last ${analysis.weeks} weekly reports.`
                : 'There is not enough history to rank it.'}
            </p>
            <NetChart points={lead.history} label={`${lead.label} net position over ${analysis.weeks} weeks`} />
          </GlassCard>

          <GlassCard title="Every trader group">
            <Table label="Positions by trader group" minWidth={640}>
              <thead>
                <tr>
                  <th>Group</th>
                  <th className="num">Long</th>
                  <th className="num">Short</th>
                  <th className="num">Net</th>
                  <th className="num">1 week</th>
                  <th>Long share</th>
                </tr>
              </thead>
              <tbody>
                {analysis.groups.map((g) => (
                  <tr key={g.key}>
                    <td>
                      <span className="pos-group">{g.label}</span>
                      <span className="pos-role">{g.role}</span>
                    </td>
                    <td className="num">{formatInt(g.long)}</td>
                    <td className="num">{formatInt(g.short)}</td>
                    <td className="num">{formatSigned(g.net)}</td>
                    <td className="num">{formatSigned(g.change1w)}</td>
                    <td><SplitBar longPct={g.longPct} label={`${g.label}: ${Math.round(g.longPct ?? 0)}% long`} /></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </GlassCard>

          <p className="mc-attrib">
            Data: CFTC Commitments of Traders ({data.report === 'tff' ? 'Traders in Financial Futures' : 'Disaggregated'}, futures only), report dated {analysis.date}
            {age !== null ? ` (${age} days ago)` : ''}. Published weekly, so it shows where positions stood on Tuesday, not today. Futures only; it does not
            cover spot forex or CFD brokers.
          </p>
        </div>
      ) : null}
    </DataState>
  );
}

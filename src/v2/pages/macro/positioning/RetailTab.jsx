import { useMemo } from 'react';
import { usePositioningData } from '../../../../hooks/usePositioningData';
import { analyzeCftc, CROWD_TEXT, fearGreedBand, formatInt, retailBias } from '../../../../lib/positioning/analysis';
import { marketById } from '../../../../lib/positioning/markets';
import Badge from '../../../ui/Badge';
import GlassCard from '../../../ui/GlassCard';
import Kpi from '../../../ui/Kpi';
import { DataState, Gauge, SplitBar } from './shared';

const CONTRARIAN = {
  bearish: { tone: 'warn', text: 'Contrarian lean: bearish', why: 'Small traders are heavily long. They are often wrong at extremes.' },
  bullish: { tone: 'accent', text: 'Contrarian lean: bullish', why: 'Small traders are heavily short. They are often wrong at extremes.' },
  neutral: { tone: 'neutral', text: 'No contrarian lean', why: 'Small traders are not at an extreme.' },
};

export default function RetailTab({ market }) {
  const cftc = usePositioningData('cftc', market);
  const sent = usePositioningData('sentiment', market);
  const meta = marketById(market);
  const analysis = useMemo(() => (cftc.data ? analyzeCftc(cftc.data.rows, cftc.data.report) : null), [cftc.data]);
  const bias = useMemo(() => retailBias(analysis, { inverted: Boolean(meta?.invert) }), [analysis, meta]);
  const fg = sent.data?.fearGreed;
  const crypto = sent.data?.crypto;

  return (
    <DataState loading={cftc.loading} error={cftc.error} retry={cftc.retry}>
      <div className="pos-stack">
        {bias ? (
          <GlassCard title={`Small traders in ${meta?.label ?? market}`} actions={<Badge tone={CONTRARIAN[bias.contrarian].tone}>{CONTRARIAN[bias.contrarian].text}</Badge>}>
            <div className="pos-bignum">
              <span className="num">{Math.round(bias.longPct)}%</span> long · <span className="num">{Math.round(bias.shortPct)}%</span> short
            </div>
            <SplitBar longPct={bias.longPct} label={`${Math.round(bias.longPct)}% long`} />
            <p className="pos-read">
              <strong>{CROWD_TEXT[bias.crowd]}.</strong> {CONTRARIAN[bias.contrarian].why}
            </p>
            {Number.isFinite(bias.percentile) ? (
              <>
                <Gauge percentile={bias.percentile} regime={bias.crowd} label="Small traders" />
                <p className="pos-note">Net {formatInt(bias.net)} contracts, higher than {Math.round(bias.percentile)}% of the last {analysis.weeks} reports.</p>
              </>
            ) : null}
            {meta?.invert ? <p className="pos-note">Shown from the {meta.label} point of view (the futures contract is the {meta.invert} against USD).</p> : null}
          </GlassCard>
        ) : null}

        <div className="pos-kpis">
          <Kpi
            label="Fear & Greed (crypto)"
            value={fg ? String(fg.value) : sent.loading ? '…' : '-'}
            hint={fg ? fearGreedBand(fg.value) : 'Unavailable'}
            size="sm"
          />
          {meta?.crypto ? (
            <Kpi
              label="Binance long accounts"
              value={crypto ? `${Math.round(crypto.longPct)}%` : sent.loading ? '…' : '-'}
              hint={crypto ? `${Math.round(crypto.shortPct)}% short · futures accounts` : 'Unavailable right now'}
              size="sm"
            />
          ) : null}
        </div>
        <p className="mc-attrib">
          Small traders: CFTC non-reportable positions, published weekly (futures only, not the same as retail CFD brokers).
          Fear &amp; Greed: alternative.me crypto index, updated daily. Long/short accounts: Binance futures, crypto only.
          Crowd readings are context, not a trade signal.
        </p>
      </div>
    </DataState>
  );
}

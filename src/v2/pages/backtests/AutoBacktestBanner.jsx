import { useId } from 'react';
import { LuSparkles } from 'react-icons/lu';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';

/** What an auto backtest will ask for, shown as a read-only tester settings strip. */
const SETTINGS = [
  { label: 'EA file', value: '.ex5 / .mq5' },
  { label: 'Period', value: '1 year' },
  { label: 'Deposit', value: '$10,000' },
];

/** Auto backtest teaser: upload an EA, pick a period and deposit, we run it. Not built yet, so nothing is usable. */
export default function AutoBacktestBanner() {
  const titleId = useId();
  return (
    <section className="v2-glass ab-banner" aria-labelledby={titleId}>
      <div className="ab-banner__intro">
        <span className="ab-banner__icon"><LuSparkles aria-hidden="true" /></span>
        <div className="ab-banner__text">
          <h3 id={titleId} className="ab-banner__title">
            Auto backtest
            <Badge tone="accent">Coming soon</Badge>
          </h3>
          <p className="ab-banner__sub">
            Upload your EA, choose a period and a starting deposit, and we run the test for you. No MT5 needed.
          </p>
        </div>
      </div>

      <dl className="ab-settings">
        {SETTINGS.map((s) => (
          <div key={s.label} className="ab-settings__cell">
            <dt>{s.label}</dt>
            <dd>{s.value}</dd>
          </div>
        ))}
      </dl>

      <Button className="ab-banner__run" disabled title="Coming soon">
        <LuSparkles aria-hidden="true" />
        Run backtest
      </Button>
    </section>
  );
}

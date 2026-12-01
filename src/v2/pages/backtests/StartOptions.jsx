import { useId } from 'react';
import { LuFileUp, LuSparkles, LuUpload } from 'react-icons/lu';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';

const PERIODS = ['3 months', '6 months', '1 year', 'Custom'];
const DEPOSITS = ['$1,000', '$5,000', '$10,000', 'Custom'];

/** A soft equity curve: the report an auto backtest will bring back. */
const CURVE = 'M0 92 C 28 88 40 70 62 74 S 98 58 118 62 S 150 34 172 44 S 206 22 228 30 S 262 8 300 12';

function ChipRow({ label, options, selected }) {
  return (
    <div className="sl-field">
      <span className="sl-field__label">{label}</span>
      <span className="sl-chips">
        {options.map((o) => (
          <span key={o} className="sl-chip" data-on={o === selected || undefined}>{o}</span>
        ))}
      </span>
    </div>
  );
}

/** Upload an MT5 Strategy Tester report: the way in today. `action` is the button that starts it. */
function ReportOption({ action }) {
  const titleId = useId();
  return (
    <section className="v2-glass sl-opt sl-opt--report" aria-labelledby={titleId}>
      <header className="sl-opt__head">
        <span className="sl-opt__icon"><LuFileUp aria-hidden="true" /></span>
        <h3 id={titleId} className="sl-opt__title">Upload a tester report</h3>
        <Badge tone="good">Available</Badge>
      </header>
      <p className="sl-opt__lede">Already tested it in MetaTrader 5? Bring the report in for the full breakdown.</p>
      <ol className="sl-steps">
        <li><strong>Run the Strategy Tester</strong> on your EA in MT5.</li>
        <li><strong>Save the report as HTML</strong>: right-click the Backtest tab, then Report → HTML.</li>
        <li><strong>Upload the .html file</strong> here.</li>
      </ol>
      <div className="sl-opt__foot">{action}</div>
    </section>
  );
}

/** Auto backtest preview: EA + period + deposit, run for the user. Not built yet, so nothing here is interactive. */
function AutoBacktestPreview() {
  const titleId = useId();
  const noteId = useId();
  return (
    <section className="v2-glass sl-opt sl-opt--auto" aria-labelledby={titleId} aria-describedby={noteId}>
      <svg className="sl-curve" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="sl-curve__line" d={CURVE} pathLength="1" />
      </svg>

      <header className="sl-opt__head">
        <span className="sl-opt__icon"><LuSparkles aria-hidden="true" /></span>
        <h3 id={titleId} className="sl-opt__title">Auto backtest</h3>
        <Badge tone="accent">Coming soon</Badge>
      </header>
      <p className="sl-opt__lede">
        No MT5 needed. Upload your EA, choose a period and a starting deposit, and we run the test for you.
        The report lands here when it’s done.
      </p>

      <div className="sl-panel">
        <div className="sl-field">
          <span className="sl-field__label">Expert Advisor</span>
          <span className="sl-drop">
            <LuUpload aria-hidden="true" />
            Drop your <code>.ex5</code> or <code>.mq5</code> file
          </span>
        </div>
        <ChipRow label="Period" options={PERIODS} selected="1 year" />
        <ChipRow label="Deposit" options={DEPOSITS} selected="$10,000" />
      </div>

      <div className="sl-opt__foot">
        <Button disabled>
          <LuSparkles aria-hidden="true" />
          Run backtest
        </Button>
        <span id={noteId} className="sl-note">Coming soon. Upload a tester report in the meantime.</span>
      </div>
    </section>
  );
}

/** The two ways to get a strategy's results: upload a report (works now) or auto backtest (coming soon). */
export default function StartOptions({ reportAction }) {
  return (
    <div className="sl-start">
      <ReportOption action={reportAction} />
      <AutoBacktestPreview />
    </div>
  );
}

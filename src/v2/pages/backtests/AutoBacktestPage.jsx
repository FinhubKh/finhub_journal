import { useNavigate } from 'react-router-dom';
import { LuArrowLeft, LuSparkles } from 'react-icons/lu';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import './backtests.css';

/** Placeholder until cloud Strategy Tester is opened to users. */
export default function AutoBacktestPage() {
  const navigate = useNavigate();
  const back = () => navigate(`${V2_DASHBOARD}/strategy-lab`);

  return (
    <div className="bt-page">
      <header className="bt-head">
        <div>
          <div className="bt-back">
            <Button onClick={back}>
              <LuArrowLeft aria-hidden="true" />
              Strategy Lab
            </Button>
          </div>
          <h2 className="bt-head__title">
            <LuSparkles aria-hidden="true" className="bt-head__spark" />
            Auto backtest
          </h2>
          <p className="bt-head__sub">Cloud MetaTrader Strategy Tester runs from the journal.</p>
        </div>
      </header>

      <GlassCard className="bt-empty">
        <span className="bt-empty__icon"><LuSparkles aria-hidden="true" /></span>
        <h3 className="bt-empty__title">Coming soon</h3>
        <p className="v2-dim">
          Auto backtest is not available yet. For now, create a strategy and upload an MT5 HTML tester report.
        </p>
        <Button variant="primary" onClick={back}>
          Back to Strategy Lab
        </Button>
      </GlassCard>
    </div>
  );
}

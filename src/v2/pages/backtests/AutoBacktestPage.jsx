import { useNavigate } from 'react-router-dom';
import { LuArrowLeft } from 'react-icons/lu';
import { useBacktests } from '../../../hooks/useBacktests';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import AutoBacktestBanner from './AutoBacktestBanner';
import './backtests.css';

/** Dedicated cloud MetaTrader Strategy Tester runner page. */
export default function AutoBacktestPage() {
  const navigate = useNavigate();
  const list = useBacktests();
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
          <p className="bt-head__sub">
            Upload your .ex5 or .mq5 Expert Advisor and run MetaTrader 5 Strategy Tester in the cloud.
          </p>
        </div>
      </header>

      <AutoBacktestBanner atLimit={list.atLimit} />
    </div>
  );
}

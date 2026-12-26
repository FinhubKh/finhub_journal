import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuChartLine, LuFlaskConical, LuHistory, LuPlus, LuSparkles } from 'react-icons/lu';
import { useBacktests } from '../../../hooks/useBacktests';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import CreateStrategyModal from './CreateStrategyModal';
import RankingTable from './RankingTable';
import ReportSteps from './ReportSteps';
import './backtests.css';

export default function BacktestsPage() {
  const navigate = useNavigate();
  const list = useBacktests();
  const [creating, setCreating] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const open = (id) => navigate(`${V2_DASHBOARD}/strategy-lab/${id}`);
  const openReplay = () => navigate(`${V2_DASHBOARD}/strategy-lab/replay`);
  const openAuto = () => navigate(`${V2_DASHBOARD}/strategy-lab/auto`);
  const openCompare = () => navigate(`${V2_DASHBOARD}/strategy-lab/compare`);
  const add = () => (list.atLimit ? setLimitOpen(true) : setCreating(true));
  const count = list.rows.length;

  let body;
  if (list.loading) {
    body = (
      <div aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading strategies…</span>
        <Skeleton height={280} />
      </div>
    );
  } else if (list.error) {
    body = (
      <div className="v2-glass bt-alert" role="alert">
        <span>{list.error}</span>
        <Button onClick={list.reload}>Retry</Button>
      </div>
    );
  } else if (count === 0) {
    body = (
      <GlassCard className="bt-empty bt-empty--steps">
        <span className="bt-empty__icon"><LuFlaskConical aria-hidden="true" /></span>
        <h3 className="bt-empty__title">Add your first strategy</h3>
        <p className="v2-dim">Create a blank strategy and upload an MT5 HTML tester report.</p>
        <ReportSteps />
        <div className="bt-empty__actions">
          <Button variant="primary" onClick={openReplay}>
            <LuHistory aria-hidden="true" />
            Manual Replay
          </Button>
          <Button onClick={add}>
            <LuPlus aria-hidden="true" />
            Add strategy
          </Button>
          <Button onClick={openAuto} title="Run MetaTrader 5 Strategy Tester in the cloud">
            <LuSparkles aria-hidden="true" />
            Auto backtest
          </Button>
        </div>
      </GlassCard>
    );
  } else {
    body = <RankingTable rows={list.ranked} onOpen={open} onDelete={setDeleteTarget} />;
  }

  return (
    <div className="bt-page">
      <header className="bt-head">
        <div>
          <p className="bt-head__sub">
            {list.loading ? 'Loading strategies…' : null}
            {!list.loading && count === 0 ? 'Test an Expert Advisor on past data before you trust it with a live account.' : null}
            {!list.loading && count > 0 ? `${count} of ${list.max} strategies · ranked by net profit` : null}
          </p>
        </div>
        <div className="bt-head__actions">
          <Button onClick={openReplay} title="Backtest manually with bar-by-bar chart replay from any date & time">
            <LuHistory aria-hidden="true" />
            Manual Replay
          </Button>
          {count > 0 ? (
            <Button onClick={openCompare} title="Compare equity curves across strategies">
              <LuChartLine aria-hidden="true" />
              Equity comparison
            </Button>
          ) : null}
          <Button onClick={openAuto} title="Run MetaTrader 5 Strategy Tester in the cloud">
            <LuSparkles aria-hidden="true" />
            Auto backtest
          </Button>
          <Button
            variant="primary"
            onClick={add}
            title={list.atLimit ? `Limit is ${list.max} strategies per user` : undefined}
          >
            <LuPlus aria-hidden="true" />
            Add strategy
          </Button>
        </div>
      </header>

      {body}

      <CreateStrategyModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(created) => {
          setCreating(false);
          open(created.id);
        }}
      />

      <ConfirmModal
        open={limitOpen}
        title="Strategy limit reached"
        message={`You can create at most ${list.max} backtesting strategies. Delete an existing strategy to add a new one.`}
        confirmLabel="Got it"
        onClose={() => setLimitOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ${deleteTarget.name}?` : ''}
        message="This action cannot be undone. All imported data and charts for this backtest will be permanently removed."
        confirmLabel="Delete"
        busyLabel="Deleting…"
        tone="danger"
        onConfirm={async () => {
          await list.remove(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

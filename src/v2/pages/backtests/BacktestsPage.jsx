import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuFlaskConical, LuPlus, LuSparkles } from 'react-icons/lu';
import { useBacktests } from '../../../hooks/useBacktests';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import CreateStrategyModal from './CreateStrategyModal';
import RankingTable from './RankingTable';
import ReportSteps from './ReportSteps';
import StrategyCard from './StrategyCard';
import './backtests.css';

const VIEWS = [
  { id: 'cards', label: 'Cards' },
  { id: 'ranking', label: 'Ranking' },
];

export default function BacktestsPage() {
  const navigate = useNavigate();
  const list = useBacktests();
  const [view, setView] = useState('cards');
  const [creating, setCreating] = useState(false);
  const [limitOpen, setLimitOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const open = (id) => navigate(`${V2_DASHBOARD}/strategy-lab/${id}`);
  const add = () => (list.atLimit ? setLimitOpen(true) : setCreating(true));
  const count = list.rows.length;

  let body;
  if (list.loading) {
    body = (
      <div className="bt-grid" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading strategies…</span>
        {[0, 1, 2].map((i) => <Skeleton key={i} height={220} />)}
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
          <Button variant="primary" onClick={add}>
            <LuPlus aria-hidden="true" />
            Add strategy
          </Button>
          <Button disabled title="Coming soon">
            <LuSparkles aria-hidden="true" />
            Auto backtest · Coming soon
          </Button>
        </div>
      </GlassCard>
    );
  } else if (view === 'ranking') {
    body = <RankingTable rows={list.ranked} onOpen={open} onDelete={setDeleteTarget} />;
  } else {
    body = (
      <div className="bt-grid">
        {list.newest.map((row) => (
          <StrategyCard key={row.id} row={row} onOpen={() => open(row.id)} onDelete={() => setDeleteTarget(row)} />
        ))}
      </div>
    );
  }

  return (
    <div className="bt-page">
      <header className="bt-head">
        <div>
          <h2 className="bt-head__title">Strategy Lab</h2>
          <p className="bt-head__sub">
            {list.loading ? 'Loading strategies…' : null}
            {!list.loading && count === 0 ? 'Test an Expert Advisor on past data before you trust it with a live account.' : null}
            {!list.loading && count > 0 ? `${count} of ${list.max} strategies · open one to see its report` : null}
          </p>
        </div>
        <div className="bt-head__actions">
          {count > 0 ? <Seg label="Strategy view" options={VIEWS} value={view} onChange={setView} /> : null}
          <Button disabled title="Coming soon">
            <LuSparkles aria-hidden="true" />
            Auto backtest · Coming soon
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

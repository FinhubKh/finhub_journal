import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuPlus } from 'react-icons/lu';
import { useBacktests } from '../../../hooks/useBacktests';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import CreateStrategyModal from './CreateStrategyModal';
import RankingTable from './RankingTable';
import StartOptions from './StartOptions';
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
    body = <p className="sl-none">No strategies yet. Add one above and upload its tester report to see it here.</p>;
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
    <>
      <header className="bt-head">
        <div className="bt-head__text">
          <h2 className="bt-head__title">Strategy Lab</h2>
          <p className="bt-head__sub">Test an Expert Advisor on past data before you trust it with a live account.</p>
        </div>
      </header>

      <StartOptions
        reportAction={(
          <Button
            variant="primary"
            onClick={add}
            title={list.atLimit ? `Limit is ${list.max} strategies per user` : undefined}
          >
            <LuPlus aria-hidden="true" />
            Add strategy
          </Button>
        )}
      />

      <div className="sl-section-head">
        <h3 className="sl-section-title">
          Your strategies
          {!list.loading && !list.error ? <span className="sl-section-count">{count} of {list.max}</span> : null}
        </h3>
        {count > 0 ? <Seg label="Strategy view" options={VIEWS} value={view} onChange={setView} /> : null}
      </div>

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
    </>
  );
}

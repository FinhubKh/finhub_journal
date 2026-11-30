import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LuPlus, LuUsers } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { useAppData } from '../../../context/AppDataContext';
import { useAccountActions } from '../../../hooks/useAccountActions';
import { accountLimitPrompt, removeAccountPrompt } from '../../../lib/accountView';
import { V2_DASHBOARD } from '../../shell/nav';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import AccountCard from './AccountCard';
import AccountFormModal from './AccountFormModal';
import InvestorGuide from './InvestorGuide';
import SyncHealthSummary from './SyncHealthSummary';
import './accounts.css';

export default function AccountsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { tradingAccounts, limits, dataLoading, refreshTradingAccounts, refreshTrades } = useAppData();
  const actions = useAccountActions({ onError: (message) => toast.error(message) });
  const [form, setForm] = useState(null); // { mode: 'add' } | { mode: 'edit', account }
  const [limitOpen, setLimitOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);

  const max = limits.maxTradingAccounts;
  const count = tradingAccounts.length;
  const limit = accountLimitPrompt(max);
  const removal = removeTarget ? removeAccountPrompt(removeTarget) : null;
  const open = (id) => navigate(`${V2_DASHBOARD}/accounts/${id}`);
  const add = () => (count >= max ? setLimitOpen(true) : setForm({ mode: 'add' }));

  // Deep link from the Overview "Getting started" checklist. Waits for the account list so the
  // limit check sees the real count (otherwise a user at the limit would get the Add form).
  useEffect(() => {
    if (searchParams.get('add') !== '1' || dataLoading) return;
    setSearchParams({}, { replace: true });
    add();
  }, [searchParams, dataLoading]);

  let body;
  if (dataLoading && count === 0) {
    body = (
      <div className="ac-grid" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading accounts…</span>
        {[0, 1].map((i) => <Skeleton key={i} height={88} />)}
      </div>
    );
  } else if (count === 0) {
    body = (
      <GlassCard className="ac-empty">
        <span className="ac-empty__icon"><LuUsers aria-hidden="true" /></span>
        <h3 className="ac-empty__title">No trading accounts yet</h3>
        <p className="v2-dim">
          Create an account and connect MetaTrader with its investor (read-only) password to start journaling.
        </p>
        <Button variant="primary" onClick={add}>
          <LuPlus aria-hidden="true" />
          Add first account
        </Button>
      </GlassCard>
    );
  } else {
    body = (
      <div className="ac-grid">
        {tradingAccounts.map((account) => (
          <AccountCard
            key={account.id}
            account={account}
            busy={actions.busyId === account.id}
            onOpen={() => open(account.id)}
            onEdit={() => setForm({ mode: 'edit', account })}
            onDelete={() => setRemoveTarget(account)}
          />
        ))}
      </div>
    );
  }

  return (
    <>
      <header className="ac-head">
        <div>
          <h2 className="ac-head__title">Trading accounts</h2>
          <p className="ac-head__sub">
            {count > 0 ? `${count} of ${max} accounts` : 'Connect MetaTrader to start journaling.'}
          </p>
        </div>
        <Button variant="primary" onClick={add}>
          <LuPlus aria-hidden="true" />
          Add account
        </Button>
      </header>

      {body}

      <SyncHealthSummary
        accounts={tradingAccounts}
        refreshKey={count}
        onOpenAccount={open}
      />

      {/* Mounted once the list is known, so it starts open only for a user without accounts. */}
      {dataLoading && count === 0 ? null : <InvestorGuide defaultOpen={count === 0} />}

      {form ? (
        <AccountFormModal
          mode={form.mode}
          account={form.account}
          tradingAccounts={tradingAccounts}
          onClose={() => setForm(null)}
          onSaved={async () => {
            await refreshTradingAccounts();
            await refreshTrades();
          }}
        />
      ) : null}

      <ConfirmModal
        open={limitOpen}
        title={limit.title}
        message={limit.message}
        confirmLabel={limit.confirmLabel}
        onClose={() => setLimitOpen(false)}
      />

      <ConfirmModal
        open={Boolean(removal)}
        title={removal?.title}
        message={removal?.message}
        confirmLabel={removal?.confirmLabel}
        busyLabel="Removing…"
        tone="danger"
        onConfirm={async () => {
          await actions.remove(removeTarget);
          setRemoveTarget(null);
        }}
        onClose={() => setRemoveTarget(null)}
      />
    </>
  );
}

import { LuArrowLeft, LuTrash2 } from 'react-icons/lu';
import { usePlanView } from '../../../hooks/usePlanView';
import { PLAN_TABS, planHeadline } from '../../../lib/compounding/planView';
import { Button } from '../../ui/Button';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import PlanAnalytics from './PlanAnalytics';
import PlanCalendar from './PlanCalendar';
import PlanOverview from './PlanOverview';
import PlanSettings from './PlanSettings';
import PlanSheet from './PlanSheet';
import './plan.css';

function BackButton({ onClick }) {
  return (
    <Button onClick={onClick}>
      <LuArrowLeft aria-hidden="true" />
      Back
    </Button>
  );
}

/** One compounding plan (the native v2 plan view): header, tabs and the five tab panels. */
export default function PlanView({ accountId, onBack }) {
  const p = usePlanView(accountId);

  if (p.isLoading) {
    return (
      <div className="pv" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading compounding plan…</span>
        <Skeleton height={44} />
        <Skeleton height={120} />
        <Skeleton height={420} />
      </div>
    );
  }

  if (p.error || !p.account || !p.config || !p.stats) {
    return (
      <div className="pv">
        <div className="pv-bar"><BackButton onClick={onBack} /></div>
        <p className="pv-error" role="alert">{p.error || 'Plan not found.'}</p>
      </div>
    );
  }

  const { account, config, trades, stats } = p;

  return (
    <div className="pv">
      <div className="pv-bar">
        <BackButton onClick={onBack} />
        {p.isSaving ? <span className="pv-saving" role="status">Saving…</span> : null}
        <Button variant="danger" className="pv-bar__clear" onClick={() => void p.clearTrades()}>
          <LuTrash2 aria-hidden="true" />
          Clear trades
        </Button>
      </div>

      <header className="pv-head">
        <p className="pv-head__name">{account.name}</p>
        <h2 className="pv-head__title num">{planHeadline(config)}</h2>
        <p className="pv-head__sub">
          <span className="pv-accent">{config.targetProfitPercent}%</span> profit per win ·{' '}
          <span data-tone="bad">{config.riskPercent}%</span> risk per loss
          {account.tradingAccountId ? ' · linked trading account' : ''}
        </p>
      </header>

      <Seg label="Plan view" options={PLAN_TABS} value={p.activeTab} onChange={p.setActiveTab} />

      {p.activeTab === 'overview' ? <PlanOverview config={config} stats={stats} /> : null}

      {p.activeTab === 'plan' ? (
        <PlanSheet
          config={config}
          trades={trades}
          selectedLogDate={p.selectedLogDate}
          onSelectLogDate={p.setSelectedLogDate}
          onOpenPnlTab={() => p.setActiveTab('pnl')}
          addTrade={p.addTrade}
          updateTrade={p.updateTrade}
          isSaving={p.isSaving}
          title={account.name}
        />
      ) : null}

      {p.activeTab === 'pnl' ? (
        <PlanCalendar
          trades={trades}
          config={config}
          selectedDate={p.selectedLogDate}
          onSelectDate={p.setSelectedLogDate}
        />
      ) : null}

      {p.activeTab === 'analytics' ? <PlanAnalytics config={config} trades={trades} stats={stats} /> : null}

      {p.activeTab === 'settings' ? (
        <PlanSettings account={account} config={config} trades={trades} stats={stats} onUpdate={p.updateAccount} />
      ) : null}
    </div>
  );
}

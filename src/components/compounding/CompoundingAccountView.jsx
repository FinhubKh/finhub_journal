import { usePlanView } from '../../hooks/usePlanView';
import { PLAN_TABS, planHeadline, riskMetrics, summaryMetrics } from '../../lib/compounding/planView';
import { btnDanger, dashboardPageWide, dashboardPageWideFull, msgError, pillBtn, pillToggle } from '../../lib/ui';
import BackButton from '../common/BackButton';
import { MetricCard, SectionBlock } from './CompoundingUI';
import ProgressSection from './ProgressSection';
import TradesToGoalSummary from './TradesToGoalSummary';
import CompoundingSpreadsheet from './CompoundingSpreadsheet';
import CompoundingPnLCalendar from './CompoundingPnLCalendar';
import AnalyticsPanel from './AnalyticsPanel';
import SettingsPanel from './SettingsPanel';

export default function CompoundingAccountView({ accountId, onBack }) {
  const {
    account,
    config,
    trades,
    stats,
    isLoading,
    isSaving,
    error,
    addTrade,
    updateTrade,
    updateAccount,
    activeTab,
    setActiveTab,
    selectedLogDate,
    setSelectedLogDate,
    clearTrades,
  } = usePlanView(accountId);

  if (isLoading) {
    return (
      <div className={dashboardPageWide}>
        <p className="text-sm text-zinc-400">Loading compounding plan…</p>
      </div>
    );
  }

  if (error || !account || !config || !stats) {
    return (
      <div className={dashboardPageWide}>
        <BackButton onClick={onBack} />
        <p className={`mt-4 ${msgError}`}>{error || 'Plan not found.'}</p>
      </div>
    );
  }

  return (
    <div className={`${dashboardPageWideFull} ${activeTab === 'pnl' ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain'}`}>
      <div className="mb-5 flex shrink-0 flex-wrap items-center gap-2">
        <BackButton onClick={onBack} />
        {isSaving ? <span className="text-xs text-zinc-400">Saving…</span> : null}
        <button
          type="button"
          className={`${btnDanger} ml-auto`}
          onClick={() => void clearTrades()}
        >
          Clear trades
        </button>
      </div>

      <div className="mb-6 shrink-0">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-violet-600">{account.name}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 sm:text-3xl">
          {planHeadline(config)}
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          <span className="font-medium text-violet-600">{config.targetProfitPercent}%</span> profit per win ·{' '}
          <span className="font-medium text-rose-600">{config.riskPercent}%</span> risk per loss
          {account.tradingAccountId ? ' · linked trading account' : ''}
        </p>
      </div>

      <div className={`${pillToggle} mb-6 shrink-0`}>
        {PLAN_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={pillBtn(activeTab === tab.id)}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-6">
          <TradesToGoalSummary config={config} currentBalance={stats.currentBalance} tradesLogged={stats.totalTrades} />
          <ProgressSection
            startingBalance={config.startingBalance}
            currentBalance={stats.currentBalance}
            targetBalance={config.targetBalance}
            progressPercent={stats.progressPercent}
          />
          <SectionBlock title="Summary">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {summaryMetrics(stats).map((m) => (
                <MetricCard key={m.label} label={m.label} value={m.value} tone={m.tone} size="sm" />
              ))}
            </div>
          </SectionBlock>
          <SectionBlock title="Risk & streaks">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {riskMetrics(stats).map((m) => (
                <MetricCard key={m.label} label={m.label} value={m.value} tone={m.tone} size="sm" />
              ))}
            </div>
          </SectionBlock>
        </div>
      )}

      {activeTab === 'plan' && (
        <CompoundingSpreadsheet
          config={config}
          trades={trades}
          selectedLogDate={selectedLogDate}
          onSelectLogDate={setSelectedLogDate}
          onOpenPnlTab={() => setActiveTab('pnl')}
          addTrade={addTrade}
          updateTrade={updateTrade}
          isSaving={isSaving}
          title={account.name}
        />
      )}

      {activeTab === 'pnl' && (
        <div className="min-h-0 flex-1">
          <CompoundingPnLCalendar
            trades={trades}
            config={config}
            selectedDate={selectedLogDate}
            onSelectDate={setSelectedLogDate}
          />
        </div>
      )}

      {activeTab === 'analytics' && <AnalyticsPanel config={config} trades={trades} stats={stats} />}

      {activeTab === 'settings' && (
        <SettingsPanel
          account={account}
          config={config}
          trades={trades}
          stats={stats}
          onUpdate={updateAccount}
        />
      )}
    </div>
  );
}

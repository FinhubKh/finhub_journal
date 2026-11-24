import { useEffect, useRef, useState } from 'react';
import { LuCirclePlus, LuPlus } from 'react-icons/lu';
import CompoundingAccountView from '../../../components/compounding/CompoundingAccountView';
import GrowthScheduleSimulator from '../../../components/compounding/GrowthScheduleSimulator';
import { useCompoundingPlans } from '../../../hooks/useCompoundingPlans';
import { deletePlanPrompt } from '../../../lib/compounding/planForm';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Seg from '../../ui/Seg';
import Skeleton from '../../ui/Skeleton';
import CreatePlanModal from './CreatePlanModal';
import PlanCard from './PlanCard';
import './compound.css';

export default function CompoundPage() {
  const plans = useCompoundingPlans();
  const [tab, setTab] = useState('plans'); // 'plans' | 'simulator'
  const [selectedId, setSelectedId] = useState(null);
  const [create, setCreate] = useState(null); // null | { initialData }
  const [deleting, setDeleting] = useState(null);
  const prompt = deleting ? deletePlanPrompt(deleting) : null;
  const openCreate = (initialData = null) => setCreate({ initialData });
  const rootRef = useRef(null);

  // The list and a plan share the page's scroll container: start each view at the top.
  useEffect(() => {
    rootRef.current?.closest('.v2-page')?.scrollTo?.({ top: 0 });
  }, [selectedId]);

  if (selectedId) {
    return (
      // .cp-plan gives the classic view (built for an h-full parent) a real height to fill.
      <div ref={rootRef} className="v2-reskin cp-plan">
        <CompoundingAccountView
          accountId={selectedId}
          onBack={() => {
            setSelectedId(null);
            void plans.reload();
          }}
        />
      </div>
    );
  }

  let body;
  if (tab === 'simulator') {
    body = (
      <div className="v2-reskin">
        <GrowthScheduleSimulator onCreatePlanFromSimulation={(simData) => openCreate(simData)} />
      </div>
    );
  } else if (plans.loading) {
    body = (
      <div className="cp-grid" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading plans…</span>
        {[0, 1, 2].map((i) => <Skeleton key={i} height={300} />)}
      </div>
    );
  } else if (plans.plans.length === 0) {
    body = (
      <GlassCard className="cp-empty">
        <h3 className="cp-empty__title">No compounding plans yet</h3>
        <p className="v2-dim">Create a new compounding plan or model a strategy in the Growth Schedule Simulator.</p>
        <div className="cp-add__actions">
          <Button variant="primary" onClick={() => openCreate()}>
            <LuPlus aria-hidden="true" />
            New plan
          </Button>
          <Button onClick={() => setTab('simulator')}>Open simulator</Button>
        </div>
      </GlassCard>
    );
  } else {
    body = (
      <div className="cp-grid">
        {plans.plans.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            linkedName={plans.linkedNames.get(plan.tradingAccountId)}
            onOpen={() => setSelectedId(plan.id)}
            onDelete={() => setDeleting(plan)}
          />
        ))}
        <div className="cp-add">
          <span className="cp-add__icon"><LuCirclePlus aria-hidden="true" /></span>
          <h3 className="cp-add__title">Add another plan</h3>
          <div className="cp-add__actions">
            <Button variant="primary" onClick={() => openCreate()}>
              <LuPlus aria-hidden="true" />
              New plan
            </Button>
            <Button onClick={() => setTab('simulator')}>Open simulator</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <header ref={rootRef} className="cp-head">
        <div>
          <h2 className="cp-head__title">
            Compounding engine
            <Badge>Simulator &amp; strategy</Badge>
          </h2>
          <p className="cp-head__sub">
            Build exponential growth plans, model multi-tier risk de-escalation schedules, and track compounding milestones.
          </p>
        </div>
        <Seg
          label="Compounding view"
          options={[
            { id: 'plans', label: `My plans (${plans.plans.length})` },
            { id: 'simulator', label: 'Growth schedule simulator' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </header>

      {body}

      {create ? (
        <CreatePlanModal
          tradingAccounts={plans.tradingAccounts}
          initialData={create.initialData}
          onCreate={plans.create}
          onClose={() => setCreate(null)}
          onCreated={(created) => {
            setCreate(null);
            setTab('plans');
            setSelectedId(created.id);
          }}
        />
      ) : null}

      <ConfirmModal
        open={Boolean(prompt)}
        title={prompt?.title}
        message={prompt?.message}
        confirmLabel={prompt?.confirmLabel}
        busyLabel="Deleting…"
        tone="danger"
        onConfirm={async () => {
          await plans.remove(deleting);
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

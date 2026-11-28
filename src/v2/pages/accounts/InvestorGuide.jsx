import { useId, useState } from 'react';
import { useInvestorGuide } from '../../../hooks/useInvestorGuide';
import { INVESTOR_GUIDE_COPY } from '../../../lib/investorGuide';
import { stepProgress } from '../../../lib/stepProgress';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import './guide.css';

/**
 * "How to connect" guide (classic Setup tab), collapsible. On this page the "Open accounts"
 * step buttons are left out: the user is already on Accounts.
 */
export default function InvestorGuide({ defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const g = useInvestorGuide();
  const bodyId = useId();
  const titleId = useId();
  const progress = stepProgress(g.index, g.total);

  return (
    <GlassCard className="ig-card" aria-labelledby={titleId}>
      <header className="ig-head">
        <div className="ig-head__main">
          <div className="ig-tags">
            <Badge tone="accent">{INVESTOR_GUIDE_COPY.noEa}</Badge>
            <Badge>{INVESTOR_GUIDE_COPY.readOnly}</Badge>
          </div>
          <h2 id={titleId} className="v2-card__title">{INVESTOR_GUIDE_COPY.title}</h2>
          <p className="v2-dim">{INVESTOR_GUIDE_COPY.lead}</p>
        </div>
        <Button aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => setOpen((v) => !v)}>
          {open ? 'Hide' : 'Show'}
        </Button>
      </header>

      {open ? (
        <div id={bodyId} className="ig-body">
          <div className="ig-progress">
            <div className="ig-progress__meta">
              <span>{progress.label}</span>
              <span>{progress.percent}</span>
            </div>
            <div className="ig-progress__track">
              {g.steps.map((s, i) => (
                <button
                  key={s.n}
                  type="button"
                  className="ig-dot"
                  data-state={i === g.index ? 'active' : i < g.index ? 'done' : undefined}
                  aria-label={`Go to step ${i + 1}`}
                  aria-current={i === g.index ? 'step' : undefined}
                  onClick={() => g.goTo(i)}
                />
              ))}
            </div>
          </div>

          <div key={g.animKey} className="ig-step" data-dir={g.direction > 0 ? 'next' : 'back'} role="group" aria-labelledby={`${titleId}-step`}>
            <span className="ig-step__n" aria-hidden="true">{g.step.n}</span>
            <div className="ig-step__main">
              <h3 id={`${titleId}-step`} className="ig-step__title">{g.step.title}</h3>
              <p className="ig-step__desc">{g.step.desc}</p>
              {g.step.tip ? <p className="ig-step__tip">Tip: {g.step.tip}</p> : null}
              {g.step.action === 'done' ? <p className="ig-step__done">{INVESTOR_GUIDE_COPY.done}</p> : null}
            </div>
          </div>

          <div className="ig-foot">
            <Button disabled={g.isFirst} onClick={() => g.goTo(g.index - 1)}>Back</Button>
            {g.isLast ? (
              <Button variant="primary" onClick={g.startOver}>Start over</Button>
            ) : (
              <Button variant="primary" onClick={() => g.goTo(g.index + 1)}>Next step</Button>
            )}
          </div>
        </div>
      ) : null}
    </GlassCard>
  );
}

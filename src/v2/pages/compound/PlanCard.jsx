import { LuArrowRight, LuLink, LuTrash2 } from 'react-icons/lu';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import { planCardView } from '../../../lib/compounding/planForm';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';

export default function PlanCard({ plan, linkedName, onOpen, onDelete }) {
  const v = planCardView(plan);
  return (
    <article className="v2-glass cp-card">
      <div className="cp-card__top">
        <Badge>{v.horizonLabel}</Badge>
        {v.linked ? (
          <span className="cp-linked">
            <LuLink aria-hidden="true" />
            {linkedName || 'Linked account'}
          </span>
        ) : (
          <span className="cp-linked">Standalone</span>
        )}
      </div>
      <h3 className="cp-card__name" title={plan.name}>{plan.name}</h3>
      <dl className="cp-range">
        <div>
          <dt>Starting capital</dt>
          <dd className="num">{formatMoney(v.start)}</dd>
        </div>
        <div className="cp-range__arrow" aria-hidden="true"><LuArrowRight /></div>
        <div>
          <dt>Target balance</dt>
          <dd className="num cp-target">{formatMoney(v.target)}</dd>
        </div>
      </dl>
      <p className="cp-wins">
        Estimated wins needed
        <strong className="num">~{v.winsNeeded} trades</strong>
      </p>
      <footer className="cp-card__foot">
        <Button variant="primary" className="cp-card__open" onClick={onOpen}>
          Open plan
          <LuArrowRight aria-hidden="true" />
        </Button>
        <IconButton label={`Delete ${plan.name}`} className="cp-danger" onClick={onDelete}>
          <LuTrash2 aria-hidden="true" />
        </IconButton>
      </footer>
    </article>
  );
}

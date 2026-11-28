import { useRiskEligibility } from '../../hooks/useRiskEligibility';
import { RISK_TRACK_OPTIONS } from '../../lib/accounts';
import { SIAC_COPY, siacStatusBadge } from '../../lib/siacView';
import Badge from '../ui/Badge';
import Field from '../ui/Field';
import Select from '../ui/Select';
import SiacChecklist from './SiacChecklist';
import './siac.css';

/**
 * SIAC eligibility of one account: Master / EA track picker, status and rule checklist.
 * With `header` (Overview), the header sits left of the picker and the checklist is detailed;
 * without it (account page), the picker is a labelled field and the checklist compact.
 */
export default function SiacEligibility({ account, trades, daily, maxDd = 0, onChanged, header = null }) {
  const s = useRiskEligibility({ account, trades, daily, maxDd, onChanged });
  const badge = siacStatusBadge(s.status);
  const pill = <Badge tone={badge.tone}>{badge.label}</Badge>;
  const picker = (
    <Select
      options={RISK_TRACK_OPTIONS}
      value={s.trackValue}
      onChange={(e) => void s.changeTrack(e.target.value)}
      disabled={s.busy}
      {...(header ? { 'aria-label': 'Risk track' } : {})}
    />
  );

  let body = null;
  if (s.status === 'unconfigured') body = <p className="sc-text">{SIAC_COPY.unconfigured}</p>;
  else if (s.awaitingMetrics || s.refreshing) body = <p className="sc-text" role="status">{SIAC_COPY.refreshing}</p>;
  else if (s.rules.length) body = <SiacChecklist rules={s.rules} labels={s.labels} detailed={Boolean(header)} />;

  return (
    <div className="sc-panel">
      {header ? (
        <div className="sc-head">
          <div className="sc-head__main">{header}</div>
          <div className="sc-head__side">
            <div className="sc-picker">{picker}</div>
            {pill}
          </div>
        </div>
      ) : (
        <>
          <div className="sc-row">
            <p className="sc-eyebrow">Risk track</p>
            {pill}
          </div>
          <Field label="Master or EA" className="sc-field">{picker}</Field>
        </>
      )}

      {s.msg ? <p className="sc-error" role="alert">{s.msg}</p> : null}
      {body}
      <p className="sc-foot">{SIAC_COPY.footnote}</p>
    </div>
  );
}

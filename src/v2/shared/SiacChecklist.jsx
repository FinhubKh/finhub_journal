import { LuCheck, LuMinus } from 'react-icons/lu';
import { siacRuleCounts, siacRuleRows } from '../../lib/siacView';
import Badge from '../ui/Badge';
import './siac.css';

/**
 * Read-only SIAC rule checklist. Compact: "actual / limit" per rule. `detailed` adds the
 * met / open counts, a Met / Open badge per rule and labelled Actual / Limit columns.
 */
export default function SiacChecklist({ rules, labels, detailed = false, ariaLabel = 'SIAC Eligibility checklist' }) {
  const rows = siacRuleRows(rules, labels);
  if (!rows.length) return null;
  const { passed, open } = siacRuleCounts(rows);

  const list = (
    <ul className={`sc-list${detailed ? ' sc-list--detailed' : ''}`} aria-label={ariaLabel}>
      {rows.map((row) => (
        <li key={row.id} className="sc-rule" data-met={row.met || undefined}>
          <span className="sc-mark" aria-hidden="true">{row.met ? <LuCheck /> : <LuMinus />}</span>
          <span className="sc-rule__main">
            <span className="sc-rule__title">
              {row.title}
              <span className="sr-only">{row.met ? ' — met' : ' — open'}</span>
            </span>
            {detailed ? <Badge tone={row.met ? 'accent' : 'neutral'}>{row.met ? 'Met' : 'Open'}</Badge> : null}
          </span>
          {detailed ? (
            <span className="sc-values">
              <span className="sc-value">
                <span className="sc-value__label">Actual</span>
                <span className="sc-value__num num">{row.actual}</span>
              </span>
              <span className="sc-value">
                <span className="sc-value__label">Limit</span>
                <span className="sc-value__num sc-value__num--limit num">{row.limit}</span>
              </span>
            </span>
          ) : (
            <span className="sc-pair num">
              {row.actual}
              <span className="sc-pair__sep" aria-hidden="true">/</span>
              {row.limit}
            </span>
          )}
        </li>
      ))}
    </ul>
  );

  if (!detailed) return list;

  return (
    <div className="sc-check">
      <div className="sc-check__head">
        <p className="sc-eyebrow">Rule checklist</p>
        <span className="sc-counts">
          <Badge tone="accent">{passed} met</Badge>
          {open > 0 ? <Badge>{open} open</Badge> : null}
        </span>
      </div>
      {list}
    </div>
  );
}

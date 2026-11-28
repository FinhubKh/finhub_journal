import SiacLogo from '../../../components/common/SiacLogo';
import { useSiacSummary } from '../../../hooks/useSiacSummary';
import { SIAC_COPY, siacStatusBadge } from '../../../lib/siacView';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';

/** Portfolio SIAC card: every account with its track and status; a row opens that account. */
export default function SiacAccountsCard({ accounts, onSelectAccount, onChanged }) {
  const s = useSiacSummary({ accounts, onChanged });

  let body;
  if (s.portfolioRows.length === 0) body = <p className="v2-dim">{SIAC_COPY.noAccounts}</p>;
  else if (s.refreshing) body = <p className="v2-dim" role="status">{SIAC_COPY.refreshing}</p>;
  else {
    body = (
      <ul className="ov-acctlist">
        {s.portfolioRows.map(({ account, status, track }) => {
          const badge = siacStatusBadge(status);
          return (
            <li key={account.id}>
              <button type="button" className="ov-acct" onClick={() => onSelectAccount?.(account.id)}>
                <span className="ov-acct__main">
                  <span className="ov-acct__name">
                    <span className="ov-dot" style={account.color ? { '--ov-dot': account.color } : undefined} aria-hidden="true" />
                    <span className="ov-acct__label">{account.name}</span>
                  </span>
                  <span className="ov-acct__sub">{track}</span>
                </span>
                <Badge tone={badge.tone}>{badge.label}</Badge>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <GlassCard className="ov-siaccard" aria-label="SIAC Eligibility">
      <header className="ov-siac__head ov-siaccard__head">
        <SiacLogo size={28} />
        <h2 className="v2-card__title">SIAC eligibility</h2>
      </header>
      {body}
    </GlassCard>
  );
}

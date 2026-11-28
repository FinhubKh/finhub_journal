import { accountTypeLabel } from '../../../lib/accounts';
import { fmtPnlStrict } from '../../../lib/format';
import { siacBadge } from '../../../lib/accountView';
import Badge from '../../ui/Badge';
import GlassCard from '../../ui/GlassCard';

/** "By account": rows from portfolioBreakdownRows (best PnL first); a row opens that account. */
export default function PortfolioCard({ rows, onSelectAccount }) {
  return (
    <GlassCard className="ov-pb" aria-label="By account">
      <header className="ov-pb__head">
        <h2 className="v2-card__title">By account</h2>
        <p className="v2-dim">Tap to drill into an account</p>
      </header>
      <ul className="ov-acctlist ov-pb__list">
        {rows.map(({ account, tradeCount, wr, pnl, denomination }) => {
          const siac = siacBadge(account);
          return (
            <li key={account.id}>
              <button type="button" className="ov-acct" onClick={() => onSelectAccount(account.id)}>
                <span className="ov-acct__main">
                  <span className="ov-acct__name">
                    <span className="ov-dot" style={account.color ? { '--ov-dot': account.color } : undefined} aria-hidden="true" />
                    <span className="ov-acct__label">{account.name}</span>
                    <Badge tone={siac.tone}>{siac.label}</Badge>
                  </span>
                  <span className="ov-acct__sub">{accountTypeLabel(account.account_type)}</span>
                </span>
                <span className="ov-pb__stats num">
                  <span className="ov-pb__wr">{wr}% WR</span>
                  <span className="ov-pb__pnl" data-tone={pnl >= 0 ? 'good' : 'bad'}>{fmtPnlStrict(pnl, denomination)}</span>
                  <span className="ov-pb__count">{tradeCount}t</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  );
}

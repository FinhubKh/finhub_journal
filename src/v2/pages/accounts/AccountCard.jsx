import { LuChevronRight, LuPencil, LuTrash2 } from 'react-icons/lu';
import { accountColor, accountSummary, siacBadge } from '../../../lib/accountView';
import { SIAC_ENABLED } from '../../../lib/siacView';
import Badge from '../../ui/Badge';
import { IconButton } from '../../ui/IconButton';

export default function AccountCard({ account, busy, onOpen, onEdit, onDelete }) {
  const siac = SIAC_ENABLED ? siacBadge(account) : null;
  return (
    <article className="v2-glass ac-card" style={{ '--ac-color': accountColor(account) }}>
      <span className="ac-stripe" aria-hidden="true" />
      <button type="button" className="ac-card__open" onClick={onOpen}>
        <span className="ac-card__top">
          <span className="ac-card__name">{account.name}</span>
          {siac ? <Badge tone={siac.tone}>{siac.label}</Badge> : null}
        </span>
        <span className="ac-card__meta">{accountSummary(account)}</span>
      </button>
      <span className="ac-card__actions">
        <IconButton label={`Edit ${account.name}`} disabled={busy} onClick={onEdit}>
          <LuPencil aria-hidden="true" />
        </IconButton>
        <IconButton label={`Delete ${account.name}`} className="ac-danger" disabled={busy} onClick={onDelete}>
          <LuTrash2 aria-hidden="true" />
        </IconButton>
        <IconButton label={`Open ${account.name}`} onClick={onOpen}>
          <LuChevronRight aria-hidden="true" />
        </IconButton>
      </span>
    </article>
  );
}

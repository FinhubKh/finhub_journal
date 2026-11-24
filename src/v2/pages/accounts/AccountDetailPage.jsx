import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LuArrowLeft } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { getAccountShareUrl } from '../../../api';
import SiacLogo from '../../../components/common/SiacLogo';
import InvestorSyncPanel from '../../../components/settings/InvestorSyncPanel';
import RiskEligibilityPanel from '../../../components/settings/RiskEligibilityPanel';
import { AccountFormModal } from '../../../components/settings/TradingAccountsManager';
import { useAppData } from '../../../context/AppDataContext';
import { useAccountActions } from '../../../hooks/useAccountActions';
import { useInvestorStatus } from '../../../hooks/useInvestorStatus';
import { platformLabel, platformShort } from '../../../lib/accounts';
import {
  REGENERATE_PROMPT,
  accountColor,
  accountInitial,
  accountSummary,
  publishPrompt,
  removeAccountPrompt,
  sharingText,
} from '../../../lib/accountView';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import AccountPanel from './AccountPanel';
import './accounts.css';

const DANGER = new Set(['regenerate', 'remove']);
const BUSY_LABEL = { publish: 'Publishing…', unpublish: 'Unpublishing…', regenerate: 'Regenerating…', remove: 'Removing…' };

export default function AccountDetailPage() {
  const { accountId } = useParams();
  const navigate = useNavigate();
  const {
    tradingAccounts,
    dataLoading,
    refreshTradingAccounts,
    refreshTrades,
    journalStats,
    journalDaily,
    activeAccountId,
  } = useAppData();
  const account = tradingAccounts.find((a) => a.id === accountId) || null;
  const tradingAccountsRef = useRef(tradingAccounts);
  tradingAccountsRef.current = tradingAccounts;
  const actions = useAccountActions({ onError: (message) => toast.error(message) });
  const sync = useInvestorStatus(accountId, tradingAccounts.length);
  const [editOpen, setEditOpen] = useState(false);
  const [pending, setPending] = useState(null); // 'publish' | 'unpublish' | 'regenerate' | 'remove'
  const [linkNotice, setLinkNotice] = useState('');
  // Set while Remove runs: the account leaves the list before we navigate away, and the page
  // should keep showing a skeleton then, not "Account not found".
  const [removing, setRemoving] = useState(false);
  const backToList = () => navigate(`${V2_DASHBOARD}/accounts`);

  if (!account) {
    if (dataLoading || removing) {
      return (
        <div aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading account…</span>
          <Skeleton height={320} />
        </div>
      );
    }
    return (
      <GlassCard className="ac-empty">
        <h2 className="ac-empty__title">Account not found</h2>
        <p className="v2-dim">It may have been removed.</p>
        <Button variant="primary" onClick={backToList}>Back to accounts</Button>
      </GlassCard>
    );
  }

  const busy = actions.busyId === account.id;
  const shareUrl = getAccountShareUrl(account);
  const isActive = activeAccountId === account.id;

  async function refreshAll() {
    await refreshTradingAccounts();
    await refreshTrades();
    await sync.reload();
  }

  async function copy() {
    if (!(await actions.copyLink(account))) setLinkNotice(shareUrl);
  }

  const prompts = {
    publish: publishPrompt(account, true),
    unpublish: publishPrompt(account, false),
    regenerate: REGENERATE_PROMPT,
    remove: removeAccountPrompt(account),
  };
  const runPending = {
    publish: () => actions.setPublic(account, true),
    unpublish: () => actions.setPublic(account, false),
    regenerate: () => actions.regenerateLink(account),
    remove: async () => {
      setRemoving(true);
      const ok = await actions.remove(account);
      // A delete that succeeded but whose follow-up refresh failed still leaves nothing to show here.
      if (ok || !tradingAccountsRef.current.some((a) => a.id === account.id)) backToList();
      else setRemoving(false);
    },
  };
  const prompt = pending ? prompts[pending] : null;

  return (
    <>
      <div className="ac-bar">
        <Button variant="ghost" onClick={backToList}>
          <LuArrowLeft aria-hidden="true" />
          Accounts
        </Button>
        <div className="ac-bar__actions">
          <Button disabled={busy} onClick={() => setEditOpen(true)}>Edit details</Button>
          {!account.is_default ? (
            <Button disabled={busy} onClick={() => actions.setDefault(account)}>Set as default</Button>
          ) : null}
        </div>
      </div>

      <header className="v2-glass ac-hero" style={{ '--ac-color': accountColor(account) }}>
        <span className="ac-stripe" aria-hidden="true" />
        <span className="ac-avatar" aria-hidden="true">{accountInitial(account.name)}</span>
        <div className="ac-hero__main">
          <div className="ac-hero__title">
            <h2 className="ac-hero__name">{account.name}</h2>
            <Badge>{platformShort(account.platform)}</Badge>
            {account.is_default ? <Badge>Default</Badge> : null}
          </div>
          <p className="ac-hero__meta">{accountSummary(account, { platform: true })}</p>
          <p className="ac-hero__note">
            Connect this account with its investor (read-only) password. Closed trades sync through the cloud bridge
            and stay up to date automatically — nothing to install on your PC.
          </p>
        </div>
      </header>

      <AccountPanel
        eyebrow="Sync"
        title="Investor password"
        badge={<Badge tone={sync.status ? 'good' : 'neutral'}>{sync.status ? 'Connected' : 'Not connected'}</Badge>}
      >
        <p className="ac-panel__text">
          Read-only {platformLabel(account.platform)} login. We pull closed trades for you — nothing to install on your PC.
        </p>
        <div className="ac-panel__embed v2-reskin">
          <InvestorSyncPanel account={account} status={sync.status} onChanged={sync.reload} compact />
        </div>
      </AccountPanel>

      <AccountPanel eyebrow="SIAC eligibility" title="Master / EA eligibility" icon={<SiacLogo size={36} />}>
        <div className="v2-reskin">
          <RiskEligibilityPanel
            account={account}
            trades={[]}
            daily={isActive ? journalDaily : undefined}
            maxDd={isActive ? (journalStats?.maxDD || 0) : 0}
            onChanged={refreshAll}
          />
        </div>
      </AccountPanel>

      <div className="ac-row2">
        <AccountPanel
          eyebrow="Sharing"
          title="Public link"
          badge={<Badge tone={account.is_public ? 'good' : 'neutral'}>{account.is_public ? 'Public' : 'Private'}</Badge>}
        >
          <p className="ac-panel__text">{sharingText(account.is_public)}</p>
          <div className="ac-panel__actions">
            <Button
              variant={account.is_public ? 'ghost' : 'primary'}
              disabled={busy}
              onClick={() => setPending(account.is_public ? 'unpublish' : 'publish')}
            >
              {account.is_public ? 'Unpublish' : 'Publish'}
            </Button>
            {account.is_public && shareUrl ? (
              <>
                <Button disabled={busy} onClick={copy}>Copy link</Button>
                <Button variant="danger" disabled={busy} onClick={() => setPending('regenerate')}>Regenerate</Button>
              </>
            ) : null}
          </div>
        </AccountPanel>

        <AccountPanel eyebrow="Danger zone" title="Account controls" danger>
          <p className="ac-panel__text">
            Remove this account permanently. To fix Cent ↔ USD amounts, edit the account and change Account
            currency — trades rescale automatically.
          </p>
          <div className="ac-panel__actions">
            <Button variant="danger" disabled={busy} onClick={() => setPending('remove')}>Remove account</Button>
          </div>
        </AccountPanel>
      </div>

      {editOpen ? (
        <div className="v2-reskin">
          <AccountFormModal
            mode="edit"
            account={account}
            tradingAccounts={tradingAccounts}
            onClose={() => setEditOpen(false)}
            onSaved={refreshAll}
          />
        </div>
      ) : null}

      <ConfirmModal
        open={Boolean(prompt)}
        title={prompt?.title}
        message={prompt?.message}
        confirmLabel={prompt?.confirmLabel}
        busyLabel={BUSY_LABEL[pending]}
        tone={DANGER.has(pending) ? 'danger' : 'primary'}
        onConfirm={async () => {
          await runPending[pending]();
          setPending(null);
        }}
        onClose={() => setPending(null)}
      />

      <ConfirmModal
        open={Boolean(linkNotice)}
        title="Share link"
        message={<span className="ac-url">{linkNotice}</span>}
        confirmLabel="Done"
        onClose={() => setLinkNotice('')}
      />
    </>
  );
}

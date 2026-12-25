import { useId, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuCircleCheck,
  LuCircleDashed,
  LuCopy,
  LuExternalLink,
  LuGlobe,
  LuLock,
  LuPencil,
  LuRefreshCw,
  LuRotateCw,
  LuShieldAlert,
  LuStar,
  LuTrash2,
  LuTriangleAlert,
} from 'react-icons/lu';
import { toast } from 'react-toastify';
import { getAccountShareUrl } from '../../../api';
import SiacLogo from '../../../components/common/SiacLogo';
import { useAppData } from '../../../context/AppDataContext';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import { useAccountActions } from '../../../hooks/useAccountActions';
import { useInvestorStatus } from '../../../hooks/useInvestorStatus';
import { platformLabel, platformShort, pnlDenominationLabel } from '../../../lib/accounts';
import {
  REGENERATE_PROMPT,
  accountInitial,
  accountSummary,
  publishPrompt,
  removeAccountPrompt,
  sharingText,
} from '../../../lib/accountView';
import { SIAC_ENABLED } from '../../../lib/siacView';
import { SYNC_HEALTH_STATES, syncHealthState } from '../../../lib/syncHealth';
import { formatSyncAgo, formatSyncExact } from '../../../lib/syncStatus';
import SiacEligibility from '../../shared/SiacEligibility';
import { V2_DASHBOARD } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import ConfirmModal from '../../ui/ConfirmModal';
import GlassCard from '../../ui/GlassCard';
import Skeleton from '../../ui/Skeleton';
import AccountFormModal from './AccountFormModal';
import InvestorPanel from './InvestorPanel';
import './accounts.css';

const DANGER = new Set(['regenerate', 'remove']);
const BUSY_LABEL = { publish: 'Publishing…', unpublish: 'Unpublishing…', regenerate: 'Regenerating…', remove: 'Removing…' };

const SYNC_PILL = {
  [SYNC_HEALTH_STATES.healthy]: { label: 'Connected', tone: 'good', icon: LuCircleCheck },
  [SYNC_HEALTH_STATES.stale]: { label: 'Connected', tone: 'good', icon: LuCircleCheck },
  [SYNC_HEALTH_STATES.retrying]: { label: 'Retrying', tone: 'warn', icon: LuRefreshCw },
  [SYNC_HEALTH_STATES.failed]: { label: 'Sync failed', tone: 'bad', icon: LuShieldAlert },
  [SYNC_HEALTH_STATES.never]: { label: 'Connected', tone: 'good', icon: LuCircleCheck },
  [SYNC_HEALTH_STATES.disconnected]: { label: 'Not connected', tone: 'muted', icon: LuCircleDashed },
};

function SyncStatusPill({ status }) {
  const state = syncHealthState(status);
  const cfg = SYNC_PILL[state] || SYNC_PILL[SYNC_HEALTH_STATES.disconnected];
  const Icon = cfg.icon;
  return (
    <span className="ac-pill" data-tone={cfg.tone}>
      <Icon aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}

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

  const syncHeadingId = useId();
  const sharingHeadingId = useId();
  const siacHeadingId = useId();
  const manageHeadingId = useId();

  const backToList = () => navigate(`${V2_DASHBOARD}/accounts`);

  if (!account) {
    if (dataLoading || removing) {
      return (
        <div className="ac-detail" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading account…</span>
          <Skeleton height={84} />
          <Skeleton height={160} />
          <Skeleton height={140} />
        </div>
      );
    }
    return (
      <div className="ac-detail">
        <GlassCard className="ac-empty">
          <h2 className="ac-empty__title">Account not found</h2>
          <p className="v2-dim">It may have been removed.</p>
          <Button variant="primary" onClick={backToList}>Back to accounts</Button>
        </GlassCard>
      </div>
    );
  }

  const busy = actions.busyId === account.id;
  const shareUrl = getAccountShareUrl(account);
  const isActive = activeAccountId === account.id;
  const serverName = sync.status?.broker_server || account.metaapi_server || '';
  const loginNum = sync.status?.login || account.mt_login || '';
  const brokerLogoUrl = resolveBrokerLogo(account.broker, serverName);
  const hasKnownBrokerLogo = Boolean(brokerLogoUrl && !brokerLogoUrl.endsWith('/other.svg'));
  const lastSyncLabel = sync.status?.last_synced_at
    ? formatSyncAgo(sync.status.last_synced_at)
    : sync.status
      ? 'Not synced yet'
      : 'Not connected';
  const lastSyncExact = sync.status?.last_synced_at ? formatSyncExact(sync.status.last_synced_at) : undefined;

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
    <div className="ac-detail">
      <nav className="ac-bar" aria-label="Account navigation">
        <Button variant="ghost" onClick={backToList}>
          <LuArrowLeft aria-hidden="true" />
          <span>Accounts</span>
        </Button>
        <div className="ac-bar__actions">
          <Button variant="ghost" disabled={busy} onClick={() => setEditOpen(true)}>
            <LuPencil aria-hidden="true" />
            <span>Edit details</span>
          </Button>
          {!account.is_default ? (
            <Button disabled={busy} onClick={() => actions.setDefault(account)}>
              <LuStar aria-hidden="true" />
              <span>Set as default</span>
            </Button>
          ) : null}
        </div>
      </nav>

      {/* Open-canvas account header — zero outer box border, authentic broker mark */}
      <header className="ac-hero-open">
        <div className="ac-hero-open__identity">
          {hasKnownBrokerLogo ? (
            <span className="ac-broker-mark">
              <img src={brokerLogoUrl} alt="" />
            </span>
          ) : (
            <span className="ac-broker-mark ac-broker-mark--initial" aria-hidden="true">
              {accountInitial(account.name)}
            </span>
          )}
          <div className="ac-hero-open__main">
            <div className="ac-hero-open__title-row">
              <h2 className="ac-hero-open__name">{account.name}</h2>
              <Badge>{platformShort(account.platform)}</Badge>
              {account.is_default ? <Badge tone="accent">Default</Badge> : null}
            </div>
            <p className="ac-hero-open__meta">{accountSummary(account, { platform: true })}</p>
          </div>
        </div>
        <SyncStatusPill status={sync.status} />
      </header>

      {/* Scannable 4-cell flat fact strip */}
      <dl className="ac-facts" aria-label="Account details">
        <div className="ac-fact">
          <dt className="ac-fact__label">Broker server</dt>
          <dd className="ac-fact__val" title={serverName || undefined}>
            {serverName || 'Not set'}
          </dd>
        </div>
        <div className="ac-fact">
          <dt className="ac-fact__label">Login ID</dt>
          <dd className="ac-fact__val ac-num">
            {loginNum ? `#${loginNum}` : '—'}
          </dd>
        </div>
        <div className="ac-fact">
          <dt className="ac-fact__label">Last synced</dt>
          <dd className="ac-fact__val ac-num" title={lastSyncExact}>
            {lastSyncLabel}
          </dd>
        </div>
        <div className="ac-fact">
          <dt className="ac-fact__label">Visibility</dt>
          <dd className="ac-fact__val">
            <span className="ac-fact__inline">
              {account.is_public ? <LuGlobe aria-hidden="true" /> : <LuLock aria-hidden="true" />}
              <span>{account.is_public ? 'Public link' : 'Private'}</span>
            </span>
          </dd>
        </div>
      </dl>

      {/* Section 1: Investor password sync */}
      <section className="v2-glass ac-section" aria-labelledby={syncHeadingId}>
        <header className="ac-section__head">
          <div>
            <h3 id={syncHeadingId} className="ac-section__title">Investor password sync</h3>
            <p className="ac-section__sub">
              Read-only {platformLabel(account.platform)} connection. Closed trades sync automatically — nothing to install.
            </p>
          </div>
          <SyncStatusPill status={sync.status} />
        </header>
        <div className="ac-section__body">
          <InvestorPanel account={account} status={sync.status} onChanged={sync.reload} />
        </div>
      </section>

      {/* Section 2: Public track record sharing */}
      <section className="v2-glass ac-section" aria-labelledby={sharingHeadingId}>
        <div className="ac-row">
          <div className="ac-row__text">
            <div className="ac-row__title-wrap">
              <h3 id={sharingHeadingId} className="ac-section__title">Public sharing</h3>
              <span className="ac-pill" data-tone={account.is_public ? 'good' : 'muted'}>
                {account.is_public ? <LuGlobe aria-hidden="true" /> : <LuLock aria-hidden="true" />}
                <span>{account.is_public ? 'Public' : 'Private'}</span>
              </span>
            </div>
            <p className="ac-section__sub">{sharingText(account.is_public)}</p>
          </div>
          <div className="ac-row__actions">
            <Button
              variant={account.is_public ? 'ghost' : 'primary'}
              disabled={busy}
              onClick={() => setPending(account.is_public ? 'unpublish' : 'publish')}
            >
              {account.is_public ? <LuLock aria-hidden="true" /> : <LuGlobe aria-hidden="true" />}
              <span>{account.is_public ? 'Unpublish' : 'Publish'}</span>
            </Button>
          </div>
        </div>

        {account.is_public && shareUrl ? (
          <div className="ac-row ac-row--share">
            <span className="ac-share-url" title={shareUrl}>{shareUrl}</span>
            <div className="ac-row__actions">
              <Button disabled={busy} onClick={copy}>
                <LuCopy aria-hidden="true" />
                <span>Copy link</span>
              </Button>
              <a
                className="v2-btn v2-btn--ghost"
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <LuExternalLink aria-hidden="true" />
                <span>Open</span>
              </a>
              <Button variant="ghost" disabled={busy} onClick={() => setPending('regenerate')}>
                <LuRotateCw aria-hidden="true" />
                <span>Regenerate</span>
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Section 3: SIAC eligibility (when enabled) */}
      {SIAC_ENABLED ? (
        <section className="v2-glass ac-section" aria-labelledby={siacHeadingId}>
          <header className="ac-section__head">
            <div className="ac-section__head-icon">
              <SiacLogo size={32} />
              <div>
                <h3 id={siacHeadingId} className="ac-section__title">Master / EA eligibility</h3>
                <p className="ac-section__sub">SIAC track record requirements for this account.</p>
              </div>
            </div>
          </header>
          <div className="ac-section__body">
            <SiacEligibility
              account={account}
              daily={isActive ? journalDaily : undefined}
              maxDd={isActive ? (journalStats?.maxDD || 0) : 0}
              onChanged={refreshAll}
            />
          </div>
        </section>
      ) : null}

      {/* Section 4: Account controls & danger zone (calm flat settings rows — no loud red border box) */}
      <section className="v2-glass ac-section" aria-labelledby={manageHeadingId}>
        <header className="ac-section__head ac-section__head--compact">
          <h3 id={manageHeadingId} className="ac-section__eyebrow">Account management</h3>
        </header>

        <div className="ac-row">
          <div className="ac-row__text">
            <p className="ac-row__title">
              Account currency · <span className="ac-row__muted">{pnlDenominationLabel(account.pnl_denomination)}</span>
            </p>
            <p className="ac-row__sub">
              Need to fix Cent ↔ USD amounts? Change Account currency in Edit details — existing trades rescale automatically.
            </p>
          </div>
          <div className="ac-row__actions">
            <Button variant="ghost" disabled={busy} onClick={() => setEditOpen(true)}>
              <LuPencil aria-hidden="true" />
              <span>Edit details</span>
            </Button>
          </div>
        </div>

        <div className="ac-row">
          <div className="ac-row__text">
            <p className="ac-row__title ac-row__title--danger">
              <LuTriangleAlert aria-hidden="true" />
              <span>Remove account</span>
            </p>
            <p className="ac-row__sub">
              Permanently deletes this account, all synced trades, and its stored investor login.
            </p>
          </div>
          <div className="ac-row__actions">
            <Button variant="danger" disabled={busy} onClick={() => setPending('remove')}>
              <LuTrash2 aria-hidden="true" />
              <span>Remove account</span>
            </Button>
          </div>
        </div>
      </section>

      {editOpen ? (
        <AccountFormModal
          mode="edit"
          account={account}
          tradingAccounts={tradingAccounts}
          onClose={() => setEditOpen(false)}
          onSaved={refreshAll}
        />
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
    </div>
  );
}

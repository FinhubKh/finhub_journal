import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  LuCheck,
  LuCircleDashed,
  LuPencil,
  LuRefreshCw,
  LuShieldAlert,
  LuTrash2,
  LuTriangleAlert,
} from 'react-icons/lu';
import { toast } from 'react-toastify';
import { listInvestorCredentialsStatus, runInvestorSyncAndWait } from '../../../api/investorSync';
import { useAppData } from '../../../context/AppDataContext';
import { useDialog } from '../../../context/DialogContext';
import { siacBadge } from '../../../lib/accountView';
import { accountTypeLabel, platformShort, pnlDenominationLabel } from '../../../lib/accounts';
import { SIAC_ENABLED } from '../../../lib/siacView';
import { formatSyncAgo } from '../../../lib/syncStatus';
import { SYNC_HEALTH_STATES, syncHealthState } from '../../../lib/syncHealth';
import {
  SYNC_COPY, SYNC_DISMISSED, connectInvestorMessage, syncModalDelayMs, syncResultMessage,
} from '../../../lib/syncNow';
import SyncProgressModal from '../../shared/SyncProgressModal';
import BrokerLogo from '../../shared/BrokerLogo';
import Badge from '../../ui/Badge';
import { IconButton } from '../../ui/IconButton';
import Table from '../../ui/Table';

const SYNC_STATUS_COPY = {
  [SYNC_HEALTH_STATES.healthy]: { label: 'Healthy', tone: 'good', icon: LuCheck },
  [SYNC_HEALTH_STATES.stale]: { label: 'Stale', tone: 'warn', icon: LuTriangleAlert },
  [SYNC_HEALTH_STATES.retrying]: { label: 'Retrying', tone: 'warn', icon: LuRefreshCw },
  [SYNC_HEALTH_STATES.failed]: { label: 'Failed', tone: 'bad', icon: LuShieldAlert },
  [SYNC_HEALTH_STATES.never]: { label: 'Not synced', tone: 'muted', icon: LuCircleDashed },
  [SYNC_HEALTH_STATES.disconnected]: { label: 'Not connected', tone: 'muted', icon: LuCircleDashed },
};

function stop(e) {
  e.stopPropagation();
}

function rowProps(open) {
  return {
    'data-clickable': 'true',
    tabIndex: 0,
    onClick: open,
    onKeyDown: (e) => {
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    },
  };
}

function SyncCell({ status, loading }) {
  if (loading) return <span className="ac-sync ac-sync--muted">Checking…</span>;
  const state = syncHealthState(status);
  const copy = SYNC_STATUS_COPY[state];
  const Icon = copy.icon;
  const when = status?.last_synced_at ? formatSyncAgo(status.last_synced_at) : null;
  return (
    <span className={`ac-sync ac-sync--${copy.tone}`}>
      <Icon aria-hidden="true" />
      <span className="ac-sync__label">{copy.label}</span>
      {when ? <span className="ac-sync__when">· {when}</span> : null}
    </span>
  );
}

/** Accounts table with sync health + per-row Sync now. */
export default function AccountsTable({ accounts, busyId, refreshKey = 0, onOpen, onEdit, onDelete }) {
  const { alert } = useDialog();
  const { refreshTrades } = useAppData();
  const [statuses, setStatuses] = useState([]);
  const [syncLoading, setSyncLoading] = useState(true);
  const [syncingId, setSyncingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [syncStage, setSyncStage] = useState(null);
  const abortRef = useRef(null);
  const mountedRef = useRef(true);
  const modalTimerRef = useRef(null);
  const accountKey = useMemo(() => accounts.map((a) => a.id).join(','), [accounts]);
  const syncingAccount = accounts.find((a) => a.id === syncingId) || null;

  const cancelModalTimer = () => {
    clearTimeout(modalTimerRef.current);
    modalTimerRef.current = null;
  };

  const reloadStatuses = async () => {
    try {
      const rows = await listInvestorCredentialsStatus();
      if (mountedRef.current) setStatuses(Array.isArray(rows) ? rows : []);
    } catch {
      if (mountedRef.current) setStatuses([]);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimeout(modalTimerRef.current);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSyncLoading(true);
    listInvestorCredentialsStatus()
      .then((rows) => {
        if (!cancelled) setStatuses(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setStatuses([]);
      })
      .finally(() => {
        if (!cancelled) setSyncLoading(false);
      });
    return () => { cancelled = true; };
  }, [accountKey, refreshKey]);

  const statusById = useMemo(
    () => new Map((statuses || []).map((row) => [row.trading_account_id, row])),
    [statuses],
  );

  async function syncAccount(account) {
    if (syncingId || busyId) return;
    const status = statusById.get(account.id);
    if (!status) {
      toast.info(connectInvestorMessage(account.name));
      onOpen(account.id);
      return;
    }

    const abort = new AbortController();
    abortRef.current?.abort();
    abortRef.current = abort;
    // The row's spinner shows progress; the dialog opens only for a first sync or a long one.
    const modalDelay = syncModalDelayMs(status);
    flushSync(() => {
      setSyncingId(account.id);
      setSyncStage(status.sync_stage || null);
      if (modalDelay === 0) setModalOpen(true);
    });
    cancelModalTimer();
    if (modalDelay > 0) {
      modalTimerRef.current = setTimeout(() => {
        modalTimerRef.current = null;
        if (abortRef.current === abort) setModalOpen(true);
      }, modalDelay);
    }

    try {
      const result = await runInvestorSyncAndWait(account.id, {
        signal: abort.signal,
        onStatus: (row) => {
          setSyncStage(row?.sync_stage || null);
          if (row) {
            setStatuses((prev) => {
              const next = prev.filter((r) => r.trading_account_id !== account.id);
              next.push(row);
              return next;
            });
          }
        },
      });
      cancelModalTimer();
      if (abort.signal.aborted) return;
      await refreshTrades().catch(() => {});
      await reloadStatuses();
      if (result.ok) {
        toast.success(syncResultMessage(result.row?.last_sync_summary));
      } else {
        setModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: result.error || SYNC_COPY.failedFallback });
      }
    } catch (err) {
      cancelModalTimer();
      if (err?.message !== SYNC_DISMISSED && !abort.signal.aborted) {
        await refreshTrades().catch(() => {});
        await reloadStatuses();
        setModalOpen(false);
        await alert({ title: SYNC_COPY.failedTitle, message: err.message || SYNC_COPY.errorFallback });
      }
    } finally {
      cancelModalTimer();
      if (abortRef.current === abort) abortRef.current = null;
      setModalOpen(false);
      setSyncStage(null);
      setSyncingId(null);
      if (mountedRef.current) await reloadStatuses();
    }
  }

  function syncInBackground() {
    cancelModalTimer();
    setModalOpen(false);
    toast.info(SYNC_COPY.background);
  }

  return (
    <>
      <div className="v2-glass ac-table-card" aria-busy={syncLoading || Boolean(syncingId) || undefined}>
        <Table label="Trading accounts" minWidth={820}>
          <thead>
            <tr>
              <th data-col="name">Account</th>
              <th data-col="platform">Platform</th>
              <th data-col="type">Type</th>
              <th data-col="denom">Denomination</th>
              <th data-col="sync">Sync</th>
              {SIAC_ENABLED ? <th data-col="siac">SIAC</th> : null}
              <th className="is-num" data-col="actions" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => {
              const open = () => onOpen(account.id);
              const siac = SIAC_ENABLED ? siacBadge(account) : null;
              const busy = busyId === account.id || syncingId === account.id;
              const status = statusById.get(account.id) || null;
              const hasCreds = Boolean(status);
              const syncLabel = hasCreds
                ? `Sync ${account.name} now`
                : `Connect investor password for ${account.name}`;
              return (
                <tr key={account.id} {...rowProps(open)}>
                  <td data-col="name">
                    <span className="ac-table__name">
                      <BrokerLogo
                        broker={account.broker}
                        name={account.name}
                        server={status?.broker_server || account.metaapi_server}
                        size={22}
                        className="ac-table__logo"
                      />
                      <span className="ac-table__strong">{account.name}</span>
                    </span>
                  </td>
                  <td data-col="platform">{platformShort(account.platform)}</td>
                  <td data-col="type">{accountTypeLabel(account.account_type)}</td>
                  <td data-col="denom">{pnlDenominationLabel(account.pnl_denomination)}</td>
                  <td data-col="sync">
                    <SyncCell status={status} loading={syncLoading} />
                  </td>
                  {SIAC_ENABLED ? (
                    <td data-col="siac">{siac ? <Badge tone={siac.tone}>{siac.label}</Badge> : '—'}</td>
                  ) : null}
                  <td className="is-num" data-col="actions">
                    <span className="ac-table__actions" onClick={stop} onKeyDown={stop}>
                      <IconButton
                        label={syncLabel}
                        disabled={busy || Boolean(syncingId) || syncLoading}
                        onClick={() => void syncAccount(account)}
                      >
                        <LuRefreshCw aria-hidden="true" className={syncingId === account.id ? 'ac-spin' : undefined} />
                      </IconButton>
                      <IconButton label={`Edit ${account.name}`} disabled={busy} onClick={() => onEdit(account)}>
                        <LuPencil aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        label={`Delete ${account.name}`}
                        className="ac-danger"
                        disabled={busy}
                        onClick={() => onDelete(account)}
                      >
                        <LuTrash2 aria-hidden="true" />
                      </IconButton>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>

      <SyncProgressModal
        open={modalOpen}
        accountName={syncingAccount?.name}
        stage={syncStage}
        platform={syncingAccount?.platform}
        onBackground={syncInBackground}
      />
    </>
  );
}

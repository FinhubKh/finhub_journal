import { Suspense, useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { LuRefreshCw } from 'react-icons/lu';
import { useAdminData, useAdminSearch } from '../../../hooks/useAdminData';
import { ADMIN_COPY, DEFAULT_ADMIN_SECTION, adminSection, sectionHasRefresh } from '../../../lib/adminView';
import V2ErrorBoundary from '../../ErrorBoundary';
import { V2_ADMIN } from '../../shell/nav';
import { Button } from '../../ui/Button';
import Skeleton from '../../ui/Skeleton';
import Spinner from '../../ui/Spinner';
import { AccountDetailModal, UserDetailModal } from './AdminDetails';
import AdminShell from './AdminShell';
import { AccountsTable, AdminOverview, TeamsTable, UsersTable } from './AdminTables';
import LimitsPanel from './LimitsPanel';
import SiacRulesPanel from './SiacRulesPanel';

/** Sections whose card fills the height and scrolls inside (long tables). */
const FILL = new Set(['users', 'accounts', 'teams', 'siac']);

function Loading() {
  return (
    <div className="adm-loading" aria-busy="true" aria-live="polite">
      <span className="sr-only">{ADMIN_COPY.loading}</span>
      <Skeleton height={56} />
      <Skeleton height={220} />
    </div>
  );
}

/** /v2/admin[/:section]: the admin console. Overview is /v2/admin; unknown sections go back there. */
export default function AdminPage() {
  const { section: param } = useParams();
  const { pathname } = useLocation();
  const section = param || DEFAULT_ADMIN_SECTION;
  const meta = adminSection(section);
  const data = useAdminData();
  const search = useAdminSearch({ section, ...data });
  // One detail at a time, as in classic: { kind: 'user' | 'account', id }.
  const [detail, setDetail] = useState(null);
  // A detail belongs to the section it was opened from (browser Back closes it).
  useEffect(() => setDetail(null), [section]);

  if (param && (param === DEFAULT_ADMIN_SECTION || !meta)) return <Navigate to={V2_ADMIN} replace />;

  const openUser = (id) => setDetail({ kind: 'user', id });
  const openAccount = (id) => setDetail({ kind: 'account', id });
  const closeDetail = () => setDetail(null);

  let content;
  if (section === 'siac') {
    content = <SiacRulesPanel />;
  } else if (data.loading && !data.stats) {
    // Only the first load shows the skeleton; a refresh keeps the tables (and the focused row).
    content = <Loading />;
  } else if (section === 'overview') {
    content = data.stats ? <AdminOverview tiles={data.overviewTiles} /> : null;
  } else if (section === 'limits') {
    content = <LimitsPanel limits={data.appLimits} overrideCount={data.overrideCount} onSaved={data.setAppLimits} />;
  } else if (section === 'users') {
    content = (
      <UsersTable
        rows={search.users}
        appLimits={data.appLimits}
        planByUser={data.planByUser}
        onSetPlan={data.setUserPlan}
        search={search.search}
        onSearch={search.setSearch}
        busyId={data.busyId}
        onOpen={openUser}
        onDelete={data.deleteUser}
      />
    );
  } else if (section === 'accounts') {
    content = (
      <AccountsTable
        rows={search.accounts}
        userById={data.userById}
        search={search.search}
        onSearch={search.setSearch}
        busyId={data.busyId}
        onOpen={openAccount}
        onDelete={data.deleteAccount}
      />
    );
  } else {
    content = (
      <TeamsTable
        rows={search.teams}
        userById={data.userById}
        search={search.search}
        onSearch={search.setSearch}
        busyId={data.busyId}
        onDelete={data.deleteTeam}
      />
    );
  }

  const actions = sectionHasRefresh(section) ? (
    <Button onClick={data.reload} disabled={data.loading} aria-label="Refresh" title="Refresh">
      <LuRefreshCw className={data.loading ? 'adm-spin' : undefined} aria-hidden="true" />
      <span className="adm-top__btn-label">Refresh</span>
    </Button>
  ) : null;

  return (
    <AdminShell counts={data.navCounts} title={meta.title} subtitle={meta.subtitle} actions={actions}>
      <V2ErrorBoundary key={pathname}>
        <Suspense fallback={<Spinner />}>
          <div className={`v2-page${FILL.has(section) ? ' v2-page--fill' : ''}`}>
            {data.error ? <p className="adm-error" role="alert">{data.error}</p> : null}
            {content}
          </div>
        </Suspense>
      </V2ErrorBoundary>

      <UserDetailModal
        userId={detail?.kind === 'user' ? detail.id : null}
        limitRow={detail?.kind === 'user' ? data.userById[detail.id] : null}
        defaultLimits={data.appLimits}
        busyId={data.busyId}
        onClose={closeDetail}
        onOpenAccount={openAccount}
        onDeleteUser={async (profile) => {
          if (await data.deleteUser(profile)) closeDetail();
        }}
        onSaveLimits={data.saveUserLimits}
      />
      <AccountDetailModal
        accountId={detail?.kind === 'account' ? detail.id : null}
        busyId={data.busyId}
        onClose={closeDetail}
        onOpenOwner={openUser}
        onDeleteAccount={async (account) => {
          if (await data.deleteAccount(account)) closeDetail();
        }}
      />
    </AdminShell>
  );
}

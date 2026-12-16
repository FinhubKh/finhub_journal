import { Link } from 'react-router-dom';
import { LuSearch } from 'react-icons/lu';
import { PLAN_OPTIONS } from '../../../lib/entitlements';
import { ADMIN_COPY, adminAccountRow, adminTeamRow, adminUserRow } from '../../../lib/adminView';
import { v2AdminPath } from '../../shell/nav';
import Badge from '../../ui/Badge';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';
import Select from '../../ui/Select';
import Table from '../../ui/Table';

/** The four Overview tiles; each opens its section. */
export function AdminOverview({ tiles }) {
  return (
    <div className="adm-tiles">
      {tiles.map((tile) => (
        <Link key={tile.id} className="v2-glass adm-tile" to={v2AdminPath(tile.section)}>
          <span className="adm-tile__label">{tile.label}</span>
          <span className="adm-tile__value num">{tile.value}</span>
        </Link>
      ))}
    </div>
  );
}

function SearchField({ label, value, onChange }) {
  return (
    <div className="adm-search">
      <LuSearch className="adm-search__icon" aria-hidden="true" />
      <Input
        type="search"
        aria-label={label}
        placeholder={ADMIN_COPY.search}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function TableCard({ title, searchLabel, search, onSearch, children }) {
  return (
    <GlassCard
      className="adm-card adm-card--table"
      title={title}
      actions={<SearchField label={searchLabel} value={search} onChange={onSearch} />}
    >
      {children}
    </GlassCard>
  );
}

/** Enter / Space on a focused row opens it, like a click. */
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

/** Buttons inside a clickable row must not also open the row. */
function stop(e) {
  e.stopPropagation();
}

function Usage({ usage }) {
  return (
    <span className="adm-usage num">
      {usage.used}
      {usage.limit != null ? <span className="adm-usage__limit">/ {usage.limit}</span> : null}
      {usage.custom ? <span title={ADMIN_COPY.customLimit}><Badge tone="accent">custom</Badge></span> : null}
    </span>
  );
}

function RowActions({ label, onView, onDelete, busy }) {
  return (
    <div className="adm-actions">
      {onView ? <Button onClick={onView} aria-label={`View ${label}`}>View</Button> : null}
      <Button variant="danger" onClick={onDelete} disabled={busy} aria-label={`Delete ${label}`}>Delete</Button>
    </div>
  );
}

export function UsersTable({ rows, appLimits, planByUser = {}, onSetPlan, search, onSearch, busyId, onOpen, onDelete }) {
  return (
    <TableCard title={`Users (${rows.length})`} searchLabel="Search users" search={search} onSearch={onSearch}>
      {rows.length === 0 ? (
        <p className="v2-empty">{ADMIN_COPY.noUsers}</p>
      ) : (
        <Table label="Users" minWidth={1000}>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Plan</th>
              <th>Accounts</th>
              <th>Backtests</th>
              <th className="is-num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((user) => {
              const v = adminUserRow(user, appLimits);
              return (
                <tr key={v.id} {...rowProps(() => onOpen(v.id))}>
                  <td>
                    <div className="adm-strong">{v.name}</div>
                    <div className="adm-sub">{v.email}</div>
                  </td>
                  <td><Badge tone={v.isAdmin ? 'accent' : 'neutral'}>{v.role}</Badge></td>
                  <td onClick={stop} onKeyDown={stop}>
                    <Select
                      aria-label={`Plan for ${v.email}`}
                      options={PLAN_OPTIONS}
                      value={planByUser[v.id] || 'basic'}
                      disabled={busyId === v.id || !onSetPlan}
                      onChange={(e) => void onSetPlan(user, e.target.value)}
                    />
                  </td>
                  <td><Usage usage={v.accounts} /></td>
                  <td><Usage usage={v.backtests} /></td>
                  <td className="is-num" onClick={stop} onKeyDown={stop}>
                    <RowActions
                      label={v.email}
                      onView={() => onOpen(v.id)}
                      onDelete={() => void onDelete(user)}
                      busy={busyId === v.id}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </TableCard>
  );
}

export function AccountsTable({ rows, userById, search, onSearch, busyId, onOpen, onDelete }) {
  return (
    <TableCard title={`Trading accounts (${rows.length})`} searchLabel="Search trading accounts" search={search} onSearch={onSearch}>
      {rows.length === 0 ? (
        <p className="v2-empty">{ADMIN_COPY.noAccounts}</p>
      ) : (
        <Table label="Trading accounts" minWidth={800}>
          <thead>
            <tr>
              <th>Account</th>
              <th>User</th>
              <th>Type</th>
              <th>PnL mode</th>
              <th className="is-num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((account) => {
              const v = adminAccountRow(account, userById);
              return (
                <tr key={v.id} {...rowProps(() => onOpen(v.id))}>
                  <td>
                    <div className="adm-strong">{v.name}</div>
                    {v.broker ? <div className="adm-sub">{v.broker}</div> : null}
                  </td>
                  <td>{v.owner}</td>
                  <td>{v.type}</td>
                  <td>{v.pnlMode}</td>
                  <td className="is-num" onClick={stop} onKeyDown={stop}>
                    <RowActions
                      label={v.name}
                      onView={() => onOpen(v.id)}
                      onDelete={() => void onDelete(account)}
                      busy={busyId === v.id}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </TableCard>
  );
}

export function TeamsTable({ rows, userById, search, onSearch, busyId, onDelete }) {
  return (
    <TableCard title={`Teams (${rows.length})`} searchLabel="Search teams" search={search} onSearch={onSearch}>
      {rows.length === 0 ? (
        <p className="v2-empty">{ADMIN_COPY.noTeams}</p>
      ) : (
        <Table label="Teams" minWidth={700}>
          <thead>
            <tr>
              <th>Team</th>
              <th>Creator</th>
              <th>Created</th>
              <th className="is-num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((team) => {
              const v = adminTeamRow(team, userById);
              return (
                <tr key={v.id}>
                  <td>
                    <div className="adm-strong">{v.name}</div>
                    <div className="adm-sub">{v.tag}</div>
                  </td>
                  <td>{v.creator}</td>
                  <td>{v.created}</td>
                  <td className="is-num">
                    <RowActions label={v.name} onDelete={() => void onDelete(team)} busy={busyId === v.id} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </TableCard>
  );
}

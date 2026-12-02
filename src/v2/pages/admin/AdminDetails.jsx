import { LuArrowLeft } from 'react-icons/lu';
import { useAdminAccountDetail, useAdminUserDetail } from '../../../hooks/useAdminDetail';
import { useUserLimitsForm } from '../../../hooks/useAdminLimits';
import { LIMITS_COPY, MAX_LIMIT, defaultLimitPlaceholder } from '../../../lib/adminLimits';
import { DETAIL_COPY } from '../../../lib/adminView';
import { SIAC_ENABLED } from '../../../lib/siacView';
import { TEAMS_ENABLED } from '../../../lib/teams';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Skeleton from '../../ui/Skeleton';
import StatGrid from '../../ui/StatGrid';
import Table from '../../ui/Table';

function Loading({ label }) {
  return (
    <div className="adm-loading" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <Skeleton height={120} />
      <Skeleton height={160} />
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="adm-section">
      <h3 className="adm-section__title">{title}</h3>
      {children}
    </section>
  );
}

function UserLimits({ userId, limitRow, defaultLimits, onSaveLimits }) {
  const f = useUserLimitsForm({ userId, limitRow, onSaveLimits });
  const fields = [
    { key: 'maxTradingAccounts', label: 'Trading accounts', used: limitRow?.account_count ?? 0 },
    { key: 'maxBacktests', label: 'Backtesting strategies', used: limitRow?.backtest_count ?? 0 },
  ];
  return (
    <Section title="Limits">
      <form className="adm-form adm-well" onSubmit={f.handleSave} noValidate>
        <p className="adm-hint">{LIMITS_COPY.userHint}</p>
        <div className="adm-form__grid">
          {fields.map((field) => (
            <Field key={field.key} label={`${field.label} (${field.used} used)`}>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_LIMIT}
                step={1}
                placeholder={defaultLimitPlaceholder(defaultLimits, field.key)}
                value={f.form[field.key]}
                onChange={(e) => f.setField(field.key, e.target.value)}
              />
            </Field>
          ))}
        </div>
        <p className="adm-msg" role="status" data-tone={f.msg?.type === 'error' ? 'bad' : 'accent'}>{f.msg?.text || ''}</p>
        <div className="adm-form__actions">
          {f.hasOverride ? (
            <Button disabled={f.busy} onClick={() => void f.resetToDefault()}>Reset to default</Button>
          ) : null}
          <Button variant="primary" type="submit" disabled={f.busy}>{f.busy ? 'Saving…' : 'Save limits'}</Button>
        </div>
      </form>
    </Section>
  );
}

/** One user: totals, custom limits, accounts (each opens its detail) and teams. */
export function UserDetailModal({
  userId,
  limitRow,
  defaultLimits,
  busyId,
  onClose,
  onOpenAccount,
  onDeleteUser,
  onSaveLimits,
}) {
  const { loading, error, view } = useAdminUserDetail(userId);
  const { profile } = view;

  return (
    <Modal
      open={Boolean(userId)}
      onClose={onClose}
      title={view.title}
      size="lg"
      footer={(
        <>
          <Button onClick={onClose}>Close</Button>
          {profile ? (
            <Button variant="danger" disabled={busyId === profile.id} onClick={() => void onDeleteUser(profile)}>
              Delete user
            </Button>
          ) : null}
        </>
      )}
    >
      {view.subtitle ? <p className="adm-detail__sub">{view.subtitle}</p> : null}
      {loading ? <Loading label={DETAIL_COPY.loadingUser} /> : null}
      {error ? <p className="adm-error" role="alert">{error}</p> : null}

      {!loading && profile ? (
        <div className="adm-detail">
          <div className="adm-well">
            <StatGrid items={view.stats} />
          </div>

          <UserLimits userId={profile.id} limitRow={limitRow} defaultLimits={defaultLimits} onSaveLimits={onSaveLimits} />

          <Section title={`Accounts (${view.accounts.length})`}>
            {view.accounts.length === 0 ? (
              <p className="adm-none">{DETAIL_COPY.noAccounts}</p>
            ) : (
              <div className="adm-inset">
                <Table label="Accounts" minWidth={640}>
                  <thead>
                    <tr>
                      <th>Account</th>
                      {SIAC_ENABLED ? <th>SIAC</th> : null}
                      <th className="is-num">Trades</th>
                      <th className="is-num">PnL</th>
                      <th className="is-num" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {view.accounts.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <div className="adm-strong">{a.name}</div>
                          <div className="adm-sub">{a.meta}</div>
                        </td>
                        {SIAC_ENABLED ? <td>{a.siac}</td> : null}
                        <td className="is-num">{a.trades}</td>
                        <td className="is-num"><span className="adm-pnl" data-tone={a.pnlTone}>{a.pnl}</span></td>
                        <td className="is-num">
                          <Button onClick={() => onOpenAccount(a.id)} aria-label={`View ${a.name}`}>View</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Section>

          {TEAMS_ENABLED ? (
            <Section title={`Teams (${view.teams.length})`}>
              {view.teams.length === 0 ? (
                <p className="adm-none">{DETAIL_COPY.noTeams}</p>
              ) : (
                <ul className="adm-list adm-inset">
                  {view.teams.map((t) => (
                    <li key={t.id} className="adm-list__row">
                      <div>
                        <div className="adm-strong">{t.name}</div>
                        <div className="adm-sub">{t.meta}</div>
                      </div>
                      <span className="adm-sub">{t.joined}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

/** One trading account: settings, performance, SIAC eligibility and every trade. */
export function AccountDetailModal({ accountId, busyId, onClose, onOpenOwner, onDeleteAccount }) {
  const { loading, error, view } = useAdminAccountDetail(accountId);
  const { account, owner } = view;

  return (
    <Modal
      open={Boolean(accountId)}
      onClose={onClose}
      title={view.title}
      size="lg"
      footer={(
        <>
          {owner?.id ? (
            <Button onClick={() => onOpenOwner(owner.id)}>
              <LuArrowLeft aria-hidden="true" />
              Owner
            </Button>
          ) : (
            <Button onClick={onClose}>Close</Button>
          )}
          <span className="adm-foot-gap" />
          {account ? (
            <Button variant="danger" disabled={busyId === account.id} onClick={() => void onDeleteAccount(account)}>
              Delete account
            </Button>
          ) : null}
        </>
      )}
    >
      {view.subtitle ? <p className="adm-detail__sub">{view.subtitle}</p> : null}
      {loading ? <Loading label={DETAIL_COPY.loadingAccount} /> : null}
      {error ? <p className="adm-error" role="alert">{error}</p> : null}

      {!loading && account ? (
        <div className="adm-detail">
          <div className="adm-well">
            <StatGrid items={view.info} />
          </div>
          <Section title="Performance">
            <div className="adm-well">
              <StatGrid items={view.performance} />
            </div>
          </Section>
          {SIAC_ENABLED ? (
            <Section title="SIAC eligibility">
              <div className="adm-well">
                <StatGrid items={view.siac} />
              </div>
            </Section>
          ) : null}
          <Section title={`All trades (${view.trades.length})`}>
            {view.trades.length === 0 ? (
              <p className="adm-none">{DETAIL_COPY.noTrades}</p>
            ) : (
              <div className="adm-inset adm-trades">
                <Table label="All trades" minWidth={720}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Symbol</th>
                      <th>Side</th>
                      <th>Result</th>
                      <th className="is-num">PnL</th>
                      <th className="is-num">R</th>
                      <th className="is-num">Ticket</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.trades.map((t) => (
                      <tr key={t.id}>
                        <td>{t.date}</td>
                        <td>{t.symbol}</td>
                        <td>{t.side}</td>
                        <td>{t.result}</td>
                        <td className="is-num"><span className="adm-pnl" data-tone={t.pnlTone}>{t.pnl}</span></td>
                        <td className="is-num">{t.r}</td>
                        <td className="is-num">{t.ticket}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Section>
        </div>
      ) : null}
    </Modal>
  );
}

import { useDailyPnlForm } from '../../hooks/useDailyPnlForm';
import { tradeCountLabel } from '../../lib/dailyPnl';
import { fmtPnlStrict } from '../../lib/format';
import { Button } from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import './daily.css';

const FORM_ID = 'dp-form';
const ERROR_ID = 'dp-error';

/** Calendar "Edit day": override a day's PnL / trade count, or reset it to the synced values. */
export default function DailyPnlModal({ date, tradesSum, tradeCount = 0, override, denomination = 'usd', onClose, onSaved }) {
  const f = useDailyPnlForm({ date, tradesSum, tradeCount, override, denomination, onClose, onSaved });
  const safeClose = () => {
    if (!f.busy) onClose();
  };
  const invalid = f.error ? { 'aria-invalid': true, 'aria-describedby': ERROR_ID } : {};

  return (
    <Modal
      open
      onClose={safeClose}
      title="Edit day"
      footer={(
        <>
          {f.hasOverride ? (
            <Button variant="danger" className="dp-reset" disabled={f.busy} onClick={() => void f.handleReset()}>
              Reset to synced
            </Button>
          ) : null}
          <Button onClick={safeClose} disabled={f.busy}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={f.busy}>
            {f.busy ? 'Saving…' : 'Save'}
          </Button>
        </>
      )}
    >
      <form id={FORM_ID} className="dp-form" onSubmit={f.handleSave} noValidate>
        <p className="dp-date">{f.dayLabel}</p>

        {f.syncedCount > 0 ? (
          <p className="dp-note">
            Synced: <strong>{tradeCountLabel(f.syncedCount)}</strong>
            {' · '}
            <strong className="num">{fmtPnlStrict(tradesSum, f.denom)}</strong>
            {f.hasOverride ? ' — values below override the calendar.' : ''}
          </p>
        ) : null}

        <div className="dp-grid">
          <Field label={f.pnlFieldLabel}>
            <Input
              type="number"
              step="0.01"
              placeholder={f.pnlPlaceholder}
              value={f.pnlInput}
              onChange={(e) => f.setPnlInput(e.target.value)}
              data-autofocus
              {...invalid}
            />
          </Field>
          <Field label="Trades">
            <Input
              type="number"
              min="0"
              step="1"
              placeholder="e.g. 3"
              value={f.countInput}
              onChange={(e) => f.setCountInput(e.target.value)}
              {...invalid}
            />
          </Field>
        </div>

        <Field label="Notes (optional)">
          <Input placeholder="e.g. Prop firm payout day" value={f.notes} onChange={(e) => f.setNotes(e.target.value)} />
        </Field>

        {f.error ? <p id={ERROR_ID} className="dp-error" role="alert">{f.error}</p> : null}
      </form>
    </Modal>
  );
}

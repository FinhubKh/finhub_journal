import { useState } from 'react';
import { LuCrosshair } from 'react-icons/lu';
import { toDateTimeLocalValue } from '../../../lib/chart/chartReplay';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';

/** Choose where bar replay starts: a date and time, or a candle picked on the chart. */
export default function ChartReplayModal({ initialTs, active, onStart, onPickCandle, onClose }) {
  const [value, setValue] = useState(() => toDateTimeLocalValue(initialTs));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (!busy) onClose();
  };

  async function submit(e) {
    e.preventDefault();
    const ts = Date.parse(value);
    if (!Number.isFinite(ts)) {
      setError('Choose a date and time.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (await onStart(ts)) {
        onClose();
        return;
      }
      setError('No candles are available for that time.');
    } catch (err) {
      setError(err?.message || 'Could not load candles for that time.');
    }
    setBusy(false);
  }

  return (
    <Modal
      open
      onClose={close}
      title={active ? 'Change replay start' : 'Start replay'}
      footer={(
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form="kc-replay-form" disabled={busy || !value}>
            {busy ? 'Loading…' : active ? 'Go to this time' : 'Start replay'}
          </Button>
        </>
      )}
    >
      <form id="kc-replay-form" className="kc-replay-modal" onSubmit={submit}>
        <Field label="Start date and time">
          <Input
            type="datetime-local"
            value={value}
            max={toDateTimeLocalValue(Date.now())}
            onChange={(e) => setValue(e.target.value)}
            disabled={busy}
            required
            data-autofocus
          />
        </Field>
        {error ? <p className="kc__err" role="alert">{error}</p> : null}
        <div className="kc-replay-modal__or">or</div>
        <Button onClick={onPickCandle} disabled={busy}>
          <LuCrosshair aria-hidden="true" />
          Select a candle on the chart
        </Button>
      </form>
    </Modal>
  );
}

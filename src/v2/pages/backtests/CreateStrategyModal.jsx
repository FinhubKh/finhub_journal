import { useState } from 'react';
import { toast } from 'react-toastify';
import { createBacktest } from '../../../api/backtests';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';

const FORM_ID = 'bt-create-form';
const ERROR_ID = 'bt-create-error';

export default function CreateStrategyModal({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (busy) return;
    setName('');
    setError('');
    onClose();
  };

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const clean = name.trim();
    if (!clean) {
      setError('Please enter a strategy name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await createBacktest({ name: clean, currency: 'usd', reportMeta: {}, dailyRows: [] });
      toast.success('Strategy created');
      setName('');
      onCreated(created);
    } catch (err) {
      setError(err?.message || 'Could not create strategy.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title="New strategy"
      footer={(
        <>
          <Button onClick={close} disabled={busy}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={busy}>
            {busy ? 'Creating…' : 'Create'}
          </Button>
        </>
      )}
    >
      <form id={FORM_ID} className="bt-form" onSubmit={submit}>
        <Field label="Strategy name">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. OneCERSIEntry - Run 1"
            maxLength={120}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ERROR_ID : undefined}
            data-autofocus
          />
        </Field>
        {error ? <p id={ERROR_ID} className="bt-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

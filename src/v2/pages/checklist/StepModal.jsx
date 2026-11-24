import { useState } from 'react';
import { useStepForm } from '../../../hooks/useStepForm';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';

const FORM_ID = 'ck-step-form';
const ERROR_ID = 'ck-step-error';

/** Add (no step) or edit a checklist step. Errors show inline. */
export default function StepModal({ open, step = null, onClose }) {
  const [error, setError] = useState('');
  const [errorKey, setErrorKey] = useState(0); // remounts the alert so a repeated error is announced again
  const close = () => {
    setError('');
    onClose();
  };
  const form = useStepForm({ isOpen: open, step, onClose: close, onError: ({ message }) => {
    setError(message);
    setErrorKey((k) => k + 1);
  } });
  const safeClose = () => {
    if (!form.saving) close();
  };

  let saveLabel = form.isEdit ? 'Save changes' : 'Add step';
  if (form.saving) saveLabel = form.isEdit ? 'Saving…' : 'Adding…';

  return (
    <Modal
      open={open}
      onClose={safeClose}
      title={form.isEdit ? 'Edit checklist step' : 'Add checklist step'}
      footer={(
        <>
          <Button onClick={safeClose} disabled={form.saving}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={form.saving}>{saveLabel}</Button>
        </>
      )}
    >
      <form id={FORM_ID} className="ck-form" onSubmit={form.save} noValidate>
        <Field label="Section (e.g. HTF Context)">
          <Input
            value={form.section}
            onChange={(e) => form.setSection(e.target.value)}
            placeholder="Section name"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ERROR_ID : undefined}
            data-autofocus
          />
        </Field>
        <Field label="Step title">
          <Input
            value={form.title}
            onChange={(e) => form.setTitle(e.target.value)}
            placeholder="e.g. Check Daily Bias"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ERROR_ID : undefined}
          />
        </Field>
        {error ? <p key={errorKey} id={ERROR_ID} className="ck-error" role="alert">{error}</p> : null}
      </form>
    </Modal>
  );
}

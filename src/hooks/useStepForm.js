import { useEffect, useState } from 'react';
import { insertStep, updateStep } from '../api';
import { useAppData } from '../context/AppDataContext';
import { validateStep } from '../lib/checklistView';

/**
 * Add / edit a checklist step. `onError({ title, message })` handles missing fields and save
 * failures (classic shows an alert, v2 shows the message inline). Closes via onClose on success.
 */
export function useStepForm({ isOpen, step = null, onClose, onError }) {
  const { userSteps, refreshSteps } = useAppData();
  const isEdit = Boolean(step);
  const [section, setSection] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSection(step?.section || '');
    setTitle(step?.title || '');
  }, [isOpen, step]);

  async function save(e) {
    e?.preventDefault();
    if (saving) return;
    const result = validateStep({ section, title });
    if (result.error) {
      await onError?.({ title: 'Missing fields', message: result.error });
      return;
    }
    setSaving(true);
    try {
      if (isEdit) await updateStep(step.id, result.values);
      else await insertStep(result.values.section, result.values.title, userSteps.length);
      await refreshSteps();
      onClose();
    } catch {
      await onError?.({
        title: 'Error',
        message: isEdit ? 'Could not update checklist step.' : 'Could not add checklist step.',
      });
    } finally {
      setSaving(false);
    }
  }

  return { isEdit, section, setSection, title, setTitle, saving, save };
}

import { useCallback, useMemo, useRef, useState } from 'react';
import { deleteStep } from '../api';
import { useAppData } from '../context/AppDataContext';
import { checklistProgress, groupStepsBySection, toggleChecked } from '../lib/checklistView';
import { fireConfetti, playFanfare, playTick, playUncheck, unlockAudio } from '../lib/effects';

/**
 * Pre-trade checklist state shared by classic ChecklistCard and the v2 Checklist.
 * Ticks live in memory only (cleared on reload), as before.
 * onError(message) is called when a delete fails; confirming a delete is the caller's job.
 */
export function useChecklist({ onError } = {}) {
  const { userSteps, refreshSteps } = useAppData();
  const [checked, setChecked] = useState(() => new Set());
  const [busyId, setBusyId] = useState(null);
  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const sections = useMemo(() => groupStepsBySection(userSteps), [userSteps]);
  const total = userSteps.length;
  const { pct, complete } = checklistProgress(total, checked.size);

  // Sounds and confetti run here, outside the state updater: StrictMode calls updaters twice.
  const toggle = useCallback((id) => {
    unlockAudio();
    const { next, checked: nowChecked } = toggleChecked(checkedRef.current, id);
    checkedRef.current = next;
    setChecked(next);
    if (nowChecked) playTick();
    else playUncheck();
    if (nowChecked && total > 0 && next.size === total) {
      fireConfetti(document.getElementById('confetti-container'));
      playFanfare();
    }
  }, [total]);

  const reset = useCallback(() => {
    checkedRef.current = new Set();
    setChecked(new Set());
  }, []);

  /** Deletes a step (no confirm). Resolves true on success. */
  const remove = useCallback(async (step) => {
    setBusyId(step.id);
    try {
      await deleteStep(step.id);
      // Update the ref too, so a tick made before the next render can't bring the deleted id back.
      const next = new Set(checkedRef.current);
      next.delete(step.id);
      checkedRef.current = next;
      setChecked(next);
      await refreshSteps();
      return true;
    } catch {
      await onErrorRef.current?.('Could not delete checklist step.');
      return false;
    } finally {
      setBusyId(null);
    }
  }, [refreshSteps]);

  return {
    sections,
    total,
    done: checked.size,
    pct,
    complete,
    isChecked: (id) => checked.has(id),
    busyId,
    toggle,
    reset,
    remove,
  };
}

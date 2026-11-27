import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { SETTINGS_SAVE_DELAY, settingsPayload, settingsSnapshot } from '../lib/compounding/planSettings';

/**
 * Auto-saving plan settings. `form` starts from `config` and follows it when the saved settings
 * change from elsewhere; edits are sent through `onUpdate` SETTINGS_SAVE_DELAY ms after the last one.
 * A failed save toasts and is forgotten, so the next edit sends the settings again.
 */
export function usePlanSettings({ account, config, onUpdate }) {
  const [form, setForm] = useState(config);
  const lastSavedRef = useRef(settingsSnapshot(config));
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    const snap = settingsSnapshot(config);
    if (snap === lastSavedRef.current) return;
    setForm(config);
    lastSavedRef.current = snap;
  }, [config]);

  useEffect(() => {
    if (!form) return undefined;
    if (settingsSnapshot(form) === lastSavedRef.current) return undefined;

    const timer = setTimeout(() => {
      const payload = settingsPayload(form, account);
      const nextSnap = settingsSnapshot(payload);
      const prevSnap = lastSavedRef.current;
      if (nextSnap === prevSnap) return;
      lastSavedRef.current = nextSnap;
      Promise.resolve(onUpdateRef.current(payload)).catch((e) => {
        // Unless a newer save went out meanwhile, the stored settings are still the previous ones.
        if (lastSavedRef.current === nextSnap) lastSavedRef.current = prevSnap;
        toast.error(e?.message || 'Failed to save settings');
      });
    }, SETTINGS_SAVE_DELAY);

    return () => clearTimeout(timer);
  }, [form, account]);

  const setField = useCallback((key, value) => setForm((prev) => ({ ...prev, [key]: value })), []);

  return { form, setField };
}

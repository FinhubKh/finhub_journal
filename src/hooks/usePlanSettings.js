import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  SETTINGS_SAVE_DELAY,
  mergeStoredSettings,
  settingsPayload,
  settingsSnapshot,
  snapshotAfterFailedSave,
} from '../lib/compounding/planSettings';

/**
 * Auto-saving plan settings. `form` starts from `config` and follows it when the saved settings
 * change (a save's response or a change from elsewhere), except for fields edited since the last
 * save went out: those keep the edit (mergeStoredSettings). Edits are sent through `onUpdate`
 * SETTINGS_SAVE_DELAY ms after the last one.
 * A failed save toasts and is forgotten, so the next edit sends the settings again. An edit still
 * waiting when the settings unmount (tab switch, Back) is sent right away.
 */
export function usePlanSettings({ account, config, onUpdate }) {
  const [form, setForm] = useState(config);
  const lastSavedRef = useRef(settingsSnapshot(config));
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  // The stored settings; a failed save does not change them.
  const configRef = useRef(config);
  configRef.current = config;

  // The form as it was when the last save went out (at first, the settings it started from).
  // A field still equal to it has not been edited since.
  const sentRef = useRef(config);

  useEffect(() => {
    const snap = settingsSnapshot(config);
    if (snap === lastSavedRef.current) return;
    const sent = sentRef.current;
    setForm((prev) => mergeStoredSettings({ form: prev, sent, stored: config }));
    sentRef.current = config;
    lastSavedRef.current = snap;
  }, [config]);

  // The save waiting for its timer; leaving the tab sends it instead of dropping the edit.
  const pendingRef = useRef(null);
  useEffect(() => () => pendingRef.current?.(), []);

  useEffect(() => {
    pendingRef.current = null;
    if (!form) return undefined;
    if (settingsSnapshot(form) === lastSavedRef.current) return undefined;

    const save = () => {
      pendingRef.current = null;
      const payload = settingsPayload(form, account);
      const nextSnap = settingsSnapshot(payload);
      if (nextSnap === lastSavedRef.current) return;
      lastSavedRef.current = nextSnap;
      sentRef.current = form;
      // .then() also catches an onUpdate that throws synchronously.
      Promise.resolve()
        .then(() => onUpdateRef.current(payload))
        .catch((e) => {
          lastSavedRef.current = snapshotAfterFailedSave({
            current: lastSavedRef.current,
            sent: nextSnap,
            stored: settingsSnapshot(configRef.current),
          });
          // Nothing of this save was stored: its edits count as unsaved again.
          if (sentRef.current === form) sentRef.current = configRef.current;
          toast.error(e?.message || 'Failed to save settings');
        });
    };
    pendingRef.current = save;
    const timer = setTimeout(save, SETTINGS_SAVE_DELAY);

    return () => clearTimeout(timer);
  }, [form, account]);

  const setField = useCallback((key, value) => setForm((prev) => ({ ...prev, [key]: value })), []);

  return { form, setField };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { getCoachSettings, saveCoachSettings } from '../../../api/coach';
import {
  chatErrorMessage, COACH_SETTINGS_EVENT, detectTimezone, enableWithFallback, saveWithZoneFallback, settingsToSave,
} from '../../../lib/coachView';

/**
 * settings: null while loading; { enabled, language, timezone, saved } after.
 * `reload` tries again after a load error.
 * `save(patch)` and `enable()` resolve to `{ fellBack }`. Once a settings row exists they send only the changed
 * fields. The very first save sends the browser's time zone too; if Postgres does not know that zone, they save
 * again with DEFAULT_TIMEZONE (`fellBack: true`, so the caller can tell the trader, who can pick another zone in
 * Settings). A zone passed in the patch is never replaced. Every successful save fires COACH_SETTINGS_EVENT.
 */
export function useCoachSettings() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  // The newest settings, read when a save runs (not when it was asked for), so saves queued one after the
  // other each build on the one before.
  const latest = useRef(null);

  const apply = useCallback((next) => {
    latest.current = next;
    setSettings(next);
  }, []);

  useEffect(() => {
    let alive = true;
    getCoachSettings()
      .then((row) => {
        if (!alive) return;
        apply(row
          ? { ...row, saved: true }
          : { enabled: false, language: 'en', timezone: detectTimezone(), saved: false });
      })
      .catch((e) => alive && setError(chatErrorMessage(e)));
    return () => { alive = false; };
  }, [reloadKey, apply]);

  useEffect(() => {
    const sync = () => setReloadKey((k) => k + 1);
    window.addEventListener(COACH_SETTINGS_EVENT, sync);
    return () => window.removeEventListener(COACH_SETTINGS_EVENT, sync);
  }, []);

  const reload = useCallback(() => {
    setError('');
    setReloadKey((k) => k + 1);
  }, []);

  // One upsert of `patch`.
  const write = useCallback(async (patch) => {
    const row = await saveCoachSettings(settingsToSave(latest.current, patch));
    apply({ ...row, saved: true });
    window.dispatchEvent(new Event(COACH_SETTINGS_EVENT));
    return row;
  }, [apply]);

  const save = useCallback((patch) => saveWithZoneFallback(write, patch, latest.current?.timezone), [write]);
  const enable = useCallback(() => enableWithFallback(write, latest.current?.timezone), [write]);

  return { settings, error, reload, save, enable };
}

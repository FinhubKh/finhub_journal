import { useCallback, useEffect, useState } from 'react';
import { getCoachSettings, saveCoachSettings } from '../../../api/coach';
import { chatErrorMessage, detectTimezone, enableWithFallback } from '../../../lib/coachView';

/**
 * settings: null while loading; { enabled, language, timezone, saved } after.
 * `reload` tries again after a load error. `enable` turns the coach on and resolves to `{ fellBack }`:
 * if the browser's time zone is one Postgres does not know, it saves again with DEFAULT_TIMEZONE
 * (`fellBack: true`, so the caller can tell the trader; they can pick another zone in Settings).
 */
export function useCoachSettings() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    getCoachSettings()
      .then((row) => {
        if (!alive) return;
        setSettings(row
          ? { ...row, saved: true }
          : { enabled: false, language: 'en', timezone: detectTimezone(), saved: false });
      })
      .catch((e) => alive && setError(chatErrorMessage(e)));
    return () => { alive = false; };
  }, [reloadKey]);

  const reload = useCallback(() => {
    setError('');
    setReloadKey((k) => k + 1);
  }, []);

  const save = useCallback(async (patch) => {
    const next = { ...settings, ...patch };
    const row = await saveCoachSettings(next);
    setSettings({ ...row, saved: true });
    return row;
  }, [settings]);

  const enable = useCallback(() => enableWithFallback(save, settings?.timezone), [save, settings]);

  return { settings, error, reload, save, enable };
}

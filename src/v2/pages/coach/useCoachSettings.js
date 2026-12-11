import { useCallback, useEffect, useState } from 'react';
import { getCoachSettings, saveCoachSettings } from '../../../api/coach';
import { chatErrorMessage, DEFAULT_TIMEZONE, detectTimezone, isUnknownTimezone } from '../../../lib/coachView';

/**
 * settings: null while loading; { enabled, language, timezone, saved } after.
 * `reload` tries again after a load error. `enable` turns the coach on: if the browser's time zone
 * is one Postgres does not know, it saves again with DEFAULT_TIMEZONE (the trader can pick another in Settings).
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

  const enable = useCallback(async () => {
    try {
      return await save({ enabled: true });
    } catch (e) {
      if (!isUnknownTimezone(e) || settings?.timezone === DEFAULT_TIMEZONE) throw e;
      return save({ enabled: true, timezone: DEFAULT_TIMEZONE });
    }
  }, [save, settings]);

  return { settings, error, reload, save, enable };
}

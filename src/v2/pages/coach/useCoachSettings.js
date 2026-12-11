import { useCallback, useEffect, useState } from 'react';
import { getCoachSettings, saveCoachSettings } from '../../../api/coach';
import { detectTimezone } from '../../../lib/coachView';

/** settings: null while loading; { enabled, language, timezone, saved } after. */
export function useCoachSettings() {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    getCoachSettings()
      .then((row) => {
        if (!alive) return;
        setSettings(row
          ? { ...row, saved: true }
          : { enabled: false, language: 'en', timezone: detectTimezone(), saved: false });
      })
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, []);

  const save = useCallback(async (patch) => {
    const next = { ...settings, ...patch };
    const row = await saveCoachSettings(next);
    setSettings({ ...row, saved: true });
    return row;
  }, [settings]);

  return { settings, error, save };
}

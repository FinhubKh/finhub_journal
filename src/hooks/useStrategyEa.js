import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { deleteStrategyEa, fetchStrategyEa, strategyEaDownloadUrl, uploadStrategyEa } from '../api/strategyEa';
import { validateEaFile } from '../lib/strategyEa';

/** The Expert Advisor attached to one Strategy Lab strategy: load, upload/replace, remove, download. */
export function useStrategyEa(backtestId) {
  const [ea, setEa] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const idRef = useRef(backtestId);
  idRef.current = backtestId;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setEa(null);
    fetchStrategyEa(backtestId)
      .then((file) => { if (alive) setEa(file); })
      .catch((err) => { if (alive) setError(err?.message || 'Could not load the EA file.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [backtestId]);

  const onFile = useCallback(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      validateEaFile(file);
    } catch (err) {
      toast.error(err.message);
      return;
    }
    const id = idRef.current;
    setBusy(true);
    setError('');
    try {
      const saved = await uploadStrategyEa(id, file);
      if (idRef.current === id) setEa(saved);
      toast.success('EA uploaded');
    } catch (err) {
      toast.error(err?.message || 'Could not upload the EA file.');
    } finally {
      setBusy(false);
    }
  }, []);

  const remove = useCallback(async () => {
    setBusy(true);
    try {
      await deleteStrategyEa(ea);
      setEa(null);
      toast.success('EA removed');
    } catch (err) {
      toast.error(err?.message || 'Could not remove the EA file.');
    } finally {
      setBusy(false);
    }
  }, [ea]);

  const download = useCallback(async () => {
    try {
      window.location.assign(await strategyEaDownloadUrl(ea));
    } catch (err) {
      toast.error(err?.message || 'Could not download the EA file.');
    }
  }, [ea]);

  return { ea, loading, error, busy, onFile, remove, download };
}

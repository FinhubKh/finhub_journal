import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { saveBacktestUpload } from '../api/backtests';
import { buildUploadPayload } from '../lib/backtestView';
import { decodeMt5ReportText } from '../lib/mt5BacktestParse';
import Mt5Worker from '../workers/mt5Worker?worker';

/**
 * MT5 Strategy Tester report upload: pick a file → parse it in a worker → preview → save.
 * `onSaved` runs after a successful save (e.g. reload the strategy).
 */
export function useMt5Upload(backtestId, onSaved) {
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [fileLabel, setFileLabel] = useState('');
  const [preview, setPreview] = useState(null);
  const [sourceHtml, setSourceHtml] = useState(null);
  const [saving, setSaving] = useState(false);
  const workerRef = useRef(null);
  // Bumped per picked file and on unmount, so a read still in flight never starts a worker nobody owns.
  const runRef = useRef(0);

  const stopWorker = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
  }, []);

  // Never leave a parse running after the page is gone.
  useEffect(() => () => {
    runRef.current += 1;
    stopWorker();
  }, [stopWorker]);

  const onFile = useCallback(async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const run = ++runRef.current;
    stopWorker(); // a newer file replaces a parse still in flight
    setParseError('');
    setPreview(null);
    setSourceHtml(null);
    setParsing(true);
    setFileLabel(file.name);
    try {
      const buf = await file.arrayBuffer();
      if (run !== runRef.current) return; // superseded by a newer file, or unmounted
      setSourceHtml(decodeMt5ReportText(buf));
      const worker = new Mt5Worker();
      workerRef.current = worker;
      worker.onmessage = ({ data }) => {
        if (data.success) {
          setPreview(data.parsed);
        } else {
          setPreview(null);
          setParseError(data.error || 'Could not parse this HTML report.');
        }
        setParsing(false);
        stopWorker();
      };
      worker.onerror = () => {
        setPreview(null);
        setParseError('A worker error occurred during parsing.');
        setParsing(false);
        stopWorker();
      };
      worker.postMessage({ buffer: buf });
    } catch (err) {
      if (run !== runRef.current) return;
      setPreview(null);
      setParseError(err?.message || 'Could not read this file.');
      setParsing(false);
    }
  }, [stopWorker]);

  const cancel = useCallback(() => {
    setPreview(null);
    setSourceHtml(null);
    setFileLabel('');
  }, []);

  const save = useCallback(async () => {
    if (!backtestId || !preview) return;
    setSaving(true);
    try {
      await saveBacktestUpload(backtestId, buildUploadPayload(preview, sourceHtml));
      await onSaved?.();
      cancel();
      toast.success('Report saved successfully');
    } catch (err) {
      toast.error(err?.message || 'Could not save report.');
    } finally {
      setSaving(false);
    }
  }, [backtestId, preview, sourceHtml, onSaved, cancel]);

  return { parsing, parseError, fileLabel, preview, saving, onFile, save, cancel };
}

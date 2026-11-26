import { useCallback, useEffect, useState } from 'react';
import {
  MAX_IMAGES,
  deleteTradeImage,
  fetchTradeImagesWithUrls,
  uploadTradeImage,
  validateTradeImageFile,
} from '../api/tradeImages';
import { pastedImageItem, screenshotState } from '../lib/tradeDetail';

/**
 * Screenshots of one manual trade: load, upload (a picked or pasted file), delete.
 * Errors land in `error`; classic and v2 both show it inline.
 * `showUploader` stays true while an upload runs (classic used to hide the uploader then).
 */
export function useTradeScreenshots(tradeId, enabled) {
  const [images, setImages] = useState([]);
  const [labelValue, setLabelValue] = useState('Entry');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!enabled || !tradeId) {
      setImages([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setImages(await fetchTradeImagesWithUrls(tradeId));
    } catch (err) {
      setError(err.message || 'Could not load screenshots.');
      setImages([]);
    } finally {
      setLoading(false);
    }
  }, [enabled, tradeId]);

  useEffect(() => {
    load();
  }, [load]);

  async function upload(file) {
    if (!file) return;
    setError(null);
    try {
      validateTradeImageFile(file);
      setUploading(true);
      const row = await uploadTradeImage(tradeId, file, labelValue);
      setImages((prev) => [...prev, row]);
    } catch (err) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  /** onPaste handler: uploads the first pasted image, if any. */
  async function handlePaste(e) {
    if (images.length >= MAX_IMAGES || uploading) return;
    const item = pastedImageItem(e.clipboardData?.items);
    if (!item) return;
    e.preventDefault();
    const file = item.getAsFile();
    if (file) await upload(file);
  }

  async function remove(image) {
    setBusyId(image.id);
    setError(null);
    try {
      await deleteTradeImage(image);
      setImages((prev) => prev.filter((img) => img.id !== image.id));
    } catch (err) {
      setError(err.message || 'Could not delete image.');
    } finally {
      setBusyId(null);
    }
  }

  const { showUploader, atLimit } = screenshotState({ count: images.length, loading, max: MAX_IMAGES });

  return {
    images,
    labelValue,
    setLabelValue,
    loading,
    uploading,
    busyId,
    error,
    upload,
    handlePaste,
    remove,
    showUploader,
    atLimit,
    max: MAX_IMAGES,
  };
}

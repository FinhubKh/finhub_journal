import { useEffect, useRef, useState } from 'react';
import { MAX_IMAGES } from '../../api/tradeImages';
import { useTradeScreenshots } from '../../hooks/useTradeScreenshots';
import { SCREENSHOT_LABEL_OPTIONS } from '../../lib/tradeDetail';
import { btnGhost, btnOutline, label, msgError } from '../../lib/ui';
import CustomDropdown from '../common/CustomDropdown';

export default function TradeScreenshots({ tradeId, enabled }) {
  const inputRef = useRef(null);
  const {
    images, labelValue, setLabelValue, loading, uploading, busyId, error,
    upload, handlePaste, remove: handleDelete, showUploader, atLimit,
  } = useTradeScreenshots(tradeId, enabled);
  const [previewUrl, setPreviewUrl] = useState(null);

  useEffect(() => {
    if (!previewUrl) return;
    // Capture phase + stopPropagation: Escape closes the preview only, not the trade modal behind it.
    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPreviewUrl(null);
      }
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [previewUrl]);

  if (!enabled) return null;

  async function handleFiles(fileList) {
    await upload(fileList?.[0]);
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <div className="space-y-3" onPaste={handlePaste}>
      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
          Setup screenshots
        </div>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Manual trades only. Upload or paste up to {MAX_IMAGES} chart images (max 5MB each).
        </p>
      </div>

      {error && <p className={msgError}>{error}</p>}

      {loading ? (
        <p className="text-sm text-zinc-400 dark:text-zinc-500">Loading screenshots...</p>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {images.map((img) => (
            <div key={img.id} className="group relative overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
              <button
                type="button"
                className="block aspect-[4/3] w-full overflow-hidden"
                onClick={() => img.url && setPreviewUrl(img.url)}
              >
                {img.url ? (
                  <img
                    src={img.url}
                    alt={img.label}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-zinc-400 dark:text-zinc-500">Unavailable</div>
                )}
              </button>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 border-t border-zinc-100 dark:border-zinc-800">
                <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  {img.label}
                </span>
                <button
                  type="button"
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  disabled={busyId === img.id}
                  onClick={() => handleDelete(img)}
                >
                  {busyId === img.id ? '...' : 'Delete'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showUploader && (
        <div className="space-y-2 rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/60 p-3">
          <div>
            <label className={label}>Label</label>
            <CustomDropdown
              className="w-full"
              menuClassName="w-full"
              value={labelValue}
              onChange={setLabelValue}
              options={SCREENSHOT_LABEL_OPTIONS}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={btnOutline}
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? 'Uploading...' : 'Upload image'}
            </button>
            <span className="self-center text-xs text-zinc-400 dark:text-zinc-500">or paste (Ctrl/Cmd+V)</span>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
        </div>
      )}

      {atLimit && (
        <p className="text-xs text-zinc-400 dark:text-zinc-500">Screenshot limit reached ({MAX_IMAGES}).</p>
      )}

      {previewUrl && (
        <div
          className="fixed inset-0 z-[220] flex items-center justify-center bg-zinc-900/70 p-4"
          role="presentation"
          onClick={() => setPreviewUrl(null)}
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <img src={previewUrl} alt="Screenshot preview" className="max-h-[85vh] w-auto rounded-xl" />
            <button
              className={`${btnGhost} absolute right-2 top-2 bg-white/90`}
              type="button"
              onClick={() => setPreviewUrl(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

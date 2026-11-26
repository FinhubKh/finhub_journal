import { useState } from 'react';
import { LuImagePlus } from 'react-icons/lu';
import { useTradeScreenshots } from '../../hooks/useTradeScreenshots';
import { SCREENSHOT_LABEL_OPTIONS } from '../../lib/tradeDetail';
import { Button } from '../ui/Button';
import Field from '../ui/Field';
import FileButton from '../ui/FileButton';
import Modal from '../ui/Modal';
import Select from '../ui/Select';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';

/** Setup screenshots of one manual trade: thumbnails, preview, upload / paste, delete. */
export default function TradeScreenshots({ tradeId }) {
  const shots = useTradeScreenshots(tradeId, true);
  const [preview, setPreview] = useState(null);

  async function pick(e) {
    const input = e.target;
    await shots.upload(input.files?.[0]);
    input.value = '';
  }

  return (
    <section className="tr-shots" aria-label="Setup screenshots" onPaste={(e) => void shots.handlePaste(e)}>
      <div>
        <h3 className="tr-eyebrow">Setup screenshots</h3>
        <p className="tr-hint">Manual trades only. Upload or paste up to {shots.max} chart images (max 5MB each).</p>
      </div>

      {shots.error ? <p className="tr-error" role="alert">{shots.error}</p> : null}

      {shots.loading ? (
        <p className="tr-hint">Loading screenshots…</p>
      ) : shots.images.length > 0 ? (
        <ul className="tr-thumbs">
          {shots.images.map((img) => (
            <li key={img.id} className="tr-thumb">
              <button
                type="button"
                className="tr-thumb__open"
                disabled={!img.url}
                aria-label={img.url ? `Open ${img.label} screenshot` : `${img.label} screenshot unavailable`}
                onClick={() => setPreview(img)}
              >
                {img.url ? (
                  <img className="tr-thumb__pic" src={img.url} alt="" loading="lazy" decoding="async" />
                ) : (
                  'Unavailable'
                )}
              </button>
              <div className="tr-thumb__bar">
                <span className="tr-thumb__label">{img.label}</span>
                <Button
                  variant="danger"
                  className="tr-thumb__del"
                  disabled={shots.busyId === img.id}
                  aria-label={`Delete ${img.label} screenshot`}
                  onClick={() => void shots.remove(img)}
                >
                  {shots.busyId === img.id ? '…' : 'Delete'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {shots.showUploader ? (
        <div className="tr-uploader">
          <Field label="Label">
            <Select
              options={SCREENSHOT_LABEL_OPTIONS}
              value={shots.labelValue}
              onChange={(e) => shots.setLabelValue(e.target.value)}
            />
          </Field>
          <div className="tr-uploader__row">
            <FileButton accept={ACCEPT} disabled={shots.uploading} onChange={(e) => void pick(e)}>
              <LuImagePlus aria-hidden="true" />
              {shots.uploading ? 'Uploading…' : 'Upload image'}
            </FileButton>
            <span className="tr-hint">or paste (Ctrl/Cmd+V)</span>
          </div>
        </div>
      ) : null}

      {shots.atLimit ? <p className="tr-hint">Screenshot limit reached ({shots.max}).</p> : null}

      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview ? `${preview.label} screenshot` : ''}
        size="lg"
      >
        {preview ? <img className="tr-preview" src={preview.url} alt="Screenshot preview" /> : null}
      </Modal>
    </section>
  );
}

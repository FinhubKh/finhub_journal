import { useEffect, useMemo, useRef, useState } from 'react';
import { LuCopy, LuDownload, LuImagePlus, LuShare2 } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { useAppData } from '../../../context/AppDataContext';
import { Button } from '../../ui/Button';
import FileButton from '../../ui/FileButton';
import Modal from '../../ui/Modal';
import Select from '../../ui/Select';
import Switch from '../../ui/Switch';
import { PRESETS, loadBackground, photoToDataUrl, saveBackground } from './backgrounds';
import { CARD_H, CARD_W, drawShareCard, ensureCardFonts } from './drawShareCard';
import qrUrl from './finhubkh-qr.png';
import {
  canCopyImage,
  canShareFile,
  canvasToBlob,
  cardFileName,
  copyBlob,
  downloadBlob,
  shareFile,
} from './shareActions';
import { fetchShareCard } from './shareCardApi';
import { buildCardText, initialAccountId } from './shareCardText';
import './shareCard.css';

const TITLES = { position: 'Share trade', day: 'Share day', month: 'Share month' };
const LOGO_URL = '/image/logo.png';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/**
 * kind 'position' needs tradeId; 'day' and 'month' need date (any day in the month for 'month')
 * and start on accountId (or the default account when it is null, e.g. in portfolio view).
 *
 * The dialog mounts only while open, so every opening starts clean: no card, blob or account
 * choice left over from the last one, and the saved background is read again.
 */
export default function ShareCardModal({ open, ...props }) {
  return open ? <ShareCardDialog {...props} /> : null;
}

function ShareCardDialog({ onClose, kind, tradeId = null, date = null, accountId = null }) {
  const { tradingAccounts } = useAppData();
  const needsAccount = kind !== 'position';
  const [selected, setSelected] = useState(() => initialAccountId(tradingAccounts, accountId));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [showMoney, setShowMoney] = useState(false);
  const [showName, setShowName] = useState(true);
  const [background, setBackground] = useState(() => loadBackground());
  const [blob, setBlob] = useState(null);
  const canvasRef = useRef(null);

  // Accounts that arrive after the dialog opened. Never overrides a choice the user already made.
  useEffect(() => {
    if (needsAccount && !selected) setSelected(initialAccountId(tradingAccounts, accountId));
  }, [needsAccount, selected, tradingAccounts, accountId]);

  useEffect(() => {
    if (needsAccount && !selected) {
      setData(null);
      setLoading(false);
      setError('Add a trading account to share this.');
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBlob(null);
    fetchShareCard({ kind, tradeId, date, accountId: needsAccount ? selected : null })
      .then((d) => { if (!cancelled) setData(d); })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setError("Couldn't load this card");
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [kind, tradeId, date, selected, needsAccount, attempt]);

  const text = useMemo(
    () => (data ? buildCardText(data, { showMoney, showName }) : null),
    [data, showMoney, showName],
  );

  // Draw into the visible canvas and keep the PNG ready: Copy and Share must run inside the click
  // itself (Safari drops the user gesture across an await), so nothing is rendered on click.
  useEffect(() => {
    if (!text) return undefined;
    let cancelled = false;
    setBlob(null);
    (async () => {
      await ensureCardFonts();
      const [logo, qr, photo] = await Promise.all([
        loadImage(LOGO_URL).catch(() => null),
        loadImage(qrUrl).catch(() => null),
        background.type === 'photo' ? loadImage(background.dataUrl).catch(() => null) : null,
      ]);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      drawShareCard(canvas.getContext('2d'), text, { background, images: { logo, qr, photo } });
      const png = await canvasToBlob(canvas);
      if (!cancelled) setBlob(png);
    })().catch(() => {
      if (!cancelled) setError("Couldn't draw this card");
    });
    return () => { cancelled = true; };
  }, [text, background]);

  const fileName = cardFileName(kind, data?.date || data?.month || data?.trade_date || null);
  const file = useMemo(
    () => (blob ? new File([blob], fileName, { type: 'image/png' }) : null),
    [blob, fileName],
  );
  const canShare = canShareFile(file);
  const canCopy = canCopyImage();
  const ready = Boolean(blob) && !error;

  function choosePreset(id) {
    const bg = { type: 'preset', preset: id };
    setBackground(bg);
    saveBackground(bg);
  }

  async function choosePhoto(e) {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const dataUrl = await photoToDataUrl(picked);
      const bg = { type: 'photo', dataUrl };
      setBackground(bg);
      if (!saveBackground(bg)) toast.info("This photo won't be remembered: browser storage is full.");
    } catch {
      toast.error("Couldn't use that photo");
    }
  }

  async function onCopy() {
    try {
      await copyBlob(blob);
      toast.success('Image copied');
    } catch {
      toast.error("Couldn't copy the image");
    }
  }

  async function onShare() {
    try {
      await shareFile(file);
    } catch {
      toast.error("Couldn't share the image");
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={TITLES[kind] || 'Share'}
      size="lg"
      footer={(
        <>
          {canCopy ? (
            <Button onClick={() => void onCopy()} disabled={!ready}>
              <LuCopy aria-hidden="true" /> Copy image
            </Button>
          ) : null}
          <Button onClick={() => downloadBlob(blob, fileName)} disabled={!ready}>
            <LuDownload aria-hidden="true" /> Download PNG
          </Button>
          {canShare ? (
            <Button variant="primary" onClick={() => void onShare()} disabled={!ready}>
              <LuShare2 aria-hidden="true" /> Share
            </Button>
          ) : null}
        </>
      )}
    >
      <div className="sc-modal">
        <div className="sc-preview">
          <canvas
            ref={canvasRef}
            width={CARD_W}
            height={CARD_H}
            className="sc-canvas"
            hidden={!text || Boolean(error)}
            role="img"
            aria-label="Share card preview"
          />
          {loading ? <p className="v2-empty">Loading card…</p> : null}
          {error ? (
            <div className="sc-error" role="alert">
              <p>{error}</p>
              <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
            </div>
          ) : null}
        </div>

        <div className="sc-controls">
          {/* Preview-only: the note is never drawn on the card itself. */}
          {text?.note ? <p className="v2-dim sc-note">{text.note}</p> : null}

          {needsAccount && tradingAccounts.length > 1 ? (
            <label className="sc-field">
              <span className="sc-label">Account</span>
              <Select
                value={selected || ''}
                onChange={(e) => setSelected(e.target.value)}
                options={tradingAccounts.map((a) => ({ value: a.id, label: a.name }))}
              />
            </label>
          ) : null}

          <div className="sc-field">
            <span className="sc-label" id="sc-bg-label">Background</span>
            <div className="sc-swatches" role="radiogroup" aria-labelledby="sc-bg-label">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={background.type === 'preset' && background.preset === p.id}
                  aria-label={p.label}
                  title={p.label}
                  className="sc-swatch"
                  style={{ background: `linear-gradient(150deg, ${p.stops.join(', ')})` }}
                  onClick={() => choosePreset(p.id)}
                />
              ))}
            </div>
            <FileButton accept="image/*" onChange={(e) => void choosePhoto(e)}>
              <LuImagePlus aria-hidden="true" />
              {background.type === 'photo' ? 'Change photo' : 'Upload photo'}
            </FileButton>
          </div>

          <div className="sc-toggle">
            <span id="sc-money-label">Show $ amounts</span>
            <Switch checked={showMoney} onChange={setShowMoney} labelledBy="sc-money-label" />
          </div>
          <div className="sc-toggle">
            <span id="sc-name-label">Show my name</span>
            <Switch checked={showName} onChange={setShowName} labelledBy="sc-name-label" />
          </div>
        </div>
      </div>
    </Modal>
  );
}

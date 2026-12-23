import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { LuCheck, LuCopy, LuDownload, LuImagePlus, LuShare2 } from 'react-icons/lu';
import { toast } from 'react-toastify';
import { useAppData } from '../../../context/AppDataContext';
import { resolveBrokerLogo } from '../../../data/mt5Brokers';
import { Button } from '../../ui/Button';
import FileButton from '../../ui/FileButton';
import Modal from '../../ui/Modal';
import Select from '../../ui/Select';
import Switch from '../../ui/Switch';
import { PRESETS, loadBackground, photoToDataUrl, saveBackground } from './backgrounds';
import { cardStatus, currentRender } from './cardStatus';
import { CARD_H, CARD_W, drawShareCard, ensureCardFonts } from './drawShareCard';
import qrUrl from './finhubkh-qr.png';
import { createImageCache } from './imageCache';
import {
  canCopyImage,
  canShareImages,
  canvasToBlob,
  cardFileName,
  copyBlob,
  downloadBlob,
  shareFile,
} from './shareActions';
import { fetchShareCard } from './shareCardApi';
import { buildCardText, initialAccountId } from './shareCardText';
import './shareCard.css';

const TITLES = { position: 'Share trade', day: 'Share day', week: 'Share week', month: 'Share month' };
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
 * Needs AppDataProvider (the user's accounts): render it only inside the signed-in dashboard.
 *
 * The dialog mounts only while open, so every opening starts clean: no card, blob or account
 * choice left over from the last one, and the saved background is read again.
 */
export default function ShareCardModal({ open, ...props }) {
  return open ? <ShareCardDialog {...props} /> : null;
}

function ShareCardDialog({ onClose, kind, tradeId = null, date = null, endDate = null, accountId = null }) {
  const { tradingAccounts } = useAppData();
  const uid = useId();
  const needsAccount = kind !== 'position';
  const [selected, setSelected] = useState(() => initialAccountId(tradingAccounts, accountId));
  // The card data with the request it answers, so data for another account or trade is never shown.
  const [loaded, setLoaded] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [drawError, setDrawError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [drawAttempt, setDrawAttempt] = useState(0);
  const [showMoney, setShowMoney] = useState(false);
  const [showName, setShowName] = useState(true);
  const [showBroker, setShowBroker] = useState(true);
  const [background, setBackground] = useState(() => loadBackground());
  const [processing, setProcessing] = useState(false);
  // The last PNG with the text and background it was drawn from (see currentRender).
  const [rendered, setRendered] = useState(null);
  const canvasRef = useRef(null);
  const requestKey = [kind, tradeId, date, endDate, needsAccount ? selected : null].join('|');
  const data = loaded && loaded.key === requestKey ? loaded.data : null;
  const imagesRef = useRef(null);

  // Decided once: whether this browser can share PNG files at all.
  const canShare = useMemo(() => canShareImages(), []);
  const canCopy = useMemo(() => canCopyImage(), []);

  // Logo, QR and photo are decoded once per dialog, not on every toggle.
  function getImage(src) {
    if (!imagesRef.current) imagesRef.current = createImageCache(loadImage);
    return imagesRef.current(src);
  }

  // Accounts that arrive after the dialog opened. Never overrides a choice the user already made.
  useEffect(() => {
    if (needsAccount && !selected) setSelected(initialAccountId(tradingAccounts, accountId));
  }, [needsAccount, selected, tradingAccounts, accountId]);

  useEffect(() => {
    // Whatever the previous card was, it is gone: its text, and any PNG still being rendered for it
    // (the draw effect is cancelled once the text goes), so Copy and Share never send a stale card.
    setLoaded(null);
    setRendered(null);
    setLoadError(false);
    setDrawError(false);
    if (needsAccount && !selected) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    fetchShareCard({ kind, tradeId, date, endDate, accountId: needsAccount ? selected : null })
      .then((d) => { if (!cancelled) setLoaded({ key: requestKey, data: d }); })
      .catch(() => { if (!cancelled) setLoadError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [kind, tradeId, date, endDate, selected, needsAccount, attempt, requestKey]);

  const accountForCard = useMemo(() => {
    if (needsAccount && selected) {
      return tradingAccounts.find((a) => a.id === selected) || null;
    }
    if (data?.account_name) {
      return tradingAccounts.find((a) => a.name === data.account_name) || null;
    }
    return null;
  }, [needsAccount, selected, tradingAccounts, data?.account_name]);

  const dataWithBroker = useMemo(() => {
    if (!data) return null;
    const broker = data.broker || accountForCard?.broker || null;
    return broker === data.broker ? data : { ...data, broker };
  }, [data, accountForCard]);

  const text = useMemo(
    () => (dataWithBroker ? buildCardText(dataWithBroker, { showMoney, showName, showBroker }) : null),
    [dataWithBroker, showMoney, showName, showBroker],
  );

  const hasBroker = useMemo(
    () => Boolean(dataWithBroker && buildCardText(dataWithBroker, { showMoney: false, showName: false, showBroker: true }).broker),
    [dataWithBroker],
  );

  // Draw into the visible canvas and keep the PNG ready: Copy and Share must run inside the click
  // itself (Safari drops the user gesture across an await), so nothing is rendered on click.
  useEffect(() => {
    if (!text) return undefined;
    let cancelled = false;
    setRendered(null);
    setDrawError(false);
    (async () => {
      await ensureCardFonts();
      const rawBrokerLogo = text.broker ? resolveBrokerLogo(text.broker, accountForCard?.server || '') : '';
      const brokerLogoUrl = rawBrokerLogo && !rawBrokerLogo.endsWith('/other.svg') ? rawBrokerLogo : null;
      const [logo, qr, photo, brokerLogo] = await Promise.all([
        getImage(LOGO_URL).catch(() => null),
        getImage(qrUrl).catch(() => null),
        background.type === 'photo' ? getImage(background.dataUrl).catch(() => null) : null,
        brokerLogoUrl ? getImage(brokerLogoUrl).catch(() => null) : null,
      ]);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      drawShareCard(canvas.getContext('2d'), text, { background, images: { logo, qr, photo, brokerLogo } });
      const png = await canvasToBlob(canvas);
      if (!cancelled) setRendered({ blob: png, text, background });
    })().catch(() => {
      if (!cancelled) setDrawError(true);
    });
    return () => { cancelled = true; };
  }, [text, background, drawAttempt, accountForCard]);

  // Only a PNG drawn from this very text and background counts: no frame with the previous card's buttons.
  const blob = currentRender(rendered, text, background);

  const status = cardStatus({
    needsAccount, accountId: selected, loading, loadError, drawError, hasBlob: Boolean(blob),
  });

  const weekStamp = data?.week_start && data?.week_end
    ? `${data.week_start}_to_${data.week_end}`
    : data?.week_start;
  const fileName = cardFileName(kind, weekStamp || data?.date || data?.month || data?.trade_date || null);
  const file = useMemo(
    () => (blob ? new File([blob], fileName, { type: 'image/png' }) : null),
    [blob, fileName],
  );

  function choosePreset(id) {
    const bg = { type: 'preset', preset: id };
    setBackground(bg);
    saveBackground(bg);
  }

  async function choosePhoto(e) {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setProcessing(true);
    try {
      const dataUrl = await photoToDataUrl(picked);
      const bg = { type: 'photo', dataUrl };
      setBackground(bg);
      if (!saveBackground(bg)) toast.info("This photo won't be remembered: browser storage is full.");
    } catch {
      toast.error("Couldn't use that photo");
    } finally {
      setProcessing(false);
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

  const bgLabelId = `${uid}-bg`;
  const moneyLabelId = `${uid}-money`;
  const nameLabelId = `${uid}-name`;
  const brokerLabelId = `${uid}-broker`;
  let photoLabel = 'Upload photo';
  if (processing) photoLabel = 'Processing…';
  else if (background.type === 'photo') photoLabel = 'Change photo';

  return (
    <Modal
      open
      onClose={onClose}
      title={TITLES[kind] || 'Share'}
      size="lg"
      className="shc-scrim"
      footer={(
        <>
          {canCopy ? (
            <Button onClick={() => void onCopy()} disabled={!status.ready} title="Copy image" aria-label="Copy image">
              <LuCopy aria-hidden="true" /> Copy
            </Button>
          ) : null}
          <Button onClick={() => downloadBlob(blob, fileName)} disabled={!status.ready} title="Download PNG" aria-label="Download PNG">
            <LuDownload aria-hidden="true" /> Download
          </Button>
          {canShare ? (
            <Button variant="primary" onClick={() => void onShare()} disabled={!status.ready}>
              <LuShare2 aria-hidden="true" /> Share
            </Button>
          ) : null}
        </>
      )}
    >
      <div className="shc-modal">
        <div className="shc-preview">
          <canvas
            ref={canvasRef}
            width={CARD_W}
            height={CARD_H}
            className="shc-canvas"
            hidden={!text || Boolean(status.message)}
            role="img"
            aria-label="Share card preview"
          />
          {loading ? <p className="v2-empty">Loading card…</p> : null}
          {status.message ? (
            <div className="shc-error" role="alert">
              <p>{status.message}</p>
              {status.retry ? (
                <Button
                  onClick={() => (status.retry === 'load' ? setAttempt((n) => n + 1) : setDrawAttempt((n) => n + 1))}
                >
                  Retry
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="shc-controls">
          {/* Preview-only: the note is never drawn on the card itself. */}
          {text?.note ? <p className="v2-dim shc-note">{text.note}</p> : null}

          {needsAccount && tradingAccounts.length > 1 ? (
            <label className="shc-field">
              <span className="shc-label">Account</span>
              <Select
                value={selected || ''}
                onChange={(e) => setSelected(e.target.value)}
                options={tradingAccounts.map((a) => ({ value: a.id, label: a.name }))}
              />
            </label>
          ) : null}

          <div className="shc-field">
            <span className="shc-label" id={bgLabelId}>Background</span>
            <div className="shc-swatches" role="group" aria-labelledby={bgLabelId}>
              {PRESETS.map((p) => {
                const chosen = background.type === 'preset' && background.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={chosen}
                    aria-label={p.label}
                    title={p.label}
                    className="shc-swatch"
                    style={{ background: `linear-gradient(150deg, ${p.stops.join(', ')})` }}
                    onClick={() => choosePreset(p.id)}
                  >
                    {chosen ? <LuCheck aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
            <FileButton accept="image/*" onChange={(e) => void choosePhoto(e)} disabled={processing}>
              <LuImagePlus aria-hidden="true" />
              {photoLabel}
            </FileButton>
          </div>

          <div className="shc-toggle">
            <span id={moneyLabelId}>Show $ amounts</span>
            <Switch checked={showMoney} onChange={setShowMoney} labelledBy={moneyLabelId} />
          </div>
          <div className="shc-toggle">
            <span id={nameLabelId}>Show my name</span>
            <Switch checked={showName} onChange={setShowName} labelledBy={nameLabelId} />
          </div>
          <div className="shc-toggle">
            <span id={brokerLabelId}>
              Show broker
              {data && !hasBroker ? <span className="shc-toggle__sub"> · none set</span> : null}
            </span>
            <Switch
              checked={hasBroker && showBroker}
              disabled={Boolean(data) && !hasBroker}
              onChange={setShowBroker}
              labelledBy={brokerLabelId}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}

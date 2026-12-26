import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { LuExternalLink } from 'react-icons/lu';
import { getPayment, startCheckout } from '../../../api/billing';
import { useEntitlements } from '../../../context/EntitlementsContext';
import {
  POLL_LIMIT_MS, POLL_MS, canRetryCheckout, checkoutErrorMessage, checkoutPhase, creditLabel, isFinalStatus,
  paymentStatusText, usd,
} from '../../../lib/billingView';
import Modal from '../../ui/Modal';
import Spinner from '../../ui/Spinner';

const periodName = (interval) => (interval === 'year' ? '1 year' : '1 month');

/** Pay for a plan with KHQR: starts (or reuses) a payment, shows its QR and watches our own payments row until it is paid. */
export default function CheckoutModal({ plan, interval, onClose }) {
  const { entitlements, refresh } = useEntitlements();
  // The plan the credit comes from, as it was when the popup opened (after paying, entitlements move to the new plan).
  const [fromPlanName] = useState(entitlements.managed ? entitlements.planName : '');
  const [payment, setPayment] = useState(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const startedAt = useRef(0);
  const actionRef = useRef(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setPayment(null);
    setQr('');
    setError(null);
    startCheckout(plan.key, interval)
      .then((p) => {
        if (cancelled) return;
        startedAt.current = Date.now();
        setPayment(p);
      })
      .catch((err) => {
        if (!cancelled) setError({ text: checkoutErrorMessage(err), retry: canRetryCheckout(err) });
      });
    return () => { cancelled = true; };
  }, [plan.key, interval, attempt]);

  const qrString = payment?.qr_string;
  useEffect(() => {
    if (!qrString) return undefined;
    let cancelled = false;
    QRCode.toDataURL(qrString, { margin: 1, width: 560, errorCorrectionLevel: 'M' })
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => {
        if (!cancelled) setError({ text: "Couldn't draw the QR. Use the payment page link instead.", retry: true, link: true });
      });
    return () => { cancelled = true; };
  }, [qrString]);

  const id = payment?.id;
  const status = payment?.status;
  useEffect(() => {
    if (!id || isFinalStatus(status)) return undefined;
    const timer = setInterval(async () => {
      if (Date.now() - startedAt.current > POLL_LIMIT_MS) {
        setPayment((p) => (p && p.id === id ? { ...p, status: 'expired' } : p));
        return;
      }
      try {
        const row = await getPayment(id);
        if (row) setPayment((p) => (p && p.id === row.id ? { ...p, status: row.status, period_end: row.period_end } : p));
      } catch {
        // A missed check is retried on the next tick.
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [id, status]);

  useEffect(() => {
    if (status === 'paid') refresh();
  }, [status, refresh]);

  // The Modal focuses its first control when it opens. When the content swaps, the control that had focus may be
  // gone: move focus to the new main action, or, while a new QR is prepared, to the Close button in the heading.
  const phase = checkoutPhase({ hasPayment: Boolean(payment), status, periodEnd: payment?.period_end, error });
  useEffect(() => {
    if (phase === 'loading' || phase === 'open') {
      if (attempt === 0) return;
      const panel = bodyRef.current?.closest('[role="dialog"]');
      const active = document.activeElement;
      if (panel && (!active || active === document.body || !panel.contains(active))) {
        (panel.querySelector('.v2-modal__head button') || panel).focus();
      }
      return;
    }
    actionRef.current?.focus();
  }, [phase, attempt]);

  const again = () => setAttempt((n) => n + 1);
  const title = `${plan.name}, ${interval === 'year' ? 'yearly' : 'monthly'}`;
  const checkoutUrl = payment?.checkout_url;

  return (
    <Modal open onClose={onClose} title={title}>
      <div className="chk" ref={bodyRef}>
        {phase === 'error' ? (
          <div className="chk-msg" role="alert">
            <p>{error.text}</p>
            {error.link && checkoutUrl ? (
              <a className="chk-link" href={checkoutUrl} target="_blank" rel="noreferrer">
                Open payment page
                <LuExternalLink aria-hidden="true" />
              </a>
            ) : null}
            {error.retry ? (
              <button ref={actionRef} type="button" className="v2-btn v2-btn--ghost" onClick={again}>Try again</button>
            ) : (
              <button ref={actionRef} type="button" className="v2-btn v2-btn--ghost" onClick={onClose}>Close</button>
            )}
          </div>
        ) : phase === 'loading' ? (
          <div className="chk-msg">
            <Spinner />
            <p>Preparing your QR…</p>
          </div>
        ) : (
          <>
            <dl className="chk-sum">
              <div>
                <dt>{plan.name}, {periodName(interval)}</dt>
                <dd className="num">{usd(payment.price_cents)}</dd>
              </div>
              {payment.credit_cents > 0 ? (
                <div className="chk-sum__credit">
                  <dt>Credit</dt>
                  <dd className="num">{creditLabel(payment.credit_cents, fromPlanName)}</dd>
                </div>
              ) : null}
              <div className="chk-sum__total">
                <dt>To pay</dt>
                <dd className="num">{usd(payment.amount_cents)}</dd>
              </div>
            </dl>

            {phase === 'paid' || phase === 'review' ? (
              <div className="chk-msg" role="status">
                <p className={phase === 'paid' ? 'chk-done' : undefined}>{paymentStatusText('paid', plan.name, payment.period_end)}</p>
                <button ref={actionRef} type="button" className="v2-btn v2-btn--primary" onClick={onClose}>Done</button>
              </div>
            ) : phase !== 'open' ? (
              <div className="chk-msg" role="alert">
                <p>{paymentStatusText(status)}</p>
                <button ref={actionRef} type="button" className="v2-btn v2-btn--primary" onClick={again}>Get a new QR</button>
              </div>
            ) : (
              <>
                <div className="chk-qr">
                  {qr ? <img src={qr} alt={`KHQR code to pay ${usd(payment.amount_cents)}`} width="280" height="280" /> : <Spinner />}
                </div>
                <p className="chk-status" role="status" aria-live="polite">{paymentStatusText(status)}</p>
                {checkoutUrl ? (
                  <a className="chk-link" href={checkoutUrl} target="_blank" rel="noreferrer">
                    Open payment page
                    <LuExternalLink aria-hidden="true" />
                  </a>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

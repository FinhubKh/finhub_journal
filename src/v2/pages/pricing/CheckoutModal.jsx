import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuExternalLink } from 'react-icons/lu';
import { getPayment, startCheckout } from '../../../api/billing';
import { useEntitlements } from '../../../context/EntitlementsContext';
import { V2_BASE } from '../../../lib/basePath';
import {
  POLL_MS, canRetryCheckout, checkoutErrorMessage, checkoutPhase, creditLabel, isFinalStatus, mergePolledPayment,
  phaseMessage, pollDeadline, safeCheckoutUrl, usd,
} from '../../../lib/billingView';
import Modal from '../../ui/Modal';
import Spinner from '../../ui/Spinner';

const AUTH_FAIL_LIMIT = 3;
const SIGN_IN_AGAIN = { text: 'Sign in again to continue.', retry: false, signIn: true };

const periodName = (interval) => (interval === 'year' ? '1 year' : '1 month');

/** Pay for a plan with KHQR: starts (or reuses) a payment, shows its QR and watches our own payments row until it is paid. */
export default function CheckoutModal({ plan, interval, onClose }) {
  const { entitlements, refresh } = useEntitlements();
  // The plan the credit comes from, as it was when the popup opened (after paying, entitlements move to the new plan).
  const [fromPlanName] = useState(entitlements.managed ? entitlements.planName : '');
  const [payment, setPayment] = useState(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState(null);
  const [stopped, setStopped] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const receivedAt = useRef(0);
  const inflight = useRef({ key: '', promise: null });
  const paymentRef = useRef(null);
  const actionRef = useRef(null);
  const bodyRef = useRef(null);
  const messageId = useId();
  paymentRef.current = payment;

  useEffect(() => {
    let cancelled = false;
    setPayment(null);
    setQr('');
    setError(null);
    setStopped(false);
    // One checkout per attempt: StrictMode's second effect run reuses the request already in flight.
    const key = `${plan.key}:${interval}:${attempt}`;
    if (inflight.current.key !== key) inflight.current = { key, promise: startCheckout(plan.key, interval) };
    inflight.current.promise
      .then((p) => {
        if (cancelled) return;
        receivedAt.current = Date.now();
        setPayment(p);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.code === 'Unauthorized' || err?.status === 401
          ? SIGN_IN_AGAIN
          : { text: checkoutErrorMessage(err), retry: canRetryCheckout(err) });
      });
    return () => { cancelled = true; };
  }, [plan.key, interval, attempt]);

  const qrString = payment?.qr_string;
  useEffect(() => {
    if (!qrString) return undefined;
    let cancelled = false;
    import('qrcode')
      .then((mod) => (mod.default || mod).toDataURL(qrString, { margin: 1, width: 560, errorCorrectionLevel: 'M' }))
      .then((url) => { if (!cancelled) setQr(url); })
      .catch(() => {
        if (!cancelled) setError({ text: "Couldn't draw the QR. Use the payment page link instead.", retry: true, link: true });
      });
    return () => { cancelled = true; };
  }, [qrString]);

  // Watch our own payments row. One request at a time (each check schedules the next), and nothing lands after
  // cleanup. At the time limit one last check runs; if that is still not final, the popup says it stopped checking.
  const id = payment?.id;
  const status = payment?.status;
  const createdAt = payment?.created_at;
  const reviewReason = payment?.review_reason ?? null;
  useEffect(() => {
    if (!id || isFinalStatus(status) || reviewReason || stopped || error?.signIn) return undefined;
    let live = true;
    let timer = 0;
    // A 401, or no row at all (signed out: the anon key sees no payments), counts toward "Sign in again".
    let authFails = 0;
    const tick = async () => {
      const last = Date.now() >= pollDeadline(createdAt, receivedAt.current);
      let authFailed = false;
      try {
        const row = await getPayment(id);
        if (row) {
          authFails = 0;
          if (live) setPayment((p) => mergePolledPayment(p, row));
        } else {
          authFailed = true;
        }
      } catch (err) {
        // Anything else (a network blip) is retried on the next check.
        authFailed = err?.status === 401;
      }
      if (authFailed && ++authFails >= AUTH_FAIL_LIMIT) {
        if (live) setError(SIGN_IN_AGAIN);
        return;
      }
      if (!live) return;
      if (last) setStopped(true);
      else timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, status, createdAt, reviewReason, stopped, error?.signIn]);

  useEffect(() => {
    if (status === 'paid') refresh();
  }, [status, refresh]);

  // Closing on a payment that is not known to be paid or failed (open, expired, stopped, held for review): money
  // may have arrived in the meantime, so reload the plan.
  const close = useCallback(() => {
    const p = paymentRef.current;
    if (p && p.status !== 'paid' && p.status !== 'failed') refresh();
    onClose();
  }, [onClose, refresh]);

  const phase = checkoutPhase({ hasPayment: Boolean(payment), status, periodEnd: payment?.period_end, reviewReason, stopped, error });
  const message = phaseMessage(phase, { status, planName: plan.name, periodEnd: payment?.period_end, errorText: error?.text });

  // The Modal focuses its first control when it opens. When the content swaps, the control that had focus may be
  // gone: move focus to the new main action, or, while a new QR is prepared, to the Close button in the heading.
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
  const checkoutUrl = safeCheckoutUrl(payment?.checkout_url);
  const done = phase === 'paid' || phase === 'review';
  const payLink = checkoutUrl ? (
    <a className="chk-link" href={checkoutUrl} target="_blank" rel="noreferrer">
      Open payment page
      <LuExternalLink aria-hidden="true" />
    </a>
  ) : null;

  let actions = null;
  if (phase === 'error') {
    if (error.signIn) {
      actions = <Link ref={actionRef} className="v2-btn v2-btn--primary" to={`${V2_BASE}/login`} aria-describedby={messageId}>Sign in again</Link>;
    } else if (error.retry) {
      actions = <button ref={actionRef} type="button" className="v2-btn v2-btn--ghost" onClick={again} aria-describedby={messageId}>Try again</button>;
    } else {
      actions = <button ref={actionRef} type="button" className="v2-btn v2-btn--ghost" onClick={close} aria-describedby={messageId}>Close</button>;
    }
  } else if (done) {
    actions = <button ref={actionRef} type="button" className="v2-btn v2-btn--primary" onClick={close} aria-describedby={messageId}>Done</button>;
  } else if (phase === 'stopped') {
    actions = (
      <>
        <button ref={actionRef} type="button" className="v2-btn v2-btn--primary" onClick={close} aria-describedby={messageId}>Close</button>
        <button type="button" className="v2-btn v2-btn--ghost" onClick={again}>Get a new QR</button>
      </>
    );
  } else if (phase === 'expired' || phase === 'failed') {
    actions = <button ref={actionRef} type="button" className="v2-btn v2-btn--primary" onClick={again} aria-describedby={messageId}>Get a new QR</button>;
  }

  return (
    <Modal open onClose={close} title={title}>
      <div className="chk" ref={bodyRef}>
        {payment ? (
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
              {/* Held for review (e.g. a different amount arrived): don't claim what was paid. */}
              <dt>{phase === 'paid' ? 'Paid' : phase === 'review' ? 'Amount' : 'To pay'}</dt>
              <dd className="num">{usd(payment.amount_cents)}</dd>
            </div>
          </dl>
        ) : null}

        {phase === 'loading' ? <Spinner /> : null}
        {phase === 'open' ? (
          <div className="chk-qr">
            {qr ? <img src={qr} alt={`KHQR code to pay ${usd(payment.amount_cents)}`} width="280" height="280" /> : <Spinner />}
          </div>
        ) : null}

        {/* One live region for the whole popup: its text follows the phase. */}
        <p id={messageId} className={`chk-status${phase === 'paid' ? ' chk-done' : ''}`} role="status" aria-live="polite">
          {message}
        </p>

        {phase === 'open' || (phase === 'error' && error.link) ? payLink : null}
        {actions ? <div className="chk-actions">{actions}</div> : null}
      </div>
    </Modal>
  );
}

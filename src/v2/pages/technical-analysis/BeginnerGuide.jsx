import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeTourCard } from '../../../lib/technicalAnalysis/beginnerGuide';
import { stepProgress } from '../../../lib/stepProgress';
import { Button } from '../../ui/Button';
import { V2PortalContext } from '../../ui/portal';
import './beginnerGuide.css';

const CARD_FALLBACK = { width: 340, height: 210 };

function readRect(target) {
  const el = document.querySelector(target);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return null;
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    bottom: rect.bottom,
    right: rect.right,
  };
}

export default function BeginnerGuide({ guide }) {
  const cardRef = useRef(null);
  const portalCtx = useContext(V2PortalContext);
  const [spot, setSpot] = useState(null);
  const [cardBox, setCardBox] = useState(CARD_FALLBACK);
  const [cursor, setCursor] = useState({ x: 48, y: 48, clicking: false });

  useLayoutEffect(() => {
    if (!guide.open) return undefined;
    const target = guide.step?.target;
    const el = target ? document.querySelector(target) : null;
    el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    if (!el && guide.index < guide.total - 1) {
      const move = guide.direction < 0 && guide.index > 0 ? guide.back : guide.next;
      const skipMissing = window.setTimeout(move, 80);
      return () => window.clearTimeout(skipMissing);
    }

    function measure() {
      const rect = target ? readRect(target) : null;
      setSpot(rect);
      if (rect) {
        setCursor((cur) => ({
          ...cur,
          x: rect.left + Math.min(rect.width * 0.72, rect.width - 8),
          y: rect.top + Math.min(rect.height * 0.62, rect.height - 8),
          clicking: false,
        }));
      }
    }

    measure();
    const clickTimer = window.setTimeout(() => {
      setCursor((cur) => ({ ...cur, clicking: true }));
    }, 420);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(clickTimer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [guide.open, guide.step?.target, guide.animKey]);

  useLayoutEffect(() => {
    if (!guide.open || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setCardBox((cur) => (cur.height === rect.height ? cur : { ...cur, height: rect.height }));
  }, [guide.open, guide.animKey, spot]);

  if (!guide.open || typeof document === 'undefined') return null;

  const progress = stepProgress(guide.index, guide.total);
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const placed = spot
    ? placeTourCard(spot, cardBox, viewport)
    : { top: Math.max(24, viewport.height / 2 - 110), left: Math.max(16, viewport.width / 2 - 160), width: 320, placement: 'bottom' };

  return createPortal(
    <div className="tg-tour" role="dialog" aria-modal="true" aria-labelledby="tg-title">
      <div className="tg-tour__dim" />
      {spot ? (
        <div
          className="tg-tour__spot"
          style={{
            top: spot.top - 6,
            left: spot.left - 6,
            width: spot.width + 12,
            height: spot.height + 12,
          }}
        />
      ) : null}

      <div
        className="tg-cursor"
        data-clicking={cursor.clicking || undefined}
        style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="tg-cursor__svg">
          <path d="M4 3.5 19 12.2l-6.1 1.5 3.4 6.6-2.5 1.3-3.4-6.6L4 19.2z" />
        </svg>
        <span className="tg-cursor__ring" />
      </div>

      <div
        ref={cardRef}
        className="tg-pop"
        data-place={placed.placement}
        style={{ top: placed.top, left: placed.left, width: placed.width }}
      >
        <p className="tg-pop__meta">{progress.label}</p>
        <h2 id="tg-title" className="tg-pop__title">{guide.step.title}</h2>
        <p className="tg-pop__body">{guide.step.body}</p>
        <div className="tg-pop__foot">
          <Button disabled={guide.isFirst} onClick={guide.back}>Back</Button>
          <div className="tg-pop__right">
            <Button onClick={guide.skip}>Skip</Button>
            <Button variant="primary" onClick={guide.next}>
              {guide.isLast ? 'Done' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    portalCtx || document.querySelector('.v2') || document.body,
  );
}

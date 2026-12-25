import { useEffect, useState } from 'react';
import {
  LuArrowDownRight,
  LuArrowRight,
  LuArrowUpRight,
  LuCheck,
  LuChevronLeft,
  LuChevronRight,
  LuClock,
  LuCopy,
  LuMessageSquare,
  LuTrash2,
} from 'react-icons/lu';
import { useAppData } from '../../context/AppDataContext';
import { useTradeModal } from '../../context/TradeModalContext';
import { useTradeDetail } from '../../hooks/useTradeDetail';
import { TRADE_SESSION_OPTIONS, tradeDetailView } from '../../lib/tradeDetail';
import { useSideChat } from '../shell/SideChatContext';
import Badge from '../ui/Badge';
import { Button } from '../ui/Button';
import Field from '../ui/Field';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Textarea from '../ui/Textarea';
import ShareCardTrigger from './shareCard/ShareCardTrigger';
import TradeScreenshots from './TradeScreenshots';
import './trade.css';

const FORM_ID = 'tr-annotation-form';
const SESSION_PILLS = TRADE_SESSION_OPTIONS.filter((o) => o.value);

function isEditableTarget(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = String(el.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
}

/** The trade opened through TradeModalContext (Log rows). Rendered once by V2Dashboard. */
export default function TradeDetailModal() {
  const { trade, index, total, hasPrev, hasNext, goPrev, goNext, patchTrade, close } = useTradeModal();
  const { journalStats, resolveTradeAccount } = useAppData();
  const sideChat = useSideChat();
  const detail = useTradeDetail(trade, { onDeleted: close, onSaved: patchTrade });
  const [copiedTicket, setCopiedTicket] = useState(false);

  useEffect(() => {
    setCopiedTicket(false);
  }, [trade?.id]);

  // Fast keyboard review across consecutive trades (←/↑ prev, →/↓ next) when not typing in a field.
  useEffect(() => {
    if (!trade || total <= 1) return undefined;
    function onKeyDown(e) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isEditableTarget(e.target)) return;
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowUp') && hasPrev) {
        e.preventDefault();
        goPrev();
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowDown') && hasNext) {
        e.preventDefault();
        goNext();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [trade, total, hasPrev, hasNext, goPrev, goNext]);

  if (!trade) return null;
  const view = tradeDetailView(trade, { avgLoss: journalStats?.avgLoss, resolveTradeAccount });
  const isBuy = view.side === 'BUY';
  const isSell = view.side === 'SELL';
  const hasTicket = view.ticket !== '—' && view.ticket !== '' && view.ticket != null;
  const metaParts = [
    view.accountBadge,
    view.isSynced ? 'MT4/5' : 'Manual',
    view.dateLong,
  ].filter(Boolean);

  function copyTicket() {
    if (!hasTicket) return;
    navigator.clipboard?.writeText(String(view.ticket)).then(() => {
      setCopiedTicket(true);
      window.setTimeout(() => setCopiedTicket(false), 1500);
    }).catch(() => {});
  }

  return (
    <Modal
      open
      onClose={close}
      title="Trade detail"
      className="tr-modal"
      footer={(
        <div className="tr-foot">
          <div className="tr-foot__left">
            {view.isManual ? (
              <Button variant="danger" onClick={() => void detail.handleDelete()}>
                <LuTrash2 aria-hidden="true" />
                <span>Delete</span>
              </Button>
            ) : null}
            {sideChat ? (
              <Button
                onClick={() => {
                  const current = trade;
                  close();
                  sideChat.askAboutTrade(current);
                }}
              >
                <LuMessageSquare aria-hidden="true" />
                <span>Ask AI</span>
              </Button>
            ) : null}
            <ShareCardTrigger kind="position" tradeId={trade.id} />
          </div>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={detail.saving}>
            <LuCheck aria-hidden="true" />
            <span>{detail.saving ? 'Saving…' : 'Save changes'}</span>
          </Button>
        </div>
      )}
    >
      <div className="tr-detail" tabIndex={-1} data-autofocus>
        {total > 1 ? (
          <nav className="tr-nav" aria-label="Trade review navigation">
            <span className="tr-nav__pos num">
              Trade {index + 1} of {total}
            </span>
            <span className="tr-nav__hint" aria-hidden="true">← / → keys</span>
            <div className="tr-nav__btns">
              <button
                type="button"
                className="tr-nav__btn"
                disabled={!hasPrev}
                aria-label="Previous trade"
                onClick={goPrev}
              >
                <LuChevronLeft aria-hidden="true" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                className="tr-nav__btn"
                disabled={!hasNext}
                aria-label="Next trade"
                onClick={goNext}
              >
                <span>Next</span>
                <LuChevronRight aria-hidden="true" />
              </button>
            </div>
          </nav>
        ) : null}

        {/* Hero trade summary */}
        <section className="tr-hero" data-tone={view.resultTone} aria-label="Trade summary">
          <div className="tr-hero__id">
            <div className="tr-hero__title-row">
              <span className="tr-hero__symbol">{view.symbol !== '—' ? view.symbol : 'Trade'}</span>
              {isBuy || isSell ? (
                <span className="tr-side" data-side={isBuy ? 'buy' : 'sell'}>
                  {isBuy
                    ? <LuArrowUpRight aria-hidden="true" />
                    : <LuArrowDownRight aria-hidden="true" />}
                  {view.side}
                </span>
              ) : null}
              <Badge tone={view.resultTone}>{view.resultLabel}</Badge>
            </div>
            <p className="tr-hero__meta">{metaParts.join(' · ')}</p>
          </div>

          <div className="tr-hero__outcome">
            <div className="tr-hero__pnl num" data-tone={view.pnlTone}>
              {view.pnl}
            </div>
            <div className="tr-hero__sub">
              {view.r !== '—' ? (
                <span className="tr-rchip num" data-tone={view.rTone}>{view.r}</span>
              ) : null}
              <span className="tr-hero__unit">{view.denominationLabel}</span>
            </div>
          </div>
        </section>

        {/* Execution price rail + specs */}
        {view.showPosition ? (
          <section className="tr-exec" aria-label={view.positionTitle}>
            <div className="tr-exec__head">
              <h3 className="tr-eyebrow">{view.positionTitle}</h3>
              {hasTicket ? (
                <button
                  type="button"
                  className="tr-ticket"
                  onClick={copyTicket}
                  title="Copy ticket number"
                >
                  <span className="num">#{view.ticket}</span>
                  {copiedTicket ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}
                </button>
              ) : null}
            </div>

            <div className="tr-flow">
              <div className="tr-flow__leg">
                <span className="tr-flow__label">Entry</span>
                <span className="tr-flow__price num">{view.open}</span>
                <span className="tr-flow__time">{view.openedAt}</span>
              </div>

              <div className="tr-flow__mid" aria-hidden="true">
                <span className="tr-flow__line" />
                <span className="tr-flow__pill">
                  {view.duration ? (
                    <>
                      <LuClock />
                      <span>{view.duration}</span>
                    </>
                  ) : (
                    <LuArrowRight />
                  )}
                </span>
                <span className="tr-flow__line" />
              </div>

              <div className="tr-flow__leg tr-flow__leg--end">
                <span className="tr-flow__label">Exit</span>
                <span className="tr-flow__price num">{view.close}</span>
                <span className="tr-flow__time">{view.closedAt}</span>
              </div>
            </div>

            <div className="tr-specs">
              <div className="tr-spec">
                <span className="tr-spec__label">Lot size</span>
                <span className="tr-spec__val num">{view.lot}</span>
              </div>
              <div className="tr-spec">
                <span className="tr-spec__label">Price move</span>
                <span className="tr-spec__val num" data-tone={view.priceDelta?.tone || undefined}>
                  {view.priceDelta ? view.priceDelta.text : '—'}
                </span>
              </div>
              <div className="tr-spec">
                <span className="tr-spec__label">Duration</span>
                <span className="tr-spec__val num">{view.duration || '—'}</span>
              </div>
            </div>
          </section>
        ) : null}

        {/* Journal annotation */}
        <form
          id={FORM_ID}
          className="tr-journal"
          onSubmit={(e) => {
            e.preventDefault();
            void detail.saveAnnotation();
          }}
        >
          <div className="tr-journal__head">
            <h3 className="tr-eyebrow">{view.journalTitle}</h3>
            <p className="tr-msg" role="status" data-tone={detail.annMsg?.type === 'error' ? 'bad' : 'good'}>
              {detail.annMsg?.text || ''}
            </p>
          </div>

          <div className="tr-journal__row">
            <div className="v2-field tr-journal__session">
              <span className="v2-field__label">Session</span>
              <div className="tr-sessions" role="group" aria-label="Trading session">
                {SESSION_PILLS.map((opt) => {
                  const active = detail.session === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`tr-session${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => detail.setSession(active ? '' : opt.value)}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <Field label="R value" className="tr-journal__r">
              <div className="tr-rinput">
                <Input
                  type="number"
                  step="0.1"
                  placeholder="0.0"
                  value={detail.rVal}
                  onChange={(e) => detail.setRVal(e.target.value)}
                />
                <span className="tr-rinput__unit" aria-hidden="true">R</span>
              </div>
            </Field>
          </div>

          <Field label="Notes / reasoning / emotion">
            <Textarea
              rows={3}
              placeholder="Why did you enter? What did you follow or break? How did you feel?"
              value={detail.notes}
              onChange={(e) => detail.setNotes(e.target.value)}
            />
          </Field>
        </form>

        {view.isManual ? <TradeScreenshots tradeId={trade.id} /> : null}
      </div>
    </Modal>
  );
}

import { LuMessageSquare } from 'react-icons/lu';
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
import Select from '../ui/Select';
import StatGrid from '../ui/StatGrid';
import Textarea from '../ui/Textarea';
import ShareCardTrigger from './shareCard/ShareCardTrigger';
import TradeScreenshots from './TradeScreenshots';
import './trade.css';

const FORM_ID = 'tr-annotation-form';

/** The trade opened through TradeModalContext (Log rows). Rendered once by V2Dashboard. */
export default function TradeDetailModal() {
  const { trade, close } = useTradeModal();
  const { journalStats, resolveTradeAccount } = useAppData();
  const sideChat = useSideChat();
  const detail = useTradeDetail(trade, { onDeleted: close });

  if (!trade) return null;
  const view = tradeDetailView(trade, { avgLoss: journalStats?.avgLoss, resolveTradeAccount });

  return (
    <Modal
      key={trade.id}
      open
      onClose={close}
      title="Trade detail"
      footer={(
        <>
          {view.isManual ? (
            <Button variant="danger" className="tr-foot-del" onClick={() => void detail.handleDelete()}>
              Delete this trade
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
          <Button variant="primary" type="submit" form={FORM_ID} disabled={detail.saving}>
            {detail.saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      )}
    >
      <div className="tr-detail">
        <div className="tr-badges">
          <Badge tone={view.resultTone}>{view.resultLabel}</Badge>
          <Badge>{view.sourceLabel}</Badge>
          {view.accountBadge ? <Badge>{view.accountBadge}</Badge> : null}
          {view.sessionBadge ? <Badge>{view.sessionBadge}</Badge> : null}
        </div>
        <p className="tr-date">{view.dateLong}</p>

        <div className="tr-panel">
          <StatGrid
            items={[
              { label: 'R value', value: view.r, tone: view.rTone },
              { label: view.pnlLabel, value: view.pnl, tone: view.pnlTone },
            ]}
          />
        </div>

        {view.showPosition ? (
          <section className="tr-panel" aria-label={view.positionTitle}>
            <h3 className="tr-eyebrow">{view.positionTitle}</h3>
            <StatGrid
              items={[
                { label: 'Symbol', value: view.symbol },
                { label: 'Direction', value: view.side },
                { label: 'Open price', value: view.open },
                { label: 'Close price', value: view.close },
                { label: 'Open time', value: view.openedAt },
                { label: 'Close time', value: view.closedAt },
                { label: 'Lot size', value: view.lot },
                { label: 'Ticket', value: view.ticket },
              ]}
            />
          </section>
        ) : null}

        <form
          id={FORM_ID}
          className="tr-form"
          onSubmit={(e) => {
            e.preventDefault();
            void detail.saveAnnotation();
          }}
        >
          <h3 className="tr-eyebrow">{view.journalTitle}</h3>
          <div className="tr-grid">
            <Field label="Session">
              <Select
                options={TRADE_SESSION_OPTIONS}
                value={detail.session}
                onChange={(e) => detail.setSession(e.target.value)}
              />
            </Field>
            <Field label="R value">
              <Input
                type="number"
                step="0.1"
                placeholder="0.0"
                value={detail.rVal}
                onChange={(e) => detail.setRVal(e.target.value)}
              />
            </Field>
            <Field label="Notes / reasoning / emotion" className="tr-span">
              <Textarea
                placeholder="Why did you enter? How did you feel?"
                value={detail.notes}
                onChange={(e) => detail.setNotes(e.target.value)}
              />
            </Field>
          </div>
          <p className="tr-msg" role="status" data-tone={detail.annMsg?.type === 'error' ? 'bad' : 'good'}>
            {detail.annMsg?.text || ''}
          </p>
        </form>

        {view.isManual ? <TradeScreenshots tradeId={trade.id} /> : null}
      </div>
    </Modal>
  );
}

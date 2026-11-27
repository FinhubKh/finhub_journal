import { LuImagePlus } from 'react-icons/lu';
import { useManualTradeForm } from '../../hooks/useManualTradeForm';
import { MANUAL_RESULT_OPTIONS } from '../../lib/manualTrade';
import { SCREENSHOT_LABEL_OPTIONS, TRADE_SESSION_OPTIONS } from '../../lib/tradeDetail';
import { Button } from '../ui/Button';
import Field from '../ui/Field';
import FileButton from '../ui/FileButton';
import Input from '../ui/Input';
import Modal from '../ui/Modal';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import './trade.css';

const FORM_ID = 'tr-manual-form';
const ERROR_ID = 'tr-manual-error';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
const NO_ACCOUNTS = [{ value: '', label: 'No trading accounts yet' }];

/** Topbar "Add trade": log a manual trade with up to 3 screenshots. */
export default function ManualTradeModal({ open, onClose }) {
  const f = useManualTradeForm({ isOpen: open, onClose });
  const safeClose = () => {
    if (!f.saving) onClose();
  };
  const full = f.pendingFiles.length >= f.maxImages;

  return (
    <Modal
      open={open}
      onClose={safeClose}
      title="Log manual trade"
      footer={(
        <>
          <Button onClick={safeClose} disabled={f.saving}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={f.saving}>
            {f.saving ? 'Saving…' : 'Save trade'}
          </Button>
        </>
      )}
    >
      <form id={FORM_ID} className="tr-form" onSubmit={f.handleSave}>
        <p className="tr-hint">Screenshots only work on manual trades (not MetaTrader sync).</p>
        {f.error ? <p id={ERROR_ID} className="tr-error" role="alert">{f.error}</p> : null}

        <div className="tr-grid">
          <Field label="Date">
            <Input type="date" required value={f.date} onChange={(e) => f.setDate(e.target.value)} data-autofocus />
          </Field>
          <Field label="Result">
            <Select options={MANUAL_RESULT_OPTIONS} value={f.result} onChange={(e) => f.setResult(e.target.value)} />
          </Field>
          <Field label="R value">
            <Input type="number" step="0.1" placeholder="0.0" value={f.rValue} onChange={(e) => f.setRValue(e.target.value)} />
          </Field>
          <Field label={f.pnlLabel}>
            <Input
              type="number"
              step="0.01"
              placeholder={f.pnlPlaceholder}
              value={f.pnl}
              onChange={(e) => f.setPnl(e.target.value)}
            />
          </Field>
          <Field label="Session">
            <Select options={TRADE_SESSION_OPTIONS} value={f.session} onChange={(e) => f.setSession(e.target.value)} />
          </Field>
          <Field label="Account" className="tr-span">
            <Select
              options={f.accountOptions.length ? f.accountOptions : NO_ACCOUNTS}
              value={f.accountId}
              onChange={(e) => f.setAccountId(e.target.value)}
              aria-describedby={f.error ? ERROR_ID : undefined}
            />
          </Field>
          <Field label="Notes / setup reasoning" className="tr-span">
            <Textarea
              placeholder="Why this entry? What did you see?"
              value={f.notes}
              onChange={(e) => f.setNotes(e.target.value)}
            />
          </Field>
        </div>

        <section className="tr-uploader" aria-label="Screenshots">
          <div className="tr-uploader__head">
            <h3 className="tr-eyebrow">Screenshots ({f.pendingFiles.length}/{f.maxImages})</h3>
            <FileButton
              accept={ACCEPT}
              multiple
              disabled={f.saving || full}
              onChange={(e) => {
                f.addFiles(e.target.files);
                e.target.value = '';
              }}
            >
              <LuImagePlus aria-hidden="true" />
              Add images
            </FileButton>
          </div>
          {f.pendingFiles.length > 0 ? (
            <ul className="tr-thumbs">
              {f.pendingFiles.map((item) => (
                <li key={item.id} className="tr-thumb">
                  <img className="tr-thumb__pic" src={item.preview} alt="" />
                  <div className="tr-thumb__bar tr-thumb__bar--stack">
                    <Select
                      aria-label="Screenshot label"
                      options={SCREENSHOT_LABEL_OPTIONS}
                      value={item.label}
                      onChange={(e) => f.setPendingLabel(item.id, e.target.value)}
                    />
                    <Button variant="danger" className="tr-thumb__del" onClick={() => f.removePending(item.id)}>
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </form>
    </Modal>
  );
}

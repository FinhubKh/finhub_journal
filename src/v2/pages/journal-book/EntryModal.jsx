import { LuImagePlus } from 'react-icons/lu';
import { MAX_IMAGES } from '../../../api/tradeImages';
import { useManualTradeForm } from '../../../hooks/useManualTradeForm';
import { MANUAL_RESULT_OPTIONS } from '../../../lib/manualTrade';
import { SCREENSHOT_LABEL_OPTIONS, TRADE_SESSION_OPTIONS } from '../../../lib/tradeDetail';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import FileButton from '../../ui/FileButton';
import Input from '../../ui/Input';
import Modal from '../../ui/Modal';
import Select from '../../ui/Select';
import Textarea from '../../ui/Textarea';
import '../../shared/trade.css';

const FORM_ID = 'jb-entry-form';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';

/**
 * New Journal Book entry: manual trade fields + pending setup screenshots.
 * Mount only while open so useManualTradeForm resets cleanly.
 */
export default function EntryModal({ onClose, onSaved }) {
  const form = useManualTradeForm({
    isOpen: true,
    onClose: () => {
      onSaved?.();
      onClose();
    },
  });

  const atLimit = form.pendingFiles.length >= form.maxImages;
  const close = () => {
    if (!form.saving) onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      title="New journal entry"
      size="lg"
      footer={(
        <>
          <Button onClick={close} disabled={form.saving}>Cancel</Button>
          <Button variant="primary" type="submit" form={FORM_ID} disabled={form.saving || form.tradingAccounts.length === 0}>
            {form.saving ? 'Saving…' : 'Save entry'}
          </Button>
        </>
      )}
    >
      <form id={FORM_ID} className="tr-form" onSubmit={form.handleSave}>
        <p className="tr-hint">
          Log a trade by hand and attach chart screenshots of your setup (up to {MAX_IMAGES}, max 5MB each).
        </p>

        {form.error ? <p className="tr-error" role="alert">{form.error}</p> : null}

        <div className="tr-grid">
          <Field label="Date">
            <Input type="date" value={form.date} onChange={(e) => form.setDate(e.target.value)} required data-autofocus />
          </Field>
          <Field label="Result">
            <Select
              options={MANUAL_RESULT_OPTIONS}
              value={form.result}
              onChange={(e) => form.setResult(e.target.value)}
            />
          </Field>
          <Field label="R value">
            <Input
              type="number"
              step="0.1"
              value={form.rValue}
              onChange={(e) => form.setRValue(e.target.value)}
              placeholder="0.0"
            />
          </Field>
          <Field label={form.pnlLabel}>
            <Input
              type="number"
              step="0.01"
              value={form.pnl}
              onChange={(e) => form.setPnl(e.target.value)}
              placeholder={form.pnlPlaceholder}
            />
          </Field>
          <Field label="Session">
            <Select
              options={TRADE_SESSION_OPTIONS}
              value={form.session}
              onChange={(e) => form.setSession(e.target.value)}
            />
          </Field>
          <Field label="Account">
            <Select
              options={form.accountOptions.length ? form.accountOptions : [{ value: '', label: 'No accounts yet' }]}
              value={form.accountId}
              onChange={(e) => form.setAccountId(e.target.value)}
              disabled={!form.accountOptions.length}
            />
          </Field>
          <Field label="Notes / setup reasoning" className="tr-span">
            <Textarea
              rows={3}
              value={form.notes}
              onChange={(e) => form.setNotes(e.target.value)}
              placeholder="Why this entry? What did you see on the chart?"
            />
          </Field>
        </div>

        <section
          className="tr-panel"
          aria-label="Setup screenshots"
          onPaste={(e) => {
            const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
            if (!files.length) return;
            e.preventDefault();
            form.addFiles(files);
          }}
        >
          <div>
            <h3 className="tr-eyebrow">Setup screenshots</h3>
            <p className="tr-hint">
              {form.pendingFiles.length}/{MAX_IMAGES} attached · upload or paste (Ctrl/Cmd+V)
            </p>
          </div>

          {form.pendingFiles.length > 0 ? (
            <ul className="tr-thumbs">
              {form.pendingFiles.map((item) => (
                <li key={item.id} className="tr-thumb">
                  <img className="tr-thumb__pic" src={item.preview} alt="" />
                  <div className="tr-thumb__bar jb-pending__bar">
                    <Select
                      options={SCREENSHOT_LABEL_OPTIONS}
                      value={item.label}
                      onChange={(e) => form.setPendingLabel(item.id, e.target.value)}
                    />
                    <Button
                      variant="danger"
                      className="tr-thumb__del"
                      type="button"
                      onClick={() => form.removePending(item.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {!atLimit ? (
            <FileButton
              accept={ACCEPT}
              multiple
              disabled={form.saving}
              onChange={(e) => {
                form.addFiles(e.target.files);
                e.target.value = '';
              }}
            >
              <LuImagePlus aria-hidden="true" />
              Add screenshots
            </FileButton>
          ) : (
            <p className="tr-hint">Screenshot limit reached ({MAX_IMAGES}).</p>
          )}
        </section>
      </form>
    </Modal>
  );
}

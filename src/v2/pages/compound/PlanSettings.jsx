import { LuDownload, LuPrinter } from 'react-icons/lu';
import { usePlanSettings } from '../../../hooks/usePlanSettings';
import { downloadCsv, exportTradesToCsv, exportTradesToPdf } from '../../../lib/compounding/export';
import { formatMoney } from '../../../lib/compounding/formatMoney';
import { SETTINGS_SECTIONS, exportFileName } from '../../../lib/compounding/planSettings';
import { nextTradePreview } from '../../../lib/compounding/planView';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';
import Select from '../../ui/Select';

function SettingField({ field, value, onChange }) {
  return (
    <Field label={field.label}>
      {field.options ? (
        <Select value={value} onChange={(e) => onChange(field.key, e.target.value)} options={field.options} />
      ) : (
        <Input
          type="number"
          inputMode="decimal"
          step={field.step}
          min={field.min}
          className="num"
          value={value ?? ''}
          onChange={(e) => onChange(field.key, e.target.value)}
        />
      )}
    </Field>
  );
}

/** The plan's Settings tab: auto-saving plan settings, the next-trade preview and exports. */
export default function PlanSettings({ account, config, trades, stats, onUpdate }) {
  const { form, setField } = usePlanSettings({ account, config, onUpdate });
  const preview = nextTradePreview(config, trades);

  return (
    <>
      <GlassCard className="pv-settings">
        <header>
          <h3 className="v2-card__title">Account settings</h3>
          <p className="v2-dim">Changes save automatically. Editing balance or % recalculates the trade chain.</p>
        </header>
        {SETTINGS_SECTIONS.map((section) => (
          <fieldset key={section.title} className="pv-fieldset">
            <legend className="pv-section">{section.title}</legend>
            <div className="pv-form">
              {section.fields.map((f) => (
                <SettingField key={f.key} field={f} value={form[f.key]} onChange={setField} />
              ))}
            </div>
          </fieldset>
        ))}
        <dl className="pv-preview">
          <div>
            <dt>Next trade risk</dt>
            <dd className="num" data-tone="bad">{formatMoney(preview.riskAmount)}</dd>
          </div>
          <div>
            <dt>Next target profit</dt>
            <dd className="num" data-tone="good">{formatMoney(preview.targetProfit)}</dd>
          </div>
          <div>
            <dt>Suggested lot</dt>
            <dd className="num">{preview.suggestedLotSize.toFixed(2)}</dd>
          </div>
        </dl>
      </GlassCard>

      <GlassCard title="Export">
        <div className="pv-export">
          <Button onClick={() => downloadCsv(exportFileName(account), exportTradesToCsv(config, trades, stats))}>
            <LuDownload aria-hidden="true" />
            Export CSV
          </Button>
          <Button onClick={() => exportTradesToPdf(config, trades, stats)}>
            <LuPrinter aria-hidden="true" />
            Print / PDF
          </Button>
          <span className="pv-faint">Exports use the rebuilt trade chain.</span>
        </div>
      </GlassCard>
    </>
  );
}

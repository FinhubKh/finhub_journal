import { useState } from 'react';
import { LuPlus, LuTrash2 } from 'react-icons/lu';
import { useSiacRulesAdmin } from '../../../hooks/useSiacRules';
import {
  SIAC_COPY,
  STATUS_OPTIONS,
  enabledFromStatus,
  statusFromEnabled,
  trackLabel,
} from '../../../lib/siacRulesAdmin';
import { Button } from '../../ui/Button';
import GlassCard from '../../ui/GlassCard';
import Input from '../../ui/Input';
import Select from '../../ui/Select';
import Skeleton from '../../ui/Skeleton';
import Table from '../../ui/Table';
import AddRuleModal from './AddRuleModal';

function StatusSelect({ name, enabled, onChange }) {
  return (
    <Select
      aria-label={`${name} status`}
      options={STATUS_OPTIONS}
      value={statusFromEnabled(enabled)}
      onChange={(e) => onChange(enabledFromStatus(e.target.value))}
    />
  );
}

/** SIAC eligibility rules: built-in thresholds and labels, custom rules, one Save for all. */
export default function SiacRulesPanel() {
  const s = useSiacRulesAdmin();
  const [addOpen, setAddOpen] = useState(false);

  if (s.loading) {
    return (
      <div className="adm-loading" aria-busy="true" aria-live="polite">
        <span className="sr-only">{SIAC_COPY.loading}</span>
        <Skeleton height={320} />
      </div>
    );
  }

  return (
    <GlassCard
      className="adm-card adm-card--table"
      title="Rules"
      actions={(
        <>
          <Button onClick={() => setAddOpen(true)}>
            <LuPlus aria-hidden="true" />
            Add rule
          </Button>
          <Button variant="primary" disabled={!s.canSave} onClick={() => void s.save()}>
            {s.saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      )}
    >
      {s.error ? <p className="adm-error" role="alert">{s.error}</p> : null}
      {s.updatedLabel ? <p className="adm-sub adm-updated">{s.updatedLabel}</p> : null}

      <Table label="SIAC rules" minWidth={960}>
        <thead>
          <tr>
            <th>Rule</th>
            <th>Applies to</th>
            <th>Display label</th>
            <th>Limit</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {s.builtins.map(({ rule, enabled, label, limitInput }) => (
            <tr key={rule.id} data-off={enabled ? undefined : 'true'}>
              <td>
                <div className="adm-strong">{rule.name}</div>
                <div className="adm-sub">Core · {rule.id}</div>
              </td>
              <td>{trackLabel(rule.tracks)}</td>
              <td>
                <Input
                  className="adm-rule__label"
                  aria-label={`${rule.name} display label`}
                  value={label}
                  onChange={(e) => s.setLabel(rule.id, e.target.value)}
                />
              </td>
              <td>
                {rule.field ? (
                  <span className="adm-rule__limit">
                    <Input
                      type="number"
                      inputMode="decimal"
                      aria-label={`${rule.name} limit (${rule.unit})`}
                      min={rule.fieldKind === 'pct' ? 0.01 : 1}
                      step={rule.fieldKind === 'pct' ? 0.01 : 1}
                      value={limitInput}
                      onChange={(e) => s.setLimit(rule.field, rule.fieldKind, e.target.value)}
                      onBlur={() => s.blurLimit(rule.field)}
                    />
                    <span className="adm-sub">{rule.unit}</span>
                  </span>
                ) : (
                  <span className="adm-sub">Auto</span>
                )}
              </td>
              <td>
                <StatusSelect name={rule.name} enabled={enabled} onChange={(on) => s.setEnabled(rule.id, on)} />
              </td>
            </tr>
          ))}

          {s.customs.map(({ row, typeName, hint, limit, enabled, track }) => (
            <tr key={row.id} data-off={enabled ? undefined : 'true'}>
              <td>
                <div className="adm-strong">{typeName}</div>
                <div className="adm-sub">{hint}</div>
                <Button variant="danger" className="adm-rule__remove" onClick={() => s.removeCustom(row.id)} aria-label={`Remove ${row.label || typeName}`}>
                  <LuTrash2 aria-hidden="true" />
                  Remove
                </Button>
              </td>
              <td>{track}</td>
              <td className="adm-strong">{row.label}</td>
              <td className="num">{limit}</td>
              <td>
                <StatusSelect
                  name={row.label || typeName}
                  enabled={enabled}
                  onChange={(on) => s.updateCustom(row.id, { enabled: on })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      <AddRuleModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={s.addCustomRule}
        existingTypes={s.existingTypes}
      />
    </GlassCard>
  );
}

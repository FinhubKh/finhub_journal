/** On/off switch. Name it with `labelledBy` (id of the visible label) or `label`. */
export default function Switch({ checked, onChange, label, labelledBy, describedBy, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      className="v2-switch"
      aria-checked={Boolean(checked)}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="v2-switch__thumb" aria-hidden="true" />
    </button>
  );
}

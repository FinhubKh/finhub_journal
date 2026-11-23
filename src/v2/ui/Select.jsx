import { LuChevronDown } from 'react-icons/lu';

/** Native <select> styled with v2 tokens. options: [{ value, label }] */
export default function Select({ options, className = '', ...rest }) {
  return (
    <div className="v2-select">
      <select className={`v2-input v2-select__el ${className}`} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>{o.label}</option>
        ))}
      </select>
      <LuChevronDown className="v2-select__icon" aria-hidden="true" />
    </div>
  );
}

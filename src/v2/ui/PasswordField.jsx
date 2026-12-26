import { useId, useState } from 'react';
import { LuEye, LuEyeOff } from 'react-icons/lu';
import { IconButton } from './IconButton';
import Input from './Input';

/**
 * Label + password input with a show / hide toggle. Field can't be used here: it labels a
 * single child, and this one has the input plus the toggle.
 */
export default function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  disabled = false,
  name,
  autoFocus = false,
  required = false,
}) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="v2-field v2-pass">
      <label className="v2-field__label" htmlFor={id}>{label}</label>
      <Input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        required={required}
      />
      <IconButton
        // Fixed name; aria-pressed carries the state (a changing name + pressed reads as a double toggle).
        label="Show password"
        aria-pressed={visible}
        disabled={disabled}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
      </IconButton>
    </div>
  );
}

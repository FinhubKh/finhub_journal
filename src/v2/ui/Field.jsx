import { cloneElement, isValidElement, useId } from 'react';

/** Label + one form control. The control gets an id (unless it already has one) and the label points at it. */
export default function Field({ label, className = '', children }) {
  const generated = useId();
  const controlId = (isValidElement(children) && children.props.id) || generated;
  const control = isValidElement(children) ? cloneElement(children, { id: controlId }) : children;
  return (
    <div className={`v2-field ${className}`}>
      <label className="v2-field__label" htmlFor={controlId}>{label}</label>
      {control}
    </div>
  );
}

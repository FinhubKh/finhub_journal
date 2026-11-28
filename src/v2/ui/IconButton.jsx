/** Square icon-only button. `label` is required: it is the accessible name and tooltip. */
export function IconButton({ label, active = false, type = 'button', className = '', children, ...rest }) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`v2-iconbtn${active ? ' is-active' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

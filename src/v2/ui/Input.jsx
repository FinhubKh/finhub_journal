export default function Input({ className = '', ...rest }) {
  return <input className={`v2-input ${className}`} {...rest} />;
}

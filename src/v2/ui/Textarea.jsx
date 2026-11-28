/** Multi-line text field styled like Input. Use inside Field for its label. */
export default function Textarea({ className = '', rows = 3, ...rest }) {
  return <textarea rows={rows} className={`v2-input v2-textarea ${className}`} {...rest} />;
}

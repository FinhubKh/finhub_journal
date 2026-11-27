/** tone: 'good' | 'bad' (P&L) | 'warn' | 'accent' (a positive status) | 'neutral' */
export default function Badge({ tone = 'neutral', children }) {
  return <span className="v2-badge" data-tone={tone}>{children}</span>;
}

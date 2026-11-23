/** tone: 'good' | 'bad' | 'warn' | 'neutral' */
export default function Badge({ tone = 'neutral', children }) {
  return <span className="v2-badge" data-tone={tone}>{children}</span>;
}

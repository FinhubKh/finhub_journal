import { useEffect, useState } from 'react';
import { resolveBrokerLogo } from '../../data/mt5Brokers';

/**
 * Renders a crisp broker logo when one resolves to a known brand SVG (never renders the generic
 * fallback `/other.svg` or a letter square).
 */
export default function BrokerLogo({ broker, name, server, size = 20, className = '' }) {
  const [failed, setFailed] = useState(false);
  const src = broker || server || name ? resolveBrokerLogo(broker || name, server || '') : '';

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed || src.endsWith('/other.svg')) return null;

  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

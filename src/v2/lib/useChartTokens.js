import { useEffect, useState } from 'react';
import { chartTokensFrom } from './chartTheme';

function readTokens() {
  const el = document.querySelector('.v2') || document.documentElement;
  const styles = getComputedStyle(el);
  return chartTokensFrom((name) => styles.getPropertyValue(name));
}

/**
 * Chart colours/fonts from the live v2 tokens. Re-reads when ThemeContext flips
 * `data-theme` on <html> (observed directly, because ThemeProvider's effect runs
 * after its children's effects).
 */
export default function useChartTokens() {
  const [tokens, setTokens] = useState(readTokens);

  useEffect(() => {
    const observer = new MutationObserver(() => setTokens(readTokens()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  return tokens;
}

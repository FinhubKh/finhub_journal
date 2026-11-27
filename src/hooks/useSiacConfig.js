import { useEffect, useState } from 'react';
import { fetchSiacRuleConfig } from '../api/siac';
import { DEFAULT_SIAC_CONFIG, mergeSiacConfig } from '../lib/riskEligibility';

/** The admin SIAC rule config, the built-in defaults until (or unless) it loads. */
export function useSiacConfig() {
  const [config, setConfig] = useState(() => mergeSiacConfig(DEFAULT_SIAC_CONFIG));
  useEffect(() => {
    let cancelled = false;
    fetchSiacRuleConfig()
      .then((cfg) => { if (!cancelled) setConfig(cfg); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return config;
}

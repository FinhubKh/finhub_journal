import { useCallback, useMemo, useState } from 'react';
import {
  DEFAULT_PRESET,
  addTier as addTierTo,
  applyRiskOverride,
  planFromSimulation,
  presetState,
  removeTier as removeTierFrom,
  simulateGrowth,
  stepHorizon,
  updateTier as updateTierIn,
} from '../lib/compounding/growthSchedule';

/**
 * Growth schedule simulator state: capital, horizon, frequency, tiers and per-period risk
 * overrides, plus the simulation and its actions. Classic (GrowthScheduleSimulator) and v2
 * (GrowthSimulator) share it.
 */
export function useGrowthSchedule() {
  const [initial] = useState(() => presetState(DEFAULT_PRESET));
  const [capital, setCapital] = useState(initial.capital);
  const [timeHorizon, setTimeHorizon] = useState(initial.timeHorizon);
  const [frequency, setFrequency] = useState('week');
  const [tiers, setTiers] = useState(initial.tiers);
  const [overrides, setOverrides] = useState({});

  const simulation = useMemo(
    () => simulateGrowth({ capital, timeHorizon, frequency, tiers, overrides }),
    [capital, timeHorizon, frequency, tiers, overrides],
  );

  const applyPreset = useCallback((key) => {
    const p = presetState(key);
    if (!p) return;
    setCapital(p.capital);
    setTimeHorizon(p.timeHorizon);
    setTiers(p.tiers);
    setOverrides({});
  }, []);

  return {
    capital,
    setCapital,
    timeHorizon,
    setTimeHorizon,
    stepTimeHorizon: (delta) => setTimeHorizon((h) => stepHorizon(h, delta)),
    frequency,
    setFrequency,
    tiers,
    addTier: () => setTiers((prev) => addTierTo(prev)),
    updateTier: (id, field, value) => setTiers((prev) => updateTierIn(prev, id, field, value)),
    removeTier: (id) => setTiers((prev) => removeTierFrom(prev, id)),
    overrides,
    hasOverrides: Object.keys(overrides).length > 0,
    setRisk: (period, rawValue) => setOverrides((prev) => applyRiskOverride(prev, period, rawValue)),
    clearOverrides: () => setOverrides({}),
    applyPreset,
    simulation,
    planData: () => planFromSimulation(simulation),
  };
}

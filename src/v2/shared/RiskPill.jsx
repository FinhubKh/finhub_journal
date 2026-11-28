import { useRiskPill } from '../../hooks/useRiskPill';
import { Button } from '../ui/Button';
import './controls.css';

/** SIAC status of the viewed account (hidden in portfolio view). onClick defaults to the account page. */
export default function RiskPill({ onClick }) {
  const pill = useRiskPill(onClick);
  if (!pill) return null;

  return (
    <Button className="hc-pill" title="View SIAC eligibility" onClick={pill.open}>
      <span className="hc-dot" data-tone={pill.tone} aria-hidden="true" />
      <span>{pill.primary}</span>
      {pill.secondary ? <span className="hc-meta">· {pill.secondary}</span> : null}
    </Button>
  );
}

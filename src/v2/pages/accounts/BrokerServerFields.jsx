import { useId } from 'react';
import { useBrokerServerFields } from '../../../hooks/useBrokerServerFields';
import { BROKER_SEARCH_PLACEHOLDER, withCurrentBroker } from '../../../lib/brokerServer';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import Select from '../../ui/Select';
import './account-form.css';

/**
 * Broker → server picker for investor connect. Emits all five broker fields through onChange.
 * mode: 'all' | 'broker' | 'server'. platform: 'mt4' | 'mt5' (labels and server lists).
 */
export default function BrokerServerFields({
  brokerId = '',
  serverChoice = '',
  customServer = '',
  onChange,
  disabled = false,
  mode = 'all',
  platform = 'mt5',
}) {
  const b = useBrokerServerFields({ brokerId, serverChoice, customServer, platform, mode, onChange });
  const brokerSelectId = useId();
  const hintId = useId();

  return (
    <div className="af-fields">
      {b.showBroker ? (
        <div className="v2-field">
          <label className="v2-field__label" htmlFor={brokerSelectId}>Broker</label>
          <Input
            aria-label="Search brokers"
            placeholder={BROKER_SEARCH_PLACEHOLDER}
            value={b.query}
            onChange={(e) => b.setQuery(e.target.value)}
            disabled={disabled}
            autoComplete="off"
          />
          <Select
            id={brokerSelectId}
            options={withCurrentBroker(b.brokers, b.allBrokers, brokerId)}
            value={brokerId || ''}
            onChange={(e) => b.chooseBroker(e.target.value)}
            disabled={disabled}
          />
        </div>
      ) : null}

      {b.showServerSelect ? (
        <div className="af-stack">
          <Field label="Server">
            <Select
              options={b.serverOptions}
              value={b.serverValue}
              onChange={(e) => b.chooseServer(e.target.value)}
              disabled={disabled}
              aria-describedby={hintId}
            />
          </Field>
          <p id={hintId} className="af-hint">{b.serverHint}</p>
        </div>
      ) : null}

      {b.showCustom ? (
        <Field label={b.customLabel}>
          <Input
            placeholder={b.customPlaceholder}
            value={customServer}
            onChange={(e) => b.typeServer(e.target.value)}
            disabled={disabled}
            autoComplete="off"
          />
        </Field>
      ) : null}
    </div>
  );
}

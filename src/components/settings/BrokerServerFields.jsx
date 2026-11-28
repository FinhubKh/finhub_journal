// src/components/settings/BrokerServerFields.jsx
import { useBrokerServerFields } from '../../hooks/useBrokerServerFields';
import CustomDropdown from '../common/CustomDropdown';
import { BROKER_SEARCH_PLACEHOLDER } from '../../lib/brokerServer';
import { input, label, select } from '../../lib/ui';

const formSelectBtn = `${select} inline-flex items-center justify-between gap-2 text-left font-normal`;

/**
 * Broker → server picker for investor connect.
 * Emits the exact MetaTrader `brokerServer` string plus optional display `brokerName`.
 * `mode`: "all" | "broker" | "server"
 * `platform`: "mt4" | "mt5" — labels + MT4/MT5 server lists when a broker defines both.
 * A platform switch is handled by the form (withPlatform), not here.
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

  return (
    <div className="space-y-3">
      {b.showBroker ? (
        <div>
          <label className={label}>Broker</label>
          <input
            className={`${input} mb-2`}
            placeholder={BROKER_SEARCH_PLACEHOLDER}
            value={b.query}
            onChange={(e) => b.setQuery(e.target.value)}
            disabled={disabled}
            autoComplete="off"
          />
          <CustomDropdown
            className="w-full"
            menuClassName="w-full"
            buttonClassName={formSelectBtn}
            ariaLabel="Broker"
            value={brokerId || ''}
            onChange={b.chooseBroker}
            options={b.brokers}
          />
        </div>
      ) : null}

      {b.showServerSelect ? (
        <div>
          <label className={label}>Server</label>
          <CustomDropdown
            className="w-full"
            menuClassName="w-full max-h-72"
            buttonClassName={formSelectBtn}
            ariaLabel={b.serverAriaLabel}
            value={b.serverValue}
            onChange={b.chooseServer}
            options={b.serverOptions}
          />
          <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            {b.serverHint}
          </p>
        </div>
      ) : null}

      {b.showCustom ? (
        <div>
          <label className={label}>
            {b.customLabel}
          </label>
          <input
            className={input}
            placeholder={b.customPlaceholder}
            value={customServer}
            onChange={(e) => b.typeServer(e.target.value)}
            disabled={disabled}
            autoComplete="off"
          />
        </div>
      ) : null}
    </div>
  );
}

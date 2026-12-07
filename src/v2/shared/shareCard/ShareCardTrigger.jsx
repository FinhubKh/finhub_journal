import { useState } from 'react';
import { LuShare2 } from 'react-icons/lu';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import ShareCardModal from './ShareCardModal';

/**
 * A Share button (or icon button) with its own share dialog. It holds the open state itself, so it
 * closes with whatever contains it (the trade or day dialog it sits in) instead of staying armed.
 * Like ShareCardModal it needs AppDataProvider: use it only inside the signed-in dashboard.
 * card: { kind, tradeId, date, accountId }, see ShareCardModal.
 */
export default function ShareCardTrigger({ iconOnly = false, label = 'Share', ...card }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {iconOnly ? (
        <IconButton label={label} onClick={() => setOpen(true)}>
          <LuShare2 aria-hidden="true" />
        </IconButton>
      ) : (
        <Button onClick={() => setOpen(true)}>
          <LuShare2 aria-hidden="true" /> {label}
        </Button>
      )}
      <ShareCardModal open={open} onClose={() => setOpen(false)} {...card} />
    </>
  );
}

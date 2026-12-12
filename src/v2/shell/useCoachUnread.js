import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getCoachSettings, hasUnreadDebrief } from '../../api/coach';
import { useAppData } from '../../context/AppDataContext';
import { COACH_SEEN_EVENT, COACH_SETTINGS_EVENT, coachAccountId } from '../../lib/coachView';

/** True when the coach is on and the account the Coach page opens on has a ready debrief nobody has looked at. */
export function useCoachUnread() {
  const { viewMode, activeAccountId, tradingAccounts } = useAppData();
  const { pathname } = useLocation();
  // In the all-accounts view, the account the Coach page opens on (the default or first one).
  const accountId = coachAccountId({ viewMode, activeAccountId, accounts: tradingAccounts });
  // The answer is kept with the account it was asked for, so switching accounts (or to the
  // portfolio view) never shows the previous account's dot while the next answer loads.
  const [answer, setAnswer] = useState({ accountId: null, unread: false });
  // Checks can overlap (a page change, a debrief marked seen, the tab coming back): only the newest one counts.
  const newest = useRef(0);

  useEffect(() => {
    if (!accountId) return undefined;
    let alive = true;
    const check = () => {
      newest.current += 1;
      const mine = newest.current;
      Promise.all([getCoachSettings(), hasUnreadDebrief(accountId)])
        .then(([settings, unread]) => {
          if (alive && mine === newest.current) setAnswer({ accountId, unread: settings?.enabled === true && unread });
        })
        .catch(() => {});
    };
    const onVisible = () => { if (!document.hidden) check(); };
    check();
    window.addEventListener(COACH_SEEN_EVENT, check);
    window.addEventListener(COACH_SETTINGS_EVENT, check);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.removeEventListener(COACH_SEEN_EVENT, check);
      window.removeEventListener(COACH_SETTINGS_EVENT, check);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [accountId, pathname]);

  return Boolean(accountId) && answer.accountId === accountId && answer.unread;
}

import { useEffect, useRef, useState } from 'react';
import { getCoachSettings, hasUnreadDebrief } from '../../api/coach';
import { useAppData } from '../../context/AppDataContext';
import { COACH_SEEN_EVENT, COACH_SETTINGS_EVENT, coachAccountId } from '../../lib/coachView';

const VISIBILITY_THROTTLE_MS = 60_000;

/**
 * True when AI Advisor is on and the account has an unseen ready debrief.
 * Checks on account change, seen/settings events, and throttled tab focus — NOT on every route change.
 */
export function useCoachUnread() {
  const { viewMode, activeAccountId, tradingAccounts } = useAppData();
  const accountId = coachAccountId({ viewMode, activeAccountId, accounts: tradingAccounts });
  const [answer, setAnswer] = useState({ accountId: null, unread: false });
  const newest = useRef(0);
  const lastCheckAt = useRef(0);

  useEffect(() => {
    if (!accountId) return undefined;
    let alive = true;
    const check = () => {
      lastCheckAt.current = Date.now();
      newest.current += 1;
      const mine = newest.current;
      Promise.all([getCoachSettings(), hasUnreadDebrief(accountId)])
        .then(([settings, unread]) => {
          if (alive && mine === newest.current) {
            setAnswer({ accountId, unread: settings?.enabled === true && unread });
          }
        })
        .catch(() => {});
    };
    const onVisible = () => {
      if (!document.hidden && Date.now() - lastCheckAt.current >= VISIBILITY_THROTTLE_MS) {
        check();
      }
    };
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
  }, [accountId]);

  return Boolean(accountId) && answer.accountId === accountId && answer.unread;
}

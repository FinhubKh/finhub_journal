import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { hasUnreadDebrief } from '../../api/coach';
import { useAppData } from '../../context/AppDataContext';
import { COACH_SEEN_EVENT } from '../../lib/coachView';

/** True when the selected account has a ready debrief nobody has looked at. */
export function useCoachUnread() {
  const { viewMode, activeAccountId } = useAppData();
  const { pathname } = useLocation();
  const accountId = viewMode === 'account' ? activeAccountId : null;
  // The answer is kept with the account it was asked for, so switching accounts (or to the
  // portfolio view) never shows the previous account's dot while the next answer loads.
  const [answer, setAnswer] = useState({ accountId: null, unread: false });

  useEffect(() => {
    if (!accountId) return undefined;
    let alive = true;
    const check = () => hasUnreadDebrief(accountId)
      .then((unread) => alive && setAnswer({ accountId, unread }))
      .catch(() => {});
    check();
    window.addEventListener(COACH_SEEN_EVENT, check);
    return () => {
      alive = false;
      window.removeEventListener(COACH_SEEN_EVENT, check);
    };
  }, [accountId, pathname]);

  return Boolean(accountId) && answer.accountId === accountId && answer.unread;
}

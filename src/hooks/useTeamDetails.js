import { useEffect, useRef, useState } from 'react';
import { fetchTeamDetails } from '../api/teams';
import { TEAM_DETAILS_COPY, inviteCopyLabel, teamMemberView, teamSummary } from '../lib/teams';

/**
 * One team's details while `open`. Only the latest team's response is kept, and an unknown
 * team is an error ("Team not found."). copyInviteCode() copies the invite code; `copyLabel`
 * says "Copied!" or "Copy failed" for 2 seconds.
 */
export function useTeamDetails({ teamId, open }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [copyState, setCopyState] = useState(null);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!open || !teamId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    setCopyState(null);
    fetchTeamDetails(teamId)
      .then((res) => {
        if (cancelled) return;
        if (res) setData(res);
        else setError(TEAM_DETAILS_COPY.notFound);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || TEAM_DETAILS_COPY.loadError);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId, open]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  async function copyInviteCode() {
    const code = data?.team?.inviteCode;
    if (!code) return;
    let next = 'copied';
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      next = 'failed';
    }
    setCopyState(next);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopyState(null), 2000);
  }

  const members = data?.members || [];
  return {
    loading,
    error,
    team: data?.team || null,
    summary: teamSummary(members),
    rows: members.map(teamMemberView),
    copyState,
    copyLabel: inviteCopyLabel(copyState),
    copyInviteCode,
  };
}

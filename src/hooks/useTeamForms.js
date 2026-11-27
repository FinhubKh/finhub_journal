import { useEffect, useState } from 'react';
import { createTeam, joinTeam } from '../api/teams';
import {
  TEAM_FORM_COPY,
  createTeamBody,
  createTeamDraft,
  joinTeamBody,
  joinTeamDraft,
  publishedTeamAccounts,
  upperInput,
  validateJoinTeam,
} from '../lib/teams';

/** Resets a draft and its error whenever the modal closes, so it always opens clean. */
function useDraft(open, makeDraft) {
  const [draft, setDraft] = useState(makeDraft);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (open) return;
    setDraft(makeDraft());
    setError(null);
  }, [open, makeDraft]);
  const setField = (field, value) => setDraft((d) => ({ ...d, [field]: value }));
  return { draft, setField, error, setError };
}

/**
 * "Create new team" form. Submit sends the trimmed draft; on success it calls
 * onSuccess(result) and then onClose(). Errors show inline (`error`).
 */
export function useCreateTeamForm({ open, tradingAccounts, onClose, onSuccess }) {
  const { draft, setField, error, setError } = useDraft(open, createTeamDraft);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await createTeam(createTeamBody(draft));
      onSuccess?.(result);
      onClose();
    } catch (err) {
      setError(err?.message || TEAM_FORM_COPY.createFailed);
    } finally {
      setLoading(false);
    }
  }

  return {
    ...draft,
    setName: (v) => setField('name', v),
    setTag: (v) => setField('tag', upperInput(v)),
    setDescription: (v) => setField('description', v),
    setColor: (v) => setField('color', v),
    setAccountId: (v) => setField('accountId', v),
    loading,
    error,
    clearError: () => setError(null),
    publishedAccounts: publishedTeamAccounts(tradingAccounts),
    handleSubmit,
  };
}

/**
 * "Join a team" form: pick a listed team or type an invite code. Submit runs the classic
 * checks, then joins; on success it calls onSuccess(result) and then onClose().
 */
export function useJoinTeamForm({ open, tradingAccounts, onClose, onSuccess }) {
  const { draft, setField, error, setError } = useDraft(open, joinTeamDraft);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    const invalid = validateJoinTeam(draft);
    if (invalid) {
      setError(invalid);
      return;
    }
    setLoading(true);
    try {
      const result = await joinTeam(joinTeamBody(draft));
      onSuccess?.(result);
      onClose();
    } catch (err) {
      setError(err?.message || TEAM_FORM_COPY.joinFailed);
    } finally {
      setLoading(false);
    }
  }

  return {
    ...draft,
    setTab: (v) => setField('tab', v),
    setTeamId: (v) => setField('teamId', v),
    setInviteCode: (v) => setField('inviteCode', upperInput(v)),
    setAccountId: (v) => setField('accountId', v),
    loading,
    error,
    publishedAccounts: publishedTeamAccounts(tradingAccounts),
    handleSubmit,
  };
}

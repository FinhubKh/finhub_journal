import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  getSession, subscribeAuth, restoreSessionAndRefresh, signIn as apiSignIn, signUp as apiSignUp,
  signOut as apiSignOut, setSessionFromTokens, updateUserDisplayName, requestPasswordReset,
  quickSignIn as apiQuickSignIn, signInWithGoogle as apiSignInWithGoogle, isConfigured,
  ensureFreshSession,
} from '../api/auth';
import { fetchMyProfile } from '../api/profile';
import { sessionTokensFromHash } from '../lib/authHash';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(getSession());
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => subscribeAuth(() => setSession(getSession())), []);

  useEffect(() => {
    if (!session?.user?.id) {
      setProfile(null);
      setProfileLoading(false);
      return undefined;
    }
    let cancelled = false;
    // Drop any previous user's profile immediately so GuestRoute cannot redirect
    // with a stale isAdmin=false before the fetch effect flips profileLoading.
    setProfile(null);
    setProfileLoading(true);
    fetchMyProfile()
      .then((p) => { if (!cancelled) setProfile(p); })
      .catch(() => { if (!cancelled) setProfile({ id: session.user.id, role: 'user' }); })
      .finally(() => { if (!cancelled) setProfileLoading(false); });
    return () => { cancelled = true; };
  }, [session?.user?.id, session?.access_token]);

  useEffect(() => {
    (async () => {
      // Only password-recovery / invite callbacks may establish a session from the URL hash.
      const hashSession = sessionTokensFromHash(window.location.hash);
      if (hashSession) {
        try {
          await setSessionFromTokens(hashSession.accessToken, hashSession.refreshToken);
          history.replaceState(null, '', window.location.pathname);
          setReady(true);
          return;
        } catch (e) { console.error('Token restore failed:', e); }
      }
      await restoreSessionAndRefresh();
      setReady(true);
    })();
  }, []);

  // Quietly renew access tokens while the tab stays open.
  useEffect(() => {
    if (!session?.refresh_token) return undefined;
    const id = window.setInterval(() => {
      ensureFreshSession().catch(() => {});
    }, 4 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [session?.refresh_token]);

  const signIn = useCallback((email, pass, remember, turnstileToken) => apiSignIn(email, pass, remember, turnstileToken), []);
  const quickSignIn = useCallback(() => apiQuickSignIn(), []);
  const signUp = useCallback((email, pass, displayName, turnstileToken) => apiSignUp(email, pass, displayName, turnstileToken), []);
  const signOut = useCallback(() => apiSignOut(), []);
  const setDisplayName = useCallback((name) => updateUserDisplayName(name), []);
  const resetPassword = useCallback((email, turnstileToken) => requestPasswordReset(email, turnstileToken), []);
  const signInWithGoogle = useCallback(() => apiSignInWithGoogle('/login'), []);

  const value = {
    session,
    user: session?.user || null,
    profile,
    isAdmin: profile?.role === 'admin',
    profileLoading,
    isAuthenticated: !!session,
    ready,
    configured: isConfigured(),
    signIn, signUp, signOut, setDisplayName, resetPassword, quickSignIn, signInWithGoogle,
    refreshProfile: async () => {
      const p = await fetchMyProfile();
      setProfile(p);
      return p;
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

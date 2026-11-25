import { useState } from 'react';
import { toast } from 'react-toastify';
import { clearRemembered, getRemembered } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { signedInAfterSignUp, validateReset, validateSignIn, validateSignUp } from '../lib/authView';

/**
 * Sign in / sign up / reset / quick sign-in state, shared by classic AuthPage and v2.
 * Field names mirror classic (si* = sign in, su* = sign up). Errors and successes are toasts.
 */
export function useAuthForms({ initialMode = 'signin' } = {}) {
  const { signIn, signUp, resetPassword, quickSignIn, configured } = useAuth();
  const [mode, setMode] = useState(initialMode);
  const [showReset, setShowReset] = useState(false);
  const [remembered, setRemembered] = useState(() => getRemembered());
  const [quickLoading, setQuickLoading] = useState(false);

  const [siEmail, setSiEmail] = useState(() => getRemembered()?.email || '');
  const [siPass, setSiPass] = useState('');
  const [siLoading, setSiLoading] = useState(false);
  const [siRemember, setSiRemember] = useState(true);

  const [suName, setSuName] = useState('');
  const [suEmail, setSuEmail] = useState('');
  const [suPass, setSuPass] = useState('');
  const [suPass2, setSuPass2] = useState('');
  const [suLoading, setSuLoading] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  async function handleQuickSignIn() {
    setQuickLoading(true);
    try {
      await quickSignIn();
    } catch (e) {
      toast.error(e.message);
      setRemembered(null);
    } finally {
      setQuickLoading(false);
    }
  }

  function forgetMe() {
    clearRemembered();
    setRemembered(null);
  }

  async function handleSignIn() {
    const problem = validateSignIn({ email: siEmail, password: siPass, configured });
    if (problem) return toast.error(problem);
    setSiLoading(true);
    try {
      await signIn(siEmail.trim(), siPass, siRemember);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSiLoading(false);
    }
    return undefined;
  }

  async function handleSignUp() {
    const problem = validateSignUp({ name: suName, email: suEmail, password: suPass, confirm: suPass2, configured });
    if (problem) return toast.error(problem);
    setSuLoading(true);
    try {
      const data = await signUp(suEmail.trim(), suPass, suName.trim());
      setSuName('');
      setSuEmail('');
      setSuPass('');
      setSuPass2('');
      if (signedInAfterSignUp(data)) {
        toast.success('Account created. Welcome!');
      } else {
        setShowReset(false);
        setMode('signin');
        toast.success('Account created. Please sign in.');
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSuLoading(false);
    }
    return undefined;
  }

  async function handleReset() {
    const problem = validateReset({ email: resetEmail });
    if (problem) return toast.error(problem);
    setResetLoading(true);
    try {
      await resetPassword(resetEmail.trim());
      toast.success('Reset link sent! Check your inbox.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setResetLoading(false);
    }
    return undefined;
  }

  function handleGoogleSignIn() {
    toast.info('Google login/register: Coming soon.');
  }

  return {
    mode, setMode, showReset, setShowReset, remembered, quickLoading,
    siEmail, setSiEmail, siPass, setSiPass, siLoading, siRemember, setSiRemember,
    suName, setSuName, suEmail, setSuEmail, suPass, setSuPass, suPass2, setSuPass2, suLoading,
    resetEmail, setResetEmail, resetLoading,
    handleQuickSignIn, forgetMe, handleSignIn, handleSignUp, handleReset, handleGoogleSignIn,
  };
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { BrandLogo } from '../../../components/BrandLogo';
import { useAuth } from '../../../context/AuthContext';
import { MIN_PASSWORD_LENGTH, validateNewPassword } from '../../../lib/authView';
import { V2_BASE, joinBase } from '../../../lib/basePath';
import V2ErrorBoundary from '../../ErrorBoundary';
import useDocumentScroll from '../../lib/useDocumentScroll';
import { Button } from '../../ui/Button';
import PasswordField from '../../ui/PasswordField';
import ThemeToggle from '../../ui/ThemeToggle';
import V2Root from '../../V2Root';
import './auth.css';

function SetPasswordForm() {
  const { user, passwordSetup, updatePassword, signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useDocumentScroll();

  // The login route sends a signed-in user on to the right place for this host.
  const goToLogin = () => navigate(joinBase(V2_BASE, '/login'), { replace: true });

  async function handleSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const problem = validateNewPassword({ password, confirm });
    setError(problem || '');
    if (problem) return;
    setBusy(true);
    try {
      await updatePassword(password);
      goToLogin();
      toast.success('Password updated.');
    } catch (err) {
      setError(err?.message || 'Could not update your password. Please try again.');
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    goToLogin();
    await signOut();
  }

  const who = user?.email ? ` for ${user.email}` : '';
  const intro = passwordSetup === 'invite' ? 'Choose a password' : 'Choose a new password';

  return (
    <div className="au">
      <header className="au-top">
        <span />
        <div className="au-top__actions">
          <ThemeToggle />
        </div>
      </header>
      <main className="au-main">
        <div className="v2-glass au-card au-card--single">
          <section className="au-form-wrap" aria-labelledby="au-title">
            <div className="au-brand-sm"><BrandLogo size="md" as="div" /></div>
            <div>
              <h1 id="au-title" className="au-title">Set new password</h1>
              <p className="au-sub">{intro}{who}. Use at least {MIN_PASSWORD_LENGTH} characters.</p>
            </div>
            <form className="au-form" onSubmit={handleSubmit}>
              <PasswordField label="New password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
              <PasswordField label="Confirm password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              {error ? <p className="au-notice au-notice--error" role="alert">{error}</p> : null}
              <Button variant="primary" size="lg" type="submit" className="au-submit" disabled={busy}>
                {busy ? 'Saving…' : 'Save password'}
              </Button>
            </form>
            <p className="au-foot">
              <button type="button" className="au-text-btn" disabled={busy} onClick={handleCancel}>Cancel and sign out</button>
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

/** Shown by App in place of every route while a recovery or invite session needs a password. */
export default function SetPasswordPage() {
  return (
    <V2Root>
      <V2ErrorBoundary>
        <SetPasswordForm />
      </V2ErrorBoundary>
    </V2Root>
  );
}

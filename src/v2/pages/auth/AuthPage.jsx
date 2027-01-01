import { useId } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LuCircleCheck, LuShieldCheck } from 'react-icons/lu';
import { BrandLogo } from '../../../components/BrandLogo';
import TurnstileWidget from '../../../components/TurnstileWidget';
import { useAuthForms } from '../../../hooks/useAuthForms';
import { AUTH_PERKS } from '../../../lib/authView';
import { V2_BASE } from '../../../lib/basePath';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import Input from '../../ui/Input';
import PasswordField from '../../ui/PasswordField';
import Seg from '../../ui/Seg';
import ThemeToggle from '../../ui/ThemeToggle';
import './auth.css';

/** Google sign-in is not live yet: hidden rather than shown disabled. Flip when it is. */
const GOOGLE_SIGN_IN_ENABLED = false;

const MODES = [
  { id: 'signin', label: 'Sign in' },
  { id: 'signup', label: 'Sign up' },
];

const GOOGLE = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

function GoogleButton({ onClick }) {
  if (!GOOGLE_SIGN_IN_ENABLED) return null;
  return (
    <>
      <Button className="au-google" onClick={onClick}>
        {GOOGLE}
        Continue with Google
      </Button>
      <div className="au-divider">or</div>
    </>
  );
}

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const f = useAuthForms({ initialMode: searchParams.get('mode') === 'signup' ? 'signup' : 'signin' });
  const rememberId = useId();
  const signingUp = f.mode === 'signup' && !f.showReset;

  let title = f.mode === 'signup' ? 'Create your account' : 'Sign in';
  let sub = f.mode === 'signup' ? 'Start journaling in a minute.' : 'Sign in to your trading journal.';
  if (f.showReset) {
    title = 'Reset password';
    sub = 'Enter your email and we will send a reset link.';
  }

  return (
    <div className="au">
      <header className="au-top">
        <Link className="au-back" to={V2_BASE}>Back to home</Link>
        <div className="au-top__actions">
          <ThemeToggle />
        </div>
      </header>

      <main className="au-main">
        <div className="v2-glass au-card">
          <aside className="au-welcome">
            <div>
              <BrandLogo size="lg" as="div" tone="onDark" />
              <p className="au-welcome__title">{signingUp ? 'Start your journal' : 'Welcome back'}</p>
              <p className="au-welcome__text">
                {signingUp
                  ? 'Free, private by default, and ready in a minute.'
                  : 'Your trading journal is ready. Pick up where you left off.'}
              </p>
            </div>
            <div className="au-safe">
              <LuShieldCheck aria-hidden="true" />
              <div>
                <p className="au-safe__title">Read-only MetaTrader sync</p>
                <p className="au-safe__text">
                  We only ask for your investor password. It can view history but can never place, modify or close trades.
                </p>
              </div>
            </div>
            <ul className="au-perks">
              {AUTH_PERKS.map((perk) => (
                <li key={perk}><LuCircleCheck aria-hidden="true" />{perk}</li>
              ))}
            </ul>
          </aside>

          <section className="au-form-wrap" aria-labelledby="au-title">
            <div className="au-brand-sm"><BrandLogo size="md" as="div" /></div>

            {!f.showReset && f.remembered ? (
              <div className="au-welcome-back">
                <span>Welcome back, <strong>{f.remembered.email}</strong></span>
                <Button variant="primary" disabled={f.quickLoading} onClick={f.handleQuickSignIn}>
                  {f.quickLoading ? 'Signing in…' : 'Sign in instantly'}
                </Button>
                <button type="button" className="au-text-btn" onClick={f.forgetMe}>Not you? Forget me</button>
              </div>
            ) : null}

            <div>
              <h1 id="au-title" className="au-title">{title}</h1>
              <p className="au-sub">{sub}</p>
            </div>

            {!f.showReset ? <Seg label="Account" options={MODES} value={f.mode} onChange={f.setMode} /> : null}

            {!f.showReset && f.mode === 'signin' ? (
              <form className="au-form" onSubmit={(e) => { e.preventDefault(); void f.handleSignIn(); }}>
                <GoogleButton onClick={f.handleGoogleSignIn} />
                <Field label="Email">
                  <Input type="email" autoComplete="email" value={f.siEmail} onChange={(e) => f.setSiEmail(e.target.value)} />
                </Field>
                <PasswordField label="Password" autoComplete="current-password" value={f.siPass} onChange={(e) => f.setSiPass(e.target.value)} />
                <label className="au-check" htmlFor={rememberId}>
                  <input id={rememberId} type="checkbox" checked={f.siRemember} onChange={(e) => f.setSiRemember(e.target.checked)} />
                  Remember me
                </label>
                <TurnstileWidget
                  key={f.siTurnstileKey}
                  action="signin"
                  className="au-turnstile"
                  onToken={f.setSiTurnstile}
                />
                <Button variant="primary" size="lg" type="submit" className="au-submit" disabled={f.siLoading}>
                  {f.siLoading ? 'Signing in…' : 'Sign in'}
                </Button>
              </form>
            ) : null}

            {!f.showReset && f.mode === 'signup' ? (
              <form className="au-form" onSubmit={(e) => { e.preventDefault(); void f.handleSignUp(); }}>
                <GoogleButton onClick={f.handleGoogleSignIn} />
                <Field label="Display name">
                  <Input autoComplete="name" maxLength={40} value={f.suName} onChange={(e) => f.setSuName(e.target.value)} />
                </Field>
                <Field label="Email">
                  <Input type="email" autoComplete="email" value={f.suEmail} onChange={(e) => f.setSuEmail(e.target.value)} />
                </Field>
                <PasswordField label="Password" autoComplete="new-password" value={f.suPass} onChange={(e) => f.setSuPass(e.target.value)} />
                <PasswordField label="Confirm password" autoComplete="new-password" value={f.suPass2} onChange={(e) => f.setSuPass2(e.target.value)} />
                <TurnstileWidget
                  key={f.suTurnstileKey}
                  action="signup"
                  className="au-turnstile"
                  onToken={f.setSuTurnstile}
                />
                <Button variant="primary" size="lg" type="submit" className="au-submit" disabled={f.suLoading}>
                  {f.suLoading ? 'Creating…' : 'Sign up'}
                </Button>
              </form>
            ) : null}

            {f.showReset ? (
              <form className="au-form" onSubmit={(e) => { e.preventDefault(); void f.handleReset(); }}>
                <Field label="Email">
                  <Input type="email" autoComplete="email" value={f.resetEmail} onChange={(e) => f.setResetEmail(e.target.value)} />
                </Field>
                <TurnstileWidget
                  key={f.resetTurnstileKey}
                  action="password_reset"
                  className="au-turnstile"
                  onToken={f.setResetTurnstile}
                />
                <Button variant="primary" size="lg" type="submit" className="au-submit" disabled={f.resetLoading}>
                  {f.resetLoading ? 'Sending…' : 'Send link'}
                </Button>
              </form>
            ) : null}

            <p className="au-foot">
              {f.showReset ? (
                <button type="button" className="au-text-btn" onClick={() => f.setShowReset(false)}>Back to sign in</button>
              ) : f.mode === 'signin' ? (
                <button type="button" className="au-text-btn" onClick={() => f.setShowReset(true)}>Forgot password?</button>
              ) : (
                <>
                  Your trades stay private unless you publish an account.{' '}
                  {/* /privacy is outside the v2 router: a plain link, full page load. */}
                  <a className="au-text-btn" href="/privacy">Privacy policy</a>
                </>
              )}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

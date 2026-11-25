import { useId, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LuCircleCheck, LuEye, LuEyeOff, LuMoon, LuSun } from 'react-icons/lu';
import { BrandLogo } from '../../../components/BrandLogo';
import { useTheme } from '../../../context/ThemeContext';
import { useAuthForms } from '../../../hooks/useAuthForms';
import { AUTH_PERKS } from '../../../lib/authView';
import { V2_BASE } from '../../../lib/basePath';
import { Button } from '../../ui/Button';
import Field from '../../ui/Field';
import { IconButton } from '../../ui/IconButton';
import Input from '../../ui/Input';
import Seg from '../../ui/Seg';
import './auth.css';

const MODES = [
  { id: 'signin', label: 'Login' },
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

/** Field can't be used here: it labels a single child, and this one has the input plus a toggle. */
function PasswordField({ label, value, onChange, autoComplete }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className="v2-field au-pass">
      <label className="v2-field__label" htmlFor={id}>{label}</label>
      <Input id={id} type={visible ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} />
      <IconButton
        // Fixed name; aria-pressed carries the state (a changing name + pressed reads as a double toggle).
        label="Show password"
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
      >
        {visible ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
      </IconButton>
    </div>
  );
}

function GoogleButton({ onClick }) {
  return (
    <>
      <Button className="au-google" disabled onClick={onClick} aria-label="Continue with Google (coming soon)">
        {GOOGLE}
        Coming soon
      </Button>
      <div className="au-divider">or</div>
    </>
  );
}

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const { isDark, toggleTheme } = useTheme();
  const f = useAuthForms({ initialMode: searchParams.get('mode') === 'signup' ? 'signup' : 'signin' });
  const rememberId = useId();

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
          <IconButton label={isDark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={toggleTheme}>
            {isDark ? <LuSun aria-hidden="true" /> : <LuMoon aria-hidden="true" />}
          </IconButton>
        </div>
      </header>

      <main className="au-main">
        <div className="v2-glass au-card">
          <aside className="au-welcome" aria-hidden="true">
            <div>
              <BrandLogo size="lg" as="div" tone="onDark" />
              <p className="au-welcome__title">Welcome</p>
              <p className="au-welcome__text">Your trading journal is ready. Sign in and pick up where you left off.</p>
            </div>
            <ul className="au-perks">
              {AUTH_PERKS.map((perk) => (
                <li key={perk}><LuCircleCheck />{perk}</li>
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
                <Button variant="primary" size="lg" type="submit" className="au-submit" disabled={f.siLoading}>
                  {f.siLoading ? 'Signing in…' : 'Login'}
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
                <Button variant="primary" size="lg" type="submit" className="au-submit" disabled={f.resetLoading}>
                  {f.resetLoading ? 'Sending…' : 'Send link'}
                </Button>
              </form>
            ) : null}

            <p className="au-foot">
              {f.showReset ? (
                <button type="button" className="au-text-btn" onClick={() => f.setShowReset(false)}>Back to login</button>
              ) : f.mode === 'signin' ? (
                <>
                  No account?{' '}
                  <button type="button" className="au-text-btn" onClick={() => f.setMode('signup')}>Sign up</button>
                  {' · '}
                  <button type="button" className="au-text-btn" onClick={() => f.setShowReset(true)}>Forgot password?</button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button type="button" className="au-text-btn" onClick={() => f.setMode('signin')}>Sign in</button>
                </>
              )}
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}

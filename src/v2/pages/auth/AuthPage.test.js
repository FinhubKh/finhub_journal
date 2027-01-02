import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: { email: 'a@b.c' }, passwordSetup: 'recovery' }) }));

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, '..', '..', '..');

function read(rel) {
  return readFileSync(join(SRC, rel), 'utf8');
}

describe('login page remembered-account prompt', () => {
  it('does not offer instant sign-in or forget-me on the live login page', () => {
    const page = read('v2/pages/auth/AuthPage.jsx');
    const css = read('v2/pages/auth/auth.css');
    expect(page).not.toContain('Sign in instantly');
    expect(page).not.toContain('Forget me');
    expect(page).not.toContain('au-welcome-back');
    expect(css).not.toContain('au-welcome-back');
  });

  it('does not offer instant sign-in or forget-me on the classic login page', () => {
    const page = read('pages/AuthPage.jsx');
    expect(page).not.toContain('Sign in instantly');
    expect(page).not.toContain('Forget me');
  });
});

describe('SetPasswordPage', () => {
  it('renders both password fields and a way out', async () => {
    const React = await import('react');
    const { createElement } = React;
    vi.stubGlobal('React', React.default);
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { MemoryRouter } = await import('react-router-dom');
    const { ThemeProvider } = await import('../../../context/ThemeContext');
    const { DialogProvider } = await import('../../../context/DialogContext');
    const { default: Page } = await import('./SetPasswordPage.jsx');
    const html = renderToStaticMarkup(createElement(ThemeProvider, null,
      createElement(DialogProvider, null, createElement(MemoryRouter, null, createElement(Page)))));
    expect(html).toContain('Set new password');
    expect(html.match(/type="password"/g)).toHaveLength(2);
    expect(html).toContain('a@b.c');
    expect(html).toContain('Cancel and sign out');
  });

  it('is mounted by App ahead of the routes', () => {
    expect(read('App.jsx')).toMatch(/passwordSetup \? <SetPasswordPage \/> : \(\s*<Routes>/);
  });
});

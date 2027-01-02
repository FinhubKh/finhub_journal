import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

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

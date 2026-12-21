import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pickTurnstileSize } from './TurnstileWidget.jsx';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('pickTurnstileSize', () => {
  it('uses compact when the container is narrower than Turnstile flexible minimum (300px)', () => {
    expect(pickTurnstileSize(299)).toBe('compact');
    expect(pickTurnstileSize(284)).toBe('compact');
    expect(pickTurnstileSize(240)).toBe('compact');
  });

  it('uses flexible when the container is at least 300px or width is unavailable', () => {
    expect(pickTurnstileSize(300)).toBe('flexible');
    expect(pickTurnstileSize(340)).toBe('flexible');
    expect(pickTurnstileSize(0)).toBe('flexible');
    expect(pickTurnstileSize(Number.NaN)).toBe('flexible');
  });
});

describe('vercel.json Cloudflare CSP', () => {
  it('allows Turnstile and Cloudflare Web Analytics beacon in CSP', () => {
    const cfg = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
    const headers = cfg.headers.flatMap((h) => h.headers || []);
    const csp = headers.find((h) => h.key === 'Content-Security-Policy')?.value || '';
    const scriptSrc = csp.match(/script-src\s+([^;]+)/)?.[1] || '';
    const frameSrc = csp.match(/frame-src\s+([^;]+)/)?.[1] || '';

    expect(scriptSrc).toContain('https://challenges.cloudflare.com');
    expect(scriptSrc).toContain('https://static.cloudflareinsights.com');
    expect(frameSrc).toContain('https://challenges.cloudflare.com');
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('seed-admin', () => {
  it('does not hardcode an admin password', () => {
    const src = readFileSync(new URL('./seed-admin.mjs', import.meta.url), 'utf8');
    expect(src).not.toMatch(/ADMIN_PASSWORD\s*=\s*['"][^'"]+['"]/);
    expect(src).toMatch(/ADMIN_PASSWORD/);
    expect(src).not.toMatch(/Password:\s*\$\{ADMIN_PASSWORD\}/);
  });
});

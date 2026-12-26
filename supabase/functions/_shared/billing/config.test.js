import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('supabase/config.toml', () => {
  // CutLuy's webhook and pg_cron carry no Supabase JWT, so the gateway must let them through.
  it('turns the JWT gate off for the billing function', () => {
    const config = readFileSync(new URL('../../../config.toml', import.meta.url), 'utf8');
    expect(config).toMatch(/^\[functions\.billing\]\nverify_jwt = false$/m);
  });
});

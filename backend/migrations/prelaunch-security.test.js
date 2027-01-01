import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function sql(name) {
  return readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
}

describe('prelaunch security migrations', () => {
  it('requires copy routes to reference the caller\'s own terminal accounts', () => {
    const src = sql('2027-01-01_copy_routes_account_owner.sql');
    expect(src).toMatch(/terminal_accounts/);
    expect(src).toMatch(/master_account_id/);
    expect(src).toMatch(/copier_account_id/);
    expect(src).toMatch(/auth\.uid\(\)/);
  });

  it('revokes anon execute on owner backtest RPCs and keeps shared fetch', () => {
    const src = sql('2027-01-01_backtest_rpc_grants.sql');
    expect(src).toMatch(/revoke all on function public\.set_backtest_public/i);
    expect(src).toMatch(/revoke all on function public\.regenerate_backtest_share_token/i);
    expect(src).toMatch(/grant execute on function public\.get_shared_backtest/i);
  });
});

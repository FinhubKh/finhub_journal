import { describe, expect, it } from 'vitest';
import { buildPlaybookAudit, buildPreSessionBrief, resolveAuditRange } from './playbook.js';

function t(i, over = {}) {
  return {
    id: `t-${i}`,
    date: '2026-12-10',
    symbol: 'XAUUSD',
    session: 'London',
    direction: 'sell',
    result: 'win',
    pnl_usd: 100,
    r_value: 1.5,
    lot_size: 0.1,
    open_time: `2026-12-10T${String(8 + (i % 10)).padStart(2, '0')}:00:00Z`,
    close_time: `2026-12-10T${String(8 + (i % 10)).padStart(2, '0')}:20:00Z`,
    ...over,
  };
}

describe('resolveAuditRange', () => {
  it('resolves 30d, 90d, month, and all ranges', () => {
    expect(resolveAuditRange('30d', '2026-12-15')).toEqual({ key: '30d', label: 'Last 30 days', from: '2026-11-16', to: '2026-12-15' });
    expect(resolveAuditRange('month', '2026-12-15')).toEqual({ key: 'month', label: 'This month', from: '2026-12-01', to: '2026-12-15' });
    expect(resolveAuditRange('all', '2026-12-15')).toEqual({ key: 'all', label: 'All time', from: '2000-01-01', to: '2026-12-15' });
    expect(resolveAuditRange('90d', '2026-12-15').from).toBe('2026-09-17');
  });
});

describe('buildPlaybookAudit', () => {
  it('ranks winning vs losing edge buckets and computes real What-If deltas', () => {
    const trades = [
      // 3 winning London XAUUSD sells
      t(1, { date: '2026-12-08', open_time: '2026-12-08T08:00:00Z', close_time: '2026-12-08T08:20:00Z', pnl_usd: 150 }),
      t(2, { date: '2026-12-08', open_time: '2026-12-08T09:00:00Z', close_time: '2026-12-08T09:20:00Z', pnl_usd: 140 }),
      t(3, { date: '2026-12-08', open_time: '2026-12-08T10:00:00Z', close_time: '2026-12-08T10:20:00Z', pnl_usd: 110 }),
      // 3 losing NY XAUUSD buys on the same day (#4, #5, #6 -> triggers cap_3_per_day + drop_worst_edge + revenge + news!)
      t(4, { date: '2026-12-08', session: 'NY', direction: 'buy', result: 'loss', pnl_usd: -180, r_value: -1.5, open_time: '2026-12-08T13:32:00Z', close_time: '2026-12-08T13:45:00Z' }),
      t(5, { date: '2026-12-08', session: 'NY', direction: 'buy', result: 'loss', pnl_usd: -220, r_value: -2.0, lot_size: 0.2, open_time: '2026-12-08T13:50:00Z', close_time: '2026-12-08T14:15:00Z' }),
      t(6, { date: '2026-12-09', session: 'NY', direction: 'buy', result: 'loss', pnl_usd: -100, r_value: -1.0, open_time: '2026-12-09T14:00:00Z', close_time: '2026-12-09T14:30:00Z' }),
    ];
    const events = [
      { currency: 'USD', title: 'Core CPI m/m', impact: 'high', all_day: false, starts_at: '2026-12-08T13:30:00Z' },
    ];

    const audit = buildPlaybookAudit(trades, events, { key: '30d', label: 'Last 30 days', from: '2026-11-10', to: '2026-12-10' });
    expect(audit.overview.net_pnl).toBe(-100);
    expect(audit.edge_matrix.trade_more[0]).toMatchObject({ symbol: 'XAUUSD', session: 'London', direction: 'sell', pnl: 400 });
    expect(audit.edge_matrix.stop_trading[0]).toMatchObject({ symbol: 'XAUUSD', session: 'NY', direction: 'buy', pnl: -500 });

    const byId = Object.fromEntries(audit.what_if.map((s) => [s.id, s]));
    expect(byId.drop_worst_edge).toMatchObject({ actual_pnl: -100, simulated_pnl: 400, delta_pnl: 500, removed_trades: 3 });
    expect(byId.cap_3_per_day).toMatchObject({ actual_pnl: -100, simulated_pnl: 300, delta_pnl: 400, removed_trades: 2 });
    expect(byId.skip_revenge).toMatchObject({ delta_pnl: 220, removed_trades: 1 });
    expect(byId.skip_news).toMatchObject({ delta_pnl: 180, removed_trades: 1 });

    expect(audit.monthly).toEqual([{ month: '2026-12', trades: 6, wins: 3, losses: 3, pnl: -100, win_rate: 50 }]);
    expect(audit.prop_readiness.checks).toHaveLength(4);
    expect(audit.prop_readiness.status).toBe('high_risk');
  });
});

describe('buildPreSessionBrief', () => {
  it('computes today weekday edge, local blackout windows, focus rule, and tilt caution', () => {
    // 2026-12-15 is a Tuesday
    const trades = [
      t(1, { date: '2026-12-08', result: 'loss', pnl_usd: -80, open_time: '2026-12-08T10:00:00Z', close_time: '2026-12-08T10:20:00Z' }),
      t(2, { date: '2026-12-08', result: 'loss', pnl_usd: -90, open_time: '2026-12-08T11:00:00Z', close_time: '2026-12-08T11:20:00Z' }),
      t(3, { date: '2026-12-01', result: 'loss', pnl_usd: -60, open_time: '2026-12-01T10:00:00Z', close_time: '2026-12-01T10:20:00Z' }),
    ];
    const events = [
      { currency: 'USD', title: 'Retail Sales m/m', impact: 'high', all_day: false, starts_at: '2026-12-15T13:30:00Z' },
      { currency: 'JPY', title: 'BOJ Rate', impact: 'high', all_day: false, starts_at: '2026-12-15T03:00:00Z' },
    ];
    const latestDebrief = { period_start: '2026-12-14', content: { focus_next: 'Max 3 trades in NY session.' } };

    const brief = buildPreSessionBrief({
      trades,
      economicEvents: events,
      latestDebrief,
      todayIso: '2026-12-15',
      timeZone: 'Asia/Phnom_Penh',
    });

    expect(brief.weekday).toBe('Tue');
    expect(brief.weekday_edge).toMatchObject({ weekday: 'Tue', trades: 3, pnl: -230, verdict: 'weak' });
    expect(brief.tilt_caution).toBe(true);
    expect(brief.active_focus).toBe('Max 3 trades in NY session.');
    // Only USD matches XAUUSD (JPY filtered out); 13:30 UTC = 20:30 Phnom Penh -> blackout 20:15–20:45
    expect(brief.news_blackouts).toHaveLength(1);
    expect(brief.news_blackouts[0]).toMatchObject({
      currency: 'USD',
      title: 'Retail Sales m/m',
      local_time: '20:30',
      blackout_window: '20:15–20:45',
    });
  });

  it('excludes today trades from historical weekday edge and clusters layered split tickets for tilt caution', () => {
    // 2026-12-15 is Tuesday. Prior Tuesday (Dec 8) was +$200. Today (Dec 15) has 3 layered split tickets of ONE stopped-out idea.
    const trades = [
      t(1, { date: '2026-12-08', result: 'win', pnl_usd: 200, open_time: '2026-12-08T10:00:00Z', close_time: '2026-12-08T10:20:00Z' }),
      t(2, { date: '2026-12-15', symbol: 'XAUUSD', direction: 'sell', result: 'loss', pnl_usd: -5, open_time: '2026-12-15T14:50:59Z', close_time: '2026-12-15T15:50:42Z' }),
      t(3, { date: '2026-12-15', symbol: 'XAUUSD', direction: 'sell', result: 'loss', pnl_usd: -5, open_time: '2026-12-15T14:50:59Z', close_time: '2026-12-15T15:50:42Z' }),
      t(4, { date: '2026-12-15', symbol: 'XAUUSD', direction: 'sell', result: 'loss', pnl_usd: -5, open_time: '2026-12-15T14:51:00Z', close_time: '2026-12-15T15:50:42Z' }),
    ];
    const brief = buildPreSessionBrief({ trades, todayIso: '2026-12-15', timeZone: 'Asia/Phnom_Penh' });
    // Historical Tue edge only counts Dec 8 (+$200), not today's live -$15
    expect(brief.weekday_edge).toMatchObject({ weekday: 'Tue', trades: 1, pnl: 200 });
    // 3 split tickets opened within 1s and closed together = 1 losing position (NOT a 3L tilt streak!)
    expect(brief.current_streak).toEqual({ type: 'loss', count: 1 });
    expect(brief.tilt_caution).toBe(false);
  });
});

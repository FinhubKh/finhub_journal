import { describe, expect, it } from 'vitest';
import { PAYMENT_COLUMNS, createBillingDb } from './db.js';

const NOW = new Date('2026-12-26T10:00:00Z');

/** A stand-in for supabase-js: records each query's calls and resolves to `reply`. */
function fakeClient(reply = { data: null, error: null }) {
  const queries = [];
  const builder = (calls) => {
    const proxy = new Proxy({}, {
      get(_target, name) {
        if (name === 'then') return (resolve) => resolve(reply);
        return (...args) => {
          calls.push([name, ...args]);
          return proxy;
        };
      },
    });
    return proxy;
  };
  const start = (first) => {
    const calls = [first];
    queries.push(calls);
    return builder(calls);
  };
  return { queries, from: (table) => start(['from', table]), rpc: (fn, args) => start(['rpc', fn, args]) };
}

const make = (reply) => {
  const client = fakeClient(reply);
  return { client, db: createBillingDb(client, () => NOW) };
};

describe('createBillingDb', () => {
  it('never reuses a QR that is under review, and reads the reason', async () => {
    const { client, db } = make();
    await db.findReusable('user-1', 'pro', 'month', 1499, NOW.toISOString());
    expect(client.queries[0]).toContainEqual(['is', 'review_reason', null]);
    expect(PAYMENT_COLUMNS.split(',')).toContain('review_reason');
  });

  it('claims due events through the database function', async () => {
    const { client, db } = make({ data: [{ id: 1 }], error: null });
    expect(await db.claimDueEvents(20, 120)).toEqual([{ id: 1 }]);
    expect(client.queries).toEqual([[['rpc', 'claim_payment_events', { p_limit: 20, p_lease_seconds: 120 }]]]);
  });

  it('claims open payments through the database function', async () => {
    const { client, db } = make();
    expect(await db.claimOpenPayments(10, 60)).toEqual([]);
    expect(client.queries).toEqual([[['rpc', 'claim_open_payments', { p_limit: 10, p_min_gap_seconds: 60 }]]]);
  });

  it('never rewrites a processed event', async () => {
    const { client, db } = make();
    await db.finishEvent(7, { attempts: 1 });
    expect(client.queries[0]).toEqual([['from', 'payment_events'], ['update', { attempts: 1 }], ['eq', 'id', 7], ['is', 'processed_at', null]]);
  });

  it('marks for review only an order neither applied nor already marked', async () => {
    const { client, db } = make();
    await db.markForReview('order-1', 'mismatch');
    expect(client.queries[0]).toEqual([
      ['from', 'payments'],
      ['update', { review_reason: 'mismatch', updated_at: NOW.toISOString() }],
      ['eq', 'id', 'order-1'],
      ['is', 'applied_at', null],
      ['is', 'review_reason', null],
    ]);
  });

  it('moves a status only from the ones allowed', async () => {
    const { client, db } = make();
    await db.setStatus('PU1', 'expired', ['pending']);
    expect(client.queries[0].slice(2)).toEqual([['eq', 'cutluy_id', 'PU1'], ['in', 'status', ['pending']]]);
  });

  it('reopens only a completed event closed as expired or failed', async () => {
    const { client, db } = make({ data: [{ id: 7 }], error: null });
    expect(await db.reopenEvent('PU1')).toEqual({ id: 7 });
    expect(client.queries[0]).toEqual([
      ['from', 'payment_events'],
      ['update', { processed_at: null, next_attempt_at: NOW.toISOString(), attempts: 0, last_error: 'reopened' }],
      ['eq', 'cutluy_id', 'PU1'],
      ['eq', 'event', 'payment.completed'],
      ['not', 'processed_at', 'is', null],
      ['in', 'last_error', ['remote_expired', 'remote_failed']],
      ['select', 'id,cutluy_id,event,attempts'],
    ]);
  });

  it('answers null when there is nothing to reopen', async () => {
    const { db } = make({ data: [], error: null });
    expect(await db.reopenEvent('PU1')).toBeNull();
  });

  it('stores a delivery with a lease and a queued event due at once', async () => {
    const { client, db } = make({ data: [], error: null });
    const evt = { cutluy_id: 'PU1', event: 'payment.completed', body: {} };
    expect(await db.saveEvent(evt)).toBeNull();
    expect(await db.queueEvent(evt)).toBeNull();
    const [saved, queued] = client.queries.map((calls) => calls[1]);
    expect(saved).toEqual(['upsert', { ...evt, next_attempt_at: '2026-12-26T10:02:00.000Z' }, { onConflict: 'cutluy_id,event', ignoreDuplicates: true }]);
    expect(queued[1].next_attempt_at).toBe(NOW.toISOString());
  });

  it('throws on a database error', async () => {
    const { db } = make({ data: null, error: { message: 'db down' } });
    await expect(db.claimDueEvents(1, 1)).rejects.toThrow('db down');
    await expect(db.countRecent('user-1', NOW.toISOString())).rejects.toThrow('db down');
  });
});

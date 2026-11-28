import { describe, expect, it, vi } from 'vitest';
import {
  NO_GEMINI_KEY,
  indexHistoryByEventKey,
  indexLatestMacro,
  runCalendarPredict,
  sanitizePrediction,
} from './calendarPredict.js';
import { buildPredictionPrompt, parseGeminiResponse, requestGeminiPredictions } from './gemini.js';
import { redactSecrets } from './status.js';

const NOW = new Date('2026-11-28T00:15:00.000Z');

const SAMPLE_EVENTS = [
  {
    id: 'USD|Core PCE Price Index m/m|2026-11-30T13:30:00.000Z|0',
    currency: 'USD',
    title: 'Core PCE Price Index m/m',
    starts_at: '2026-11-30T13:30:00.000Z',
    impact: 'high',
    forecast: '0.3%',
    previous: '0.2%',
  },
  {
    id: 'EUR|ECB President Lagarde Speaks|2026-12-01T14:00:00.000Z|0',
    currency: 'EUR',
    title: 'ECB President Lagarde Speaks',
    starts_at: '2026-12-01T14:00:00.000Z',
    impact: 'medium',
    forecast: null,
    previous: null,
  },
];

function deps(overrides = {}) {
  return {
    apiKey: 'AIzaTestFakeKey123456',
    model: 'gemini-3-flash-preview',
    loadPendingEvents: vi.fn(async () => SAMPLE_EVENTS),
    loadHistory: vi.fn(async () => [
      { currency: 'USD', title: 'Core PCE Price Index m/m', starts_at: '2026-10-30T12:30:00.000Z', actual: '0.2%' },
    ]),
    loadMacro: vi.fn(async () => [
      { currency: 'USD', indicator: 'cpi_yoy', period: '2026-10-01', value: 2.6 },
      { currency: 'USD', indicator: 'cpi_yoy', period: '2026-09-01', value: 2.4 },
    ]),
    generateBatch: vi.fn(async () => [
      {
        id: SAMPLE_EVENTS[0].id,
        prediction: '0.3%',
        bias: 'bullish',
        confidence: 'medium',
        rationale: 'Sticky services inflation keeps Core PCE in line with consensus.',
      },
      {
        id: SAMPLE_EVENTS[1].id,
        prediction: 'Cautious hold',
        bias: 'neutral',
        confidence: 'low',
        rationale: 'Balanced remarks expected ahead of December inflation data.',
      },
    ]),
    savePredictions: vi.fn(async (rows) => ({ saved: rows.length })),
    recordStatus: vi.fn(async () => {}),
    now: () => NOW,
    ...overrides,
  };
}

describe('runCalendarPredict', () => {
  it('refuses cleanly without calling Gemini when GEMINI_API_KEY is missing', async () => {
    const d = deps({ apiKey: '' });
    const res = await runCalendarPredict(d);
    expect(res).toEqual({ ok: false, error: NO_GEMINI_KEY });
    expect(d.loadPendingEvents).not.toHaveBeenCalled();
    expect(d.generateBatch).not.toHaveBeenCalled();
    expect(d.recordStatus).toHaveBeenCalledWith({
      last_error: NO_GEMINI_KEY,
      last_error_at: NOW.toISOString(),
    });
  });

  it('skips Gemini completely when all upcoming events are already predicted', async () => {
    const d = deps({ loadPendingEvents: vi.fn(async () => []) });
    const res = await runCalendarPredict(d);
    expect(res).toEqual({
      ok: true,
      pending: 0,
      predicted: 0,
      saved: 0,
      model: 'gemini-3-flash-preview',
      failures: [],
    });
    expect(d.generateBatch).not.toHaveBeenCalled();
    expect(d.savePredictions).not.toHaveBeenCalled();
    expect(d.recordStatus).toHaveBeenCalledWith({
      last_success_at: NOW.toISOString(),
      last_error: null,
      last_error_at: null,
    });
  });

  it('predicts unpredicted events in batches, enriches with macro/history, and saves once', async () => {
    const d = deps();
    const res = await runCalendarPredict(d);
    expect(res).toEqual({
      ok: true,
      pending: 2,
      predicted: 2,
      saved: 2,
      model: 'gemini-3-flash-preview',
      failures: [],
    });
    expect(d.loadPendingEvents).toHaveBeenCalledWith({ minWeekStart: '2026-11-22', limit: 100 });
    expect(d.generateBatch).toHaveBeenCalledTimes(1);
    const call = d.generateBatch.mock.calls[0][0];
    expect(call.historyByKey['USD|Core PCE Price Index m/m']).toEqual([
      { date: '2026-10-30', actual: '0.2%' },
    ]);
    expect(call.macroByCurrency.USD).toEqual({
      cpi_yoy: { period: '2026-10-01', value: 2.6 },
    });
    expect(d.savePredictions).toHaveBeenCalledWith([
      {
        id: SAMPLE_EVENTS[0].id,
        prediction: '0.3%',
        bias: 'bullish',
        confidence: 'medium',
        rationale: 'Sticky services inflation keeps Core PCE in line with consensus.',
        model: 'gemini-3-flash-preview',
        predicted_at: NOW.toISOString(),
      },
      {
        id: SAMPLE_EVENTS[1].id,
        prediction: 'Cautious hold',
        bias: 'neutral',
        confidence: 'low',
        rationale: 'Balanced remarks expected ahead of December inflation data.',
        model: 'gemini-3-flash-preview',
        predicted_at: NOW.toISOString(),
      },
    ]);
  });

  it('keeps successful batches when another batch fails and records the warning', async () => {
    const generateBatch = vi.fn()
      .mockResolvedValueOnce([{
        id: SAMPLE_EVENTS[0].id,
        prediction: '0.3%',
        bias: 'bullish',
        confidence: 'high',
        rationale: 'In line.',
      }])
      .mockRejectedValueOnce(new Error('Gemini request failed for gemini-3-flash-preview (HTTP 429)'));
    const d = deps({ batchSize: 1, generateBatch });
    const res = await runCalendarPredict(d);
    expect(res.ok).toBe(true);
    expect(res.saved).toBe(1);
    expect(res.failures).toHaveLength(1);
    expect(d.recordStatus).toHaveBeenCalledWith(expect.objectContaining({
      last_success_at: NOW.toISOString(),
      last_error: expect.stringContaining('batch 2:'),
    }));
  });

  it('records failure when every batch fails', async () => {
    const d = deps({
      generateBatch: vi.fn(async () => { throw new Error('HTTP 503'); }),
    });
    const res = await runCalendarPredict(d);
    expect(res.ok).toBe(false);
    expect(res.saved).toBe(0);
    expect(d.savePredictions).not.toHaveBeenCalled();
  });

  it('saves each completed batch immediately under bounded concurrency', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const events = [
      ...SAMPLE_EVENTS,
      {
        id: 'GBP|CPI y/y|2026-12-02T07:00:00.000Z|0',
        currency: 'GBP',
        title: 'CPI y/y',
        starts_at: '2026-12-02T07:00:00.000Z',
        impact: 'high',
        forecast: '2.2%',
        previous: '2.1%',
      },
    ];
    const generateBatch = vi.fn(async ({ events: batch }) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight--;
      return [{ id: batch[0].id, prediction: '0.3%', bias: 'neutral', confidence: 'medium', rationale: 'OK' }];
    });
    const d = deps({
      batchSize: 1,
      concurrency: 2,
      loadPendingEvents: vi.fn(async () => events),
      generateBatch,
    });
    const res = await runCalendarPredict(d);
    expect(res.ok).toBe(true);
    expect(res.saved).toBe(3);
    expect(maxInFlight).toBe(2);
    expect(d.savePredictions).toHaveBeenCalledTimes(3);
  });
});

describe('sanitizePrediction and helpers', () => {
  it('ignores hallucinated ids and normalizes enums and lengths', () => {
    const allowed = new Set(['e1']);
    expect(sanitizePrediction({ id: 'unknown', prediction: '1%' }, allowed, 'm', 't')).toBeNull();
    expect(sanitizePrediction({ id: 'e1', prediction: '   ' }, allowed, 'm', 't')).toBeNull();
    expect(sanitizePrediction({
      id: 'e1',
      prediction: '  0.4%  ',
      bias: 'INVALID',
      confidence: 'HIGH',
      rationale: `  ${'x'.repeat(450)}  `,
    }, allowed, 'gemini-3-flash-preview', '2026-11-28T00:00:00Z')).toEqual({
      id: 'e1',
      prediction: '0.4%',
      bias: 'neutral',
      confidence: 'high',
      rationale: `${'x'.repeat(397)}...`,
      model: 'gemini-3-flash-preview',
      predicted_at: '2026-11-28T00:00:00Z',
    });
  });

  it('indexes history and latest macro cleanly', () => {
    const hist = indexHistoryByEventKey([
      { currency: 'USD', title: 'CPI', starts_at: '2026-11-01T12:00:00Z', actual: '2.6%' },
      { currency: 'USD', title: 'CPI', starts_at: '2026-10-01T12:00:00Z', actual: '2.4%' },
      { currency: 'USD', title: 'CPI', starts_at: '2026-09-01T12:00:00Z', actual: '2.5%' },
      { currency: 'USD', title: 'CPI', starts_at: '2026-08-01T12:00:00Z', actual: '2.9%' },
    ], 3);
    expect(hist['USD|CPI']).toHaveLength(3);

    const macro = indexLatestMacro([
      { currency: 'USD', indicator: 'policy_rate', period: '2026-09-01', value: 4.125 },
      { currency: 'USD', indicator: 'policy_rate', period: '2026-11-01', value: 3.875 },
    ]);
    expect(macro.USD.policy_rate).toEqual({ period: '2026-11-01', value: 3.875 });
  });
});

describe('gemini request & response parsing', () => {
  it('builds a prompt with relevant currency macro and parses structured JSON', async () => {
    const prompt = buildPredictionPrompt({
      events: [SAMPLE_EVENTS[0]],
      historyByKey: { 'USD|Core PCE Price Index m/m': [{ date: '2026-10-30', actual: '0.2%' }] },
      macroByCurrency: { USD: { cpi_yoy: { period: '2026-10-01', value: 2.6 } }, JPY: { policy_rate: { period: '2026-10-01', value: 1.25 } } },
    });
    expect(prompt).toContain('"USD"');
    expect(prompt).not.toContain('"JPY"');

    const parsed = parseGeminiResponse({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ predictions: [{ id: 'a', prediction: '0.3%', bias: 'bullish', confidence: 'high', rationale: 'Solid' }] }) }] } }],
    });
    expect(parsed).toHaveLength(1);

    const postJson = vi.fn(async () => ({
      candidates: [{ content: { parts: [{ text: '{"predictions":[]}' }] } }],
    }));
    await requestGeminiPredictions({
      apiKey: 'AIzaSecret1234567890',
      model: 'gemini-3-flash-preview',
      events: SAMPLE_EVENTS,
      postJson,
    });
    expect(postJson).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent',
      expect.objectContaining({
        generationConfig: expect.objectContaining({
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: 'low' },
        }),
      }),
      { 'x-goog-api-key': 'AIzaSecret1234567890' },
    );
  });

  it('redacts Google API keys in error strings', () => {
    expect(redactSecrets('failed key=AIzaSecretValue12345 and AIzaAnotherSecretKey999 and AQ.Ab8RN6TestSecret12345'))
      .toBe('failed key=*** and AIza*** and AQ.***');
  });

  it('falls back to secondary Flash model on 503/429', async () => {
    const postJson = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('HTTP 503'), { status: 503, detail: 'High demand' }))
      .mockResolvedValueOnce({
        candidates: [{ content: { parts: [{ text: '{"predictions":[]}' }] } }],
      });
    const res = await requestGeminiPredictions({
      apiKey: 'AQ.TestKey1234567890',
      model: 'gemini-3-flash-preview',
      fallbackModel: 'gemini-3.5-flash-lite',
      events: SAMPLE_EVENTS,
      postJson,
    });
    expect(res).toEqual({ predictions: [], model: 'gemini-3.5-flash-lite' });
    expect(postJson).toHaveBeenCalledTimes(2);
  });
});

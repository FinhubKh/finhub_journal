import { requestError } from './status.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const PREDICTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    predictions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          prediction: { type: 'STRING' },
          bias: { type: 'STRING', enum: ['bullish', 'bearish', 'neutral'] },
          confidence: { type: 'STRING', enum: ['low', 'medium', 'high'] },
          rationale: { type: 'STRING' },
        },
        required: ['id', 'prediction', 'bias', 'confidence', 'rationale'],
      },
    },
  },
  required: ['predictions'],
};

const SYSTEM_INSTRUCTION = [
  'You are a macroeconomics and FX market analyst.',
  'Predict the most likely outcome for each upcoming economic calendar event using the provided consensus forecast, previous print, recent historical actuals, and macro indicators.',
  'Rules:',
  '- Return one item per event id using the exact id string provided.',
  '- For numeric events (when forecast or previous is numeric/percent/currency/index), format `prediction` in the exact same unit and precision as forecast/previous (e.g. "0.3%", "248K", "4.25%", "-132.5B").',
  '- For speeches, rate statements, meetings, or unquantified events with no numeric forecast/previous, set `prediction` to a concise 1-3 word call (e.g. "Hawkish hold", "Dovish tilt", "Steady stance").',
  '- `bias` is the expected currency impact relative to consensus/market pricing: "bullish", "bearish", or "neutral".',
  '- `confidence` is "low", "medium", or "high".',
  '- `rationale` must be 1-2 concise, factual sentences explaining the call from the numbers and macro backdrop.',
  '- Never mention Gemini, Google, or any AI provider or model name in rationale; write strictly as third-person macro analysis.',
].join('\n');

/** Compact JSON payload sent to Gemini for one batch of unpredicted events. */
export function buildPredictionPrompt({ events, historyByKey = {}, macroByCurrency = {} }) {
  const currencies = [...new Set(events.map((e) => e.currency))];
  const macro = {};
  for (const cur of currencies) {
    if (macroByCurrency[cur]) macro[cur] = macroByCurrency[cur];
  }

  const payload = {
    macro_backdrop: macro,
    events: events.map((e) => {
      const key = `${e.currency}|${e.title}`;
      const item = {
        id: e.id,
        currency: e.currency,
        title: e.title,
        starts_at: e.starts_at,
        impact: e.impact,
        forecast: e.forecast ?? null,
        previous: e.previous ?? null,
      };
      if (historyByKey[key]?.length) item.recent_actuals = historyByKey[key];
      return item;
    }),
  };

  return `Predict each event in JSON following the response schema.\n${JSON.stringify(payload)}`;
}

/** Extract the structured predictions array from a Gemini generateContent response. */
export function parseGeminiResponse(body) {
  const parts = body?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) throw new Error('Gemini returned no candidates');
  const text = parts
    .filter((p) => !p?.thought && typeof p?.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim();
  if (!text) throw new Error('Gemini returned an empty response');
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed?.predictions)) throw new Error('Gemini response missing predictions array');
  return parsed.predictions;
}

/** Request structured predictions for one batch from Gemini REST API, with 503/429 model fallback. */
export async function requestGeminiPredictions({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  fallbackModel = FALLBACK_GEMINI_MODEL,
  events,
  historyByKey,
  macroByCurrency,
  postJson,
}) {
  const requestBody = {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    contents: [{ role: 'user', parts: [{ text: buildPredictionPrompt({ events, historyByKey, macroByCurrency }) }] }],
    generationConfig: {
      thinkingConfig: { thinkingLevel: 'low' },
      responseMimeType: 'application/json',
      responseSchema: PREDICTION_SCHEMA,
    },
  };

  async function callModel(targetModel) {
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(targetModel)}:generateContent`;
    try {
      const body = await postJson(url, requestBody, { 'x-goog-api-key': apiKey });
      return { predictions: parseGeminiResponse(body), model: targetModel };
    } catch (err) {
      throw Object.assign(requestError('Gemini', targetModel, err), { status: err?.status });
    }
  }

  try {
    return await callModel(model);
  } catch (err) {
    const transient = err?.status === 503 || err?.status === 429;
    if (transient && fallbackModel && fallbackModel !== model) {
      return await callModel(fallbackModel);
    }
    throw err;
  }
}

import { handleCorsPreflight, applyCors } from '../../_cors.js';
import {
  handleMarketCandles,
  getMarketCandlesDepsFromEnv,
} from '../../../backend/api/market-candles-handler.mjs';

export const config = {
  maxDuration: 15,
};

export default async function handler(req, res) {
  if (handleCorsPreflight(req, res)) return;
  applyCors(req, res);

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const result = await handleMarketCandles(req, getMarketCandlesDepsFromEnv(process.env));
    if (result.status === 200) {
      res.setHeader('Cache-Control', 'private, max-age=30');
    }
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Candle request failed' });
  }
}

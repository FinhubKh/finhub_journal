import { handleCorsPreflight, applyCors } from '../../_cors.js';
import { handleAuthRefresh } from '../../../backend/api/auth-turnstile-handler.mjs';

export const config = { maxDuration: 15 };

export default async function handler(req, res) {
  if (handleCorsPreflight(req, res)) return;
  applyCors(req, res);

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const result = await handleAuthRefresh(req);
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
    }
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Refresh failed' });
  }
}

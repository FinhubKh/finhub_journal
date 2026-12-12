import { handleCorsPreflight, applyCors } from '../_cors.js';
import { handlePositioning, getPositioningDepsFromEnv } from '../../backend/api/positioning-handler.mjs';

export const config = {
  maxDuration: 20,
};

export default async function handler(req, res) {
  if (handleCorsPreflight(req, res)) return;
  applyCors(req, res);

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const result = await handlePositioning(req, getPositioningDepsFromEnv(process.env));
    if (result.status === 200) res.setHeader('Cache-Control', 'private, max-age=300');
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err.message || 'Positioning request failed' });
  }
}

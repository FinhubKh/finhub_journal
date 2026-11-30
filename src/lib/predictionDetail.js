export function hasRichPrediction(event) {
  return Boolean(event?.prediction_about && String(event.prediction_about).trim());
}

export function predictionSourcesList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => s && typeof s.title === 'string' && s.title.trim()
    && typeof s.url === 'string' && /^https?:\/\//i.test(s.url.trim()));
}
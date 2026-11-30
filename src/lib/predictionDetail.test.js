import { describe, expect, it } from 'vitest';
import { hasRichPrediction, predictionSourcesList } from './predictionDetail.js';

describe('predictionDetail helpers', () => {
  it('hasRichPrediction requires about text', () => {
    expect(hasRichPrediction({ prediction: '0.3%' })).toBe(false);
    expect(hasRichPrediction({ prediction_about: '  ' })).toBe(false);
    expect(hasRichPrediction({ prediction_about: 'Core CPI…' })).toBe(true);
  });

  it('predictionSourcesList filters invalid entries', () => {
    expect(predictionSourcesList(null)).toEqual([]);
    expect(predictionSourcesList([
      { title: 'BLS', url: 'https://www.bls.gov/cpi/' },
      { title: 'x', url: 'not-a-url' },
    ])).toEqual([{ title: 'BLS', url: 'https://www.bls.gov/cpi/' }]);
  });
});
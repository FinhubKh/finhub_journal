import { describe, expect, it } from 'vitest';
import { isClearlyOffTopic, offTopicRefusal } from './scope.js';

describe('off-topic scope guardrail', () => {
  it('blocks obvious non-trading trivia, celebrity, recipe, and coding requests', () => {
    expect(isClearlyOffTopic('who is elon musk?')).toBe(true);
    expect(isClearlyOffTopic('What is the capital of France?')).toBe(true);
    expect(isClearlyOffTopic('give me a recipe for fried rice')).toBe(true);
    expect(isClearlyOffTopic('write me a python script to scrape instagram')).toBe(true);
    expect(isClearlyOffTopic('tell me a joke')).toBe(true);
    expect(isClearlyOffTopic('weather in Phnom Penh today')).toBe(true);
  });

  it('never blocks trading, macro, psychology, journal, or short follow-up prompts', () => {
    expect(isClearlyOffTopic('why?')).toBe(false);
    expect(isClearlyOffTopic('explain more')).toBe(false);
    expect(isClearlyOffTopic('hi')).toBe(false);
    expect(isClearlyOffTopic('Check my XAUUSD trades today')).toBe(false);
    expect(isClearlyOffTopic('who is Powell and how does FOMC impact USD news blackouts?')).toBe(false);
    expect(isClearlyOffTopic('How did Elon Musk news affect my TSLA trade?', ['TSLA'])).toBe(false);
    expect(isClearlyOffTopic('Rank my behavioral leaks over the last 30 days')).toBe(false);
    expect(isClearlyOffTopic('ពិនិត្យប្រតិបត្តិការមាសរបស់ខ្ញុំថ្ងៃនេះ')).toBe(false);
  });

  it('returns English or Khmer refusal without leaking off-topic facts', () => {
    const en = offTopicRefusal('who is elon musk?', 'en');
    expect(en).toContain('FinHubKH');
    expect(en.toLowerCase()).not.toContain('elon');
    expect(en.toLowerCase()).not.toContain('tesla');

    const km = offTopicRefusal('who is elon musk?', 'km');
    expect(km).toContain('FinHubKH');
    expect(/[\u1780-\u17FF]/.test(km)).toBe(true);
  });
});

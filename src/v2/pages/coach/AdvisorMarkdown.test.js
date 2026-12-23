import { describe, expect, it } from 'vitest';
import { parseMarkdownBlocks } from './AdvisorMarkdown.jsx';

describe('parseMarkdownBlocks', () => {
  it('parses headings, paragraphs, lists, blockquotes, code blocks, and tables', () => {
    const md = [
      '### Execution Summary',
      'Your **XAUUSD** edge earned +$240.00.',
      '',
      '- Cut revenge entries',
      '- Respect -1.0R daily cap',
      '',
      '> Max 3 setups per London session.',
      '',
      '| Setup | WR | Net PnL |',
      '| --- | --- | --- |',
      '| XAUUSD London | 68% | +$420.00 |',
      '',
      '```',
      'risk = 1%',
      '```',
    ].join('\n');

    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'p', 'ul', 'quote', 'table', 'code']);
    expect(blocks[0]).toEqual({ type: 'heading', level: 3, text: 'Execution Summary' });
    expect(blocks[2].items).toEqual(['Cut revenge entries', 'Respect -1.0R daily cap']);
    expect(blocks[4].headers).toEqual(['Setup', 'WR', 'Net PnL']);
    expect(blocks[4].rows).toEqual([['XAUUSD London', '68%', '+$420.00']]);
  });
});

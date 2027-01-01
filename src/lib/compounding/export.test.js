import { describe, expect, it } from 'vitest';
import { buildCompoundingPdfHtml, exportTradesToCsv } from './export.js';

describe('exportTradesToCsv', () => {
  it('writes the trade rows and a summary, quoting where needed', () => {
    const config = { startingBalance: 100, targetBalance: 200 };
    const stats = { currentBalance: 110, netProfit: 10, winRate: 100, totalTrades: 1 };
    const trades = [{
      tradeNumber: 1,
      date: '2026-11-02',
      balanceBefore: 100,
      suggestedLotSize: 0.05,
      riskAmount: 5,
      targetProfit: 10,
      result: 'win',
      actualPL: 10,
      balanceAfter: 110,
      notes: 'Gold, "A+" setup',
    }];
    expect(exportTradesToCsv(config, trades, stats).split('\n')).toEqual([
      'Trade #,Date,Balance Before,Suggested Lot,Risk Amount,Target Profit,Result,Actual P/L,Balance After,Notes',
      '1,2026-11-02,100,0.05,5,10,win,10,110,"Gold, ""A+"" setup"',
      '',
      'Summary',
      'Starting Balance,100',
      'Target Balance,200',
      'Current Balance,110',
      'Net Profit,10',
      'Win Rate,100%',
      'Total Trades,1',
    ]);
  });
});

describe('buildCompoundingPdfHtml', () => {
  it('escapes trade notes so markup cannot break out of the table cell', () => {
    const html = buildCompoundingPdfHtml(
      { targetBalance: 200 },
      [{
        tradeNumber: 1,
        date: '2026-11-02',
        balanceBefore: 100,
        suggestedLotSize: 0.05,
        riskAmount: 5,
        targetProfit: 10,
        result: 'win',
        actualPL: 10,
        balanceAfter: 110,
        notes: '<img src=x onerror=alert(1)>',
      }],
      { currentBalance: 110, winRate: 100 },
    );
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x onerror=alert(1)>');
    expect(html).toContain('<td>&lt;img src=x onerror=alert(1)&gt;</td>');
  });
});

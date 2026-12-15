import { describe, expect, it } from 'vitest';
import {
  EMPTY_ACCOUNT_FORM,
  accountFormTitle,
  accountInsertBody,
  accountLimitError,
  accountReviewRows,
  accountSaveError,
  accountSubmitError,
  accountToForm,
  accountUpdateBody,
  adjustedTradesNotice,
  createWizardSteps,
  currencyChangePrompt,
  denominationChange,
  firstInvalidStep,
  validateAccountStep,
  wizardCredentials,
  currencySaveNeeded,
  currencySavePath,
  splitAccountUpdate,
} from './accountForm.js';

const filled = {
  ...EMPTY_ACCOUNT_FORM,
  name: '  Gold Fund ',
  platform: 'mt4',
  riskTrack: 'master',
  brokerId: 'exness',
  serverChoice: 'Exness-Real7',
  brokerServer: 'Exness-Real7',
  brokerName: 'Exness',
  mt5Login: ' 1234 ',
  investorPassword: 'secret',
};

describe('accountToForm', () => {
  it('normalises the stored values', () => {
    expect(accountToForm({ name: 'A', account_type: 'prop', pnl_denomination: 'CENT', platform: 'MT4', risk_track: 'EA' })).toEqual({
      name: 'A', accountType: 'prop', pnlDenomination: 'cent', platform: 'mt4', riskTrack: 'ea',
    });
    expect(accountToForm({})).toEqual({ name: '', accountType: 'live', pnlDenomination: 'usd', platform: 'mt5', riskTrack: '' });
  });
});

describe('createWizardSteps', () => {
  it('names the server step after the platform', () => {
    const steps = createWizardSteps('mt4');
    expect(steps.map((s) => s.id)).toEqual(['basics', 'broker', 'server', 'credentials', 'review']);
    expect(steps[2].title).toBe('Select MetaTrader 4 server');
    expect(createWizardSteps()[2].title).toBe('Select MetaTrader 5 server');
  });
});

describe('validation', () => {
  it('checks each step', () => {
    expect(validateAccountStep('basics', EMPTY_ACCOUNT_FORM)).toBe('Account name is required.');
    expect(validateAccountStep('broker', EMPTY_ACCOUNT_FORM)).toBe('Choose your broker.');
    expect(validateAccountStep('server', { ...EMPTY_ACCOUNT_FORM, brokerServer: '  ' })).toBe('Pick or type the exact MetaTrader 5 server.');
    expect(validateAccountStep('credentials', { ...filled, investorPassword: '' })).toBe('MetaTrader 4 login and investor password are required.');
    expect(validateAccountStep('review', EMPTY_ACCOUNT_FORM)).toBeNull();
    expect(validateAccountStep('credentials', filled)).toBeNull();
  });

  it('finds the first failing step', () => {
    const steps = createWizardSteps('mt4');
    expect(firstInvalidStep(steps, filled)).toBeNull();
    expect(firstInvalidStep(steps, { ...filled, brokerServer: '' })).toEqual({ index: 2, error: 'Pick or type the exact MetaTrader 4 server.' });
    expect(firstInvalidStep(steps, { ...filled, name: '' })).toEqual({ index: 0, error: 'Account name is required.' });
  });

  it('checks the whole form before saving', () => {
    expect(accountSubmitError({ ...filled, name: ' ' }, true)).toBe('Account name is required.');
    expect(accountSubmitError({ ...EMPTY_ACCOUNT_FORM, name: 'A' }, true)).toBeNull();
    expect(accountSubmitError({ ...filled, brokerId: '' }, false)).toBe('Choose your broker first.');
    expect(accountSubmitError({ ...filled, mt5Login: '' }, false)).toBe('MetaTrader 4 server, login, and investor password are required.');
    expect(accountSubmitError(filled, false)).toBeNull();
  });
});

describe('request bodies', () => {
  it('builds the insert body', () => {
    expect(accountInsertBody(filled, 0)).toEqual({
      name: 'Gold Fund',
      slug: 'gold-fund',
      account_type: 'live',
      platform: 'mt4',
      pnl_denomination: 'usd',
      risk_track: 'master',
      color: '#7c3aed',
      is_default: true,
      connection_status: 'investor',
      broker: 'Exness',
    });
    const second = accountInsertBody({ ...filled, brokerName: '', riskTrack: '' }, 9);
    expect(second).toMatchObject({ color: '#2563eb', is_default: false, broker: 'Exness-Real7', risk_track: null });
    expect(accountInsertBody({ ...filled, brokerName: '', brokerServer: '  ' }, 1).broker).toBeNull();
  });

  it('builds the update body', () => {
    expect(accountUpdateBody({ ...filled, pnlDenomination: 'CENT', accountType: 'prop' })).toEqual({
      name: 'Gold Fund',
      slug: 'gold-fund',
      account_type: 'prop',
      platform: 'mt4',
      pnl_denomination: 'cent',
      risk_track: 'master',
    });
  });

  it('builds the investor credentials', () => {
    expect(wizardCredentials(filled, 'acc-1')).toEqual({
      tradingAccountId: 'acc-1', brokerServer: 'Exness-Real7', login: '1234', investorPassword: 'secret',
    });
  });
});

describe('currency change', () => {
  it('compares the stored trades with the form', () => {
    expect(denominationChange('usd', 'cent')).toEqual({ from: 'usd', to: 'cent', changed: true });
    expect(denominationChange(undefined, 'usd')).toEqual({ from: 'usd', to: 'usd', changed: false });
  });

  it('words the confirm and the notice', () => {
    expect(currencyChangePrompt('cent')).toEqual({
      title: 'Change account currency?',
      message: 'Existing trade PnL will be multiplied by 100 so amounts match MetaTrader cent accounts (¢).',
      confirmLabel: 'Update trades',
    });
    expect(currencyChangePrompt('usd').message).toBe('Existing trade PnL will be divided by 100 so amounts match USD ($).');
    expect(adjustedTradesNotice(0)).toBeNull();
    expect(adjustedTradesNotice(1)).toEqual({ title: 'Account saved', message: 'Adjusted PnL on 1 trade.' });
    expect(adjustedTradesNotice(12).message).toBe('Adjusted PnL on 12 trades.');
  });
});

describe('copy', () => {
  it('words errors and the title', () => {
    expect(accountLimitError(2)).toBe('You can create at most 2 trading accounts.');
    expect(accountSaveError(new Error('Nope'), true)).toBe('Nope');
    expect(accountSaveError({ code: '23505', message: 'duplicate key value violates unique constraint "trading_accounts_user_id_slug_key"' }, false)).toBe(
      'An account with that name already exists. Try a different name.',
    );
    expect(accountSaveError(null, true)).toBe('Could not save account.');
    expect(accountSaveError({}, false)).toBe('Could not add account.');
    expect(accountFormTitle(true, { name: 'Gold' })).toBe('Edit account — Gold');
    expect(accountFormTitle(false)).toBe('New trading account');
  });

  it('lists the review rows', () => {
    const rows = accountReviewRows(filled);
    expect(rows.map((r) => [r.label, r.value])).toEqual([
      ['Name', 'Gold Fund'],
      ['Platform', 'MetaTrader 4'],
      ['Type', 'Live'],
      ['Currency', 'Standard USD'],
      // Risk track omitted while SIAC_ENABLED is false
      ['Sync', 'Investor password'],
      ['Broker', 'Exness'],
      ['Server', 'Exness-Real7'],
      ['Login', ' 1234 '],
    ]);
    expect(rows.find((r) => r.label === 'Server')).toMatchObject({ title: 'Exness-Real7', truncate: true });
    expect(accountReviewRows(EMPTY_ACCOUNT_FORM).find((r) => r.label === 'Server')).toMatchObject({ value: '—', title: '' });
  });
});

describe('splitAccountUpdate', () => {
  it('separates the currency from the other details', () => {
    const form = { name: ' Gold ', accountType: 'live', platform: 'mt4', pnlDenomination: 'cent', riskTrack: 'master' };
    const { details, currency } = splitAccountUpdate(form);
    expect(currency).toEqual({ pnl_denomination: 'cent' });
    expect(details).not.toHaveProperty('pnl_denomination');
    expect(details).toMatchObject({ name: 'Gold', slug: 'gold', account_type: 'live', platform: 'mt4', risk_track: 'master' });
  });
});

describe('currencySaveNeeded', () => {
  it('compares the stored currency with the form, so a retry after a failed currency save still saves it', () => {
    // Attempt 1 rescaled the trades to cent, then the currency save failed: the row still says usd.
    expect(currencySaveNeeded('usd', 'cent')).toBe(true);
    expect(currencySaveNeeded('cent', 'cent')).toBe(false);
    expect(currencySaveNeeded(null, 'usd')).toBe(false);
    expect(currencySaveNeeded('USC', 'cent')).toBe(false);
  });
});

describe('currencySavePath', () => {
  it('saves nothing when the trades and the row already have the form\'s currency', () => {
    expect(currencySavePath('usd', 'usd', 'usd')).toBe('none');
    expect(currencySavePath('cent', 'cent', 'cent')).toBe('none');
    expect(currencySavePath(null, undefined, 'usd')).toBe('none');
  });

  it('changes a consistent account in one atomic call', () => {
    expect(currencySavePath('usd', 'usd', 'cent')).toBe('rpc');
    expect(currencySavePath('cent', 'cent', 'usd')).toBe('rpc');
    expect(currencySavePath(null, null, 'cent')).toBe('rpc');
  });

  it('finishes an earlier split attempt step by step, so the trades are not rescaled twice', () => {
    // Trades were rescaled to cent, then saving the row's currency failed.
    expect(currencySavePath('cent', 'usd', 'cent')).toBe('steps');
    // ...and the user then switched the form back to the row's currency.
    expect(currencySavePath('cent', 'usd', 'usd')).toBe('steps');
  });
});

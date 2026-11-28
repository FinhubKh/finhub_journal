import { describe, expect, it } from 'vitest';
import {
  acceptResult,
  alertRequest,
  confirmRequest,
  createDialogSlot,
  dialogLabels,
  dismissResult,
  isDangerDialog,
} from './dialogs.js';

describe('requests', () => {
  it('fills alert defaults', () => {
    expect(alertRequest()).toEqual({ type: 'alert', title: 'Notice', message: undefined, confirmLabel: 'OK', tone: undefined });
    expect(alertRequest({ title: 'Error', message: 'Nope', tone: 'danger' })).toEqual({
      type: 'alert', title: 'Error', message: 'Nope', confirmLabel: 'OK', tone: 'danger',
    });
  });

  it('fills confirm defaults', () => {
    expect(confirmRequest({ message: 'Sure?' })).toEqual({
      type: 'confirm',
      title: 'Are you sure?',
      message: 'Sure?',
      confirmLabel: 'Confirm',
      cancelLabel: 'Cancel',
      destructive: false,
    });
    expect(confirmRequest()).toMatchObject({ type: 'confirm', title: 'Are you sure?' });
  });
});

describe('isDangerDialog', () => {
  it('is true for a danger alert or a destructive confirm', () => {
    expect(isDangerDialog(alertRequest({ tone: 'danger' }))).toBe(true);
    expect(isDangerDialog(confirmRequest({ destructive: true }))).toBe(true);
    expect(isDangerDialog(confirmRequest())).toBe(false);
    expect(isDangerDialog(null)).toBe(false);
  });
});

describe('dialogLabels', () => {
  it('falls back for empty labels', () => {
    expect(dialogLabels(confirmRequest({ confirmLabel: 'Delete' }))).toEqual({ confirm: 'Delete', cancel: 'Cancel' });
    expect(dialogLabels({ type: 'confirm', confirmLabel: '', cancelLabel: null })).toEqual({ confirm: 'Confirm', cancel: 'Cancel' });
    expect(dialogLabels({ type: 'alert', confirmLabel: '' })).toEqual({ confirm: 'OK', cancel: 'Cancel' });
  });
});

describe('results', () => {
  it('maps dismiss and accept per type', () => {
    expect(dismissResult('confirm')).toBe(false);
    expect(dismissResult('alert')).toBeUndefined();
    expect(acceptResult('confirm')).toBe(true);
    expect(acceptResult('alert')).toBeUndefined();
  });
});

describe('createDialogSlot', () => {
  function setup() {
    const changes = [];
    const slot = createDialogSlot((d) => changes.push(d));
    return { slot, changes };
  }

  it('opens a confirm and resolves with the close result', async () => {
    const { slot, changes } = setup();
    const answer = slot.confirm({ title: 'Delete?', destructive: true });
    expect(changes[0]).toMatchObject({ id: 1, type: 'confirm', title: 'Delete?', destructive: true });
    slot.close(true);
    expect(changes[1]).toBeNull();
    await expect(answer).resolves.toBe(true);
  });

  it('resolves an alert with undefined whatever close receives', async () => {
    const { slot } = setup();
    const done = slot.alert({ message: 'Hi' });
    slot.close(true);
    await expect(done).resolves.toBeUndefined();
  });

  it('dismisses the earlier dialog when a new one opens', async () => {
    const { slot, changes } = setup();
    const first = slot.confirm({ title: 'First' });
    const second = slot.alert({ title: 'Second' });
    await expect(first).resolves.toBe(false);
    expect(changes[1]).toMatchObject({ id: 2, type: 'alert', title: 'Second' });
    slot.close(undefined);
    await expect(second).resolves.toBeUndefined();
  });

  it('ignores a close with nothing open', () => {
    const { slot, changes } = setup();
    expect(() => slot.close(true)).not.toThrow();
    expect(changes).toEqual([null]);
  });
});

describe('dialog slot edge cases', () => {
  it('resolves a confirm closed without a result as false, and dismiss() settles a pending dialog', async () => {
    const { createDialogSlot } = await import('./dialogs.js');
    const slot = createDialogSlot(() => {});
    const a = slot.confirm({ message: 'x' });
    slot.close();
    await expect(a).resolves.toBe(false);
    const b = slot.confirm({ message: 'y' });
    slot.dismiss();
    await expect(b).resolves.toBe(false);
    const c = slot.alert({ message: 'z' });
    slot.dismiss();
    await expect(c).resolves.toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import {
  ADMIN_HOST,
  ADMIN_ORIGIN,
  JOURNAL_HOST,
  JOURNAL_ORIGIN,
  adminAbsoluteUrl,
  isAdminHost,
  isLocalHost,
  journalAbsoluteUrl,
  shouldRedirectAdminOffJournal,
} from './adminHost.js';

describe('adminHost', () => {
  it('knows production hosts', () => {
    expect(ADMIN_HOST).toBe('admin.finhubkh.com');
    expect(JOURNAL_HOST).toBe('journal.finhubkh.com');
    expect(ADMIN_ORIGIN).toBe('https://admin.finhubkh.com');
    expect(JOURNAL_ORIGIN).toBe('https://journal.finhubkh.com');
  });

  it('detects admin vs journal vs local hosts', () => {
    expect(isAdminHost('admin.finhubkh.com')).toBe(true);
    expect(isAdminHost('admin.localhost')).toBe(true);
    expect(isAdminHost('journal.finhubkh.com')).toBe(false);
    expect(isAdminHost('localhost')).toBe(false);
    expect(isLocalHost('localhost')).toBe(true);
    expect(isLocalHost('127.0.0.1')).toBe(true);
    expect(isLocalHost('journal.finhubkh.com')).toBe(false);
  });

  it('only redirects admin off real journal hosts', () => {
    expect(shouldRedirectAdminOffJournal('journal.finhubkh.com')).toBe(true);
    expect(shouldRedirectAdminOffJournal('admin.finhubkh.com')).toBe(false);
    expect(shouldRedirectAdminOffJournal('localhost')).toBe(false);
  });

  it('builds absolute URLs for production-style paths', () => {
    // On vitest (node), window may be jsdom localhost — absolute helpers stay same-origin then.
    const admin = adminAbsoluteUrl('/v2/admin/users');
    const journal = journalAbsoluteUrl('/v2/dashboard');
    expect(admin === '/v2/admin/users' || admin === `${ADMIN_ORIGIN}/v2/admin/users`).toBe(true);
    expect(journal === '/v2/dashboard' || journal === `${JOURNAL_ORIGIN}/v2/dashboard`).toBe(true);
  });
});

/**
 * Strategy Lab EA files in Supabase Storage (private bucket, see
 * backend/migrations/2026-12-01_strategy_ea_storage.sql). One EA per strategy.
 */
import { SUPABASE_URL, authHeaders, authFetch, getToken, getUserId } from './auth';
import { EA_BUCKET, eaFolder, eaPath, pickEaFile, validateEaFile } from '../lib/strategyEa';

const STORAGE = `${SUPABASE_URL}/storage/v1`;

function requireUser() {
  const uid = getUserId();
  if (!uid) throw new Error('Not signed in');
  return uid;
}

async function storageError(res, fallback) {
  let message = '';
  try {
    const body = await res.json();
    message = body?.message || body?.error || '';
  } catch {
    /* not JSON */
  }
  if (/bucket not found/i.test(message)) return new Error('EA uploads are not available yet. Please try again later.');
  return new Error(message || fallback);
}

async function listFolder(folder) {
  const res = await authFetch(`${STORAGE}/object/list/${EA_BUCKET}`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ prefix: `${folder}/`, limit: 100, offset: 0 }),
  });
  if (!res.ok) throw await storageError(res, 'Could not load the EA file.');
  return res.json();
}

async function removePaths(paths) {
  if (!paths.length) return;
  const res = await authFetch(`${STORAGE}/object/${EA_BUCKET}`, {
    method: 'DELETE',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!res.ok) throw await storageError(res, 'Could not remove the EA file.');
}

/** The strategy's EA as { name, path, size, updatedAt }, or null. */
export async function fetchStrategyEa(backtestId) {
  const folder = eaFolder(requireUser(), backtestId);
  return pickEaFile(await listFolder(folder), folder);
}

/** Upload (or replace) the strategy's EA. Returns the stored file. */
export async function uploadStrategyEa(backtestId, file) {
  validateEaFile(file);
  const uid = requireUser();
  const folder = eaFolder(uid, backtestId);
  const path = eaPath(uid, backtestId, file.name);

  const res = await authFetch(`${STORAGE}/object/${EA_BUCKET}/${path}`, {
    method: 'POST',
    headers: {
      ...authHeaders(getToken()),
      'Content-Type': 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: file,
  });
  if (!res.ok) throw await storageError(res, 'Could not upload the EA file.');

  // One EA per strategy: drop any earlier file with a different name.
  const objects = await listFolder(folder).catch(() => []);
  const stale = objects
    .filter((o) => o?.id && `${folder}/${o.name}` !== path)
    .map((o) => `${folder}/${o.name}`);
  await removePaths(stale).catch(() => {});

  return pickEaFile(objects.filter((o) => `${folder}/${o.name}` === path), folder)
    || { name: path.split('/').pop(), path, size: file.size, updatedAt: new Date().toISOString() };
}

export async function deleteStrategyEa(ea) {
  if (!ea?.path) return;
  await removePaths([ea.path]);
}

/** Best effort: remove every EA stored for a strategy (used when the strategy is deleted). */
export async function deleteAllStrategyEa(backtestId) {
  const folder = eaFolder(requireUser(), backtestId);
  const objects = await listFolder(folder);
  await removePaths(objects.filter((o) => o?.id).map((o) => `${folder}/${o.name}`));
}

/** A short-lived link that downloads the EA under its file name. */
export async function strategyEaDownloadUrl(ea) {
  const res = await authFetch(`${STORAGE}/object/sign/${EA_BUCKET}/${ea.path}`, {
    method: 'POST',
    headers: authHeaders(getToken()),
    body: JSON.stringify({ expiresIn: 60 }),
  });
  if (!res.ok) throw await storageError(res, 'Could not create a download link.');
  const data = await res.json();
  const signed = data?.signedURL || data?.signedUrl || '';
  if (!signed) throw new Error('Could not create a download link.');
  const url = signed.startsWith('http') ? signed : `${STORAGE}${signed.startsWith('/') ? '' : '/'}${signed}`;
  return `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(ea.name)}`;
}

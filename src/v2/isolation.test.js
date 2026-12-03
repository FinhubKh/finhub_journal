import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = fileURLToPath(import.meta.url);
const SRC = join(dirname(HERE), '..');
const V2 = join(SRC, 'v2');

/**
 * Classic components v2 may still import: brand marks and behaviour wrappers, shared on purpose
 * so the logos, the scroll reveal and the Cloudflare Turnstile bot check (one implementation of a
 * security control, not two) stay identical in both designs. No page UI.
 */
const ALLOWED_COMPONENTS = [
  'components/BrandLogo.jsx',
  'components/TurnstileWidget.jsx',
  'components/common/ScrollReveal.jsx',
  'components/common/SiacLogo.jsx',
];

/**
 * Names the deleted fallback layer used: the two class prefixes, the wrapper component and its
 * stylesheet. Spelled in pieces so that a plain grep of src for them finds nothing, this file included.
 */
const FORBIDDEN = [
  ['v2-', 'reskin'],
  ['v2-', 'classic'],
  ['Classic', 'InGlass'],
  ['fallback', '.css'],
].map((parts) => parts.join(''));

const IMPORT = /(?:\bfrom\s+|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

function rel(p) {
  return relative(SRC, p).split('\\').join('/');
}

/** The src-relative file an import points at ('components/BrandLogo' → 'components/BrandLogo.jsx'). */
function target(file, spec) {
  const base = rel(resolve(dirname(file), spec));
  if (/\.(jsx?|css)$/.test(base)) return base;
  for (const ext of ['.jsx', '.js', '/index.jsx', '/index.js']) {
    try {
      if (statSync(join(SRC, base + ext)).isFile()) return base + ext;
    } catch {
      // try the next extension
    }
  }
  return base;
}

describe('v2 isolation', () => {
  it('imports no classic components or pages', () => {
    const offenders = [];
    for (const file of walk(V2)) {
      if (!/\.(jsx?)$/.test(file)) continue;
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
        if (!spec.startsWith('.')) continue;
        const to = target(file, spec);
        const classicUi = to.startsWith('components/') && !ALLOWED_COMPONENTS.includes(to);
        if (classicUi || to.startsWith('pages/')) offenders.push(`${rel(file)} → ${to}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('has no classic re-skin or fallback left in src', () => {
    const offenders = [];
    for (const file of walk(SRC)) {
      if (file === HERE || !/\.(jsx?|css)$/.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      for (const needle of FORBIDDEN) {
        if (text.includes(needle)) offenders.push(`${rel(file)}: ${needle}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

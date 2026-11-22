import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');

// Classic-only shells and the v2 tree are allowed to use absolute paths.
const ALLOW_FILES = ['App.jsx', 'pages/DashboardPage.jsx', 'components/layout/TabBar.jsx'];
const ALLOW_DIRS = ['v2/'];

// navigate('/…'  navigate(`/…   to="/…"   to={'/…'}   to={`/…`}
const PATTERN = /(?:navigate\(\s*|\bto=\{?\s*)['"`]\//;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('internal links in shared code', () => {
  it('go through appPath() so they stay inside /v2', () => {
    const offenders = [];
    for (const file of walk(SRC)) {
      if (!/\.(jsx?|tsx?)$/.test(file) || /\.test\./.test(file)) continue;
      const rel = relative(SRC, file).split('\\').join('/');
      if (ALLOW_FILES.includes(rel) || ALLOW_DIRS.some((d) => rel.startsWith(d))) continue;
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        if (PATTERN.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});

import { requestError } from './status.js';
import { indicatorRows } from './transforms.js';

/**
 * BIS central bank policy rates (dataflow WS_CBPOL) → macro_indicators rows. Pure: the Edge
 * Function does the fetch. Public SDMX REST API, no key:
 *   https://stats.bis.org/api/v1/data/WS_CBPOL/<FREQ>.<REF_AREA>/all
 *     ?startPeriod=YYYY-MM-DD&format=csv&detail=dataonly
 * With detail=dataonly the CSV is `FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE`, one row per day
 * (checked on 2026-11-28). The parser still finds the two columns by name and copes with
 * quoted fields, in case the full format comes back.
 */

export const BIS_DATA_URL = 'https://stats.bis.org/api/v1/data/WS_CBPOL';

export function bisDataUrl(key, startPeriod) {
  return `${BIS_DATA_URL}/${encodeURIComponent(key)}/all?startPeriod=${encodeURIComponent(startPeriod)}`
    + '&format=csv&detail=dataonly';
}

/**
 * fetchBisCsv for runMacroSync: getText(url) does the request (edge.ts fetchText). Errors are
 * rethrown as "BIS request failed for <key> (…)", without the URL, as for FRED.
 */
export function bisCsvFetcher(getText) {
  return async (key, startPeriod) => {
    try {
      return await getText(bisDataUrl(key, startPeriod));
    } catch (e) {
      throw requestError('BIS', key, e);
    }
  };
}

/** One CSV line → fields ("a,""b"",c" style quoting). */
export function splitCsvLine(line) {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      fields.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  fields.push(field);
  return fields;
}

/** BIS CSV → [{ date, value }] ascending; empty values are dropped. */
export function parseBisCsv(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
  const header = lines.length ? splitCsvLine(lines[0]) : [];
  const timeCol = header.indexOf('TIME_PERIOD');
  const valueCol = header.indexOf('OBS_VALUE');
  if (timeCol < 0 || valueCol < 0) throw new Error('BIS response has no TIME_PERIOD / OBS_VALUE columns');
  return lines.slice(1)
    .map((line) => splitCsvLine(line))
    .map((f) => ({ date: f[timeCol], value: f[valueCol] === '' ? NaN : Number(f[valueCol]) }))
    .filter((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.date) && Number.isFinite(o.value))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** One BIS series' CSV → macro_indicators rows (source 'bis:<key>'). */
export function bisRows(entry, text) {
  return indicatorRows(entry, parseBisCsv(text), `bis:${entry.bisKey}`);
}

/**
 * Zero-dependency, XSS-safe Markdown renderer for AI Advisor Copilot replies.
 * Supports headings, paragraphs, bold/italic/inline-code, semantic PnL/R highlighting,
 * ordered & unordered lists, blockquotes, code blocks, and compact tables.
 */
import { Fragment } from 'react';

const INLINE_RE = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|[+-]\$\d[\d,]*(?:\.\d+)?|[+-]\d+(?:\.\d+)?R\b)/g;

function renderInline(text) {
  const str = String(text || '');
  const parts = str.split(INLINE_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{renderInline(part.slice(2, -2))}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return <code key={idx} className="co-md__code">{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={idx}>{part.slice(1, -1)}</em>;
    }
    if (/^[+-]\$\d/.test(part) || /^[+-]\d+(?:\.\d+)?R$/.test(part)) {
      const tone = part.startsWith('+') ? 'good' : 'bad';
      return <span key={idx} className="co-md__num" data-tone={tone}>{part}</span>;
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function isTableSeparator(line) {
  return /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
}

/** Parse markdown string into block AST nodes. Exported for unit testing. */
export function parseMarkdownBlocks(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', text: codeLines.join('\n') });
      continue;
    }

    // Heading (# .. ####)
    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() });
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Table (header + separator + rows)
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'quote', text: quoteLines.join('\n') });
      continue;
    }

    // Unordered list
    if (/^(?:[-•*])\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^(?:[-•*])\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-•*])\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph: collect contiguous normal lines
    const para = [];
    while (
      i < lines.length
      && lines[i].trim()
      && !lines[i].trim().startsWith('```')
      && !/^#{1,4}\s+/.test(lines[i].trim())
      && !lines[i].trim().startsWith('>')
      && !/^(?:[-•*])\s+/.test(lines[i].trim())
      && !/^\d+[.)]\s+/.test(lines[i].trim())
      && !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    if (para.length) blocks.push({ type: 'p', text: para.join('\n') });
  }

  return blocks;
}

export default function AdvisorMarkdown({ text, streaming = false }) {
  const blocks = parseMarkdownBlocks(text);
  if (!blocks.length && !streaming) return null;

  return (
    <div className={`co-md${streaming ? ' co-md--streaming' : ''}`}>
      {blocks.map((b, idx) => {
        if (b.type === 'heading') {
          return <h4 key={idx} className={`co-md__h co-md__h--${b.level}`}>{renderInline(b.text)}</h4>;
        }
        if (b.type === 'hr') {
          return <hr key={idx} className="co-md__hr" />;
        }
        if (b.type === 'code') {
          return <pre key={idx} className="co-md__pre"><code>{b.text}</code></pre>;
        }
        if (b.type === 'quote') {
          return <blockquote key={idx} className="co-md__quote">{renderInline(b.text)}</blockquote>;
        }
        if (b.type === 'ul') {
          return (
            <ul key={idx} className="co-md__list">
              {b.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
            </ul>
          );
        }
        if (b.type === 'ol') {
          return (
            <ol key={idx} className="co-md__list co-md__list--ol">
              {b.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}
            </ol>
          );
        }
        if (b.type === 'table') {
          return (
            <div key={idx} className="co-md__table-wrap">
              <table className="co-md__table">
                <thead>
                  <tr>
                    {b.headers.map((h, j) => <th key={j} scope="col">{renderInline(h)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r}>
                      {row.map((cell, c) => <td key={c}>{renderInline(cell)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <p key={idx} className="co-md__p">{renderInline(b.text)}</p>;
      })}
      {streaming ? <span className="co-cursor" aria-hidden="true" /> : null}
    </div>
  );
}

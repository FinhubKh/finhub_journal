import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { LuCheck, LuChevronDown, LuSearch, LuSparkles, LuX } from 'react-icons/lu';
import {
  TA_PAIR_GROUPS,
  filterPresetPairs,
  normalizePairInput,
} from '../../../lib/technicalAnalysis/pairs';

const FILTER_GROUPS = ['All', ...TA_PAIR_GROUPS];

/**
 * Searchable pair combobox supporting preset pairs across Metals, Forex, Crosses,
 * Exotics, Indices, and Crypto, plus free-form entry for ANY custom pair or ticker.
 */
export default function PairCombobox({ value, meta, onSelect }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All');
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const triggerRef = useRef(null);
  const listboxId = useId();
  const inputId = useId();

  const matches = useMemo(() => filterPresetPairs(query, group), [query, group]);
  const normalizedQuery = useMemo(() => normalizePairInput(query), [query]);
  const hasExactPreset = useMemo(
    () => matches.some((p) => p.id === normalizedQuery),
    [matches, normalizedQuery],
  );
  const showCustomRow = Boolean(normalizedQuery && normalizedQuery.length >= 2 && !hasExactPreset);

  const flatOptions = useMemo(() => {
    const items = [];
    if (showCustomRow) {
      items.push({ kind: 'custom', id: normalizedQuery, label: normalizedQuery, name: 'Load custom pair or Yahoo ticker', group: 'Custom' });
    }
    for (const p of matches) {
      items.push({ kind: 'preset', ...p });
    }
    return items;
  }, [matches, showCustomRow, normalizedQuery]);

  // Reset highlight when query or group changes.
  useEffect(() => {
    setActiveIndex(0);
  }, [query, group, open]);

  // Focus search input when opening.
  useEffect(() => {
    if (!open) return undefined;
    const raf = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function commitPair(pairId) {
    const clean = normalizePairInput(pairId);
    if (!clean) return;
    onSelect(clean);
    setOpen(false);
    setQuery('');
    setGroup('All');
    triggerRef.current?.focus();
  }

  function handleSearchKeyDown(e) {
    if (e.nativeEvent?.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatOptions.length > 0) setActiveIndex((i) => (i + 1) % flatOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatOptions.length > 0) setActiveIndex((i) => (i - 1 + flatOptions.length) % flatOptions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatOptions[activeIndex];
      if (target) commitPair(target.id);
      else if (normalizedQuery) commitPair(normalizedQuery);
    }
  }

  // Group preset items for clean visual sections when browsing without a tight filter.
  const groupedPresets = useMemo(() => {
    const map = new Map();
    for (const item of matches) {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group).push(item);
    }
    return [...map.entries()];
  }, [matches]);

  const optionIndexMap = useMemo(() => {
    const m = new Map();
    flatOptions.forEach((opt, idx) => m.set(`${opt.kind}:${opt.id}`, idx));
    return m;
  }, [flatOptions]);

  return (
    <div ref={rootRef} className="ta-pair" data-guide="pair">
      <button
        ref={triggerRef}
        type="button"
        className="ta-pair__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ta-pair__symbol ta-num">{meta?.label || value}</span>
        <span className="ta-pair__name">{meta?.name || value}</span>
        {meta?.group ? <span className="ta-pair__tag">{meta.group}</span> : null}
        <LuChevronDown className={`ta-pair__chev${open ? ' is-open' : ''}`} aria-hidden="true" />
      </button>

      {open ? (
        <div className="ta-pair__pop" role="region" aria-label="Select trading pair">
          <search className="ta-pair__search">
            <label htmlFor={inputId} className="sr-only">Search or enter any trading pair</label>
            <LuSearch className="ta-pair__search-icon" aria-hidden="true" />
            <input
              ref={inputRef}
              id={inputId}
              type="search"
              role="combobox"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={flatOptions[activeIndex] ? `${listboxId}-opt-${activeIndex}` : undefined}
              className="ta-pair__input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search any pair (EURJPY, XAUUSD, BTCUSD, AAPL…)"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              enterKeyHint="search"
            />
            {query ? (
              <button
                type="button"
                className="ta-pair__clear"
                aria-label="Clear pair search"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
              >
                <LuX aria-hidden="true" />
              </button>
            ) : null}
          </search>

          <div className="ta-pair__chips v2-hscroll" role="group" aria-label="Asset class filter">
            {FILTER_GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                className="ta-chip"
                aria-pressed={group === g}
                onClick={() => setGroup(g)}
              >
                {g}
              </button>
            ))}
          </div>

          <div id={listboxId} className="ta-pair__list" role="listbox" aria-label="Trading pairs">
            {showCustomRow ? (() => {
              const idx = optionIndexMap.get(`custom:${normalizedQuery}`) ?? 0;
              return (
                <button
                  key={`custom-${normalizedQuery}`}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={value === normalizedQuery}
                  className={`ta-pair__opt ta-pair__opt--custom${activeIndex === idx ? ' is-focused' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commitPair(normalizedQuery)}
                >
                  <span className="ta-pair__opt-main">
                    <LuSparkles className="ta-pair__spark" aria-hidden="true" />
                    <span className="ta-pair__opt-sym ta-num">{normalizedQuery}</span>
                    <span className="ta-pair__opt-name">Load custom pair / ticker</span>
                  </span>
                  <span className="ta-pair__opt-hint">Enter</span>
                </button>
              );
            })() : null}

            {groupedPresets.length === 0 && !showCustomRow ? (
              <p className="ta-pair__empty">Type any Forex pair (e.g. EURJPY, GBPNZD), Crypto (SOLUSD), or Yahoo ticker (AAPL, ^GSPC).</p>
            ) : (
              groupedPresets.map(([grp, list]) => (
                <div key={grp} className="ta-pair__group">
                  <div className="ta-pair__glabel">{grp}</div>
                  {list.map((p) => {
                    const idx = optionIndexMap.get(`preset:${p.id}`) ?? -1;
                    const selected = value === p.id;
                    return (
                      <button
                        key={p.id}
                        id={idx >= 0 ? `${listboxId}-opt-${idx}` : undefined}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`ta-pair__opt${selected ? ' is-selected' : ''}${activeIndex === idx ? ' is-focused' : ''}`}
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => commitPair(p.id)}
                      >
                        <span className="ta-pair__opt-main">
                          <span className="ta-pair__opt-sym ta-num">{p.label}</span>
                          <span className="ta-pair__opt-name">{p.name}</span>
                        </span>
                        {selected ? <LuCheck className="ta-pair__check" aria-hidden="true" /> : null}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

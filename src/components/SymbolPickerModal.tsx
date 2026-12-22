import {Check, Plus, Search, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {CATEGORY_LABELS} from '../lib/instruments';
import type {AssetCategory, InstrumentMeta} from '../types';

interface SymbolPickerModalProps {
  open: boolean;
  instruments: InstrumentMeta[];
  watchlist: string[];
  selectedSymbol: string;
  catalogLoading?: boolean;
  onClose: () => void;
  onSelectSymbol: (symbol: string) => void;
  onToggleWatchlist: (symbol: string) => void;
}

const CATEGORIES: Array<'all' | AssetCategory> = [
  'all',
  'crypto',
  'stocks',
  'forex',
  'metals',
  'indices',
];

const MAX_RENDERED = 120;

export function SymbolPickerModal({
  open,
  instruments,
  watchlist,
  selectedSymbol,
  catalogLoading,
  onClose,
  onSelectSymbol,
  onToggleWatchlist,
}: SymbolPickerModalProps) {
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'all' | AssetCategory>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    } else {
      setQuery('');
    }
  }, [open]);

  const watchSet = useMemo(() => new Set(watchlist.map((s) => s.toUpperCase())), [watchlist]);

  const counts = useMemo(() => {
    const map: Record<'all' | AssetCategory, number> = {
      all: instruments.length,
      crypto: 0,
      stocks: 0,
      forex: 0,
      metals: 0,
      indices: 0,
    };
    for (const item of instruments) {
      map[item.category] = (map[item.category] ?? 0) + 1;
    }
    return map;
  }, [instruments]);

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const out: InstrumentMeta[] = [];
    for (const item of instruments) {
      if (cat !== 'all' && item.category !== cat) continue;
      if (q && !item.symbol.toUpperCase().includes(q) && !item.name.toUpperCase().includes(q)) {
        continue;
      }
      out.push(item);
      if (!q && out.length >= MAX_RENDERED) break;
    }
    return q ? out.slice(0, MAX_RENDERED) : out;
  }, [instruments, cat, query]);

  const exactCustom = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q || !/^[A-Z0-9.\-=^]{1,24}$/.test(q)) return null;
    if (instruments.some((i) => i.symbol.toUpperCase() === q)) return null;
    return q;
  }, [instruments, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#040a13]/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Browse tradable markets"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl h-[86vh] sm:h-[78vh] rounded-t-2xl sm:rounded-2xl bg-[#0d1928] border border-[#223449] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#223449] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#edf4fc]">
              Browse All Markets ({instruments.length.toLocaleString()})
            </h2>
            <p className="text-[11px] text-[#8ea3b9]">
              Crypto Spot · US & Global Stocks · ETFs · Forex · Metals · Indices
              {catalogLoading ? ' · Loading live Binance pairs…' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close market picker"
            className="h-9 w-9 flex items-center justify-center rounded-lg bg-[#101e2e] border border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Input */}
        <div className="p-3 border-b border-[#223449] space-y-2.5 bg-[#0a1524]">
          <div className="relative">
            <Search className="h-4 w-4 text-[#6f859c] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ticker or name (e.g. BTC, SOL, AAPL, EURUSD, Gold, Nifty)…"
              className="w-full min-h-[40px] rounded-lg bg-[#07111e] border border-[#223449] pl-9 pr-3 text-xs text-[#edf4fc] placeholder:text-[#6f859c] focus:outline-none focus:border-[#f5c451]"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                className={`min-h-[30px] px-2.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  cat === c
                    ? 'bg-[#1a2e44] text-[#f5c451]'
                    : 'text-[#8ea3b9] hover:text-[#edf4fc] hover:bg-[#132234]'
                }`}
              >
                {CATEGORY_LABELS[c]} ({counts[c].toLocaleString()})
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#223449]/60">
          {exactCustom && (
            <button
              type="button"
              onClick={() => {
                onSelectSymbol(exactCustom);
                onClose();
              }}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left bg-[#132539]/60 hover:bg-[#1a3049] transition-colors"
            >
              <div>
                <p className="text-xs font-mono font-bold text-[#f5c451]">Trade custom: {exactCustom}</p>
                <p className="text-[11px] text-[#8ea3b9]">Fetch live feed directly for this symbol</p>
              </div>
              <Plus className="h-4 w-4 text-[#f5c451]" />
            </button>
          )}

          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8ea3b9]">
              No matching market found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            filtered.map((item) => {
              const isActive = item.symbol === selectedSymbol;
              const inWatch = watchSet.has(item.symbol.toUpperCase());
              return (
                <div
                  key={item.symbol}
                  className={`px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                    isActive ? 'bg-[#162a40]' : 'hover:bg-[#102032]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSymbol(item.symbol);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-left flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold text-[#edf4fc] truncate">
                        {item.symbol}
                        {isActive && <span className="ml-2 text-[10px] font-sans text-[#f5c451]">Active</span>}
                      </p>
                      <p className="text-[11px] text-[#8ea3b9] truncate">{item.name}</p>
                    </div>
                    <span className="text-[10px] uppercase tracking-wider font-mono text-[#6f859c] shrink-0">
                      {CATEGORY_LABELS[item.category]} · {item.provider === 'binance' ? 'Binance' : 'Yahoo'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWatchlist(item.symbol)}
                    aria-label={inWatch ? `Remove ${item.symbol} from watchlist` : `Add ${item.symbol} to watchlist`}
                    className={`min-h-[30px] px-2.5 rounded-md border text-[10.5px] font-semibold shrink-0 inline-flex items-center gap-1 transition-colors ${
                      inWatch
                        ? 'bg-[#20c997]/15 border-[#20c997]/40 text-[#20c997]'
                        : 'bg-[#081321] border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc]'
                    }`}
                  >
                    {inWatch ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                    {inWatch ? 'Saved' : 'Watch'}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-[#223449] bg-[#0a1524] flex items-center justify-between text-[11px] text-[#8ea3b9]">
          <span>Showing {filtered.length} of {counts[cat].toLocaleString()} {cat === 'all' ? 'total' : CATEGORY_LABELS[cat].toLowerCase()} markets</span>
          <span>Tap symbol to trade · Watch adds to scanner</span>
        </div>
      </div>
    </div>
  );
}

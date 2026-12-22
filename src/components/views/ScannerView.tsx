import {ArrowUpDown, FlaskConical, Play, Radar, Search, Square} from 'lucide-react';
import {useMemo, useState} from 'react';
import {MODE_RULES, STRATEGY_PRESETS} from '../../lib/algo';
import {formatPrice} from '../../lib/format';
import {CATEGORY_LABELS, getInstrumentMeta} from '../../lib/instruments';
import type {
  AssetCategory,
  BotSettings,
  Position,
  ScannerRow,
  Signal,
  StrategyPreset,
  Timeframe,
} from '../../types';
import {QuantBacktestPanel} from '../QuantBacktestPanel';

type FilterMode = 'ALL' | Signal | 'ERROR';
type SortKey = 'symbol' | 'score' | 'buy' | 'sell' | 'rsi' | 'adx';

const CATEGORIES: Array<'all' | AssetCategory> = ['all', 'crypto', 'metals', 'stocks'];

interface ScannerViewProps {
  settings: BotSettings;
  defaultSymbol: string;
  scannerOn: boolean;
  scanBusy: boolean;
  countdown: number;
  progress: {done: number; total: number};
  results: ScannerRow[];
  positions: Position[];
  onStartScanner: () => void;
  onStopScanner: () => void;
  onInspectSymbol: (symbol: string) => void;
  onGoSettings: () => void;
  onApplyPreset: (preset: StrategyPreset, timeframe: Timeframe) => void;
}

export function ScannerView({
  settings,
  defaultSymbol,
  scannerOn,
  scanBusy,
  countdown,
  progress,
  results,
  positions,
  onStartScanner,
  onStopScanner,
  onInspectSymbol,
  onGoSettings,
  onApplyPreset,
}: ScannerViewProps) {
  const [subTab, setSubTab] = useState<'scanner' | 'backtest'>('scanner');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('ALL');
  const [category, setCategory] = useState<'all' | AssetCategory>('all');
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [sortAsc, setSortAsc] = useState(false);

  const openSet = useMemo(() => new Set(positions.map((p) => p.symbol)), [positions]);
  const modeRule = MODE_RULES[settings.botMode];

  const categoryScoped = useMemo(() => {
    if (category === 'all') return results;
    return results.filter((row) => getInstrumentMeta(row.symbol).category === category);
  }, [category, results]);

  const counts = useMemo(() => {
    const out = {ALL: categoryScoped.length, BUY: 0, SELL: 0, WAIT: 0, ERROR: 0};
    for (const row of categoryScoped) {
      if (row.error || !row.analysis) out.ERROR += 1;
      else out[row.analysis.signal] += 1;
    }
    return out;
  }, [categoryScoped]);

  const filtered = useMemo(() => {
    const query = search.trim().toUpperCase();
    const list = categoryScoped.filter((row) => {
      const meta = getInstrumentMeta(row.symbol);
      if (query && !row.symbol.includes(query) && !meta.name.toUpperCase().includes(query)) return false;
      if (filter === 'ALL') return true;
      if (filter === 'ERROR') return Boolean(row.error || !row.analysis);
      return row.analysis?.signal === filter;
    });

    list.sort((a, b) => {
      let av = 0;
      let bv = 0;
      if (sortKey === 'symbol') {
        const cmp = a.symbol.localeCompare(b.symbol);
        return sortAsc ? cmp : -cmp;
      }
      if (sortKey === 'score') {
        av = a.analysis ? Math.max(a.analysis.buy, a.analysis.sell) : -1;
        bv = b.analysis ? Math.max(b.analysis.buy, b.analysis.sell) : -1;
      } else if (sortKey === 'buy') {
        av = a.analysis?.buy ?? -1;
        bv = b.analysis?.buy ?? -1;
      } else if (sortKey === 'sell') {
        av = a.analysis?.sell ?? -1;
        bv = b.analysis?.sell ?? -1;
      } else if (sortKey === 'rsi') {
        av = a.analysis?.r ?? -1;
        bv = b.analysis?.r ?? -1;
      } else if (sortKey === 'adx') {
        av = a.analysis?.adx ?? -1;
        bv = b.analysis?.adx ?? -1;
      }
      return sortAsc ? av - bv : bv - av;
    });

    return list;
  }, [categoryScoped, search, filter, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((prev) => !prev);
    else {
      setSortKey(key);
      setSortAsc(key === 'symbol');
    }
  };

  const statusText = scanBusy
    ? `Scanning (${progress.done}/${progress.total})`
    : scannerOn
      ? 'Active'
      : 'Stopped';

  return (
    <div className="space-y-4">
      {/* Sub-view Switcher: Live Scanner vs Quant Backtester */}
      <div className="flex items-center gap-1.5 rounded-xl bg-[#0d1928] border border-[#223449] p-1 w-fit">
        <button
          type="button"
          onClick={() => setSubTab('scanner')}
          className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            subTab === 'scanner'
              ? 'bg-[#1a2e44] text-[#edf4fc]'
              : 'text-[#8ea3b9] hover:text-[#edf4fc]'
          }`}
        >
          <Radar className="h-3.5 w-3.5 text-[#f5c451]" />
          Live Scanner
        </button>
        <button
          type="button"
          onClick={() => setSubTab('backtest')}
          className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
            subTab === 'backtest'
              ? 'bg-[#1a2e44] text-[#edf4fc]'
              : 'text-[#8ea3b9] hover:text-[#edf4fc]'
          }`}
        >
          <FlaskConical className="h-3.5 w-3.5 text-[#20c997]" />
          Quant Backtest
        </button>
      </div>

      {subTab === 'backtest' ? (
        <QuantBacktestPanel
          settings={settings}
          defaultSymbol={defaultSymbol}
          onApplyPreset={onApplyPreset}
        />
      ) : (
        <>
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#edf4fc]">Multi-Asset Quant Scanner</h2>
            <p className="text-xs text-[#8ea3b9] mt-0.5">
              {STRATEGY_PRESETS[settings.strategyPreset]?.short ?? 'Quant'} · {modeRule.label} · {settings.timeframe} ·{' '}
              {settings.mtfConfirm ? 'MTF On' : 'MTF Off'} ·{' '}
              <button
                type="button"
                onClick={onGoSettings}
                className="underline decoration-[#2e455f] hover:text-[#edf4fc] transition-colors"
              >
                Auto: {settings.autoTrade ? (settings.aiCoTrade ? 'On + AI' : 'On') : 'Off'}
              </button>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onStartScanner}
              disabled={scannerOn}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-[#20c997] text-[#061b15] text-xs font-bold hover:bg-[#3ad7a8] transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Start scanner
            </button>
            <button
              type="button"
              onClick={onStopScanner}
              disabled={!scannerOn && !scanBusy}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-[#ff5968] text-[#07111e] text-xs font-bold hover:bg-[#ff7280] transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Square className="h-3 w-3 fill-current" />
              Stop
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3 border-t border-[#223449]">
          <div>
            <p className="text-xs text-[#8ea3b9]">Scanner status</p>
            <p
              className={`mt-1 text-sm font-mono font-semibold tabular-nums ${
                scannerOn ? 'text-[#20c997]' : 'text-[#edf4fc]'
              }`}
            >
              {statusText}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Next scan in</p>
            <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-[#edf4fc]">
              {scannerOn ? `${countdown} sec` : '--'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Scan interval</p>
            <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-[#edf4fc]">
              {settings.interval} sec
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Watchlist</p>
            <p className="mt-1 text-sm font-mono font-semibold tabular-nums text-[#edf4fc]">
              {settings.coins.length} instruments
            </p>
          </div>
        </div>
      </div>

      {/* Filter Toolbar + Results Table */}
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] overflow-hidden">
        <div className="flex flex-col gap-3 p-4 border-b border-[#223449]">
          {/* Asset Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[#223449]/60">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[32px] px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-[#1a2e44] text-[#f5c451]'
                    : 'text-[#8ea3b9] hover:text-[#edf4fc] hover:bg-[#152538]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
              {(['ALL', 'BUY', 'SELL', 'WAIT', 'ERROR'] as FilterMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilter(mode)}
                  className={`min-h-[34px] px-3 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    filter === mode
                      ? 'bg-[#1b3047] text-[#edf4fc]'
                      : 'text-[#8ea3b9] hover:text-[#edf4fc] hover:bg-[#152538]'
                  }`}
                >
                  {mode === 'ALL' ? 'All' : mode === 'ERROR' ? 'Error' : mode} · {counts[mode]}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-64">
              <Search className="h-3.5 w-3.5 text-[#8ea3b9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search symbol or company…"
                className="min-h-[38px] w-full rounded-lg bg-[#0d1928] border border-[#223449] pl-8 pr-3 text-xs text-[#edf4fc] placeholder:text-[#6f859c] focus:outline-none focus:border-[#f5c451]"
              />
            </div>
          </div>
        </div>

        {results.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[#edf4fc]">No scan results yet</p>
            <p className="text-xs text-[#8ea3b9] max-w-md mx-auto">
              Start the scanner to analyze {settings.coins.length} crypto pairs, metals (Gold, Silver, Oil), and global stocks on {settings.timeframe} candles.
            </p>
            <button
              type="button"
              onClick={onStartScanner}
              className="min-h-[40px] px-4 rounded-lg bg-[#20c997] text-[#061b15] text-xs font-bold hover:bg-[#3ad7a8] transition-colors whitespace-nowrap"
            >
              Run first scan
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm text-[#8ea3b9]">No instruments match your current filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="border-b border-[#223449] bg-[#0a1524] text-[11px] font-medium text-[#8ea3b9]">
                  <th className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('symbol')}
                      className="inline-flex items-center gap-1 hover:text-[#edf4fc] transition-colors whitespace-nowrap"
                    >
                      Instrument <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">Price</th>
                  <th className="py-2.5 px-3">Signal</th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('score')}
                      className="inline-flex items-center gap-1 hover:text-[#edf4fc] transition-colors whitespace-nowrap"
                    >
                      Score <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('buy')}
                      className="inline-flex items-center gap-1 hover:text-[#edf4fc] transition-colors whitespace-nowrap"
                    >
                      Buy / Sell <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('rsi')}
                      className="inline-flex items-center gap-1 hover:text-[#edf4fc] transition-colors whitespace-nowrap"
                    >
                      RSI 14 <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('adx')}
                      className="inline-flex items-center gap-1 hover:text-[#edf4fc] transition-colors whitespace-nowrap"
                    >
                      ADX <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-4 text-right">Trend / Filter</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#223449]/70 text-xs font-mono tabular-nums">
                {filtered.map((row) => {
                  const meta = getInstrumentMeta(row.symbol);
                  const a = row.analysis;
                  const topScore = a ? Math.max(a.buy, a.sell) : 0;
                  const isOpen = openSet.has(row.symbol);
                  const sigClass = !a
                    ? 'text-[#ff5968]'
                    : a.signal === 'BUY'
                      ? 'text-[#20c997]'
                      : a.signal === 'SELL'
                        ? 'text-[#ff5968]'
                        : 'text-[#f5c451]';
                  return (
                    <tr
                      key={row.symbol}
                      onClick={() => onInspectSymbol(row.symbol)}
                      className="h-[48px] hover:bg-[#152538] cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-2 whitespace-nowrap">
                        <div className="font-semibold text-[#edf4fc]">
                          {row.symbol}
                          {isOpen && (
                            <span className="ml-2 text-[10px] font-sans font-medium text-[#f5c451]">
                              Open
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-sans text-[#8ea3b9]">
                          {meta.name} · {CATEGORY_LABELS[meta.category]}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right text-[#edf4fc]">
                        {a ? formatPrice(a.price) : '--'}
                      </td>
                      <td className={`px-3 py-2 font-bold ${sigClass}`}>
                        {row.error || !a ? 'ERROR' : a.signal}
                      </td>
                      <td className="px-3 py-2 text-right text-[#edf4fc] font-semibold">
                        {a ? `${topScore}/100` : '--'}
                      </td>
                      <td className="px-3 py-2 text-right text-[#8ea3b9]">
                        {a ? (
                          <>
                            <span className="text-[#20c997]">{a.buy}</span>
                            {' / '}
                            <span className="text-[#ff5968]">{a.sell}</span>
                          </>
                        ) : (
                          row.error || 'Unavailable'
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-[#edf4fc]">
                        {a ? a.r.toFixed(1) : '--'}
                      </td>
                      <td className="px-3 py-2 text-right text-[#edf4fc]">
                        {a ? (
                          <div className="leading-tight">
                            <span>{a.adx.toFixed(1)}</span>
                            <div className="text-[10px] text-[#8ea3b9]">
                              +{a.plusDI.toFixed(0)}/-{a.minusDI.toFixed(0)}
                            </div>
                          </div>
                        ) : (
                          '--'
                        )}
                      </td>
                      <td
                        className={`px-4 py-2 text-right font-medium ${
                          a?.quant.regime === 'TRENDING_BULL'
                            ? 'text-[#20c997]'
                            : a?.quant.regime === 'TRENDING_BEAR'
                              ? 'text-[#ff5968]'
                              : a?.quant.regime === 'HIGH_VOL_CHOP'
                                ? 'text-[#ff8a96]'
                                : a?.quant.regime === 'SQUEEZE'
                                  ? 'text-[#f5c451]'
                                  : 'text-[#8ea3b9]'
                        }`}
                      >
                        {a ? (
                          <div className="leading-tight">
                            <span>{a.quant.regimeLabel}</span>
                            <div className="text-[10px] font-sans font-normal text-[#8ea3b9] truncate max-w-[175px] ml-auto">
                              {a.quant.liquiditySweep !== 'NONE'
                                ? a.quant.liquiditySweep === 'BULL_SWEEP'
                                  ? 'Bull sweep'
                                  : 'Bear sweep'
                                : a.quant.fvgSignal !== 'NONE'
                                  ? a.quant.fvgSignal === 'BULL_FVG'
                                    ? 'Bull FVG'
                                    : 'Bear FVG'
                                  : `Flow ${a.quant.orderFlowDelta >= 0 ? '+' : ''}${a.quant.orderFlowDelta}% · ${a.signal === 'WAIT' ? a.waitReason : 'Aligned'}`}
                            </div>
                          </div>
                        ) : (
                          '--'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-xs leading-relaxed text-[#8ea3b9]">
        Scans crypto pairs (Binance) plus metals, oil, and global stocks (Yahoo Finance). Detects market regimes, Bollinger squeezes, SMC liquidity sweeps, FVG imbalances, and order-flow delta. Click any row to inspect the chart.
      </p>
        </>
      )}
    </div>
  );
}

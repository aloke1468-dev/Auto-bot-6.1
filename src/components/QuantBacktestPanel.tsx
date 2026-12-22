import {Check, Play, TrendingUp} from 'lucide-react';
import {useMemo, useState} from 'react';
import {STRATEGY_PRESETS} from '../lib/algo';
import {compareAllPresets} from '../lib/backtest';
import {formatMoney, formatPct, formatPrice, formatSignedMoney} from '../lib/format';
import {fetchCandles} from '../lib/marketApi';
import type {BacktestSummary, BotSettings, StrategyPreset, Timeframe} from '../types';

interface QuantBacktestPanelProps {
  settings: BotSettings;
  defaultSymbol: string;
  onApplyPreset: (preset: StrategyPreset, timeframe: Timeframe) => void;
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M'];

export function QuantBacktestPanel({
  settings,
  defaultSymbol,
  onApplyPreset,
}: QuantBacktestPanelProps) {
  const [symbol, setSymbol] = useState(defaultSymbol || settings.coins[0] || 'BTCUSDT');
  const [timeframe, setTimeframe] = useState<Timeframe>(settings.timeframe);
  const [feePct, setFeePct] = useState('0.05');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<BacktestSummary[] | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<StrategyPreset | null>(null);

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    try {
      const candles = await fetchCandles(symbol, timeframe, 300);
      if (candles.length < 65) {
        throw new Error(`Only ${candles.length} candles returned for ${symbol} (${timeframe}). Need at least 65 bars.`);
      }
      const fee = Math.max(0, Math.min(0.5, Number(feePct) || 0.05));
      const ranked = compareAllPresets(candles, symbol, timeframe, settings, fee);
      setResults(ranked);
      setSelectedPreset(ranked[0]?.preset ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed.');
    } finally {
      setBusy(false);
    }
  };

  const activeSummary = useMemo(() => {
    if (!results || results.length === 0) return null;
    return results.find((r) => r.preset === selectedPreset) ?? results[0];
  }, [results, selectedPreset]);

  const equitySvgPath = useMemo(() => {
    if (!activeSummary || activeSummary.equityCurve.length < 2) return null;
    const pts = activeSummary.equityCurve;
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const range = Math.max(1e-6, max - min);
    const w = 600;
    const h = 130;
    const pad = 8;
    const d = pts
      .map((v, i) => {
        const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
        const y = h - pad - ((v - min) / range) * (h - pad * 2);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    return {d, min, max, last: pts[pts.length - 1], start: pts[0]};
  }, [activeSummary]);

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#f5c451]" />
              <h2 className="text-base font-bold text-[#edf4fc]">Quant Strategy Backtester</h2>
            </div>
            <p className="text-xs text-[#8ea3b9] mt-0.5">
              Benchmarks all 5 strategy suites on up to 300 real candles with fees, stop-first fills, and your {settings.slTpMode === 'atr' ? 'dynamic ATR' : 'fixed %'} SL/TP rules.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={busy}
            className="min-h-[40px] px-4 rounded-lg bg-[#20c997] text-[#061b15] text-xs font-bold hover:bg-[#3ad7a8] transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {busy ? 'Running…' : 'Run backtest'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#223449]">
          <label className="block space-y-1">
            <span className="text-[11px] text-[#8ea3b9]">Instrument</span>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="min-h-[38px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-xs font-mono text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            >
              {settings.coins.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-[#8ea3b9]">Timeframe</span>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as Timeframe)}
              className="min-h-[38px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-xs font-mono text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            >
              {TIMEFRAMES.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-[#8ea3b9]">Fee / slippage per side (%)</span>
            <input
              type="text"
              inputMode="decimal"
              value={feePct}
              onChange={(e) => setFeePct(e.target.value.replace(/[^0-9.]/g, ''))}
              className="min-h-[38px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-xs font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
        </div>

        {error && (
          <div className="rounded-lg bg-[#3c1e28] border border-[#ff5968]/40 px-3 py-2 text-xs text-[#ff9aa4]">
            {error}
          </div>
        )}
      </div>

      {results && activeSummary && (
        <>
          {/* Preset Leaderboard */}
          <div className="rounded-xl bg-[#101e2e] border border-[#223449] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[660px]">
                <thead>
                  <tr className="border-b border-[#223449] bg-[#0a1524] text-[11px] font-medium text-[#8ea3b9]">
                    <th className="py-2.5 px-4">Strategy Suite</th>
                    <th className="py-2.5 px-3 text-right">Trades</th>
                    <th className="py-2.5 px-3 text-right">Win %</th>
                    <th className="py-2.5 px-3 text-right">Net Return</th>
                    <th className="py-2.5 px-3 text-right">Profit Factor</th>
                    <th className="py-2.5 px-3 text-right">Max DD</th>
                    <th className="py-2.5 px-3 text-right">Sharpe*</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#223449]/70 text-xs font-mono tabular-nums">
                  {results.map((r, idx) => {
                    const isSelected = r.preset === activeSummary.preset;
                    const isCurrent = settings.strategyPreset === r.preset && settings.timeframe === timeframe;
                    return (
                      <tr
                        key={r.preset}
                        onClick={() => setSelectedPreset(r.preset)}
                        className={`h-[46px] cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#1a2e44]/75' : 'hover:bg-[#152538]'
                        }`}
                      >
                        <td className="px-4 py-2 font-sans font-semibold text-[#edf4fc] whitespace-nowrap">
                          <span className="text-[#f5c451] font-mono mr-2">#{idx + 1}</span>
                          {STRATEGY_PRESETS[r.preset].short}
                        </td>
                        <td className="px-3 py-2 text-right text-[#dce8f5]">{r.totalTrades}</td>
                        <td className="px-3 py-2 text-right text-[#dce8f5]">{r.winRate.toFixed(1)}%</td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            r.netReturnPct > 0 ? 'text-[#20c997]' : r.netReturnPct < 0 ? 'text-[#ff5968]' : 'text-[#8ea3b9]'
                          }`}
                        >
                          {formatPct(r.netReturnPct)}
                        </td>
                        <td className="px-3 py-2 text-right text-[#dce8f5]">
                          {r.profitFactor === null ? '--' : !Number.isFinite(r.profitFactor) ? '∞' : r.profitFactor.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-[#ff8a96]">
                          -{r.maxDrawdownPct.toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 text-right text-[#dce8f5]">{r.sharpeEstimate.toFixed(2)}</td>
                        <td className="px-4 py-2 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onApplyPreset(r.preset, timeframe);
                            }}
                            disabled={isCurrent}
                            className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-sans font-bold transition-colors whitespace-nowrap ${
                              isCurrent
                                ? 'bg-[#0d1928] text-[#20c997] cursor-default inline-flex items-center gap-1'
                                : 'bg-[#f5c451] text-[#0b1320] hover:bg-[#ffd270]'
                            }`}
                          >
                            {isCurrent ? (
                              <>
                                <Check className="h-3 w-3" /> Active
                              </>
                            ) : (
                              'Apply'
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Equity Curve & Recent Simulated Trades */}
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-4">
            <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#edf4fc]">
                    {STRATEGY_PRESETS[activeSummary.preset].short} · Equity Curve
                  </h3>
                  <p className="text-[11px] text-[#8ea3b9] font-mono">
                    {activeSummary.symbol} ({activeSummary.timeframe}) · {activeSummary.barsTested} bars tested
                  </p>
                </div>
                <span
                  className={`text-sm font-mono font-bold tabular-nums ${
                    activeSummary.netPnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'
                  }`}
                >
                  {formatSignedMoney(activeSummary.netPnl)}
                </span>
              </div>

              {equitySvgPath && (
                <svg viewBox="0 0 600 130" className="w-full h-[140px] rounded-lg bg-[#07111e] border border-[#223449]">
                  <path
                    d={equitySvgPath.d}
                    fill="none"
                    stroke={equitySvgPath.last >= equitySvgPath.start ? '#20c997' : '#ff5968'}
                    strokeWidth="2.2"
                  />
                </svg>
              )}

              <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                <div className="rounded-lg bg-[#0d1928] p-2.5">
                  <p className="text-[10px] font-sans text-[#8ea3b9]">Expectancy</p>
                  <p className="font-semibold text-[#edf4fc] mt-0.5">
                    {formatSignedMoney(activeSummary.expectancy)}/trade
                  </p>
                </div>
                <div className="rounded-lg bg-[#0d1928] p-2.5">
                  <p className="text-[10px] font-sans text-[#8ea3b9]">Wins / Losses</p>
                  <p className="font-semibold text-[#edf4fc] mt-0.5">
                    {activeSummary.wins}W / {activeSummary.losses}L
                  </p>
                </div>
                <div className="rounded-lg bg-[#0d1928] p-2.5">
                  <p className="text-[10px] font-sans text-[#8ea3b9]">Ending Equity</p>
                  <p className="font-semibold text-[#edf4fc] mt-0.5">
                    {formatMoney(activeSummary.equityCurve[activeSummary.equityCurve.length - 1] ?? 0)}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-[#edf4fc]">Simulated Trades ({activeSummary.trades.length} shown)</h3>
              {activeSummary.trades.length === 0 ? (
                <p className="text-xs text-[#8ea3b9] py-6 text-center">
                  No signals met strict entry filters in this window. Try a lower Bot Mode or different timeframe.
                </p>
              ) : (
                <div className="max-h-[210px] overflow-y-auto divide-y divide-[#223449]/70 text-xs font-mono tabular-nums">
                  {activeSummary.trades.map((t, i) => (
                    <div key={`${t.entryTime}-${i}`} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className={t.side === 'BUY' ? 'text-[#20c997] font-bold' : 'text-[#ff5968] font-bold'}>
                          {t.side}
                        </span>{' '}
                        <span className="text-[#8ea3b9] text-[10.5px]">
                          {formatPrice(t.entry)} → {formatPrice(t.exit)} · {t.reason}
                        </span>
                      </div>
                      <span className={t.pnl >= 0 ? 'text-[#20c997] font-semibold shrink-0' : 'text-[#ff5968] font-semibold shrink-0'}>
                        {formatSignedMoney(t.pnl)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-[#8ea3b9]">
            *Simulated walk-forward test on closed candles only (no look-ahead). Past candle performance does not guarantee future live results.
          </p>
        </>
      )}
    </div>
  );
}

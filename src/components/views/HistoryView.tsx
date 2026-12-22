import {Download, Search} from 'lucide-react';
import {useMemo, useState} from 'react';
import {computePerformanceStats} from '../../lib/algo';
import {
  formatDateTime,
  formatLotSize,
  formatMoney,
  formatPct,
  formatPrice,
  formatSignedMoney,
} from '../../lib/format';
import {getInstrumentMeta} from '../../lib/instruments';
import type {EquityPoint, TradeHistoryEntry} from '../../types';
import {EquityCurveChart} from '../EquityCurveChart';

type HistoryFilter = 'ALL' | 'WIN' | 'LOSS';

interface HistoryViewProps {
  startingBalance: number;
  history: TradeHistoryEntry[];
  equityCurve: EquityPoint[];
  onDownloadCsv: () => void;
}

export function HistoryView({
  startingBalance,
  history,
  equityCurve,
  onDownloadCsv,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [search, setSearch] = useState('');

  const stats = useMemo(
    () => computePerformanceStats(startingBalance, history, equityCurve),
    [startingBalance, history, equityCurve],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return history.filter((item) => {
      if (q && !item.symbol.includes(q) && !item.reason.toUpperCase().includes(q)) return false;
      if (filter === 'WIN') return item.pnl >= 0;
      if (filter === 'LOSS') return item.pnl < 0;
      return true;
    });
  }, [history, filter, search]);

  const profitFactorLabel =
    stats.profitFactor === null
      ? '--'
      : Number.isFinite(stats.profitFactor)
        ? stats.profitFactor.toFixed(2)
        : '∞';

  return (
    <div className="space-y-4">
      {/* Performance Stats + Equity Curve */}
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#edf4fc]">Equity Curve & Performance</h2>
            <p className="text-xs text-[#8ea3b9] mt-0.5">
              Baseline {formatMoney(startingBalance)} · {stats.totalTrades} completed paper trades
            </p>
          </div>
          <button
            type="button"
            onClick={onDownloadCsv}
            disabled={history.length === 0}
            className="min-h-[40px] inline-flex items-center gap-2 px-4 rounded-lg bg-[#152538] border border-[#2e455f] text-xs font-semibold text-[#edf4fc] hover:bg-[#1c3048] transition-colors disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </button>
        </div>

        <EquityCurveChart points={equityCurve} startingBalance={startingBalance} />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-3 border-t border-[#223449]">
          <div>
            <p className="text-xs text-[#8ea3b9]">Win rate</p>
            <p className="mt-1 text-base font-mono font-bold tabular-nums text-[#edf4fc]">
              {stats.totalTrades > 0 ? `${stats.winRate.toFixed(1)}%` : '--'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Realized P/L</p>
            <p
              className={`mt-1 text-base font-mono font-bold tabular-nums ${
                stats.totalRealizedPnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'
              }`}
            >
              {formatSignedMoney(stats.totalRealizedPnl)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Profit factor</p>
            <p className="mt-1 text-base font-mono font-bold tabular-nums text-[#edf4fc]">
              {profitFactorLabel}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Avg win</p>
            <p className="mt-1 text-base font-mono font-bold tabular-nums text-[#20c997]">
              {stats.avgWin > 0 ? formatMoney(stats.avgWin) : '$0.00'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Avg loss</p>
            <p className="mt-1 text-base font-mono font-bold tabular-nums text-[#ff5968]">
              {stats.avgLoss > 0 ? `-${formatMoney(stats.avgLoss)}` : '$0.00'}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#8ea3b9]">Max drawdown</p>
            <p className="mt-1 text-base font-mono font-bold tabular-nums text-[#edf4fc]">
              {stats.maxDrawdown > 0 ? `${stats.maxDrawdownPct.toFixed(2)}%` : '0.00%'}
            </p>
          </div>
        </div>
      </div>

      {/* Trade History Ledger */}
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-[#223449]">
          <div className="flex items-center gap-1">
            {(['ALL', 'WIN', 'LOSS'] as HistoryFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-[#1b3047] text-[#f5c451]'
                    : 'text-[#8ea3b9] hover:text-[#edf4fc] hover:bg-[#152538]'
                }`}
              >
                {key === 'ALL' ? 'All trades' : key === 'WIN' ? 'Wins' : 'Losses'}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="h-3.5 w-3.5 text-[#8ea3b9] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol or reason…"
              className="min-h-[38px] w-full rounded-lg bg-[#0d1928] border border-[#223449] pl-8 pr-3 text-xs text-[#edf4fc] placeholder:text-[#6f859c] focus:outline-none focus:border-[#f5c451]"
            />
          </div>
        </div>

        {history.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-semibold text-[#edf4fc]">No completed trades yet</p>
            <p className="mt-1 text-xs text-[#8ea3b9]">
              Closed paper positions will appear here along with your live equity curve and statistics.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-10 px-6 text-center">
            <p className="text-xs text-[#8ea3b9]">No trades match this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="border-b border-[#223449] bg-[#0a1524] text-[11px] font-medium text-[#8ea3b9]">
                  <th className="py-2.5 px-4">Market</th>
                  <th className="py-2.5 px-3">Side</th>
                  <th className="py-2.5 px-3 text-right">Entry</th>
                  <th className="py-2.5 px-3 text-right">Exit</th>
                  <th className="py-2.5 px-3 text-right">Lot / Qty</th>
                  <th className="py-2.5 px-3 text-right">P/L</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-4 text-right">Closed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#223449]/70 text-xs font-mono tabular-nums">
                {filtered.map((h) => (
                  <tr key={h.id} className="h-[44px] hover:bg-[#152538] transition-colors">
                    <td className="px-4 py-2 font-semibold text-[#edf4fc]">{h.symbol}</td>
                    <td
                      className={`px-3 py-2 font-bold ${
                        h.side === 'BUY' ? 'text-[#20c997]' : 'text-[#ff5968]'
                      }`}
                    >
                      {h.side}
                    </td>
                    <td className="px-3 py-2 text-right text-[#8ea3b9]">{formatPrice(h.entry)}</td>
                    <td className="px-3 py-2 text-right text-[#edf4fc]">{formatPrice(h.exit)}</td>
                    <td className="px-3 py-2 text-right text-[#8ea3b9] whitespace-nowrap">
                      {(() => {
                        const meta = getInstrumentMeta(h.symbol);
                        return (
                          <>
                            <span className="text-[#edf4fc] font-medium">
                              {formatLotSize(h.qty, meta.category, h.symbol, meta.unit)}
                            </span>{' '}
                            <span className="text-[10.5px] opacity-75">
                              ({h.qty.toFixed(meta.category === 'stocks' ? 3 : 5)})
                            </span>
                          </>
                        );
                      })()}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        h.pnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'
                      }`}
                    >
                      {formatSignedMoney(h.pnl)}{' '}
                      <span className="font-normal opacity-80">({formatPct(h.pnlPct)})</span>
                    </td>
                    <td className="px-3 py-2 text-[#8ea3b9] font-sans">{h.reason}</td>
                    <td className="px-4 py-2 text-right text-[#8ea3b9] whitespace-nowrap">
                      {formatDateTime(h.closedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

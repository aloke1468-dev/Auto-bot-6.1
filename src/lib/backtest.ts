import {analyse, calcEffectiveStopMovePct, mean, resolveEffectiveSlTp} from './algo';
import type {
  BacktestSummary,
  BacktestTrade,
  BotSettings,
  Candle,
  StrategyPreset,
  Timeframe,
  TradeSide,
} from '../types';

export const ALL_STRATEGY_PRESETS: StrategyPreset[] = [
  'QUANT_MTF',
  'PRO_TREND',
  'SCALP_MOMENTUM',
  'SWING_REVERSION',
  'CLASSIC',
];

export interface BacktestOptions {
  symbol: string;
  timeframe: Timeframe;
  preset: StrategyPreset;
  settings: BotSettings;
  feePctPerSide?: number; // e.g. 0.05% realistic maker/taker simulation
  initialEquity?: number;
}

/**
 * Deterministic walk-forward backtester running on real fetched candles.
 * Evaluates closed-bar signals only (no look-ahead bias) with intra-bar SL/TP
 * execution favoring stop-loss first when both levels touch inside one bar.
 */
export function runStrategyBacktest(candles: Candle[], opts: BacktestOptions): BacktestSummary {
  const startEquity = Math.max(100, opts.initialEquity ?? opts.settings.startBalance ?? 1000);
  const feeRate = Math.max(0, opts.feePctPerSide ?? 0.05) / 100;
  const warmup = 58;

  if (candles.length <= warmup + 2) {
    return {
      preset: opts.preset,
      symbol: opts.symbol,
      timeframe: opts.timeframe,
      barsTested: Math.max(0, candles.length - warmup),
      totalTrades: 0,
      wins: 0,
      losses: 0,
      winRate: 0,
      netPnl: 0,
      netReturnPct: 0,
      profitFactor: null,
      maxDrawdownPct: 0,
      sharpeEstimate: 0,
      expectancy: 0,
      equityCurve: [startEquity],
      trades: [],
    };
  }

  let equity = startEquity;
  let peakEquity = startEquity;
  let maxDrawdownPct = 0;
  const equityCurve: number[] = [startEquity];
  const trades: BacktestTrade[] = [];
  const barReturns: number[] = [];

  let open: {
    side: TradeSide;
    entry: number;
    entryIdx: number;
    entryTime: number;
    margin: number;
    qty: number;
    slPct: number;
    tpPct: number;
    peakMovePct: number;
    stopOverridePct?: number;
    breakEvenArmed: boolean;
  } | null = null;

  for (let i = warmup; i < candles.length; i += 1) {
    const bar = candles[i];
    const prevEquity = equity;

    if (open) {
      // Conservative intra-bar check: evaluate favorable peak & adverse low
      const favMove =
        open.side === 'BUY'
          ? ((bar.h - open.entry) / open.entry) * 100
          : ((open.entry - bar.l) / open.entry) * 100;
      const advMove =
        open.side === 'BUY'
          ? ((bar.l - open.entry) / open.entry) * 100
          : ((open.entry - bar.h) / open.entry) * 100;

      const evalState = calcEffectiveStopMovePct(
        {
          id: 'bt',
          symbol: opts.symbol,
          side: open.side,
          entry: open.entry,
          amount: open.margin,
          qty: open.qty,
          openedAt: open.entryTime,
          peakMovePct: open.peakMovePct,
          stopOverridePct: open.stopOverridePct,
          breakEvenArmed: open.breakEvenArmed,
        },
        open.slPct,
        opts.settings.breakEvenTrigger,
        opts.settings.trailingStop,
      );

      let exitMovePct: number | null = null;
      let reason = '';

      // Stop-first conservative rule when both sides touch within the same candle
      if (advMove <= evalState.stopMovePct) {
        exitMovePct = evalState.stopMovePct;
        reason = evalState.trailingActive
          ? 'TRAILING STOP'
          : evalState.breakEvenArmed
            ? 'BREAK-EVEN'
            : 'STOP LOSS';
      } else if (favMove >= open.tpPct) {
        exitMovePct = open.tpPct;
        reason = 'TAKE PROFIT';
      } else {
        open.peakMovePct = Math.max(open.peakMovePct, favMove);
        const updated = calcEffectiveStopMovePct(
          {
            id: 'bt',
            symbol: opts.symbol,
            side: open.side,
            entry: open.entry,
            amount: open.margin,
            qty: open.qty,
            openedAt: open.entryTime,
            peakMovePct: open.peakMovePct,
            stopOverridePct: open.stopOverridePct,
            breakEvenArmed: open.breakEvenArmed,
          },
          open.slPct,
          opts.settings.breakEvenTrigger,
          opts.settings.trailingStop,
        );
        open.stopOverridePct = updated.hasOverride ? updated.stopMovePct : undefined;
        open.breakEvenArmed = updated.breakEvenArmed;
      }

      if (exitMovePct !== null) {
        const exitPrice =
          open.side === 'BUY'
            ? open.entry * (1 + exitMovePct / 100)
            : open.entry * (1 - exitMovePct / 100);
        const grossPnl = open.margin * (exitMovePct / 100);
        const fees = open.margin * feeRate * 2;
        const netPnl = grossPnl - fees;
        equity = Math.max(0, equity + netPnl);

        trades.push({
          entryTime: open.entryTime,
          exitTime: bar.t,
          side: open.side,
          entry: open.entry,
          exit: exitPrice,
          pnl: netPnl,
          pnlPct: exitMovePct - feeRate * 200,
          reason,
          barsHeld: i - open.entryIdx,
        });
        open = null;
      }
    }

    if (!open && i < candles.length - 1) {
      // Slice strictly up to `i` (index `i` acts as forming bar, `i-1` as last closed)
      const sliceStart = Math.max(0, i - 105);
      const windowCandles = candles.slice(sliceStart, i + 1);
      const result = analyse(windowCandles, opts.settings.botMode, opts.timeframe, opts.preset);

      if (result.signal === 'BUY' || result.signal === 'SELL') {
        const slTp = resolveEffectiveSlTp(opts.settings, result);
        const riskPct = Math.max(0.1, Math.min(2, opts.settings.risk));
        const rawMargin = (equity * riskPct) / Math.max(0.25, slTp.slPct);
        const margin = Math.min(equity, Math.max(5, Math.min(opts.settings.maxOrder, rawMargin)));
        if (margin >= 5 && bar.o > 0) {
          open = {
            side: result.signal,
            entry: bar.o,
            entryIdx: i,
            entryTime: bar.t,
            margin,
            qty: margin / bar.o,
            slPct: slTp.slPct,
            tpPct: slTp.tpPct,
            peakMovePct: 0,
            breakEvenArmed: false,
          };
        }
      }
    }

    equityCurve.push(equity);
    if (equity > peakEquity) peakEquity = equity;
    const ddPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
    barReturns.push(prevEquity > 0 ? (equity - prevEquity) / prevEquity : 0);
  }

  // Mark-to-market close at end of sample window
  if (open) {
    const lastClose = candles[candles.length - 1].c;
    const movePct =
      open.side === 'BUY'
        ? ((lastClose - open.entry) / open.entry) * 100
        : ((open.entry - lastClose) / open.entry) * 100;
    const grossPnl = open.margin * (movePct / 100);
    const fees = open.margin * feeRate * 2;
    const netPnl = grossPnl - fees;
    equity = Math.max(0, equity + netPnl);
    trades.push({
      entryTime: open.entryTime,
      exitTime: candles[candles.length - 1].t,
      side: open.side,
      entry: open.entry,
      exit: lastClose,
      pnl: netPnl,
      pnlPct: movePct - feeRate * 200,
      reason: 'END OF DATA',
      barsHeld: candles.length - 1 - open.entryIdx,
    });
    equityCurve[equityCurve.length - 1] = equity;
  }

  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl < 0);
  const grossProfit = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const netPnl = equity - startEquity;
  const winRate = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : null;
  const expectancy = trades.length > 0 ? netPnl / trades.length : 0;

  // Approximate trade-level Sharpe ratio
  const avgRet = mean(barReturns);
  const variance =
    barReturns.length > 1
      ? barReturns.reduce((s, r) => s + (r - avgRet) * (r - avgRet), 0) / (barReturns.length - 1)
      : 0;
  const stdRet = Math.sqrt(variance);
  const barsPerYear =
    opts.timeframe === '1m'
      ? 525600
      : opts.timeframe === '5m'
        ? 105120
        : opts.timeframe === '15m'
          ? 35040
          : opts.timeframe === '1h'
            ? 8760
            : opts.timeframe === '4h'
              ? 2190
              : opts.timeframe === '1d'
                ? 365
                : opts.timeframe === '1w'
                  ? 52
                  : 12;
  const sharpeEstimate = stdRet > 1e-9 ? (avgRet / stdRet) * Math.sqrt(barsPerYear) : 0;

  return {
    preset: opts.preset,
    symbol: opts.symbol,
    timeframe: opts.timeframe,
    barsTested: candles.length - warmup,
    totalTrades: trades.length,
    wins: wins.length,
    losses: losses.length,
    winRate,
    netPnl,
    netReturnPct: (netPnl / startEquity) * 100,
    profitFactor,
    maxDrawdownPct,
    sharpeEstimate: Number.isFinite(sharpeEstimate) ? Number(sharpeEstimate.toFixed(2)) : 0,
    expectancy,
    equityCurve,
    trades: trades.slice(-25).reverse(),
  };
}

export function compareAllPresets(
  candles: Candle[],
  symbol: string,
  timeframe: Timeframe,
  settings: BotSettings,
  feePctPerSide = 0.05,
): BacktestSummary[] {
  return ALL_STRATEGY_PRESETS.map((preset) =>
    runStrategyBacktest(candles, {symbol, timeframe, preset, settings, feePctPerSide}),
  ).sort((a, b) => {
    // Rank by Net Return first, then Profit Factor / Win Rate
    if (Math.abs(b.netReturnPct - a.netReturnPct) > 0.01) return b.netReturnPct - a.netReturnPct;
    return b.winRate - a.winRate;
  });
}

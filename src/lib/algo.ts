import type {
  AnalysisResult,
  BotMode,
  BotSettings,
  Candle,
  EquityPoint,
  MarketRegime,
  ModeRule,
  PerformanceStats,
  Position,
  QuantMetrics,
  SignalCheck,
  StrategyPreset,
  Timeframe,
  TradeHistoryEntry,
} from '../types';

export const DEFAULT_COINS: string[] = [
  'BTCUSDT',
  'ETHUSDT',
  'BNBUSDT',
  'SOLUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'ADAUSDT',
  'AVAXUSDT',
  'DOTUSDT',
  'LINKUSDT',
  'LTCUSDT',
  'BCHUSDT',
  'TRXUSDT',
  'ETCUSDT',
  'XLMUSDT',
  'NEARUSDT',
  'UNIUSDT',
  'APTUSDT',
  'SUIUSDT',
  'FILUSDT',
  'ATOMUSDT',
  'OPUSDT',
  'ARBUSDT',
  'SHIBUSDT',
  'PAXGUSDT',
  'XAUTUSDT',
];

export const MODE_RULES: Record<BotMode, ModeRule> = {
  SUPER: {
    label: 'Super Mode',
    description: 'High-conviction momentum entries with moderate trend filtering.',
    threshold: 75,
    minAdx: 18,
  },
  AGGRESSIVE: {
    label: 'Aggressive Mode',
    description: 'Lower confirmation threshold for more frequent simulated entries.',
    threshold: 65,
    minAdx: 15,
  },
  BALANCED: {
    label: 'Balanced Mode',
    description: 'Default equilibrium between signal frequency and trend strength.',
    threshold: 80,
    minAdx: 20,
  },
  FOCUS: {
    label: 'Profit Focus Mode',
    description: 'Strictest alignment rules requiring strong trend confirmation.',
    threshold: 90,
    minAdx: 25,
  },
};

export const STRATEGY_PRESETS: Record<
  StrategyPreset,
  {label: string; short: string; description: string; indicators: string}
> = {
  QUANT_MTF: {
    label: 'Quant Institutional (MTF + SMC)',
    short: 'Quant MTF+SMC',
    description: 'Combines market regime detection, liquidity sweeps, FVG imbalances, order-flow delta & ATR stops.',
    indicators: 'Regime · SMC Sweep/FVG · VWAP · Supertrend · Order Flow · ADX · Z-Score',
  },
  PRO_TREND: {
    label: 'Pro Confluence (Recommended)',
    short: 'Pro Confluence',
    description: 'Institutional trend-following suite used by pro desk traders.',
    indicators: 'EMA 9/21/50 · VWAP · Supertrend · ADX/DI · RSI 14 · MACD · BB',
  },
  SCALP_MOMENTUM: {
    label: 'Scalp Momentum',
    short: 'Scalp Momentum',
    description: 'Fast momentum & VWAP alignment tuned for 1m and 5m swings.',
    indicators: 'EMA 9/21 · VWAP · Supertrend · RSI 14 · MACD slope · Volume',
  },
  SWING_REVERSION: {
    label: 'Bollinger Mean Reversion',
    short: 'Mean Reversion',
    description: 'Buys oversold lower-band turns and sells upper-band exhaustion.',
    indicators: 'Bollinger (20,2) · Wilder RSI 14 · MACD turn · Volume',
  },
  CLASSIC: {
    label: 'Classic 6-Check',
    short: 'Classic',
    description: 'Core Wilder RSI, ADX, EMA ribbon, MACD slope, volume & no-chase.',
    indicators: 'EMA 9/21/50 · RSI 14 · MACD · ADX/DI · Volume',
  },
};

export const REGIME_LABELS: Record<MarketRegime, string> = {
  TRENDING_BULL: 'Bull Trend',
  TRENDING_BEAR: 'Bear Trend',
  SQUEEZE: 'BB Squeeze',
  HIGH_VOL_CHOP: 'High-Vol Chop',
  RANGING: 'Ranging',
};

export const DEFAULT_QUANT_METRICS: QuantMetrics = {
  regime: 'RANGING',
  regimeLabel: 'Ranging',
  zScore: 0,
  bbSqueeze: false,
  bbPercentile: 50,
  liquiditySweep: 'NONE',
  fvgSignal: 'NONE',
  orderFlowDelta: 0,
  atrRatio: 1,
  recommendedSlPct: 1.0,
  recommendedTpPct: 1.5,
};

/**
 * Computes institutional quantitative metrics from closed candles:
 * market regime, Bollinger squeeze percentile, Z-score, SMC liquidity sweep,
 * 3-bar Fair Value Gap (FVG), order-flow delta proxy, and ATR ratio.
 */
export function computeQuantMetrics(
  done: Candle[],
  closes: number[],
  bbUpper: number,
  bbMid: number,
  bbLower: number,
  dx: number,
  plusDI: number,
  minusDI: number,
  e9: number,
  e21: number,
  e50: number,
  atrVal: number,
  atrPct: number,
  atrSlMult = 1.5,
  atrTpMult = 2.5,
): QuantMetrics {
  if (done.length < 30 || closes.length < 30) {
    return {...DEFAULT_QUANT_METRICS};
  }
  const last = done[done.length - 1];
  const prev = done[done.length - 2];
  const prev2 = done[done.length - 3];

  // Z-score relative to 20-period mean & std dev
  const stdDev = Math.max(1e-9, (bbUpper - bbMid) / 2);
  const zScore = (last.c - bbMid) / stdDev;

  // Bollinger Bandwidth percentile across last 30 bars
  const widths: number[] = [];
  for (let idx = Math.max(20, closes.length - 30); idx <= closes.length; idx += 1) {
    const slice = closes.slice(idx - 20, idx);
    const avg = mean(slice);
    if (avg <= 0) continue;
    const sq = slice.reduce((s, v) => s + (v - avg) * (v - avg), 0);
    const sd = Math.sqrt(sq / 20);
    widths.push(((4 * sd) / avg) * 100);
  }
  const currentWidth = widths[widths.length - 1] ?? 0;
  const belowCount = widths.filter((w) => w <= currentWidth).length;
  const bbPercentile = widths.length > 0 ? Math.round((belowCount / widths.length) * 100) : 50;
  const bbSqueeze = widths.length >= 10 && bbPercentile <= 25;

  // ATR spike ratio vs rolling simple average TR of previous 20 bars
  const trSamples: number[] = [];
  for (let i = Math.max(1, done.length - 25); i < done.length - 1; i += 1) {
    trSamples.push(
      Math.max(
        done[i].h - done[i].l,
        Math.abs(done[i].h - done[i - 1].c),
        Math.abs(done[i].l - done[i - 1].c),
      ),
    );
  }
  const avgTr = mean(trSamples);
  const atrRatio = avgTr > 0 ? atrVal / avgTr : 1;

  // Smart Money Concepts: Liquidity Sweep of prior 20-bar swing high/low with close reclamation
  const lookback = done.slice(-22, -2);
  let liquiditySweep: QuantMetrics['liquiditySweep'] = 'NONE';
  if (lookback.length >= 10) {
    const swingLow = Math.min(...lookback.map((c) => c.l));
    const swingHigh = Math.max(...lookback.map((c) => c.h));
    if (last.l < swingLow && last.c > swingLow && last.c >= last.o) {
      liquiditySweep = 'BULL_SWEEP';
    } else if (last.h > swingHigh && last.c < swingHigh && last.c <= last.o) {
      liquiditySweep = 'BEAR_SWEEP';
    } else if (prev && prev.l < swingLow && prev.c > swingLow && last.c > prev.c) {
      liquiditySweep = 'BULL_SWEEP';
    } else if (prev && prev.h > swingHigh && prev.c < swingHigh && last.c < prev.c) {
      liquiditySweep = 'BEAR_SWEEP';
    }
  }

  // Smart Money Concepts: 3-candle Fair Value Gap (FVG / Imbalance)
  let fvgSignal: QuantMetrics['fvgSignal'] = 'NONE';
  if (prev2 && prev) {
    if (last.l > prev2.h && prev.c > prev.o) {
      fvgSignal = 'BULL_FVG';
    } else if (last.h < prev2.l && prev.c < prev.o) {
      fvgSignal = 'BEAR_FVG';
    }
  }

  // Order-flow delta proxy: Close Location Value (CLV) weighted by volume over last 5 bars
  const recent5 = done.slice(-5);
  let weightedDelta = 0;
  let totalVol = 0;
  for (const bar of recent5) {
    const range = Math.max(1e-9, bar.h - bar.l);
    const clv = ((bar.c - bar.l) - (bar.h - bar.c)) / range; // -1 to +1
    const w = bar.v > 0 ? bar.v : 1;
    weightedDelta += clv * w;
    totalVol += w;
  }
  const orderFlowDelta = totalVol > 0 ? Math.round((weightedDelta / totalVol) * 100) : 0;

  // Market Regime Classifier
  let regime: MarketRegime = 'RANGING';
  if (atrRatio >= 2.1) {
    regime = 'HIGH_VOL_CHOP';
  } else if (bbSqueeze) {
    regime = 'SQUEEZE';
  } else if (dx >= 22 && plusDI > minusDI && e9 > e21 && e21 >= e50 * 0.999) {
    regime = 'TRENDING_BULL';
  } else if (dx >= 22 && minusDI > plusDI && e9 < e21 && e21 <= e50 * 1.001) {
    regime = 'TRENDING_BEAR';
  } else {
    regime = 'RANGING';
  }

  // Recommended dynamic volatility-adjusted SL/TP percentages (bounded safely)
  const rawSl = Math.max(0.25, Math.min(8, atrPct * Math.max(0.5, atrSlMult)));
  const rawTp = Math.max(0.45, Math.min(20, atrPct * Math.max(0.8, atrTpMult)));

  return {
    regime,
    regimeLabel: REGIME_LABELS[regime],
    zScore,
    bbSqueeze,
    bbPercentile,
    liquiditySweep,
    fvgSignal,
    orderFlowDelta,
    atrRatio,
    recommendedSlPct: Number(rawSl.toFixed(2)),
    recommendedTpPct: Number(Math.max(rawTp, rawSl * 1.25).toFixed(2)),
  };
}

/**
 * Classifies higher-timeframe directional bias using EMA 21/50 + Supertrend.
 */
export function classifyHigherTimeframeTrend(candles: Candle[]): 'BULL' | 'BEAR' | 'NEUTRAL' {
  const done = candles.slice(0, -1);
  if (done.length < 30) return 'NEUTRAL';
  const closes = done.map((c) => c.c);
  const lastClose = closes[closes.length - 1];
  const e21 = ema(closes, 21);
  const e50 = closes.length >= 50 ? ema(closes, 50) : e21;
  const st = supertrendSeries(done, 10, 3);
  const stDir = st.dirs[st.dirs.length - 1];

  if (lastClose >= e21 && e21 >= e50 * 0.999 && stDir === 'UP') return 'BULL';
  if (lastClose <= e21 && e21 <= e50 * 1.001 && stDir === 'DOWN') return 'BEAR';
  if (lastClose > e50 && stDir === 'UP') return 'BULL';
  if (lastClose < e50 && stDir === 'DOWN') return 'BEAR';
  return 'NEUTRAL';
}

export function getHigherTimeframe(tf: Timeframe): Timeframe {
  if (tf === '1m') return '5m';
  if (tf === '5m') return '15m';
  if (tf === '15m') return '1h';
  if (tf === '1h') return '4h';
  if (tf === '4h') return '1d';
  if (tf === '1d') return '1w';
  return '1M';
}

/**
 * Fractional (Half) Kelly risk percentage derived from closed trade history.
 * Falls back safely to default risk when fewer than 8 closed trades exist.
 */
export function calcKellyRiskPct(history: TradeHistoryEntry[], fallbackRisk = 0.5): number {
  const closed = history.slice(0, 60);
  if (closed.length < 8) return Math.max(0.2, Math.min(2, fallbackRisk));
  const wins = closed.filter((t) => t.pnl > 0);
  const losses = closed.filter((t) => t.pnl < 0);
  if (wins.length === 0 || losses.length === 0) return Math.max(0.2, Math.min(1.0, fallbackRisk));
  const winProb = wins.length / closed.length;
  const avgWin = mean(wins.map((t) => t.pnl));
  const avgLoss = Math.abs(mean(losses.map((t) => t.pnl)));
  if (avgLoss <= 0) return 0.5;
  const payoffRatio = avgWin / avgLoss;
  const fullKelly = winProb - (1 - winProb) / payoffRatio;
  if (fullKelly <= 0) return 0.2; // defensive minimum during negative expectancy
  const halfKellyPct = fullKelly * 50; // fractional half-kelly scaled to % risk
  return Math.max(0.2, Math.min(2.0, Number(halfKellyPct.toFixed(2))));
}

/**
 * Evaluates portfolio daily drawdown and consecutive loss streak circuit breakers.
 */
export function calcCircuitBreakerState(
  history: TradeHistoryEntry[],
  referenceBalance: number,
  dailyLossLimitPct: number,
  maxLossStreak: number,
): {
  tripped: boolean;
  reason: string;
  todayPnl: number;
  todayPnlPct: number;
  lossStreak: number;
} {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const dayStartMs = startOfDay.getTime();
  const todayTrades = history.filter((t) => t.closedAt >= dayStartMs);
  const todayPnl = todayTrades.reduce((s, t) => s + t.pnl, 0);
  const base = Math.max(10, referenceBalance);
  const todayPnlPct = (todayPnl / base) * 100;

  let lossStreak = 0;
  for (const t of history) {
    if (t.pnl < 0) lossStreak += 1;
    else if (t.pnl > 0) break;
  }

  if (dailyLossLimitPct > 0 && todayPnlPct <= -Math.abs(dailyLossLimitPct)) {
    return {
      tripped: true,
      reason: `Daily loss limit hit (${todayPnlPct.toFixed(2)}% ≤ -${dailyLossLimitPct.toFixed(1)}%)`,
      todayPnl,
      todayPnlPct,
      lossStreak,
    };
  }
  if (maxLossStreak > 0 && lossStreak >= maxLossStreak) {
    return {
      tripped: true,
      reason: `Consecutive loss guard (${lossStreak} losses in a row)`,
      todayPnl,
      todayPnlPct,
      lossStreak,
    };
  }
  return {
    tripped: false,
    reason: '',
    todayPnl,
    todayPnlPct,
    lossStreak,
  };
}

/**
 * Resolves effective SL% and TP% respecting static % mode or dynamic ATR multipliers.
 */
export function resolveEffectiveSlTp(
  settings: Pick<BotSettings, 'slTpMode' | 'sl' | 'tp' | 'atrSlMult' | 'atrTpMult'>,
  analysis?: AnalysisResult | null,
): {slPct: number; tpPct: number; source: 'atr' | 'pct'} {
  if (settings.slTpMode === 'atr' && analysis && analysis.atrPct > 0) {
    const slPct = Math.max(0.25, Math.min(8, Number((analysis.atrPct * settings.atrSlMult).toFixed(2))));
    const tpPct = Math.max(0.45, Math.min(20, Number((analysis.atrPct * settings.atrTpMult).toFixed(2))));
    return {
      slPct,
      tpPct: Math.max(tpPct, Number((slPct * 1.2).toFixed(2))),
      source: 'atr',
    };
  }
  return {
    slPct: Math.max(0.1, settings.sl),
    tpPct: Math.max(0.1, settings.tp),
    source: 'pct',
  };
}

export function mean(values: number[]): number {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
}

export function ema(values: number[], period: number): number {
  if (values.length < period) return 0;
  let value = values.slice(0, period).reduce((sum, v) => sum + v, 0) / period;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    value = values[i] * k + value * (1 - k);
  }
  return value;
}

export function emaSeries(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return result;
  let value = values.slice(0, period).reduce((sum, v) => sum + v, 0) / period;
  result[period - 1] = value;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i += 1) {
    value = values[i] * k + value * (1 - k);
    result[i] = value;
  }
  return result;
}

/**
 * Standard Wilder's smoothed RSI (matches TradingView & Binance).
 */
export function rsi(values: number[], period = 14): number {
  if (values.length <= period) return 50;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period + 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

/**
 * Standard Wilder's smoothed ATR.
 */
export function atr(candles: Candle[], period = 14): number {
  if (candles.length <= period) return 0;
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    trs.push(
      Math.max(
        candles[i].h - candles[i].l,
        Math.abs(candles[i].h - candles[i - 1].c),
        Math.abs(candles[i].l - candles[i - 1].c),
      ),
    );
  }
  if (trs.length < period) return mean(trs);
  let value = mean(trs.slice(0, period));
  for (let i = period; i < trs.length; i += 1) {
    value = (value * (period - 1) + trs[i]) / period;
  }
  return value;
}

/**
 * True Wilder's smoothed ADX with directional indicators (+DI and -DI).
 * Filters out single-candle spikes that misled the old unsmoothed DX formula.
 */
export function adxWilder(
  candles: Candle[],
  period = 14,
): {adx: number; plusDI: number; minusDI: number} {
  if (candles.length < period * 2 + 1) {
    return {adx: 0, plusDI: 0, minusDI: 0};
  }

  const trList: number[] = [];
  const pdmList: number[] = [];
  const mdmList: number[] = [];

  for (let i = 1; i < candles.length; i += 1) {
    const up = candles[i].h - candles[i - 1].h;
    const down = candles[i - 1].l - candles[i].l;
    const tr = Math.max(
      candles[i].h - candles[i].l,
      Math.abs(candles[i].h - candles[i - 1].c),
      Math.abs(candles[i].l - candles[i - 1].c),
    );
    trList.push(tr);
    pdmList.push(up > down && up > 0 ? up : 0);
    mdmList.push(down > up && down > 0 ? down : 0);
  }

  let smoothTR = trList.slice(0, period).reduce((s, v) => s + v, 0);
  let smoothPDM = pdmList.slice(0, period).reduce((s, v) => s + v, 0);
  let smoothMDM = mdmList.slice(0, period).reduce((s, v) => s + v, 0);

  // Standard Wilder ADX computes the first DI/DX from the initial period sum
  let plusDI = smoothTR > 0 ? (smoothPDM / smoothTR) * 100 : 0;
  let minusDI = smoothTR > 0 ? (smoothMDM / smoothTR) * 100 : 0;
  const firstSum = plusDI + minusDI;
  const dxList: number[] = [
    firstSum > 0 ? (Math.abs(plusDI - minusDI) / firstSum) * 100 : 0,
  ];

  for (let i = period; i < trList.length; i += 1) {
    smoothTR = smoothTR - smoothTR / period + trList[i];
    smoothPDM = smoothPDM - smoothPDM / period + pdmList[i];
    smoothMDM = smoothMDM - smoothMDM / period + mdmList[i];

    plusDI = smoothTR > 0 ? (smoothPDM / smoothTR) * 100 : 0;
    minusDI = smoothTR > 0 ? (smoothMDM / smoothTR) * 100 : 0;
    const diSum = plusDI + minusDI;
    dxList.push(diSum > 0 ? (Math.abs(plusDI - minusDI) / diSum) * 100 : 0);
  }

  if (dxList.length < period) {
    return {adx: mean(dxList), plusDI, minusDI};
  }

  let smoothADX = mean(dxList.slice(0, period));
  for (let i = period; i < dxList.length; i += 1) {
    smoothADX = (smoothADX * (period - 1) + dxList[i]) / period;
  }

  return {adx: smoothADX, plusDI, minusDI};
}

/**
 * Standard full-series MACD (12, 26, 9) with previous histogram for momentum slope.
 */
export function macd(values: number[]): {
  line: number;
  sig: number;
  hist: number;
  prevHist: number;
} {
  const fast = emaSeries(values, 12);
  const slow = emaSeries(values, 26);
  const macdLine: number[] = [];

  for (let i = 0; i < values.length; i += 1) {
    if (fast[i] !== null && slow[i] !== null) {
      macdLine.push((fast[i] as number) - (slow[i] as number));
    }
  }

  if (macdLine.length < 10) {
    return {line: 0, sig: 0, hist: 0, prevHist: 0};
  }

  const sigSeries = emaSeries(macdLine, 9);
  const lastIdx = macdLine.length - 1;
  const prevIdx = lastIdx - 1;
  const line = macdLine[lastIdx];
  const sig = sigSeries[lastIdx] ?? line;
  const prevLine = macdLine[prevIdx];
  const prevSig = sigSeries[prevIdx] ?? prevLine;

  return {
    line,
    sig,
    hist: line - sig,
    prevHist: prevLine - prevSig,
  };
}

/**
 * Full-series Wilder RSI (14) for chart oscillator sub-pane.
 */
export function rsiSeries(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = values[i] - values[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i += 1) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? (avgGain === 0 ? 50 : 100) : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

/**
 * Full-series MACD (12, 26, 9) for chart sub-pane.
 */
export function macdSeries(values: number[]): {
  line: Array<number | null>;
  signal: Array<number | null>;
  hist: Array<number | null>;
} {
  const fast = emaSeries(values, 12);
  const slow = emaSeries(values, 26);
  const line: Array<number | null> = new Array(values.length).fill(null);
  const validLine: number[] = [];
  const validIdx: number[] = [];

  for (let i = 0; i < values.length; i += 1) {
    if (fast[i] !== null && slow[i] !== null) {
      const val = (fast[i] as number) - (slow[i] as number);
      line[i] = val;
      validLine.push(val);
      validIdx.push(i);
    }
  }

  const sigCompact = emaSeries(validLine, 9);
  const signal: Array<number | null> = new Array(values.length).fill(null);
  const hist: Array<number | null> = new Array(values.length).fill(null);

  for (let j = 0; j < validIdx.length; j += 1) {
    const idx = validIdx[j];
    const s = sigCompact[j];
    if (s !== null && line[idx] !== null) {
      signal[idx] = s;
      hist[idx] = (line[idx] as number) - s;
    }
  }
  return {line, signal, hist};
}

/**
 * Session-reset Volume-Weighted Average Price (resets each UTC calendar day).
 * Falls back to equal-weighted typical price when volume is unavailable.
 */
export function vwapSeries(candles: Candle[]): Array<number | null> {
  const out: Array<number | null> = new Array(candles.length).fill(null);
  if (candles.length === 0) return out;
  let lastDay = '';
  let cumPV = 0;
  let cumV = 0;
  let cumTP = 0;
  let count = 0;

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const day = new Date(c.t).toISOString().slice(0, 10);
    if (day !== lastDay) {
      lastDay = day;
      cumPV = 0;
      cumV = 0;
      cumTP = 0;
      count = 0;
    }
    const typical = (c.h + c.l + c.c) / 3;
    const vol = c.v > 0 ? c.v : 0;
    cumPV += typical * vol;
    cumV += vol;
    cumTP += typical;
    count += 1;
    out[i] = cumV > 0 ? cumPV / cumV : cumTP / count;
  }
  return out;
}

/**
 * Standard Bollinger Bands (20, 2).
 */
export function bollingerSeries(
  values: number[],
  period = 20,
  mult = 2,
): {
  upper: Array<number | null>;
  mid: Array<number | null>;
  lower: Array<number | null>;
} {
  const upper: Array<number | null> = new Array(values.length).fill(null);
  const mid: Array<number | null> = new Array(values.length).fill(null);
  const lower: Array<number | null> = new Array(values.length).fill(null);
  if (values.length < period) return {upper, mid, lower};

  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) sum += values[j];
    const avg = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const d = values[j] - avg;
      sq += d * d;
    }
    const sd = Math.sqrt(sq / period);
    mid[i] = avg;
    upper[i] = avg + mult * sd;
    lower[i] = avg - mult * sd;
  }
  return {upper, mid, lower};
}

/**
 * Supertrend indicator using Wilder ATR (default 10, 3.0 multiplier).
 * Returns trend value and direction ('UP' = bullish support, 'DOWN' = bearish resistance).
 */
export function supertrendSeries(
  candles: Candle[],
  period = 10,
  mult = 3,
): {values: Array<number | null>; dirs: Array<'UP' | 'DOWN' | null>} {
  const n = candles.length;
  const values: Array<number | null> = new Array(n).fill(null);
  const dirs: Array<'UP' | 'DOWN' | null> = new Array(n).fill(null);
  if (n <= period) return {values, dirs};

  const trs: number[] = [candles[0].h - candles[0].l];
  for (let i = 1; i < n; i += 1) {
    trs.push(
      Math.max(
        candles[i].h - candles[i].l,
        Math.abs(candles[i].h - candles[i - 1].c),
        Math.abs(candles[i].l - candles[i - 1].c),
      ),
    );
  }

  let atrVal = mean(trs.slice(0, period));
  let finalUpper = 0;
  let finalLower = 0;
  let trend: 'UP' | 'DOWN' = 'UP';

  for (let i = period; i < n; i += 1) {
    atrVal = (atrVal * (period - 1) + trs[i]) / period;
    const hl2 = (candles[i].h + candles[i].l) / 2;
    const basicUpper = hl2 + mult * atrVal;
    const basicLower = hl2 - mult * atrVal;

    if (i === period) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      trend = candles[i].c >= hl2 ? 'UP' : 'DOWN';
    } else {
      const prevClose = candles[i - 1].c;
      finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
      finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

      if (trend === 'UP' && candles[i].c < finalLower) {
        trend = 'DOWN';
      } else if (trend === 'DOWN' && candles[i].c > finalUpper) {
        trend = 'UP';
      }
    }

    dirs[i] = trend;
    values[i] = trend === 'UP' ? finalLower : finalUpper;
  }

  return {values, dirs};
}

export function analyse(
  candles: Candle[],
  botMode: BotMode,
  timeframe: Timeframe = '5m',
  strategyPreset: StrategyPreset = 'PRO_TREND',
): AnalysisResult {
  const rules = MODE_RULES[botMode] ?? MODE_RULES.BALANCED;
  const done = candles.slice(0, -1);
  const closes = done.map((c) => c.c);
  const liveCandle = candles[candles.length - 1];

  if (closes.length < 55) {
    return {
      signal: 'WAIT',
      buy: 0,
      sell: 0,
      r: 50,
      adx: 0,
      plusDI: 0,
      minusDI: 0,
      atr: 0,
      atrPct: 0,
      macdLine: 0,
      macdSig: 0,
      macdHist: 0,
      macdPrevHist: 0,
      macdRising: false,
      e9: 0,
      e21: 0,
      e50: 0,
      vwap: 0,
      supertrend: 0,
      supertrendDir: '--',
      bbUpper: 0,
      bbMid: 0,
      bbLower: 0,
      bbWidthPct: 0,
      strategyPreset,
      emaState: '--',
      volOK: false,
      atrOK: false,
      extendedBuy: false,
      extendedSell: false,
      checks: [],
      waitReason: 'Need at least 55 closed candles',
      price: done[done.length - 1]?.c ?? liveCandle?.c ?? 0,
      threshold: rules.threshold,
      minAdx: rules.minAdx,
      signalCandleTime: done[done.length - 1]?.t ?? 0,
      quant: {...DEFAULT_QUANT_METRICS},
    };
  }

  const e9 = ema(closes, 9);
  const e21 = ema(closes, 21);
  const e50 = ema(closes, 50);
  const r = rsi(closes, 14);
  const m = macd(closes);
  const {adx: dx, plusDI, minusDI} = adxWilder(done, 14);
  const at = atr(done, 14);
  const last = done[done.length - 1];
  const prev = done[done.length - 2];
  const vwapArr = vwapSeries(done);
  const vwapVal = vwapArr[vwapArr.length - 1] ?? last.c;
  const bbArr = bollingerSeries(closes, 20, 2);
  const bbUpper = bbArr.upper[bbArr.upper.length - 1] ?? last.c;
  const bbMid = bbArr.mid[bbArr.mid.length - 1] ?? last.c;
  const bbLower = bbArr.lower[bbArr.lower.length - 1] ?? last.c;
  const bbWidthPct = bbMid > 0 ? ((bbUpper - bbLower) / bbMid) * 100 : 0;
  const stArr = supertrendSeries(done, 10, 3);
  const stVal = stArr.values[stArr.values.length - 1] ?? last.c;
  const stDir = stArr.dirs[stArr.dirs.length - 1] ?? '--';
  const avgVol = mean(done.slice(-21, -1).map((c) => c.v));
  const volOK = avgVol > 0 && last.v >= avgVol * 0.85;
  const atrPct = last.c > 0 ? (at / last.c) * 100 : 0;
  // Timeframe-aware ATR floor so 1m Gold/stocks aren't permanently blocked by 5m/15m thresholds
  const minAtrPct =
    timeframe === '1m'
      ? 0.025
      : timeframe === '5m'
        ? 0.05
        : timeframe === '15m'
          ? 0.08
          : timeframe === '1h'
            ? 0.12
            : timeframe === '4h'
              ? 0.2
              : timeframe === '1d'
                ? 0.35
                : timeframe === '1w'
                  ? 0.6
                  : 0.8;
  const maxAtrPct =
    timeframe === '1m'
      ? 2.5
      : timeframe === '5m'
        ? 3.5
        : timeframe === '15m'
          ? 5.0
          : timeframe === '1h'
            ? 6.5
            : timeframe === '4h'
              ? 10.0
              : timeframe === '1d'
                ? 15.0
                : 35.0;
  const atrOK = atrPct >= minAtrPct && atrPct <= maxAtrPct;

  const macdRising = m.hist > m.prevHist;
  const macdFalling = m.hist < m.prevHist;

  // Anti-chase / extension guard: avoid buying a huge spike far above EMA 21
  const distFromEma21 = at > 0 ? (last.c - e21) / at : 0;
  const extendedBuy = distFromEma21 > 2.0 || r > 70;
  const extendedSell = distFromEma21 < -2.0 || r < 30;

  // Live forming candle pullback confirmation: don't buy if the current candle has already flushed >0.45 ATR down
  const livePrice = liveCandle?.c ?? last.c;
  const liveConfirmBuy = at <= 0 || livePrice >= last.c - at * 0.45;
  const liveConfirmSell = at <= 0 || livePrice <= last.c + at * 0.45;

  const emaBull = e9 > e21 && e21 > e50 && last.c >= e9 * 0.999;
  const emaBear = e9 < e21 && e21 < e50 && last.c <= e9 * 1.001;
  const vwapBuy = last.c >= vwapVal;
  const vwapSell = last.c <= vwapVal;
  const stBuy = stDir === 'UP';
  const stSell = stDir === 'DOWN';
  const rsiBuy = r >= 48 && r <= 66;
  const rsiSell = r >= 34 && r <= 52;
  const macdBuy = m.hist > 0 && macdRising;
  const macdSell = m.hist < 0 && macdFalling;
  const diBuy = dx >= rules.minAdx && plusDI > minusDI;
  const diSell = dx >= rules.minAdx && minusDI > plusDI;
  const volBuy = volOK && last.c > last.o;
  const volSell = volOK && last.c < last.o;
  const roomBuy = atrOK && !extendedBuy && liveConfirmBuy;
  const roomSell = atrOK && !extendedSell && liveConfirmSell;

  // Bollinger mean-reversion helpers
  const bbTouchLow = last.l <= bbLower * 1.002 || (prev ? prev.l <= bbLower * 1.002 : false);
  const bbTouchHigh = last.h >= bbUpper * 0.998 || (prev ? prev.h >= bbUpper * 0.998 : false);
  const bbRoomBuy = last.c < bbUpper * 0.998;
  const bbRoomSell = last.c > bbLower * 1.002;

  const quant = computeQuantMetrics(
    done,
    closes,
    bbUpper,
    bbMid,
    bbLower,
    dx,
    plusDI,
    minusDI,
    e9,
    e21,
    e50,
    at,
    atrPct,
  );

  let buy = 0;
  let sell = 0;
  let checks: SignalCheck[] = [];
  let buyEligible = false;
  let sellEligible = false;

  if (strategyPreset === 'QUANT_MTF') {
    // Institutional Quant + SMC + Order-Flow suite (sum = 100 pts)
    const regimeBuy = quant.regime === 'TRENDING_BULL' || (quant.regime === 'SQUEEZE' && last.c > bbMid);
    const regimeSell = quant.regime === 'TRENDING_BEAR' || (quant.regime === 'SQUEEZE' && last.c < bbMid);
    const smcBuy = quant.liquiditySweep === 'BULL_SWEEP' || quant.fvgSignal === 'BULL_FVG';
    const smcSell = quant.liquiditySweep === 'BEAR_SWEEP' || quant.fvgSignal === 'BEAR_FVG';
    const flowBuy = quant.orderFlowDelta >= 18;
    const flowSell = quant.orderFlowDelta <= -18;
    const zBuy = quant.zScore >= -1.2 && quant.zScore <= 1.8;
    const zSell = quant.zScore <= 1.2 && quant.zScore >= -1.8;

    if (emaBull) buy += 15;
    if (emaBear) sell += 15;
    if (vwapBuy) buy += 15;
    if (vwapSell) sell += 15;
    if (stBuy) buy += 15;
    if (stSell) sell += 15;
    if (diBuy) buy += 10;
    if (diSell) sell += 10;
    if (macdBuy) buy += 10;
    else if (m.hist > 0) buy += 4;
    if (macdSell) sell += 10;
    else if (m.hist < 0) sell += 4;
    if (flowBuy) buy += 12;
    else if (quant.orderFlowDelta > 0) buy += 5;
    if (flowSell) sell += 12;
    else if (quant.orderFlowDelta < 0) sell += 5;
    if (regimeBuy) buy += 10;
    if (regimeSell) sell += 10;
    if (smcBuy) buy += 8;
    if (smcSell) sell += 8;
    if (roomBuy && zBuy) buy += 5;
    if (roomSell && zSell) sell += 5;

    buy = Math.min(100, buy);
    sell = Math.min(100, sell);

    checks = [
      {
        id: 'regime',
        label: 'Market regime filter',
        detail: `${quant.regimeLabel}${quant.bbSqueeze ? ` · Squeeze p${quant.bbPercentile}` : ''}`,
        buyPass: regimeBuy,
        sellPass: regimeSell,
      },
      {
        id: 'ema_vwap',
        label: 'EMA ribbon + VWAP bias',
        detail: `${e9 > e21 && e21 > e50 ? 'Bull' : e9 < e21 && e21 < e50 ? 'Bear' : 'Mixed'} · ${vwapBuy ? 'Above VWAP' : 'Below VWAP'}`,
        buyPass: emaBull && vwapBuy,
        sellPass: emaBear && vwapSell,
      },
      {
        id: 'supertrend',
        label: 'Supertrend (10,3)',
        detail: stDir === 'UP' ? 'Bullish support' : stDir === 'DOWN' ? 'Bearish resistance' : '--',
        buyPass: stBuy,
        sellPass: stSell,
      },
      {
        id: 'orderflow',
        label: 'Order-flow delta proxy',
        detail: `${quant.orderFlowDelta >= 0 ? '+' : ''}${quant.orderFlowDelta}% (5-bar CLV)`,
        buyPass: flowBuy,
        sellPass: flowSell,
      },
      {
        id: 'smc',
        label: 'SMC Sweep / FVG',
        detail:
          quant.liquiditySweep !== 'NONE'
            ? quant.liquiditySweep === 'BULL_SWEEP'
              ? 'Bullish sweep'
              : 'Bearish sweep'
            : quant.fvgSignal !== 'NONE'
              ? quant.fvgSignal === 'BULL_FVG'
                ? 'Bullish FVG'
                : 'Bearish FVG'
              : 'No imbalance',
        buyPass: smcBuy,
        sellPass: smcSell,
      },
      {
        id: 'adx',
        label: `Wilder ADX + DI (≥${rules.minAdx})`,
        detail: `ADX ${dx.toFixed(1)} · +DI ${plusDI.toFixed(0)} / -DI ${minusDI.toFixed(0)}`,
        buyPass: diBuy,
        sellPass: diSell,
      },
      {
        id: 'macd',
        label: 'MACD momentum slope',
        detail: m.hist >= 0 ? (macdRising ? 'Pos rising' : 'Pos fading') : macdFalling ? 'Neg falling' : 'Neg easing',
        buyPass: macdBuy,
        sellPass: macdSell,
      },
      {
        id: 'zscore',
        label: 'Z-Score & shock guard',
        detail: `Z ${quant.zScore.toFixed(2)} · ATRx ${quant.atrRatio.toFixed(2)}`,
        buyPass: roomBuy && zBuy && quant.regime !== 'HIGH_VOL_CHOP',
        sellPass: roomSell && zSell && quant.regime !== 'HIGH_VOL_CHOP',
      },
    ];

    const notChop = quant.regime !== 'HIGH_VOL_CHOP';
    buyEligible =
      notChop &&
      buy >= rules.threshold &&
      buy > sell &&
      stBuy &&
      vwapBuy &&
      dx >= rules.minAdx &&
      plusDI > minusDI &&
      !extendedBuy &&
      liveConfirmBuy &&
      atrOK;
    sellEligible =
      notChop &&
      sell >= rules.threshold &&
      sell > buy &&
      stSell &&
      vwapSell &&
      dx >= rules.minAdx &&
      minusDI > plusDI &&
      !extendedSell &&
      liveConfirmSell &&
      atrOK;
  } else if (strategyPreset === 'PRO_TREND') {
    // Institutional Pro Confluence (sum = 100 pts)
    if (emaBull) buy += 18;
    if (emaBear) sell += 18;
    if (vwapBuy) buy += 15;
    if (vwapSell) sell += 15;
    if (stBuy) buy += 15;
    if (stSell) sell += 15;
    if (diBuy) buy += 12;
    if (diSell) sell += 12;
    if (macdBuy) buy += 12;
    else if (m.hist > 0) buy += 5;
    if (macdSell) sell += 12;
    else if (m.hist < 0) sell += 5;
    if (rsiBuy) buy += 10;
    if (rsiSell) sell += 10;
    if (volBuy) buy += 8;
    if (volSell) sell += 8;
    if (roomBuy && bbRoomBuy) buy += 10;
    if (roomSell && bbRoomSell) sell += 10;

    checks = [
      {
        id: 'ema',
        label: 'EMA 9/21/50 trend',
        detail: e9 > e21 && e21 > e50 ? 'Bullish stack' : e9 < e21 && e21 < e50 ? 'Bearish stack' : 'Mixed',
        buyPass: emaBull,
        sellPass: emaBear,
      },
      {
        id: 'vwap',
        label: 'VWAP institutional bias',
        detail: last.c >= vwapVal ? 'Above VWAP' : 'Below VWAP',
        buyPass: vwapBuy,
        sellPass: vwapSell,
      },
      {
        id: 'supertrend',
        label: 'Supertrend (10,3)',
        detail: stDir === 'UP' ? 'Bullish support' : stDir === 'DOWN' ? 'Bearish resistance' : '--',
        buyPass: stBuy,
        sellPass: stSell,
      },
      {
        id: 'adx',
        label: `Wilder ADX + DI (≥${rules.minAdx})`,
        detail: `ADX ${dx.toFixed(1)} · +DI ${plusDI.toFixed(0)} / -DI ${minusDI.toFixed(0)}`,
        buyPass: diBuy,
        sellPass: diSell,
      },
      {
        id: 'macd',
        label: 'MACD slope',
        detail: m.hist >= 0 ? (macdRising ? 'Positive & rising' : 'Positive fading') : macdFalling ? 'Negative & falling' : 'Negative easing',
        buyPass: macdBuy,
        sellPass: macdSell,
      },
      {
        id: 'rsi',
        label: 'Wilder RSI 14 zone',
        detail: `${r.toFixed(1)}`,
        buyPass: rsiBuy,
        sellPass: rsiSell,
      },
      {
        id: 'vol',
        label: 'Volume & candle',
        detail: `${volOK ? 'Above 85% avg' : 'Low volume'} · ${last.c >= last.o ? 'Bull' : 'Bear'}`,
        buyPass: volBuy,
        sellPass: volSell,
      },
      {
        id: 'bb_chase',
        label: 'Bollinger room & no-chase',
        detail: !atrOK
          ? `ATR ${atrPct.toFixed(2)}% (out of range)`
          : extendedBuy
            ? 'Overextended high'
            : extendedSell
              ? 'Overextended low'
              : `BB width ${bbWidthPct.toFixed(2)}%`,
        buyPass: roomBuy && bbRoomBuy,
        sellPass: roomSell && bbRoomSell,
      },
    ];

    buyEligible =
      buy >= rules.threshold &&
      buy > sell &&
      stBuy &&
      vwapBuy &&
      dx >= rules.minAdx &&
      plusDI > minusDI &&
      !extendedBuy &&
      liveConfirmBuy &&
      atrOK;
    sellEligible =
      sell >= rules.threshold &&
      sell > buy &&
      stSell &&
      vwapSell &&
      dx >= rules.minAdx &&
      minusDI > plusDI &&
      !extendedSell &&
      liveConfirmSell &&
      atrOK;
  } else if (strategyPreset === 'SCALP_MOMENTUM') {
    const fastBull = e9 > e21 && last.c >= e9 * 0.999;
    const fastBear = e9 < e21 && last.c <= e9 * 1.001;
    const scalpRsiBuy = r >= 45 && r <= 68;
    const scalpRsiSell = r >= 32 && r <= 55;
    if (fastBull) buy += 20;
    if (fastBear) sell += 20;
    if (vwapBuy) buy += 20;
    if (vwapSell) sell += 20;
    if (stBuy) buy += 15;
    if (stSell) sell += 15;
    if (macdBuy) buy += 15;
    else if (macdRising) buy += 8;
    if (macdSell) sell += 15;
    else if (macdFalling) sell += 8;
    if (scalpRsiBuy) buy += 10;
    if (scalpRsiSell) sell += 10;
    if (volBuy) buy += 10;
    if (volSell) sell += 10;
    if (roomBuy) buy += 10;
    if (roomSell) sell += 10;

    checks = [
      {id: 'ema', label: 'EMA 9/21 cross', detail: fastBull ? 'Bullish' : fastBear ? 'Bearish' : 'Flat', buyPass: fastBull, sellPass: fastBear},
      {id: 'vwap', label: 'VWAP bias', detail: vwapBuy ? 'Above VWAP' : 'Below VWAP', buyPass: vwapBuy, sellPass: vwapSell},
      {id: 'st', label: 'Supertrend (10,3)', detail: stDir, buyPass: stBuy, sellPass: stSell},
      {id: 'macd', label: 'MACD momentum', detail: macdRising ? 'Rising' : 'Falling', buyPass: macdBuy, sellPass: macdSell},
      {id: 'rsi', label: 'RSI 14 zone', detail: r.toFixed(1), buyPass: scalpRsiBuy, sellPass: scalpRsiSell},
      {id: 'vol', label: 'Volume & candle', detail: volOK ? 'Active volume' : 'Low volume', buyPass: volBuy, sellPass: volSell},
    ];

    buyEligible = buy >= rules.threshold && buy > sell && stBuy && vwapBuy && !extendedBuy && liveConfirmBuy && atrOK;
    sellEligible = sell >= rules.threshold && sell > buy && stSell && vwapSell && !extendedSell && liveConfirmSell && atrOK;
  } else if (strategyPreset === 'SWING_REVERSION') {
    const oversold = r <= 38;
    const overbought = r >= 62;
    const bullTurn = last.c > last.o && macdRising;
    const bearTurn = last.c < last.o && macdFalling;
    const calmTrend = dx <= 32;
    if (bbTouchLow) buy += 30;
    if (bbTouchHigh) sell += 30;
    if (oversold) buy += 25;
    if (overbought) sell += 25;
    if (bullTurn) buy += 20;
    if (bearTurn) sell += 20;
    if (calmTrend) {
      buy += 15;
      sell += 15;
    }
    if (volOK) {
      buy += 10;
      sell += 10;
    }

    checks = [
      {id: 'bb', label: 'Bollinger band touch', detail: `Width ${bbWidthPct.toFixed(2)}%`, buyPass: bbTouchLow, sellPass: bbTouchHigh},
      {id: 'rsi', label: 'RSI exhaustion (≤38 / ≥62)', detail: r.toFixed(1), buyPass: oversold, sellPass: overbought},
      {id: 'turn', label: 'Reversal candle + MACD turn', detail: macdRising ? 'Turning up' : 'Turning down', buyPass: bullTurn, sellPass: bearTurn},
      {id: 'range', label: 'Range filter (ADX ≤ 32)', detail: `ADX ${dx.toFixed(1)}`, buyPass: calmTrend, sellPass: calmTrend},
      {id: 'vol', label: 'Volume confirmation', detail: volOK ? 'Above 85% avg' : 'Low volume', buyPass: volOK, sellPass: volOK},
    ];

    buyEligible = buy >= rules.threshold && buy > sell && bbTouchLow && bullTurn && atrOK;
    sellEligible = sell >= rules.threshold && sell > buy && bbTouchHigh && bearTurn && atrOK;
  } else {
    // Classic 6-Check Wilder Confluence
    if (emaBull) buy += 25;
    if (emaBear) sell += 25;
    if (rsiBuy) buy += 15;
    if (rsiSell) sell += 15;
    if (macdBuy) buy += 20;
    else if (m.hist > 0) buy += 8;
    if (macdSell) sell += 20;
    else if (m.hist < 0) sell += 8;
    if (diBuy) buy += 15;
    if (diSell) sell += 15;
    if (volBuy) buy += 15;
    if (volSell) sell += 15;
    if (roomBuy) buy += 10;
    if (roomSell) sell += 10;

    checks = [
      {
        id: 'ema',
        label: 'EMA 9/21/50 trend',
        detail: e9 > e21 && e21 > e50 ? 'Bullish stack' : e9 < e21 && e21 < e50 ? 'Bearish stack' : 'Mixed',
        buyPass: emaBull,
        sellPass: emaBear,
      },
      {id: 'rsi', label: 'Wilder RSI 14 zone', detail: r.toFixed(1), buyPass: rsiBuy, sellPass: rsiSell},
      {
        id: 'macd',
        label: 'MACD slope',
        detail: m.hist >= 0 ? (macdRising ? 'Positive & rising' : 'Positive but fading') : macdFalling ? 'Negative & falling' : 'Negative but easing',
        buyPass: macdBuy,
        sellPass: macdSell,
      },
      {
        id: 'adx',
        label: `Wilder ADX + DI (≥${rules.minAdx})`,
        detail: `ADX ${dx.toFixed(1)} · +DI ${plusDI.toFixed(0)} / -DI ${minusDI.toFixed(0)}`,
        buyPass: diBuy,
        sellPass: diSell,
      },
      {
        id: 'vol',
        label: 'Volume & candle',
        detail: `${volOK ? 'Above 85% avg' : 'Low volume'} · ${last.c >= last.o ? 'Bull' : 'Bear'}`,
        buyPass: volBuy,
        sellPass: volSell,
      },
      {
        id: 'chase',
        label: 'Volatility & no-chase',
        detail: !atrOK
          ? `ATR ${atrPct.toFixed(2)}% (out of range)`
          : extendedBuy
            ? 'Overextended high'
            : extendedSell
              ? 'Overextended low'
              : `Clean (${atrPct.toFixed(2)}% ATR)`,
        buyPass: roomBuy,
        sellPass: roomSell,
      },
    ];

    buyEligible =
      buy >= rules.threshold &&
      buy > sell &&
      dx >= rules.minAdx &&
      plusDI > minusDI &&
      !extendedBuy &&
      liveConfirmBuy &&
      atrOK;
    sellEligible =
      sell >= rules.threshold &&
      sell > buy &&
      dx >= rules.minAdx &&
      minusDI > plusDI &&
      !extendedSell &&
      liveConfirmSell &&
      atrOK;
  }

  const emaState =
    e9 > e21 && e21 > e50 ? 'BULLISH' : e9 < e21 && e21 < e50 ? 'BEARISH' : 'MIXED';

  const signal = buyEligible ? 'BUY' : sellEligible ? 'SELL' : 'WAIT';

  let waitReason = '';
  if (signal === 'WAIT') {
    if (strategyPreset === 'QUANT_MTF' && quant.regime === 'HIGH_VOL_CHOP') {
      waitReason = `Blocked: High-vol chop spike (${quant.atrRatio.toFixed(1)}× ATR)`;
    } else if (!atrOK) waitReason = `Volatility out of range (${atrPct.toFixed(2)}% ATR)`;
    else if (strategyPreset !== 'SWING_REVERSION' && strategyPreset !== 'SCALP_MOMENTUM' && dx < rules.minAdx) {
      waitReason = `Weak trend (ADX ${dx.toFixed(1)} < ${rules.minAdx})`;
    } else if ((strategyPreset === 'QUANT_MTF' || strategyPreset === 'PRO_TREND' || strategyPreset === 'SCALP_MOMENTUM') && buy >= sell && !stBuy) {
      waitReason = 'Waiting: Supertrend still bearish';
    } else if ((strategyPreset === 'QUANT_MTF' || strategyPreset === 'PRO_TREND' || strategyPreset === 'SCALP_MOMENTUM') && sell > buy && !stSell) {
      waitReason = 'Waiting: Supertrend still bullish';
    } else if ((strategyPreset === 'QUANT_MTF' || strategyPreset === 'PRO_TREND' || strategyPreset === 'SCALP_MOMENTUM') && buy >= sell && !vwapBuy) {
      waitReason = 'Waiting: price below VWAP';
    } else if ((strategyPreset === 'QUANT_MTF' || strategyPreset === 'PRO_TREND' || strategyPreset === 'SCALP_MOMENTUM') && sell > buy && !vwapSell) {
      waitReason = 'Waiting: price above VWAP';
    } else if (strategyPreset !== 'SWING_REVERSION' && buy >= sell && extendedBuy) {
      waitReason = 'Blocked: overextended top (anti-chase)';
    } else if (strategyPreset !== 'SWING_REVERSION' && sell > buy && extendedSell) {
      waitReason = 'Blocked: overextended drop (anti-chase)';
    } else if (strategyPreset !== 'SWING_REVERSION' && buy >= sell && !liveConfirmBuy) {
      waitReason = 'Waiting: live candle pulling back';
    } else if (strategyPreset !== 'SWING_REVERSION' && sell > buy && !liveConfirmSell) {
      waitReason = 'Waiting: live candle rebounding';
    } else {
      waitReason = `Score ${Math.max(buy, sell)} below min ${rules.threshold}`;
    }
  }

  return {
    signal,
    buy,
    sell,
    r,
    adx: dx,
    plusDI,
    minusDI,
    atr: at,
    atrPct,
    macdLine: m.line,
    macdSig: m.sig,
    macdHist: m.hist,
    macdPrevHist: m.prevHist,
    macdRising,
    e9,
    e21,
    e50,
    vwap: vwapVal,
    supertrend: stVal,
    supertrendDir: stDir,
    bbUpper,
    bbMid,
    bbLower,
    bbWidthPct,
    strategyPreset,
    emaState,
    volOK,
    atrOK,
    extendedBuy,
    extendedSell,
    checks,
    waitReason,
    price: last.c,
    threshold: rules.threshold,
    minAdx: rules.minAdx,
    signalCandleTime: last.t,
    quant,
  };
}

export function calcPositionPnl(position: Position, currentPrice?: number): number {
  const px = currentPrice ?? position.entry;
  return (position.side === 'BUY' ? px - position.entry : position.entry - px) * position.qty;
}

export function calcPositionMovePct(position: Position, currentPrice?: number): number {
  const px = currentPrice ?? position.entry;
  if (!position.entry) return 0;
  return ((px - position.entry) / position.entry) * 100 * (position.side === 'BUY' ? 1 : -1);
}

/**
 * Computes effective stop-loss move % (negative means below entry, positive means locked profit above entry).
 */
export function calcEffectiveStopMovePct(
  position: Position,
  baseSlPct: number,
  breakEvenTriggerPct: number,
  trailingStopPct: number,
): {stopMovePct: number; breakEvenArmed: boolean; trailingActive: boolean; hasOverride: boolean} {
  const baseFloor = -Math.abs(baseSlPct);
  const existingOverride =
    typeof position.stopOverridePct === 'number' && Number.isFinite(position.stopOverridePct)
      ? position.stopOverridePct
      : null;
  let stopMovePct = existingOverride !== null && existingOverride > baseFloor ? existingOverride : baseFloor;
  const peak = position.peakMovePct ?? 0;
  let breakEvenArmed = Boolean(position.breakEvenArmed);
  let hasOverride = existingOverride !== null && existingOverride > baseFloor;

  if (breakEvenTriggerPct > 0 && peak >= breakEvenTriggerPct) {
    // Lock at +0.05% to cover slight drift
    if (stopMovePct < 0.05) {
      stopMovePct = 0.05;
      hasOverride = true;
    }
    breakEvenArmed = true;
  }

  let trailingActive = false;
  if (trailingStopPct > 0 && peak >= Math.max(0.2, trailingStopPct)) {
    const trailFloor = peak - trailingStopPct;
    if (trailFloor > stopMovePct) {
      stopMovePct = trailFloor;
      hasOverride = true;
    }
    // Keep trailingActive true on subsequent ticks when the stop sits at the trailing floor above BE
    if (stopMovePct > 0.05 && stopMovePct >= trailFloor - 1e-6) {
      trailingActive = true;
    }
  }

  return {stopMovePct, breakEvenArmed, trailingActive, hasOverride};
}

export function calcOrderAmount(
  balance: number,
  riskPct: number,
  slPct: number,
  maxOrder: number,
): number {
  const risk = Math.max(0.1, Math.min(2, Number(riskPct) || 0.5));
  const sl = Math.max(0.1, Number(slPct) || 1);
  const cap = Math.max(5, Number(maxOrder) || 50);
  return Math.min(balance, cap, (balance * risk) / sl);
}

/**
 * Computes exact margin (USDT/USD) and unit quantity across Risk %, Fixed Lot Size, or Fixed Margin modes.
 */
export function calcOrderSizing(
  balance: number,
  price: number,
  opts: {
    sizingMode: 'risk' | 'lot' | 'fixed' | 'kelly';
    lotSize: number;
    fixedMargin: number;
    risk: number;
    sl: number;
    maxOrder: number;
    history?: TradeHistoryEntry[];
  },
): {amount: number; qty: number; cappedByBalance: boolean; cappedByMax: boolean; effectiveRiskPct?: number} {
  if (!Number.isFinite(price) || price <= 0) {
    return {amount: 0, qty: 0, cappedByBalance: false, cappedByMax: false};
  }
  const cap = Math.max(5, Number(opts.maxOrder) || 50);
  let rawAmount = 0;
  let effectiveRiskPct: number | undefined;

  if (opts.sizingMode === 'lot') {
    const lot = Math.max(0.000001, Number(opts.lotSize) || 0.01);
    rawAmount = lot * price;
  } else if (opts.sizingMode === 'fixed') {
    rawAmount = Math.max(5, Number(opts.fixedMargin) || 50);
  } else if (opts.sizingMode === 'kelly') {
    effectiveRiskPct = calcKellyRiskPct(opts.history ?? [], opts.risk);
    const sl = Math.max(0.1, Number(opts.sl) || 1);
    rawAmount = (balance * effectiveRiskPct) / sl;
  } else {
    const risk = Math.max(0.1, Math.min(2, Number(opts.risk) || 0.5));
    effectiveRiskPct = risk;
    const sl = Math.max(0.1, Number(opts.sl) || 1);
    rawAmount = (balance * risk) / sl;
  }

  const cappedByMax = rawAmount > cap;
  const afterCap = Math.min(rawAmount, cap);
  const cappedByBalance = afterCap > balance;
  const amount = Math.min(balance, afterCap);

  return {
    amount,
    qty: amount / price,
    cappedByBalance,
    cappedByMax,
    effectiveRiskPct,
  };
}

export function computePerformanceStats(
  startingBalance: number,
  history: TradeHistoryEntry[],
  equityCurve: EquityPoint[],
): PerformanceStats {
  const totalTrades = history.length;
  const winTrades = history.filter((h) => h.pnl > 0);
  const lossTrades = history.filter((h) => h.pnl < 0);

  const grossProfit = winTrades.reduce((sum, h) => sum + h.pnl, 0);
  const grossLoss = Math.abs(lossTrades.reduce((sum, h) => sum + h.pnl, 0));
  const totalRealizedPnl = history.reduce((sum, h) => sum + h.pnl, 0);

  const winRate = totalTrades > 0 ? (winTrades.length / totalTrades) * 100 : 0;
  const totalReturnPct = startingBalance > 0 ? (totalRealizedPnl / startingBalance) * 100 : 0;
  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : null;
  const avgWin = winTrades.length > 0 ? grossProfit / winTrades.length : 0;
  const avgLoss = lossTrades.length > 0 ? grossLoss / lossTrades.length : 0;

  let peak = startingBalance;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    const dd = peak - pt.equity;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
      maxDrawdownPct = peak > 0 ? (dd / peak) * 100 : 0;
    }
  }

  const pnls = history.map((h) => h.pnl);
  const bestTrade = pnls.length ? Math.max(...pnls) : null;
  const worstTrade = pnls.length ? Math.min(...pnls) : null;

  return {
    totalTrades,
    winRate,
    totalRealizedPnl,
    totalReturnPct,
    profitFactor,
    avgWin,
    avgLoss,
    maxDrawdown,
    maxDrawdownPct,
    bestTrade,
    worstTrade,
  };
}

function sanitizeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildHistoryCsv(history: TradeHistoryEntry[]): string {
  const header = [
    'Symbol',
    'Side',
    'Entry Price',
    'Exit Price',
    'Quantity',
    'Margin (USDT)',
    'PnL (USDT)',
    'Move (%)',
    'Reason',
    'Opened At',
    'Closed At',
  ];
  const rows = history.map((h) => [
    h.symbol,
    h.side,
    h.entry,
    h.exit,
    h.qty,
    h.amount.toFixed(2),
    h.pnl.toFixed(4),
    h.pnlPct.toFixed(2),
    h.reason,
    new Date(h.openedAt).toISOString(),
    new Date(h.closedAt).toISOString(),
  ]);
  return [header, ...rows].map((row) => row.map(sanitizeCsvCell).join(',')).join('\n');
}

import type {
  AnalysisResult,
  Candle,
  CandleMemory,
  CandleMemoryEntry,
  CandlePatternDetection,
  CandlePatternStats,
  CandleSwingForecast,
  PatternDirection,
  PatternReliability,
  Timeframe,
} from '../types';

export interface CandlePatternMeta {
  id: string;
  name: string;
  tag: string;
  direction: PatternDirection;
  span: 1 | 2 | 3;
  conviction: 1 | 2 | 3;
}

export const CANDLE_PATTERN_CATALOG: CandlePatternMeta[] = [
  // Three-candle high-conviction patterns
  {id: 'MORNING_STAR', name: 'Morning Star', tag: 'M-STR', direction: 'BULL', span: 3, conviction: 3},
  {id: 'EVENING_STAR', name: 'Evening Star', tag: 'E-STR', direction: 'BEAR', span: 3, conviction: 3},
  {id: 'THREE_WHITE_SOLDIERS', name: 'Three White Soldiers', tag: '3-WS', direction: 'BULL', span: 3, conviction: 3},
  {id: 'THREE_BLACK_CROWS', name: 'Three Black Crows', tag: '3-BC', direction: 'BEAR', span: 3, conviction: 3},

  // Two-candle institutional & reversal patterns
  {id: 'BULL_ENGULFING', name: 'Bullish Engulfing', tag: 'B-ENG', direction: 'BULL', span: 2, conviction: 3},
  {id: 'BEAR_ENGULFING', name: 'Bearish Engulfing', tag: 'S-ENG', direction: 'BEAR', span: 2, conviction: 3},
  {id: 'PIERCING_LINE', name: 'Piercing Line', tag: 'PRCE', direction: 'BULL', span: 2, conviction: 2},
  {id: 'DARK_CLOUD_COVER', name: 'Dark Cloud Cover', tag: 'DCC', direction: 'BEAR', span: 2, conviction: 2},
  {id: 'TWEEZER_BOTTOM', name: 'Tweezer Bottom', tag: 'TWZ-B', direction: 'BULL', span: 2, conviction: 2},
  {id: 'TWEEZER_TOP', name: 'Tweezer Top', tag: 'TWZ-T', direction: 'BEAR', span: 2, conviction: 2},
  {id: 'BULL_HARAMI', name: 'Bullish Harami', tag: 'B-HRM', direction: 'BULL', span: 2, conviction: 2},
  {id: 'BEAR_HARAMI', name: 'Bearish Harami', tag: 'S-HRM', direction: 'BEAR', span: 2, conviction: 2},
  {id: 'OUTSIDE_BAR', name: 'Outside Bar', tag: 'OUT', direction: 'NEUTRAL', span: 2, conviction: 2},
  {id: 'INSIDE_BAR', name: 'Inside Bar', tag: 'IN', direction: 'NEUTRAL', span: 2, conviction: 1},

  // Single-candle price-action patterns
  {id: 'BULL_MARUBOZU', name: 'Bullish Marubozu', tag: 'B-MRB', direction: 'BULL', span: 1, conviction: 2},
  {id: 'BEAR_MARUBOZU', name: 'Bearish Marubozu', tag: 'S-MRB', direction: 'BEAR', span: 1, conviction: 2},
  {id: 'HAMMER', name: 'Hammer', tag: 'HAM', direction: 'BULL', span: 1, conviction: 2},
  {id: 'SHOOTING_STAR', name: 'Shooting Star', tag: 'S-STR', direction: 'BEAR', span: 1, conviction: 2},
  {id: 'INVERTED_HAMMER', name: 'Inverted Hammer', tag: 'I-HAM', direction: 'BULL', span: 1, conviction: 2},
  {id: 'HANGING_MAN', name: 'Hanging Man', tag: 'H-MAN', direction: 'BEAR', span: 1, conviction: 2},
  {id: 'BULL_PIN_BAR', name: 'Bullish Pin Bar', tag: 'B-PIN', direction: 'BULL', span: 1, conviction: 2},
  {id: 'BEAR_PIN_BAR', name: 'Bearish Pin Bar', tag: 'S-PIN', direction: 'BEAR', span: 1, conviction: 2},
  {id: 'DRAGONFLY_DOJI', name: 'Dragonfly Doji', tag: 'DF-DJ', direction: 'BULL', span: 1, conviction: 2},
  {id: 'GRAVESTONE_DOJI', name: 'Gravestone Doji', tag: 'GS-DJ', direction: 'BEAR', span: 1, conviction: 2},
  {id: 'DOJI', name: 'Doji', tag: 'DOJI', direction: 'NEUTRAL', span: 1, conviction: 1},
  {id: 'SPINNING_TOP', name: 'Spinning Top', tag: 'SPIN', direction: 'NEUTRAL', span: 1, conviction: 1},
];

const PATTERN_BY_ID = new Map<string, CandlePatternMeta>(
  CANDLE_PATTERN_CATALOG.map((p) => [p.id, p]),
);

const MAX_OBSERVED_KEYS = 1800;

interface BarShape {
  body: number;
  range: number;
  upperWick: number;
  lowerWick: number;
  bull: boolean;
  bear: boolean;
  mid: number;
  bodyPct: number;
}

function getShape(c: Candle): BarShape {
  const range = Math.max(c.h - c.l, c.c * 1e-8, 1e-10);
  const body = Math.abs(c.c - c.o);
  const upperWick = Math.max(0, c.h - Math.max(c.o, c.c));
  const lowerWick = Math.max(0, Math.min(c.o, c.c) - c.l);
  return {
    body,
    range,
    upperWick,
    lowerWick,
    bull: c.c > c.o,
    bear: c.c < c.o,
    mid: (c.o + c.c) / 2,
    bodyPct: body / range,
  };
}

function classifyPriorTrend(candles: Candle[], idx: number, lookback = 5): 'UP' | 'DOWN' | 'FLAT' {
  const start = Math.max(0, idx - lookback);
  if (idx - start < 2) return 'FLAT';
  const ref = candles[start].c;
  const prev = candles[idx - 1].c;
  if (ref <= 0) return 'FLAT';
  const pct = ((prev - ref) / ref) * 100;
  let ups = 0;
  let downs = 0;
  for (let i = start + 1; i < idx; i += 1) {
    if (candles[i].c > candles[i - 1].c) ups += 1;
    else if (candles[i].c < candles[i - 1].c) downs += 1;
  }
  if (pct > 0.12 && ups >= downs) return 'UP';
  if (pct < -0.12 && downs >= ups) return 'DOWN';
  if (pct > 0.35) return 'UP';
  if (pct < -0.35) return 'DOWN';
  return 'FLAT';
}

function avgRange(candles: Candle[], idx: number, window = 10): number {
  const start = Math.max(0, idx - window);
  let sum = 0;
  let n = 0;
  for (let i = start; i < idx; i += 1) {
    sum += Math.max(candles[i].h - candles[i].l, 0);
    n += 1;
  }
  return n > 0 ? sum / n : Math.max(candles[idx].h - candles[idx].l, 0);
}

function classifyReliability(
  evalCount: number,
  hitRate: number,
  avgDirectionalRet: number,
): PatternReliability {
  if (evalCount < 3) return 'Low Sample';
  if (hitRate >= 62 && avgDirectionalRet > 0.08) return 'Reliable';
  if (hitRate >= 53 && avgDirectionalRet >= 0) return 'Moderate';
  if (hitRate < 42 || avgDirectionalRet < -0.25) return 'Avoid';
  return 'Mixed';
}

function makeDetection(meta: CandlePatternMeta, c: Candle, index: number): CandlePatternDetection {
  return {
    index,
    time: c.t,
    id: meta.id,
    name: meta.name,
    tag: meta.tag,
    direction: meta.direction,
    span: meta.span,
    conviction: meta.conviction,
    anchorPrice: meta.direction === 'BEAR' ? c.h : c.l,
  };
}

/**
 * Detects classic & institutional candlestick patterns strictly on closed bars
 * (drops the live still-forming final candle when length >= 3 so signals do not repaint mid-bar).
 * Returns at most the single strongest pattern per candle for clean chart pins and unbiased counting.
 */
export function detectCandlePatterns(candles: Candle[], includeLastBar = false): CandlePatternDetection[] {
  const closedCount = includeLastBar ? candles.length : Math.max(0, candles.length - 1);
  if (closedCount < 2) return [];

  const detections: CandlePatternDetection[] = [];

  for (let i = 1; i < closedCount; i += 1) {
    const c0 = candles[i];
    const c1 = candles[i - 1];
    const s0 = getShape(c0);
    const s1 = getShape(c1);
    const priorTrend = classifyPriorTrend(candles, i, 5);
    const avgR = Math.max(avgRange(candles, i, 10), s0.range * 0.5, 1e-10);
    const isMeaningful = s0.range >= avgR * 0.45;
    const isLarge = s0.range >= avgR * 0.9;

    let best: CandlePatternMeta | null = null;
    const consider = (id: string) => {
      const meta = PATTERN_BY_ID.get(id);
      if (!meta) return;
      if (!best || meta.conviction > best.conviction || (meta.conviction === best.conviction && meta.span > best.span)) {
        best = meta;
      }
    };

    // --- Three-candle formations ---
    if (i >= 2) {
      const c2 = candles[i - 2];
      const s2 = getShape(c2);

      // Morning Star: bearish candle, small indecision star, strong bullish close above c2 midpoint
      if (
        s2.bear &&
        s2.bodyPct >= 0.45 &&
        s1.bodyPct <= 0.35 &&
        s0.bull &&
        s0.bodyPct >= 0.45 &&
        c0.c >= s2.mid &&
        Math.min(c1.o, c1.c) <= c2.c * 1.004 &&
        priorTrend !== 'UP'
      ) {
        consider('MORNING_STAR');
      }

      // Evening Star: bullish candle, small indecision star, strong bearish close below c2 midpoint
      if (
        s2.bull &&
        s2.bodyPct >= 0.45 &&
        s1.bodyPct <= 0.35 &&
        s0.bear &&
        s0.bodyPct >= 0.45 &&
        c0.c <= s2.mid &&
        Math.max(c1.o, c1.c) >= c2.c * 0.996 &&
        priorTrend !== 'DOWN'
      ) {
        consider('EVENING_STAR');
      }

      // Three White Soldiers
      if (
        s2.bull &&
        s1.bull &&
        s0.bull &&
        c1.c > c2.c &&
        c0.c > c1.c &&
        s2.bodyPct >= 0.5 &&
        s1.bodyPct >= 0.5 &&
        s0.bodyPct >= 0.5 &&
        s0.upperWick <= s0.body * 0.45 &&
        c1.o >= c2.o &&
        c0.o >= c1.o
      ) {
        consider('THREE_WHITE_SOLDIERS');
      }

      // Three Black Crows
      if (
        s2.bear &&
        s1.bear &&
        s0.bear &&
        c1.c < c2.c &&
        c0.c < c1.c &&
        s2.bodyPct >= 0.5 &&
        s1.bodyPct >= 0.5 &&
        s0.bodyPct >= 0.5 &&
        s0.lowerWick <= s0.body * 0.45 &&
        c1.o <= c2.o &&
        c0.o <= c1.o
      ) {
        consider('THREE_BLACK_CROWS');
      }
    }

    // --- Two-candle formations ---
    const c0Top = Math.max(c0.o, c0.c);
    const c0Bot = Math.min(c0.o, c0.c);
    const c1Top = Math.max(c1.o, c1.c);
    const c1Bot = Math.min(c1.o, c1.c);

    // Bullish / Bearish Engulfing
    if (s1.bear && s0.bull && c0Bot <= c1Bot * 1.001 && c0Top >= c1Top && s0.body > s1.body * 1.05 && isMeaningful) {
      consider('BULL_ENGULFING');
    } else if (s1.bull && s0.bear && c0Top >= c1Top * 0.999 && c0Bot <= c1Bot && s0.body > s1.body * 1.05 && isMeaningful) {
      consider('BEAR_ENGULFING');
    }

    // Piercing Line / Dark Cloud Cover
    if (
      s1.bear &&
      s1.bodyPct >= 0.45 &&
      s0.bull &&
      c0.o <= c1.c * 1.002 &&
      c0.c > s1.mid &&
      c0.c < c1.o &&
      priorTrend === 'DOWN'
    ) {
      consider('PIERCING_LINE');
    } else if (
      s1.bull &&
      s1.bodyPct >= 0.45 &&
      s0.bear &&
      c0.o >= c1.c * 0.998 &&
      c0.c < s1.mid &&
      c0.c > c1.o &&
      priorTrend === 'UP'
    ) {
      consider('DARK_CLOUD_COVER');
    }

    // Tweezer Bottom / Top
    const tol = Math.max(avgR * 0.08, c0.c * 0.0008);
    if (s1.bear && s0.bull && Math.abs(c0.l - c1.l) <= tol && priorTrend === 'DOWN' && isMeaningful) {
      consider('TWEEZER_BOTTOM');
    } else if (s1.bull && s0.bear && Math.abs(c0.h - c1.h) <= tol && priorTrend === 'UP' && isMeaningful) {
      consider('TWEEZER_TOP');
    }

    // Bullish / Bearish Harami
    if (s1.bear && s1.bodyPct >= 0.5 && s0.bull && s0.body < s1.body * 0.65 && c0Top <= c1Top && c0Bot >= c1Bot) {
      consider('BULL_HARAMI');
    } else if (s1.bull && s1.bodyPct >= 0.5 && s0.bear && s0.body < s1.body * 0.65 && c0Top <= c1Top && c0Bot >= c1Bot) {
      consider('BEAR_HARAMI');
    }

    // Outside Bar / Inside Bar
    if (c0.h > c1.h && c0.l < c1.l && isLarge) {
      consider('OUTSIDE_BAR');
    } else if (c0.h < c1.h && c0.l > c1.l) {
      consider('INSIDE_BAR');
    }

    // --- Single-candle formations ---
    if (s0.bodyPct >= 0.84 && isLarge) {
      consider(s0.bull ? 'BULL_MARUBOZU' : 'BEAR_MARUBOZU');
    }

    const longLower = s0.lowerWick >= s0.body * 2 && s0.lowerWick >= s0.range * 0.55 && s0.upperWick <= s0.range * 0.18;
    const longUpper = s0.upperWick >= s0.body * 2 && s0.upperWick >= s0.range * 0.55 && s0.lowerWick <= s0.range * 0.18;

    if (s0.bodyPct <= 0.12 && isMeaningful) {
      if (s0.lowerWick >= s0.range * 0.6 && s0.upperWick <= s0.range * 0.15) {
        consider('DRAGONFLY_DOJI');
      } else if (s0.upperWick >= s0.range * 0.6 && s0.lowerWick <= s0.range * 0.15) {
        consider('GRAVESTONE_DOJI');
      } else {
        consider('DOJI');
      }
    } else if (longLower && isMeaningful) {
      if (priorTrend === 'DOWN') {
        consider('HAMMER');
      } else if (priorTrend === 'UP') {
        consider('HANGING_MAN');
      } else {
        consider('BULL_PIN_BAR');
      }
    } else if (longUpper && isMeaningful) {
      if (priorTrend === 'UP') {
        consider('SHOOTING_STAR');
      } else if (priorTrend === 'DOWN') {
        consider('INVERTED_HAMMER');
      } else {
        consider('BEAR_PIN_BAR');
      }
    } else if (s0.bodyPct <= 0.3 && s0.upperWick >= s0.range * 0.25 && s0.lowerWick >= s0.range * 0.25 && isMeaningful) {
      consider('SPINNING_TOP');
    }

    if (best) {
      detections.push(makeDetection(best, c0, i));
    }
  }

  return detections;
}

function finalizeStats(entry: CandleMemoryEntry): CandlePatternStats {
  const hitRate5 = entry.eval5Count > 0 ? (entry.wins5 / entry.eval5Count) * 100 : 50;
  const avgRet5 = entry.eval5Count > 0 ? entry.sumRet5 / entry.eval5Count : 0;
  const hitRate10 = entry.eval10Count > 0 ? (entry.wins10 / entry.eval10Count) * 100 : 50;
  const avgRet10 = entry.eval10Count > 0 ? entry.sumRet10 / entry.eval10Count : 0;
  const avgMfe10 = entry.eval10Count > 0 ? entry.sumMfe10 / entry.eval10Count : 0;
  const avgMae10 = entry.eval10Count > 0 ? entry.sumMae10 / entry.eval10Count : 0;
  const dirMult = entry.direction === 'BEAR' ? -1 : entry.direction === 'BULL' ? 1 : 0;
  const evalRef = entry.eval10Count >= 3 ? entry.eval10Count : entry.eval5Count;
  const hitRef = entry.eval10Count >= 3 ? hitRate10 : hitRate5;
  const retRef =
    entry.direction === 'NEUTRAL'
      ? Math.abs(entry.eval10Count >= 3 ? avgRet10 : avgRet5)
      : (entry.eval10Count >= 3 ? avgRet10 : avgRet5) * dirMult;

  return {
    id: entry.id,
    name: entry.name,
    tag: entry.tag,
    direction: entry.direction,
    count: entry.count,
    eval5Count: entry.eval5Count,
    wins5: entry.wins5,
    sumRet5: entry.sumRet5,
    hitRate5: Number(hitRate5.toFixed(1)),
    avgRet5: Number(avgRet5.toFixed(2)),
    eval10Count: entry.eval10Count,
    wins10: entry.wins10,
    sumRet10: entry.sumRet10,
    hitRate10: Number(hitRate10.toFixed(1)),
    avgRet10: Number(avgRet10.toFixed(2)),
    sumMfe10: entry.sumMfe10,
    sumMae10: entry.sumMae10,
    avgMfe10: Number(avgMfe10.toFixed(2)),
    avgMae10: Number(avgMae10.toFixed(2)),
    reliability:
      entry.direction === 'NEUTRAL'
        ? evalRef < 3
          ? 'Low Sample'
          : 'Mixed'
        : classifyReliability(evalRef, hitRef, retRef),
  };
}

/**
 * Evaluates all closed-bar candlestick patterns against empirical +5 and +10 bar forward returns
 * (strictly non-leaking windows) and produces the live Swing Outlook (5-10 candles) forecast.
 */
export function evaluateCandlePatterns(
  candles: Candle[],
  symbol: string,
  timeframe: Timeframe,
  analysis?: AnalysisResult | null,
): CandleSwingForecast {
  const closedCount = Math.max(0, candles.length - 1);
  const detections = detectCandlePatterns(candles, false);
  const lastClosedTime = closedCount > 0 ? candles[closedCount - 1].t : 0;

  // Empirical outcome buckets for this chart's history
  const map = new Map<string, CandleMemoryEntry>();
  let globalEval5 = 0;
  let globalUp5 = 0;
  let globalEval10 = 0;
  let globalUp10 = 0;

  // Baseline closed-bar drift over +5 / +10 bars (used when active pattern has low sample)
  for (let i = 10; i < closedCount - 5; i += 1) {
    const base = candles[i].c;
    if (base <= 0) continue;
    globalEval5 += 1;
    if (candles[i + 5].c > base) globalUp5 += 1;
    if (i + 10 < closedCount) {
      globalEval10 += 1;
      if (candles[i + 10].c > base) globalUp10 += 1;
    }
  }

  for (const det of detections) {
    const base = candles[det.index]?.c ?? 0;
    if (base <= 0) continue;
    let entry = map.get(det.id);
    if (!entry) {
      entry = {
        id: det.id,
        name: det.name,
        tag: det.tag,
        direction: det.direction,
        count: 0,
        eval5Count: 0,
        wins5: 0,
        sumRet5: 0,
        eval10Count: 0,
        wins10: 0,
        sumRet10: 0,
        sumMfe10: 0,
        sumMae10: 0,
      };
      map.set(det.id, entry);
    }
    entry.count += 1;

    // +5 bar outcome
    if (det.index + 5 < closedCount) {
      const ret5 = ((candles[det.index + 5].c - base) / base) * 100;
      entry.eval5Count += 1;
      entry.sumRet5 += ret5;
      if (det.direction === 'BULL' && ret5 > 0) entry.wins5 += 1;
      else if (det.direction === 'BEAR' && ret5 < 0) entry.wins5 += 1;
      else if (det.direction === 'NEUTRAL' && Math.abs(ret5) > 0.15) entry.wins5 += 1;
    }

    // +10 bar outcome + MFE / MAE
    if (det.index + 10 < closedCount) {
      const ret10 = ((candles[det.index + 10].c - base) / base) * 100;
      let maxH = base;
      let minL = base;
      for (let k = det.index + 1; k <= det.index + 10; k += 1) {
        if (candles[k].h > maxH) maxH = candles[k].h;
        if (candles[k].l < minL) minL = candles[k].l;
      }
      const upExc = ((maxH - base) / base) * 100;
      const dnExc = ((minL - base) / base) * 100;

      entry.eval10Count += 1;
      entry.sumRet10 += ret10;
      if (det.direction === 'BEAR') {
        entry.sumMfe10 += Math.abs(dnExc);
        entry.sumMae10 += Math.abs(upExc);
        if (ret10 < 0) entry.wins10 += 1;
      } else if (det.direction === 'BULL') {
        entry.sumMfe10 += Math.abs(upExc);
        entry.sumMae10 += Math.abs(dnExc);
        if (ret10 > 0) entry.wins10 += 1;
      } else {
        entry.sumMfe10 += Math.max(Math.abs(upExc), Math.abs(dnExc));
        entry.sumMae10 += Math.min(Math.abs(upExc), Math.abs(dnExc));
        if (Math.abs(ret10) > 0.2) entry.wins10 += 1;
      }
    }
  }

  const patternStats = Array.from(map.values())
    .map(finalizeStats)
    .sort((a, b) => b.eval10Count - a.eval10Count || b.count - a.count);

  const statsById = new Map(patternStats.map((s) => [s.id, s]));

  // Active patterns within the last 3 closed candles
  const activePatterns = detections
    .filter((d) => d.index >= Math.max(0, closedCount - 3))
    .sort((a, b) => b.index - a.index || b.conviction - a.conviction);

  const primary = activePatterns[0] ?? null;
  const primaryStats = primary ? statsById.get(primary.id) : null;

  const baseBull5 = globalEval5 > 0 ? (globalUp5 / globalEval5) * 100 : 50;
  const baseBull10 = globalEval10 > 0 ? (globalUp10 / globalEval10) * 100 : 50;

  let bullProb5 = baseBull5;
  let bullProb10 = baseBull10;
  let expectedMove5Pct = 0;
  let expectedMove10Pct = 0;
  let avgMfe10Pct = 0;
  let avgMae10Pct = 0;
  let sampleCount = 0;
  let bias: PatternDirection = 'NEUTRAL';
  let reliability: PatternReliability = 'Low Sample';

  if (primary && primaryStats) {
    bias = primary.direction;
    sampleCount = primaryStats.eval10Count || primaryStats.eval5Count || primaryStats.count;
    reliability = primaryStats.reliability;

    if (primary.direction === 'BULL') {
      const p5 = primaryStats.eval5Count >= 3 ? primaryStats.hitRate5 : (baseBull5 + 56) / 2;
      const p10 = primaryStats.eval10Count >= 3 ? primaryStats.hitRate10 : (baseBull10 + 56) / 2;
      bullProb5 = p5;
      bullProb10 = p10;
    } else if (primary.direction === 'BEAR') {
      const down5 = primaryStats.eval5Count >= 3 ? primaryStats.hitRate5 : (100 - baseBull5 + 56) / 2;
      const down10 = primaryStats.eval10Count >= 3 ? primaryStats.hitRate10 : (100 - baseBull10 + 56) / 2;
      bullProb5 = 100 - down5;
      bullProb10 = 100 - down10;
    } else {
      // Neutral patterns nudge toward historical average direction if statistically available
      bullProb5 = primaryStats.eval5Count >= 3 ? (primaryStats.avgRet5 >= 0 ? 54 : 46) : baseBull5;
      bullProb10 = primaryStats.eval10Count >= 3 ? (primaryStats.avgRet10 >= 0 ? 54 : 46) : baseBull10;
    }

    expectedMove5Pct = primaryStats.eval5Count > 0 ? primaryStats.avgRet5 : 0;
    expectedMove10Pct = primaryStats.eval10Count > 0 ? primaryStats.avgRet10 : 0;
    avgMfe10Pct = primaryStats.avgMfe10;
    avgMae10Pct = primaryStats.avgMae10;
  }

  bullProb5 = Math.max(5, Math.min(95, Math.round(bullProb5)));
  bullProb10 = Math.max(5, Math.min(95, Math.round(bullProb10)));

  let regimeAligned: boolean | null = null;
  if (analysis && bias !== 'NEUTRAL') {
    const bullContext =
      analysis.quant.regime === 'TRENDING_BULL' || analysis.supertrendDir === 'UP' || analysis.buy > analysis.sell + 8;
    const bearContext =
      analysis.quant.regime === 'TRENDING_BEAR' || analysis.supertrendDir === 'DOWN' || analysis.sell > analysis.buy + 8;
    if (bias === 'BULL') regimeAligned = bullContext ? true : bearContext ? false : null;
    if (bias === 'BEAR') regimeAligned = bearContext ? true : bullContext ? false : null;
  }

  let summary = 'No major closed-bar candlestick formation in the last 3 bars.';
  if (primary && primaryStats) {
    const dirProb5 = bias === 'BEAR' ? 100 - bullProb5 : bullProb5;
    const dirProb10 = bias === 'BEAR' ? 100 - bullProb10 : bullProb10;
    const sideWord = bias === 'BEAR' ? 'Down' : bias === 'BULL' ? 'Up' : 'Directional';
    const sampleNote = sampleCount < 3 ? `Low sample (n=${sampleCount})` : `n=${sampleCount}`;
    const retNote =
      primaryStats.eval10Count > 0
        ? `avg 10b ${expectedMove10Pct >= 0 ? '+' : ''}${expectedMove10Pct.toFixed(2)}%`
        : primaryStats.eval5Count > 0
          ? `avg 5b ${expectedMove5Pct >= 0 ? '+' : ''}${expectedMove5Pct.toFixed(2)}%`
          : 'awaiting forward bars';
    summary = `${primary.name}: ${dirProb5}% ${sideWord} (+5b) · ${dirProb10}% (+10b) · ${retNote} · ${sampleNote}`;
  }

  return {
    symbol,
    timeframe,
    horizon: '5-10',
    barsEvaluated: closedCount,
    lastClosedTime,
    activePatterns,
    bias,
    bullProb5,
    bearProb5: 100 - bullProb5,
    bullProb10,
    bearProb10: 100 - bullProb10,
    expectedMove5Pct: Number(expectedMove5Pct.toFixed(2)),
    expectedMove10Pct: Number(expectedMove10Pct.toFixed(2)),
    avgMfe10Pct: Number(avgMfe10Pct.toFixed(2)),
    avgMae10Pct: Number(avgMae10Pct.toFixed(2)),
    sampleCount,
    reliability,
    regimeAligned,
    summary,
    detections,
    patternStats,
  };
}

/**
 * Safely merges closed-bar empirical observations into persistent CandleMemory
 * with per-(symbol|timeframe|patternId|barTime) deduplication so switching charts never double-counts.
 */
export function mergeCandleMemory(
  prev: CandleMemory,
  candles: Candle[],
  forecast: CandleSwingForecast,
): {memory: CandleMemory; added: number} {
  const closedCount = Math.max(0, candles.length - 1);
  if (closedCount < 15 || forecast.detections.length === 0) {
    return {memory: prev, added: 0};
  }

  const seen = new Set(prev.observedKeys);
  const newKeys: string[] = [];
  const nextPatterns: Record<string, CandleMemoryEntry> = {};
  for (const [k, v] of Object.entries(prev.patterns)) {
    nextPatterns[k] = {...v};
  }

  let added = 0;
  for (const det of forecast.detections) {
    // Only learn fully matured observations (+10 bars completed) so stats never skew toward partial windows
    if (det.index + 10 >= closedCount) continue;
    const dedupKey = `${forecast.symbol}|${forecast.timeframe}|${det.id}|${det.time}`;
    if (seen.has(dedupKey)) continue;

    const base = candles[det.index]?.c ?? 0;
    if (base <= 0) continue;

    const ret5 = ((candles[det.index + 5].c - base) / base) * 100;
    const ret10 = ((candles[det.index + 10].c - base) / base) * 100;
    let maxH = base;
    let minL = base;
    for (let k = det.index + 1; k <= det.index + 10; k += 1) {
      if (candles[k].h > maxH) maxH = candles[k].h;
      if (candles[k].l < minL) minL = candles[k].l;
    }
    const upExc = ((maxH - base) / base) * 100;
    const dnExc = ((minL - base) / base) * 100;

    let entry = nextPatterns[det.id];
    if (!entry) {
      entry = {
        id: det.id,
        name: det.name,
        tag: det.tag,
        direction: det.direction,
        count: 0,
        eval5Count: 0,
        wins5: 0,
        sumRet5: 0,
        eval10Count: 0,
        wins10: 0,
        sumRet10: 0,
        sumMfe10: 0,
        sumMae10: 0,
      };
      nextPatterns[det.id] = entry;
    }

    entry.count += 1;
    entry.eval5Count += 1;
    entry.sumRet5 += ret5;
    if (det.direction === 'BULL' && ret5 > 0) entry.wins5 += 1;
    else if (det.direction === 'BEAR' && ret5 < 0) entry.wins5 += 1;
    else if (det.direction === 'NEUTRAL' && Math.abs(ret5) > 0.15) entry.wins5 += 1;

    entry.eval10Count += 1;
    entry.sumRet10 += ret10;
    if (det.direction === 'BEAR') {
      entry.sumMfe10 += Math.abs(dnExc);
      entry.sumMae10 += Math.abs(upExc);
      if (ret10 < 0) entry.wins10 += 1;
    } else if (det.direction === 'BULL') {
      entry.sumMfe10 += Math.abs(upExc);
      entry.sumMae10 += Math.abs(dnExc);
      if (ret10 > 0) entry.wins10 += 1;
    } else {
      entry.sumMfe10 += Math.max(Math.abs(upExc), Math.abs(dnExc));
      entry.sumMae10 += Math.min(Math.abs(upExc), Math.abs(dnExc));
      if (Math.abs(ret10) > 0.2) entry.wins10 += 1;
    }

    seen.add(dedupKey);
    newKeys.push(dedupKey);
    added += 1;
  }

  if (added === 0) return {memory: prev, added: 0};

  const marketKey = `${forecast.symbol}:${forecast.timeframe}`;
  const marketsLearned = Array.from(new Set([...prev.marketsLearned, marketKey])).slice(-120);
  const observedKeys = [...prev.observedKeys, ...newKeys].slice(-MAX_OBSERVED_KEYS);

  return {
    added,
    memory: {
      patterns: nextPatterns,
      observedKeys,
      marketsLearned,
      totalObservations: prev.totalObservations + added,
      lastLearnedAt: Date.now(),
    },
  };
}

export function summarizeCandleMemory(memory: CandleMemory): CandlePatternStats[] {
  return Object.values(memory.patterns)
    .map(finalizeStats)
    .sort((a, b) => b.eval10Count - a.eval10Count || b.hitRate10 - a.hitRate10);
}

export function buildCompactCandleContext(
  forecast: CandleSwingForecast | null,
  memory?: CandleMemory,
): Record<string, unknown> | null {
  if (!forecast) return null;
  const topLearned = memory ? summarizeCandleMemory(memory).slice(0, 8) : [];
  return {
    symbol: forecast.symbol,
    timeframe: forecast.timeframe,
    horizon: 'next 5-10 closed candles',
    barsEvaluated: forecast.barsEvaluated,
    bias: forecast.bias,
    bullProb5Pct: forecast.bullProb5,
    bearProb5Pct: forecast.bearProb5,
    bullProb10Pct: forecast.bullProb10,
    bearProb10Pct: forecast.bearProb10,
    expectedMove5Pct: forecast.expectedMove5Pct,
    expectedMove10Pct: forecast.expectedMove10Pct,
    avgMfe10Pct: forecast.avgMfe10Pct,
    avgMae10Pct: forecast.avgMae10Pct,
    sampleCount: forecast.sampleCount,
    reliability: forecast.reliability,
    regimeAligned: forecast.regimeAligned,
    summary: forecast.summary,
    activePatterns: forecast.activePatterns.slice(0, 3).map((p) => ({
      name: p.name,
      direction: p.direction,
      barsAgo: Math.max(0, forecast.barsEvaluated - 1 - p.index),
    })),
    chartTopPatterns: forecast.patternStats.slice(0, 5).map((s) => ({
      name: s.name,
      dir: s.direction,
      n: s.eval10Count || s.eval5Count,
      hit5: s.hitRate5,
      hit10: s.hitRate10,
      avg10: s.avgRet10,
      reliability: s.reliability,
    })),
    learnedCrossMarket: topLearned.map((s) => ({
      name: s.name,
      dir: s.direction,
      n: s.eval10Count,
      hit10: s.hitRate10,
      avg10: s.avgRet10,
      reliability: s.reliability,
    })),
  };
}

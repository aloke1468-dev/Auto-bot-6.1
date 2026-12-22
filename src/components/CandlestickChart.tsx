import {Minus, Plus, RotateCcw} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  bollingerSeries,
  emaSeries,
  macdSeries,
  rsiSeries,
  supertrendSeries,
  vwapSeries,
} from '../lib/algo';
import {formatCompactNumber, formatLotSize, formatPrice, formatTimeShort} from '../lib/format';
import {getInstrumentMeta} from '../lib/instruments';
import type {
  Candle,
  CandlePatternDetection,
  CandleSwingForecast,
  Position,
  Timeframe,
} from '../types';

interface CandlestickChartProps {
  candles: Candle[];
  livePrice?: number;
  timeframe?: Timeframe;
  showEma: boolean;
  showVwap: boolean;
  showBollinger: boolean;
  showSupertrend: boolean;
  showVolume: boolean;
  showRsi: boolean;
  showMacd: boolean;
  showPatterns?: boolean;
  candleForecast?: CandleSwingForecast | null;
  fitLevels?: boolean;
  openPosition?: Position | null;
  tpPct: number;
  slPct: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const COLORS = {
  e9: '#5ea8ff',
  e21: '#f5c451',
  e50: '#b794f4',
  vwap: '#38bdf8',
  bb: '#8b9cb5',
  stUp: '#20c997',
  stDown: '#ff5968',
  rsi: '#f5c451',
  macdLine: '#5ea8ff',
  macdSig: '#f59e0b',
};

const MIN_VISIBLE_BARS = 8;
const MAX_VISIBLE_BARS = 200;

function formatAxisLabel(ts: number, timeframe?: Timeframe): string {
  const d = new Date(ts);
  if (timeframe === '1M') {
    return d.toLocaleDateString('en-US', {month: 'short', year: '2-digit'});
  }
  if (timeframe === '1w' || timeframe === '1d') {
    return d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
  }
  if (timeframe === '4h') {
    return d.toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
  }
  return formatTimeShort(ts);
}

function formatChartPrice(value: number, range: number): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return '--';
  const abs = Math.abs(num);
  if (abs >= 1000) {
    if (range > 0 && range < 50) {
      return num.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    }
    return num.toLocaleString('en-US', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  }
  if (abs >= 100) return num.toFixed(range > 0 && range < 2 ? 3 : 2);
  if (abs >= 10) return num.toFixed(range > 0 && range < 0.5 ? 3 : 2);
  if (abs >= 1) return num.toFixed(range > 0 && range < 0.05 ? 4 : 3);
  if (abs >= 0.01) return num.toFixed(5);
  return num.toFixed(8);
}

export function CandlestickChart({
  candles,
  livePrice,
  timeframe,
  showEma,
  showVwap,
  showBollinger,
  showSupertrend,
  showVolume,
  showRsi,
  showMacd,
  showPatterns = true,
  candleForecast = null,
  fitLevels = false,
  openPosition,
  tpPct,
  slPct,
  loading,
  error,
  onRetry,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{active: boolean; startX: number; startOffset: number}>({
    active: false,
    startX: 0,
    startOffset: 0,
  });
  const activePointersRef = useRef<Map<number, {x: number; y: number}>>(new Map());
  const pinchRef = useRef<{active: boolean; startDist: number; startZoom: number}>({
    active: false,
    startDist: 0,
    startZoom: 50,
  });

  const [size, setSize] = useState({width: 720, height: 360});
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [pointerY, setPointerY] = useState<number | null>(null);
  const [userZoom, setUserZoom] = useState<number | null>(null);
  const [panOffset, setPanOffset] = useState(0);

  // Full-series indicators computed over all fetched candles so zoomed views stay exact
  const indicators = useMemo(() => {
    const closes = candles.map((c) => c.c);
    return {
      e9: emaSeries(closes, 9),
      e21: emaSeries(closes, 21),
      e50: emaSeries(closes, 50),
      vwap: vwapSeries(candles),
      bb: bollingerSeries(closes, 20, 2),
      st: supertrendSeries(candles, 10, 3),
      rsi: rsiSeries(closes, 14),
      macd: macdSeries(closes),
    };
  }, [candles]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({width: Math.floor(rect.width), height: Math.floor(rect.height)});
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setPanOffset((prev) => {
      const maxOff = Math.max(0, candles.length - MIN_VISIBLE_BARS);
      return Math.min(prev, maxOff);
    });
  }, [candles.length]);

  const defaultVisibleBars = size.width < 520 ? 50 : size.width < 820 ? 75 : 100;
  const visibleCount = Math.max(
    1,
    Math.min(
      candles.length,
      Math.max(MIN_VISIBLE_BARS, Math.min(MAX_VISIBLE_BARS, userZoom ?? defaultVisibleBars)),
    ),
  );
  const maxOffset = Math.max(0, candles.length - visibleCount);
  const clampedOffset = Math.max(0, Math.min(maxOffset, panOffset));
  const endIdx = candles.length - clampedOffset;
  const startIdx = Math.max(0, endIdx - visibleCount);

  const viewCandles = useMemo(() => candles.slice(startIdx, endIdx), [candles, startIdx, endIdx]);
  const viewInd = useMemo(
    () => ({
      e9: indicators.e9.slice(startIdx, endIdx),
      e21: indicators.e21.slice(startIdx, endIdx),
      e50: indicators.e50.slice(startIdx, endIdx),
      vwap: indicators.vwap.slice(startIdx, endIdx),
      bbUpper: indicators.bb.upper.slice(startIdx, endIdx),
      bbMid: indicators.bb.mid.slice(startIdx, endIdx),
      bbLower: indicators.bb.lower.slice(startIdx, endIdx),
      stVal: indicators.st.values.slice(startIdx, endIdx),
      stDir: indicators.st.dirs.slice(startIdx, endIdx),
      rsi: indicators.rsi.slice(startIdx, endIdx),
      macdLine: indicators.macd.line.slice(startIdx, endIdx),
      macdSig: indicators.macd.signal.slice(startIdx, endIdx),
      macdHist: indicators.macd.hist.slice(startIdx, endIdx),
    }),
    [indicators, startIdx, endIdx],
  );

  const visibleDetections = useMemo(() => {
    if (!showPatterns || !candleForecast?.detections?.length) return [] as CandlePatternDetection[];
    return candleForecast.detections.filter((d) => d.index >= startIdx && d.index < endIdx);
  }, [showPatterns, candleForecast, startIdx, endIdx]);

  const detectionByViewIdx = useMemo(() => {
    const map = new Map<number, CandlePatternDetection>();
    for (const d of visibleDetections) {
      map.set(d.index - startIdx, d);
    }
    return map;
  }, [visibleDetections, startIdx]);

  const effectiveSlPct = useMemo(() => {
    if (!openPosition) return -Math.abs(slPct);
    if (typeof openPosition.stopOverridePct === 'number' && Number.isFinite(openPosition.stopOverridePct)) {
      return openPosition.stopOverridePct;
    }
    return -Math.abs(slPct);
  }, [openPosition, slPct]);

  const stopLabel = useMemo(() => {
    if (!openPosition) return 'SL';
    if (typeof openPosition.stopOverridePct === 'number' && openPosition.stopOverridePct > 0.06) {
      return 'TSL';
    }
    if (
      openPosition.breakEvenArmed ||
      (typeof openPosition.stopOverridePct === 'number' && openPosition.stopOverridePct >= 0)
    ) {
      return 'BE';
    }
    return 'SL';
  }, [openPosition]);

  const tpPrice = useMemo(() => {
    if (!openPosition) return null;
    return openPosition.side === 'BUY'
      ? openPosition.entry * (1 + tpPct / 100)
      : openPosition.entry * (1 - tpPct / 100);
  }, [openPosition, tpPct]);

  const slPrice = useMemo(() => {
    if (!openPosition) return null;
    return openPosition.side === 'BUY'
      ? openPosition.entry * (1 + effectiveSlPct / 100)
      : openPosition.entry * (1 - effectiveSlPct / 100);
  }, [openPosition, effectiveSlPct]);

  const extraPaneCount = (showRsi ? 1 : 0) + (showMacd ? 1 : 0);
  const canvasHeightClass =
    extraPaneCount === 2
      ? 'h-[470px] sm:h-[520px] lg:h-[580px]'
      : extraPaneCount === 1
        ? 'h-[395px] sm:h-[450px] lg:h-[505px]'
        : 'h-[310px] sm:h-[370px] lg:h-[430px]';

  const layout = useMemo(() => {
    const padLeft = 10;
    const padRight = size.width < 480 ? 72 : 84;
    const padTop = 18;
    const padBottom = 24;
    const gap = 8;
    const plotW = Math.max(40, size.width - padLeft - padRight);
    const totalH = Math.max(150, size.height - padTop - padBottom);

    const rsiH = showRsi ? 68 : 0;
    const macdH = showMacd ? 68 : 0;
    const subGap = (showRsi ? gap : 0) + (showMacd ? gap : 0);
    const mainAreaH = Math.max(120, totalH - rsiH - macdH - subGap);
    const volH = showVolume ? Math.floor(mainAreaH * 0.19) : 0;
    const priceH = mainAreaH - volH - (showVolume ? gap : 0);

    const volTop = padTop + priceH + (showVolume ? gap : 0);
    const rsiTop = padTop + mainAreaH + (showRsi ? gap : 0);
    const macdTop = rsiTop + rsiH + (showMacd ? gap : 0);

    return {
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      priceH,
      volH,
      volTop,
      rsiH,
      rsiTop,
      macdH,
      macdTop,
      totalH,
      mainBottom: padTop + mainAreaH,
    };
  }, [size, showVolume, showRsi, showMacd]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(size.width * dpr));
    canvas.height = Math.max(1, Math.floor(size.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#081321';
    ctx.fillRect(0, 0, size.width, size.height);

    if (viewCandles.length === 0) return;

    const {padLeft, padTop, plotW, priceH, volH, volTop, rsiH, rsiTop, macdH, macdTop} = layout;
    const isAtLatest = clampedOffset === 0;

    let minP = Infinity;
    let maxP = -Infinity;
    let maxV = 0;

    for (let i = 0; i < viewCandles.length; i += 1) {
      const c = viewCandles[i];
      if (c.l < minP) minP = c.l;
      if (c.h > maxP) maxP = c.h;
      if (c.v > maxV) maxV = c.v;
      if (showEma) {
        for (const v of [viewInd.e9[i], viewInd.e21[i], viewInd.e50[i]]) {
          if (v !== null && v < minP) minP = v;
          if (v !== null && v > maxP) maxP = v;
        }
      }
      if (showVwap && viewInd.vwap[i] !== null) {
        const vw = viewInd.vwap[i] as number;
        if (vw < minP) minP = vw;
        if (vw > maxP) maxP = vw;
      }
      if (showBollinger) {
        if (viewInd.bbUpper[i] !== null && (viewInd.bbUpper[i] as number) > maxP) {
          maxP = viewInd.bbUpper[i] as number;
        }
        if (viewInd.bbLower[i] !== null && (viewInd.bbLower[i] as number) < minP) {
          minP = viewInd.bbLower[i] as number;
        }
      }
      if (showSupertrend && viewInd.stVal[i] !== null) {
        const st = viewInd.stVal[i] as number;
        if (st < minP) minP = st;
        if (st > maxP) maxP = st;
      }
    }

    if (isAtLatest && livePrice && Number.isFinite(livePrice) && livePrice > 0) {
      if (livePrice < minP) minP = livePrice;
      if (livePrice > maxP) maxP = livePrice;
    }

    if (openPosition && fitLevels) {
      for (const r of [openPosition.entry, tpPrice, slPrice]) {
        if (r !== null && Number.isFinite(r) && r > 0) {
          if (r < minP) minP = r;
          if (r > maxP) maxP = r;
        }
      }
    }

    const baseRange = maxP - minP;
    const rawRange = baseRange > 0 ? baseRange : Math.max(maxP * 0.002, 0.0001);
    const padRange = rawRange * (fitLevels && openPosition ? 0.09 : 0.11);
    minP -= padRange;
    maxP += padRange;
    const range = maxP - minP || 1;

    const toY = (price: number) => padTop + ((maxP - price) / range) * priceH;
    const step = plotW / viewCandles.length;
    const candleW = Math.max(2, Math.min(12, step * 0.64));

    // Gridlines & price axis
    const gridLines = 5;
    ctx.strokeStyle = 'rgba(142, 163, 185, 0.11)';
    ctx.lineWidth = 1;
    ctx.font = '10.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#7b92ab';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= gridLines; i += 1) {
      const ratio = i / gridLines;
      const y = Math.round(padTop + ratio * priceH) + 0.5;
      const priceVal = maxP - ratio * range;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText(formatChartPrice(priceVal, rawRange), padLeft + plotW + 7, y);
    }

    // Time axis
    const timeTicks = size.width < 500 ? 4 : 6;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#7b92ab';
    for (let i = 0; i < timeTicks; i += 1) {
      const idx = Math.min(
        viewCandles.length - 1,
        Math.round((i / Math.max(1, timeTicks - 1)) * (viewCandles.length - 1)),
      );
      const x = padLeft + idx * step + step / 2;
      ctx.fillText(formatAxisLabel(viewCandles[idx].t, timeframe), x, size.height - 17);
    }

    // Volume bars
    if (showVolume && volH > 0 && maxV > 0) {
      const sepY = Math.round(volTop - 4) + 0.5;
      ctx.strokeStyle = 'rgba(142, 163, 185, 0.08)';
      ctx.beginPath();
      ctx.moveTo(padLeft, sepY);
      ctx.lineTo(padLeft + plotW, sepY);
      ctx.stroke();

      const volBaseY = volTop + volH;
      for (let i = 0; i < viewCandles.length; i += 1) {
        const c = viewCandles[i];
        const barH = Math.max(1, (c.v / maxV) * volH);
        const x = padLeft + i * step + (step - candleW) / 2;
        ctx.fillStyle =
          c.c >= c.o ? 'rgba(32, 201, 151, 0.28)' : 'rgba(255, 89, 104, 0.28)';
        ctx.fillRect(x, volBaseY - barH, candleW, barH);
      }
    }

    // Clip overlays & candles inside price area
    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop - 1, plotW, priceH + 2);
    ctx.clip();

    // Bollinger Bands shaded envelope
    if (showBollinger) {
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < viewInd.bbUpper.length; i += 1) {
        const val = viewInd.bbUpper[i];
        if (val === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = toY(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      for (let i = viewInd.bbLower.length - 1; i >= 0; i -= 1) {
        const val = viewInd.bbLower[i];
        if (val === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = toY(val);
        ctx.lineTo(x, y);
      }
      if (started) {
        ctx.closePath();
        ctx.fillStyle = 'rgba(139, 156, 181, 0.08)';
        ctx.fill();
      }

      const drawBand = (series: Array<number | null>, color: string, dashed: boolean) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.setLineDash(dashed ? [3, 3] : []);
        let on = false;
        for (let i = 0; i < series.length; i += 1) {
          const val = series[i];
          if (val === null) continue;
          const x = padLeft + i * step + step / 2;
          const y = toY(val);
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };
      drawBand(viewInd.bbUpper, 'rgba(139, 156, 181, 0.55)', false);
      drawBand(viewInd.bbLower, 'rgba(139, 156, 181, 0.55)', false);
      drawBand(viewInd.bbMid, 'rgba(139, 156, 181, 0.45)', true);
      ctx.restore();
    }

    // Position reference lines (Entry / TP / SL)
    const refItems: Array<{
      price: number;
      color: string;
      label: string;
      dashed: boolean;
      inView: boolean;
      edge: 'top' | 'bottom' | null;
      y: number;
    }> = [];

    if (openPosition) {
      const candidates = [
        {price: openPosition.entry, color: '#f5c451', label: 'ENTRY', dashed: false},
        {price: tpPrice, color: '#20c997', label: 'TP', dashed: true},
        {price: slPrice, color: '#ff5968', label: stopLabel, dashed: true},
      ];
      for (const item of candidates) {
        if (item.price === null || !Number.isFinite(item.price) || item.price <= 0) continue;
        const y = toY(item.price);
        const inView = y >= padTop + 1 && y <= padTop + priceH - 1;
        const edge: 'top' | 'bottom' | null = inView ? null : y < padTop + 1 ? 'top' : 'bottom';
        refItems.push({price: item.price, color: item.color, label: item.label, dashed: item.dashed, inView, edge, y});
      }
      for (const ref of refItems) {
        if (!ref.inView) continue;
        ctx.save();
        ctx.strokeStyle = ref.color;
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1;
        if (ref.dashed) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padLeft, Math.round(ref.y) + 0.5);
        ctx.lineTo(padLeft + plotW, Math.round(ref.y) + 0.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Candlesticks
    for (let i = 0; i < viewCandles.length; i += 1) {
      const c = viewCandles[i];
      const isBull = c.c >= c.o;
      const color = isBull ? '#20c997' : '#ff5968';
      const cx = padLeft + i * step + step / 2;
      const yHigh = toY(c.h);
      const yLow = toY(c.l);
      const yOpen = toY(c.o);
      const yClose = toY(c.c);
      const bodyTop = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, yHigh);
      ctx.lineTo(Math.round(cx) + 0.5, yLow);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.fillRect(cx - candleW / 2, bodyTop, candleW, bodyH);
    }

    // Helper for overlay lines
    const drawOverlayLine = (
      series: Array<number | null>,
      color: string,
      width = 1.4,
      dash: number[] = [],
    ) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < series.length; i += 1) {
        const val = series[i];
        if (val === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = toY(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (showEma) {
      drawOverlayLine(viewInd.e50, COLORS.e50, 1.35);
      drawOverlayLine(viewInd.e21, COLORS.e21, 1.35);
      drawOverlayLine(viewInd.e9, COLORS.e9, 1.35);
    }

    if (showVwap) {
      drawOverlayLine(viewInd.vwap, COLORS.vwap, 1.6, [5, 3]);
    }

    // Supertrend colored segments
    if (showSupertrend) {
      ctx.save();
      ctx.lineWidth = 1.8;
      for (let i = 1; i < viewInd.stVal.length; i += 1) {
        const vPrev = viewInd.stVal[i - 1];
        const vCurr = viewInd.stVal[i];
        const dPrev = viewInd.stDir[i - 1];
        const dCurr = viewInd.stDir[i];
        if (vPrev === null || vCurr === null || !dCurr) continue;
        if (dPrev !== dCurr) continue;
        const x1 = padLeft + (i - 1) * step + step / 2;
        const x2 = padLeft + i * step + step / 2;
        ctx.strokeStyle = dCurr === 'UP' ? COLORS.stUp : COLORS.stDown;
        ctx.beginPath();
        ctx.moveTo(x1, toY(vPrev));
        ctx.lineTo(x2, toY(vCurr));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Candlestick Pattern Arrow Pins & Zoom-Adaptive Tags
    if (showPatterns && visibleDetections.length > 0) {
      ctx.save();
      const showTags = step >= 8;
      const minTagConviction = step >= 15 ? 1 : step >= 10 ? 2 : 3;
      const minArrowGapPx = step >= 8 ? 0 : 12;
      const lastBullX = {val: -999};
      const lastBearX = {val: -999};
      const placedBoxes: Array<{x1: number; y1: number; x2: number; y2: number}> = [];

      ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const det of visibleDetections) {
        const viewIdx = det.index - startIdx;
        if (viewIdx < 0 || viewIdx >= viewCandles.length) continue;
        const c = viewCandles[viewIdx];
        const cx = padLeft + viewIdx * step + step / 2;
        const isBear = det.direction === 'BEAR';
        const isNeutral = det.direction === 'NEUTRAL';

        // Avoid clutter when zoomed far out
        if (minArrowGapPx > 0 && det.conviction < 3) {
          const tracker = isBear ? lastBearX : lastBullX;
          if (cx - tracker.val < minArrowGapPx) continue;
        }
        if (isBear) lastBearX.val = cx;
        else lastBullX.val = cx;

        const color = isBear ? '#ff5968' : isNeutral ? '#f5c451' : '#20c997';
        const yEdge = isBear ? toY(c.h) : toY(c.l);
        const arrowOffset = 6;
        const triSize = step >= 10 ? 3.8 : 2.8;

        ctx.fillStyle = color;
        ctx.beginPath();
        if (isBear) {
          const tipY = Math.max(padTop + triSize + 1, yEdge - arrowOffset);
          ctx.moveTo(cx, tipY);
          ctx.lineTo(cx - triSize, tipY - triSize * 1.4);
          ctx.lineTo(cx + triSize, tipY - triSize * 1.4);
        } else if (isNeutral) {
          const cy = Math.min(padTop + priceH - triSize - 2, yEdge + arrowOffset + triSize);
          ctx.moveTo(cx, cy - triSize);
          ctx.lineTo(cx + triSize, cy);
          ctx.lineTo(cx, cy + triSize);
          ctx.lineTo(cx - triSize, cy);
        } else {
          const tipY = Math.min(padTop + priceH - triSize - 1, yEdge + arrowOffset);
          ctx.moveTo(cx, tipY);
          ctx.lineTo(cx - triSize, tipY + triSize * 1.4);
          ctx.lineTo(cx + triSize, tipY + triSize * 1.4);
        }
        ctx.closePath();
        ctx.fill();

        if (showTags && det.conviction >= minTagConviction) {
          const labelW = ctx.measureText(det.tag).width + 6;
          const labelH = 11.5;
          const lx = Math.max(padLeft + 1, Math.min(padLeft + plotW - labelW - 1, cx - labelW / 2));
          const ly = isBear
            ? Math.max(padTop + 1, yEdge - arrowOffset - triSize * 1.4 - labelH - 2)
            : Math.min(padTop + priceH - labelH - 1, yEdge + arrowOffset + triSize * 1.4 + 2);

          const overlaps = placedBoxes.some(
            (b) => lx < b.x2 + 2 && lx + labelW > b.x1 - 2 && ly < b.y2 + 1 && ly + labelH > b.y1 - 1,
          );
          if (!overlaps) {
            placedBoxes.push({x1: lx, y1: ly, x2: lx + labelW, y2: ly + labelH});
            ctx.fillStyle = 'rgba(8, 19, 33, 0.88)';
            ctx.fillRect(lx, ly, labelW, labelH);
            ctx.strokeStyle = isBear
              ? 'rgba(255, 89, 104, 0.55)'
              : isNeutral
                ? 'rgba(245, 196, 81, 0.55)'
                : 'rgba(32, 201, 151, 0.55)';
            ctx.lineWidth = 0.75;
            ctx.strokeRect(lx + 0.5, ly + 0.5, labelW - 1, labelH - 1);
            ctx.fillStyle = color;
            ctx.fillText(det.tag, lx + labelW / 2, ly + labelH / 2 + 0.5);
          }
        }
      }
      ctx.restore();
    }

    ctx.restore();

    // Reference badges (collision-avoidant + off-screen directional edge pins)
    if (refItems.length > 0) {
      ctx.save();
      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      const drawBadge = (text: string, x: number, y: number, color: string) => {
        const h = 15;
        const w = ctx.measureText(text).width + 10;
        const clampedX = Math.min(padLeft + plotW - w - 2, x);
        ctx.fillStyle = 'rgba(13, 25, 40, 0.94)';
        ctx.fillRect(clampedX, y, w, h);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(clampedX + 0.5, y + 0.5, w - 1, h - 1);
        ctx.fillStyle = color;
        ctx.fillText(text, clampedX + 5, y + h / 2 + 0.5);
        return clampedX + w;
      };

      const usedY: number[] = [];
      for (const ref of refItems.filter((r) => r.inView)) {
        let ry = Math.max(padTop + 2, Math.min(padTop + priceH - 17, ref.y - 8));
        for (const prevY of usedY) {
          if (Math.abs(ry - prevY) < 17) {
            ry = ry + 17 <= padTop + priceH - 17 ? prevY + 17 : Math.max(padTop + 2, prevY - 17);
          }
        }
        usedY.push(ry);
        drawBadge(`${ref.label} ${formatChartPrice(ref.price, rawRange)}`, padLeft + 6, ry, ref.color);
      }
      let topX = padLeft + 6;
      for (const ref of refItems.filter((r) => r.edge === 'top')) {
        topX = drawBadge(`▲ ${ref.label} ${formatChartPrice(ref.price, rawRange)}`, topX, padTop + 3, ref.color) + 6;
      }
      let botX = padLeft + 6;
      for (const ref of refItems.filter((r) => r.edge === 'bottom')) {
        botX = drawBadge(`▼ ${ref.label} ${formatChartPrice(ref.price, rawRange)}`, botX, padTop + priceH - 18, ref.color) + 6;
      }
      ctx.restore();
    }

    // Live price tag
    const currentPx = livePrice ?? candles[candles.length - 1].c;
    if (Number.isFinite(currentPx) && currentPx > 0) {
      const y = toY(currentPx);
      const isUp = currentPx >= candles[candles.length - 1].o;
      const lineColor = isUp ? '#20c997' : '#ff5968';
      ctx.save();
      if (y >= padTop && y <= padTop + priceH) {
        ctx.strokeStyle = lineColor;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, Math.round(y) + 0.5);
        ctx.lineTo(padLeft + plotW, Math.round(y) + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const tagY = Math.max(padTop + 9, Math.min(padTop + priceH - 9, y));
      ctx.fillStyle = lineColor;
      ctx.fillRect(padLeft + plotW + 2, tagY - 9, layout.padRight - 4, 18);
      ctx.fillStyle = '#07111e';
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatChartPrice(currentPx, rawRange), padLeft + plotW + 6, tagY + 0.5);
      ctx.restore();
    }

    // RSI (14) Oscillator Sub-Pane
    if (showRsi && rsiH > 0) {
      ctx.save();
      const sepY = Math.round(rsiTop - 4) + 0.5;
      ctx.strokeStyle = '#223449';
      ctx.beginPath();
      ctx.moveTo(padLeft, sepY);
      ctx.lineTo(padLeft + plotW + layout.padRight, sepY);
      ctx.stroke();

      const y70 = rsiTop + (1 - 70 / 100) * rsiH;
      const y50 = rsiTop + (1 - 50 / 100) * rsiH;
      const y30 = rsiTop + (1 - 30 / 100) * rsiH;

      ctx.fillStyle = 'rgba(245, 196, 81, 0.05)';
      ctx.fillRect(padLeft, y70, plotW, y30 - y70);

      ctx.strokeStyle = 'rgba(142, 163, 185, 0.25)';
      ctx.setLineDash([3, 3]);
      for (const gy of [y70, y50, y30]) {
        ctx.beginPath();
        ctx.moveTo(padLeft, Math.round(gy) + 0.5);
        ctx.lineTo(padLeft + plotW, Math.round(gy) + 0.5);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.fillStyle = '#7b92ab';
      ctx.font = '9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('70', padLeft + plotW + 7, y70);
      ctx.fillText('30', padLeft + plotW + 7, y30);

      ctx.strokeStyle = COLORS.rsi;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < viewInd.rsi.length; i += 1) {
        const val = viewInd.rsi[i];
        if (val === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = rsiTop + (1 - Math.max(0, Math.min(100, val)) / 100) * rsiH;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      const lastRsi = viewInd.rsi[hoverIndex ?? viewInd.rsi.length - 1];
      ctx.fillStyle = COLORS.rsi;
      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      ctx.textBaseline = 'top';
      ctx.fillText(`RSI(14) ${lastRsi !== null && lastRsi !== undefined ? lastRsi.toFixed(1) : '--'}`, padLeft + 4, rsiTop + 2);
      ctx.restore();
    }

    // MACD (12, 26, 9) Sub-Pane
    if (showMacd && macdH > 0) {
      ctx.save();
      const sepY = Math.round(macdTop - 4) + 0.5;
      ctx.strokeStyle = '#223449';
      ctx.beginPath();
      ctx.moveTo(padLeft, sepY);
      ctx.lineTo(padLeft + plotW + layout.padRight, sepY);
      ctx.stroke();

      let maxAbs = 0;
      for (let i = 0; i < viewInd.macdLine.length; i += 1) {
        const l = viewInd.macdLine[i];
        const s = viewInd.macdSig[i];
        const h = viewInd.macdHist[i];
        if (l !== null) maxAbs = Math.max(maxAbs, Math.abs(l));
        if (s !== null) maxAbs = Math.max(maxAbs, Math.abs(s));
        if (h !== null) maxAbs = Math.max(maxAbs, Math.abs(h));
      }
      if (maxAbs === 0) maxAbs = 1;
      const toMY = (v: number) => macdTop + macdH / 2 - (v / maxAbs) * (macdH * 0.44);
      const zeroY = Math.round(toMY(0)) + 0.5;

      ctx.strokeStyle = 'rgba(142, 163, 185, 0.22)';
      ctx.beginPath();
      ctx.moveTo(padLeft, zeroY);
      ctx.lineTo(padLeft + plotW, zeroY);
      ctx.stroke();

      for (let i = 0; i < viewInd.macdHist.length; i += 1) {
        const h = viewInd.macdHist[i];
        if (h === null) continue;
        const x = padLeft + i * step + (step - candleW) / 2;
        const hy = toMY(h);
        ctx.fillStyle = h >= 0 ? 'rgba(32, 201, 151, 0.55)' : 'rgba(255, 89, 104, 0.55)';
        ctx.fillRect(x, Math.min(zeroY, hy), candleW, Math.max(1, Math.abs(hy - zeroY)));
      }

      const drawMacdLine = (arr: Array<number | null>, color: string) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        let on = false;
        for (let i = 0; i < arr.length; i += 1) {
          const v = arr[i];
          if (v === null) continue;
          const x = padLeft + i * step + step / 2;
          const y = toMY(v);
          if (!on) {
            ctx.moveTo(x, y);
            on = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      };
      drawMacdLine(viewInd.macdLine, COLORS.macdLine);
      drawMacdLine(viewInd.macdSig, COLORS.macdSig);

      const mIdx = hoverIndex ?? viewInd.macdHist.length - 1;
      const mHist = viewInd.macdHist[mIdx];
      ctx.fillStyle = COLORS.macdLine;
      ctx.font = 'bold 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `MACD ${mHist !== null && mHist !== undefined ? mHist.toFixed(Math.abs(mHist) >= 1 ? 2 : 5) : '--'}`,
        padLeft + 4,
        macdTop + 2,
      );
      ctx.restore();
    }

    // Crosshair across main chart + all open sub-panes
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < viewCandles.length) {
      const cx = Math.round(padLeft + hoverIndex * step + step / 2) + 0.5;
      const bottomY = showMacd
        ? macdTop + macdH
        : showRsi
          ? rsiTop + rsiH
          : showVolume
            ? volTop + volH
            : padTop + priceH;
      ctx.save();
      ctx.strokeStyle = 'rgba(237, 244, 252, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, bottomY);
      ctx.stroke();

      if (pointerY !== null && pointerY >= padTop && pointerY <= padTop + priceH) {
        const py = Math.round(pointerY) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padLeft, py);
        ctx.lineTo(padLeft + plotW, py);
        ctx.stroke();
        ctx.setLineDash([]);

        const hoverPrice = maxP - ((pointerY - padTop) / priceH) * range;
        ctx.fillStyle = '#1f334a';
        ctx.fillRect(padLeft + plotW + 2, py - 9, layout.padRight - 4, 18);
        ctx.fillStyle = '#edf4fc';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(formatChartPrice(hoverPrice, rawRange), padLeft + plotW + 6, py + 0.5);
      }
      ctx.restore();
    }
  }, [
    candles,
    clampedOffset,
    fitLevels,
    hoverIndex,
    layout,
    livePrice,
    openPosition,
    pointerY,
    showBollinger,
    showEma,
    showMacd,
    showRsi,
    showSupertrend,
    showVolume,
    showVwap,
    showPatterns,
    size,
    slPrice,
    startIdx,
    stopLabel,
    timeframe,
    tpPrice,
    viewCandles,
    viewInd,
    visibleDetections,
  ]);

  const pointerDistance = (pts: Array<{x: number; y: number}>): number => {
    const dx = pts[0].x - pts[1].x;
    const dy = pts[0].y - pts[1].y;
    return Math.hypot(dx, dy);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    const pts = Array.from(activePointersRef.current.values());

    if (pts.length === 2) {
      dragRef.current.active = false;
      pinchRef.current = {
        active: true,
        startDist: Math.max(10, pointerDistance(pts)),
        startZoom: userZoom ?? visibleCount,
      };
      return;
    }

    if (pts.length === 1 && (e.pointerType !== 'mouse' || e.button === 0)) {
      dragRef.current = {active: true, startX: e.clientX, startOffset: clampedOffset};
      // Show crosshair readout immediately on touch tap
      if (e.pointerType === 'touch') {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        if (viewCandles.length > 0 && x >= layout.padLeft && x <= layout.padLeft + layout.plotW) {
          const idx = Math.floor(((x - layout.padLeft) / layout.plotW) * viewCandles.length);
          setHoverIndex(Math.max(0, Math.min(viewCandles.length - 1, idx)));
          setPointerY(e.clientY - rect.top);
        }
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    }
    const pts = Array.from(activePointersRef.current.values());

    // Two-finger pinch-to-zoom (touch & trackpad pointer events)
    if (pinchRef.current.active && pts.length >= 2 && candles.length > MIN_VISIBLE_BARS) {
      const dist = Math.max(10, pointerDistance(pts));
      const scale = pinchRef.current.startDist / dist;
      const nextZoom = Math.round(
        Math.max(
          MIN_VISIBLE_BARS,
          Math.min(Math.min(MAX_VISIBLE_BARS, candles.length), pinchRef.current.startZoom * scale),
        ),
      );
      setUserZoom(nextZoom);
      return;
    }

    // Drag pan (mouse & single-finger touch)
    if (dragRef.current.active && candles.length > visibleCount) {
      const dx = e.clientX - dragRef.current.startX;
      if (Math.abs(dx) > 4 || e.pointerType === 'mouse') {
        const step = layout.plotW / Math.max(1, visibleCount);
        const barsShift = Math.round(dx / Math.max(3, step));
        setPanOffset(Math.max(0, Math.min(maxOffset, dragRef.current.startOffset + barsShift)));
        return;
      }
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (viewCandles.length === 0 || x < layout.padLeft || x > layout.padLeft + layout.plotW) {
      setHoverIndex(null);
      setPointerY(null);
      return;
    }
    const idx = Math.floor(((x - layout.padLeft) / layout.plotW) * viewCandles.length);
    setHoverIndex(Math.max(0, Math.min(viewCandles.length - 1, idx)));
    setPointerY(y);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current.active = false;
    }
    if (activePointersRef.current.size === 0) {
      dragRef.current.active = false;
    }
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size === 0) {
      dragRef.current.active = false;
      pinchRef.current.active = false;
    }
    if (e.pointerType === 'mouse') {
      setHoverIndex(null);
      setPointerY(null);
    }
  };

  const wheelStateRef = useRef({len: candles.length, zoom: visibleCount});
  wheelStateRef.current = {len: candles.length, zoom: userZoom ?? visibleCount};

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (wheelStateRef.current.len <= MIN_VISIBLE_BARS) return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? 8 : -8;
      const maxBars = Math.min(MAX_VISIBLE_BARS, wheelStateRef.current.len);
      setUserZoom(Math.max(MIN_VISIBLE_BARS, Math.min(maxBars, wheelStateRef.current.zoom + delta)));
    };
    canvas.addEventListener('wheel', onNativeWheel, {passive: false});
    return () => canvas.removeEventListener('wheel', onNativeWheel);
  }, []);

  const inspectedIdx = hoverIndex !== null ? hoverIndex : viewCandles.length - 1;
  const inspectedCandle = inspectedIdx >= 0 ? viewCandles[inspectedIdx] ?? null : null;

  const activeRange = useMemo(() => {
    if (viewCandles.length === 0) return 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of viewCandles) {
      if (c.l < lo) lo = c.l;
      if (c.h > hi) hi = c.h;
    }
    return hi - lo;
  }, [viewCandles]);

  const stDirLabel = viewInd.stDir[inspectedIdx];
  const stValRead = viewInd.stVal[inspectedIdx];
  const vwapRead = viewInd.vwap[inspectedIdx];
  const inspectedPattern = showPatterns ? detectionByViewIdx.get(inspectedIdx) ?? null : null;
  const inspectedPatternStats = useMemo(() => {
    if (!inspectedPattern || !candleForecast) return null;
    return candleForecast.patternStats.find((s) => s.id === inspectedPattern.id) ?? null;
  }, [inspectedPattern, candleForecast]);

  return (
    <div className="relative flex flex-col">
      {/* Compact OHLCV + Active Indicator Readout Strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-[11px] font-mono tabular-nums text-[#8ea3b9] bg-[#0a1524] border-b border-[#223449]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {inspectedCandle ? (
            <>
              <span className="text-[#edf4fc]">
                {new Date(inspectedCandle.t).toLocaleString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })}
              </span>
              <span>O <strong className="font-medium text-[#edf4fc]">{formatChartPrice(inspectedCandle.o, activeRange)}</strong></span>
              <span>H <strong className="font-medium text-[#20c997]">{formatChartPrice(inspectedCandle.h, activeRange)}</strong></span>
              <span>L <strong className="font-medium text-[#ff5968]">{formatChartPrice(inspectedCandle.l, activeRange)}</strong></span>
              <span>
                C <strong className={`font-medium ${inspectedCandle.c >= inspectedCandle.o ? 'text-[#20c997]' : 'text-[#ff5968]'}`}>
                  {formatChartPrice(inspectedCandle.c, activeRange)}
                </strong>
              </span>
              <span>Vol <strong className="font-medium text-[#edf4fc]">{formatCompactNumber(inspectedCandle.v)}</strong></span>
            </>
          ) : (
            <span>Awaiting candlestick data...</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {showEma && inspectedCandle && (
            <>
              <span style={{color: COLORS.e9}}>E9 {viewInd.e9[inspectedIdx] ? formatChartPrice(viewInd.e9[inspectedIdx] as number, activeRange) : '--'}</span>
              <span style={{color: COLORS.e21}}>E21 {viewInd.e21[inspectedIdx] ? formatChartPrice(viewInd.e21[inspectedIdx] as number, activeRange) : '--'}</span>
              <span style={{color: COLORS.e50}}>E50 {viewInd.e50[inspectedIdx] ? formatChartPrice(viewInd.e50[inspectedIdx] as number, activeRange) : '--'}</span>
            </>
          )}
          {showVwap && vwapRead !== null && vwapRead !== undefined && (
            <span style={{color: COLORS.vwap}}>VWAP {formatChartPrice(vwapRead, activeRange)}</span>
          )}
          {showSupertrend && stValRead !== null && stValRead !== undefined && (
            <span style={{color: stDirLabel === 'UP' ? COLORS.stUp : COLORS.stDown}}>
              ST {formatChartPrice(stValRead, activeRange)}
            </span>
          )}
          {openPosition && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                openPosition.side === 'BUY' ? 'bg-[#20c997]/15 text-[#20c997]' : 'bg-[#ff5968]/15 text-[#ff5968]'
              }`}
            >
              {(() => {
                const posMeta = getInstrumentMeta(openPosition.symbol);
                return `${openPosition.side} ${formatLotSize(openPosition.qty, posMeta.category, openPosition.symbol, posMeta.unit)} @ ${formatPrice(openPosition.entry)}`;
              })()}
            </span>
          )}
          {inspectedPattern && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                inspectedPattern.direction === 'BULL'
                  ? 'bg-[#20c997]/15 text-[#20c997]'
                  : inspectedPattern.direction === 'BEAR'
                    ? 'bg-[#ff5968]/15 text-[#ff5968]'
                    : 'bg-[#f5c451]/15 text-[#f5c451]'
              }`}
            >
              {inspectedPattern.direction === 'BULL' ? '▲ ' : inspectedPattern.direction === 'BEAR' ? '▼ ' : '◆ '}
              {inspectedPattern.name}
              {inspectedPatternStats && (inspectedPatternStats.eval10Count > 0 || inspectedPatternStats.eval5Count > 0)
                ? ` · ${inspectedPatternStats.eval10Count > 0 ? `${inspectedPatternStats.hitRate10.toFixed(0)}% (10b)` : `${inspectedPatternStats.hitRate5.toFixed(0)}% (5b)`} n=${inspectedPatternStats.eval10Count || inspectedPatternStats.eval5Count}`
                : ''}
            </span>
          )}
        </div>
      </div>

      {/* Responsive Canvas Wrapper */}
      <div
        ref={containerRef}
        className={`relative w-full ${canvasHeightClass} bg-[#081321] select-none`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          className="block w-full h-full cursor-crosshair touch-none"
        />

        {loading && candles.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#081321]/90 text-sm text-[#8ea3b9]">
            <div className="h-5 w-5 rounded-full border-2 border-[#223449] border-t-[#f5c451] animate-spin" />
            <span>Loading live market candles…</span>
          </div>
        )}

        {error && candles.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#081321]/95 px-6 text-center">
            <p className="text-sm font-medium text-[#edf4fc]">Market data unavailable</p>
            <p className="text-xs text-[#8ea3b9] max-w-sm">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#152538] text-[#edf4fc] border border-[#2e455f] hover:bg-[#1c3048] transition-colors whitespace-nowrap"
              >
                Retry feed
              </button>
            )}
          </div>
        )}
      </div>

      {/* Dedicated Zoom & Window Footer Bar */}
      {candles.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#0a1524] border-t border-[#223449] text-[11px] font-mono tabular-nums text-[#8ea3b9]">
          <span className="truncate">
            {visibleCount < candles.length || clampedOffset > 0
              ? `Bars ${startIdx + 1}–${endIdx} of ${candles.length}`
              : `${candles.length} bars · ${fitLevels && openPosition ? 'TP/SL scale' : 'Auto price scale'}`}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setUserZoom(Math.max(MIN_VISIBLE_BARS, (userZoom ?? visibleCount) - 10))}
              aria-label="Zoom in candles"
              className="h-8 w-8 flex items-center justify-center rounded border border-[#223449] bg-[#0d1928] text-[#8ea3b9] hover:text-[#edf4fc] hover:border-[#345070] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[28px] text-center text-[10.5px] text-[#edf4fc]">
              {visibleCount}
            </span>
            <button
              type="button"
              onClick={() => setUserZoom(Math.min(Math.max(candles.length, MIN_VISIBLE_BARS), (userZoom ?? visibleCount) + 10))}
              aria-label="Zoom out candles"
              className="h-8 w-8 flex items-center justify-center rounded border border-[#223449] bg-[#0d1928] text-[#8ea3b9] hover:text-[#edf4fc] hover:border-[#345070] transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            {(userZoom !== null || clampedOffset > 0) && (
              <button
                type="button"
                onClick={() => {
                  setUserZoom(null);
                  setPanOffset(0);
                  setHoverIndex(null);
                  setPointerY(null);
                }}
                aria-label="Reset chart view"
                className="h-7 px-2 flex items-center gap-1 rounded border border-[#f5c451]/40 bg-[#0d1928] text-[10.5px] font-medium text-[#f5c451] hover:bg-[#1a2e44] transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                {clampedOffset > 0 ? 'Latest' : 'Reset'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

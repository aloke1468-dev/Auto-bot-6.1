import {useEffect, useRef, useState} from 'react';
import {formatDateTime, formatMoney, formatSignedMoney} from '../lib/format';
import type {EquityPoint} from '../types';

interface EquityCurveChartProps {
  points: EquityPoint[];
  startingBalance: number;
}

export function EquityCurveChart({points, startingBalance}: EquityCurveChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({width: 680, height: 220});
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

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

  const padLeft = 10;
  const padRight = 72;
  const padTop = 18;
  const padBottom = 26;
  const plotW = Math.max(40, size.width - padLeft - padRight);
  const plotH = Math.max(80, size.height - padTop - padBottom);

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

    const series =
      points.length > 0
        ? points
        : [{t: Date.now(), equity: startingBalance, balance: startingBalance, tradeIndex: 0, label: 'Start'}];

    const values = series.map((p) => p.equity).concat(startingBalance);
    let minV = Math.min(...values);
    let maxV = Math.max(...values);
    const pad = Math.max((maxV - minV) * 0.14, startingBalance * 0.01, 1);
    minV -= pad;
    maxV += pad;
    const range = maxV - minV || 1;

    const toX = (i: number) =>
      series.length === 1 ? padLeft + plotW / 2 : padLeft + (i / (series.length - 1)) * plotW;
    const toY = (v: number) => padTop + ((maxV - v) / range) * plotH;

    // Grid
    ctx.strokeStyle = 'rgba(142, 163, 185, 0.11)';
    ctx.lineWidth = 1;
    ctx.font = '11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#7389a1';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= 4; i += 1) {
      const ratio = i / 4;
      const y = Math.round(padTop + ratio * plotH) + 0.5;
      const val = maxV - ratio * range;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();
      ctx.fillText(formatMoney(val, 0), padLeft + plotW + 8, y);
    }

    // Starting baseline
    const baseY = Math.round(toY(startingBalance)) + 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 196, 81, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(padLeft, baseY);
    ctx.lineTo(padLeft + plotW, baseY);
    ctx.stroke();
    ctx.restore();

    const latest = series[series.length - 1].equity;
    const isPositive = latest >= startingBalance;
    const lineColor = isPositive ? '#20c997' : '#ff5968';
    const fillColor = isPositive ? 'rgba(32, 201, 151, 0.14)' : 'rgba(255, 89, 104, 0.14)';

    if (series.length > 1) {
      // Fill area
      ctx.beginPath();
      ctx.moveTo(toX(0), padTop + plotH);
      for (let i = 0; i < series.length; i += 1) {
        ctx.lineTo(toX(i), toY(series[i].equity));
      }
      ctx.lineTo(toX(series.length - 1), padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = fillColor;
      ctx.fill();

      // Line
      ctx.beginPath();
      for (let i = 0; i < series.length; i += 1) {
        const x = toX(i);
        const y = toY(series[i].equity);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Points
    for (let i = 0; i < series.length; i += 1) {
      const isActive = hoverIdx === i;
      const isEndpoint = i === series.length - 1;
      if (series.length <= 40 || isActive || isEndpoint) {
        ctx.beginPath();
        ctx.arc(toX(i), toY(series[i].equity), isActive ? 4.5 : isEndpoint ? 3.5 : 2.2, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? '#edf4fc' : lineColor;
        ctx.fill();
      }
    }

    // Hover line
    if (hoverIdx !== null && series[hoverIdx]) {
      const hx = Math.round(toX(hoverIdx)) + 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(237, 244, 252, 0.25)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, padTop);
      ctx.lineTo(hx, padTop + plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Bottom labels
    ctx.fillStyle = '#7389a1';
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('Start', padLeft, size.height - 17);
    ctx.textAlign = 'right';
    ctx.fillText(
      series.length > 1 ? `Trade #${series.length - 1}` : 'No closed trades yet',
      padLeft + plotW,
      size.height - 17,
    );
  }, [hoverIdx, plotH, plotW, points, size, startingBalance]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (points.length <= 1) {
      setHoverIdx(points.length === 1 ? 0 : null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - padLeft;
    const ratio = Math.max(0, Math.min(1, x / plotW));
    setHoverIdx(Math.round(ratio * (points.length - 1)));
  };

  const activePoint =
    hoverIdx !== null && points[hoverIdx]
      ? points[hoverIdx]
      : points[points.length - 1] ?? null;

  const delta = activePoint ? activePoint.equity - startingBalance : 0;

  return (
    <div className="flex flex-col border border-[#223449] rounded-xl overflow-hidden bg-[#081321]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px] font-mono tabular-nums bg-[#0a1524] border-b border-[#223449] text-[#8ea3b9]">
        <span>
          {activePoint ? (
            <>
              <strong className="text-[#edf4fc] font-medium">{activePoint.label}</strong>
              <span aria-hidden="true"> · </span>
              <span>{formatDateTime(activePoint.t)}</span>
            </>
          ) : (
            'Starting equity baseline'
          )}
        </span>
        {activePoint && (
          <span>
            Equity <strong className="text-[#edf4fc] font-semibold">{formatMoney(activePoint.equity)}</strong>
            <span aria-hidden="true"> · </span>
            <strong className={delta >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'}>
              {formatSignedMoney(delta)}
            </strong>
          </span>
        )}
      </div>
      <div ref={containerRef} className="w-full h-[210px] sm:h-[240px]">
        <canvas
          ref={canvasRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          className="block w-full h-full cursor-crosshair touch-none"
        />
      </div>
    </div>
  );
}

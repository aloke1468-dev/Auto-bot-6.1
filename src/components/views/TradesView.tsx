import {
  CandlestickChart,
  ChevronDown,
  Info,
  X,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {calcEffectiveStopMovePct, calcPositionMovePct, calcPositionPnl} from '../../lib/algo';
import {
  computeLotInfo,
  formatDateTime,
  formatMoney,
  formatPct,
  formatPrice,
  formatSignedMoney,
} from '../../lib/format';
import {getInstrumentMeta} from '../../lib/instruments';
import type {BgBotState, BotSettings, Position} from '../../types';

interface TradesViewProps {
  balance: number;
  positions: Position[];
  prices: Record<string, number>;
  settings: BotSettings;
  wins: number;
  losses: number;
  lastPnl: number;
  scannerOn: boolean;
  bgStatus: BgBotState | null;
  onToggleBot: () => void;
  onClosePosition: (id: string, reason: string) => void;
  onBulkClose: (mode: 'all' | 'positive' | 'negative') => void;
  onInspectSymbol: (symbol: string) => void;
  onGoChart: () => void;
}

const ACTION_TRAY_WIDTH = 198; // 3 × 66px buttons

function formatDuration(openedAt: number, now: number): string {
  const sec = Math.max(0, Math.floor((now - openedAt) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (min < 60) return `${min}m ${String(remSec).padStart(2, '0')}s`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  if (hr < 24) return `${hr}h ${String(remMin).padStart(2, '0')}m`;
  const days = Math.floor(hr / 24);
  return `${days}d ${hr % 24}h`;
}

interface SwipePositionRowProps {
  position: Position;
  livePx: number;
  now: number;
  settings: BotSettings;
  isSwipedOpen: boolean;
  isExpanded: boolean;
  onSetSwiped: (open: boolean) => void;
  onToggleExpand: () => void;
  onInspectSymbol: (symbol: string) => void;
  onClosePosition: (id: string, reason: string) => void;
}

function SwipePositionRow({
  position: p,
  livePx,
  now,
  settings,
  isSwipedOpen,
  isExpanded,
  onSetSwiped,
  onToggleExpand,
  onInspectSymbol,
  onClosePosition,
}: SwipePositionRowProps) {
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const gestureRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    baseOffset: number;
    axis: 'none' | 'x' | 'y';
    moved: boolean;
  }>({
    pointerId: null,
    startX: 0,
    startY: 0,
    baseOffset: 0,
    axis: 'none',
    moved: false,
  });

  const meta = getInstrumentMeta(p.symbol);
  const qtyDigits = meta.category === 'stocks' ? 3 : 5;
  const lotInfo = computeLotInfo(p.qty, meta.category, p.symbol, meta.unit);
  const pnl = calcPositionPnl(p, livePx);
  const movePct = calcPositionMovePct(p, livePx);
  const {stopMovePct, breakEvenArmed, trailingActive} = calcEffectiveStopMovePct(
    p,
    settings.sl,
    settings.breakEvenTrigger,
    settings.trailingStop,
  );

  const tpPrice = p.side === 'BUY' ? p.entry * (1 + settings.tp / 100) : p.entry * (1 - settings.tp / 100);
  const slPrice =
    p.side === 'BUY' ? p.entry * (1 + stopMovePct / 100) : p.entry * (1 - stopMovePct / 100);

  const tpPnlEst = calcPositionPnl(p, tpPrice);
  const slPnlEst = calcPositionPnl(p, slPrice);
  const distToTpPct = livePx > 0 ? ((tpPrice - livePx) / livePx) * 100 * (p.side === 'BUY' ? 1 : -1) : 0;
  const distToSlPct = livePx > 0 ? ((livePx - slPrice) / livePx) * 100 * (p.side === 'BUY' ? 1 : -1) : 0;
  const rrRatio = settings.sl > 0 ? settings.tp / settings.sl : 0;
  const notional = p.qty * livePx;
  const priceDiff = p.side === 'BUY' ? livePx - p.entry : p.entry - livePx;

  const span = settings.tp + settings.sl || 1;
  const progressPct = Math.max(0, Math.min(100, ((movePct + settings.sl) / span) * 100));
  const entryMarkerPct = (settings.sl / span) * 100;

  const restingOffset = isSwipedOpen ? -ACTION_TRAY_WIDTH : 0;
  const currentOffset = dragOffset !== null ? dragOffset : restingOffset;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Do not hijack button clicks
    if ((e.target as HTMLElement).closest('button')) return;
    gestureRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: restingOffset,
      axis: 'none',
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (g.axis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      g.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'x') {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
    }

    if (g.axis !== 'x') return;
    g.moved = true;
    const next = Math.max(-ACTION_TRAY_WIDTH - 14, Math.min(12, g.baseOffset + dx));
    setDragOffset(next);
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.pointerId !== e.pointerId) return;
    const wasHorizontal = g.axis === 'x' && g.moved;
    const finalOffset = dragOffset ?? restingOffset;
    g.pointerId = null;
    g.axis = 'none';
    g.moved = false;
    setDragOffset(null);
    e.currentTarget.releasePointerCapture?.(e.pointerId);

    if (wasHorizontal) {
      const shouldOpen = finalOffset < -ACTION_TRAY_WIDTH * 0.38;
      onSetSwiped(shouldOpen);
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (isSwipedOpen) {
      onSetSwiped(false);
      return;
    }
    onToggleExpand();
  };

  const stopLabel = trailingActive ? 'Trail SL' : breakEvenArmed ? 'BE SL' : 'SL';

  return (
    <div className="relative overflow-hidden bg-[#0a1524]">
      {/* Revealed Swipe Action Tray */}
      <div
        className="absolute inset-y-0 right-0 flex items-stretch"
        style={{width: `${ACTION_TRAY_WIDTH}px`}}
        aria-hidden={!isSwipedOpen && dragOffset === null}
      >
        <button
          type="button"
          onClick={() => {
            onSetSwiped(false);
            onInspectSymbol(p.symbol);
          }}
          className="flex-1 flex flex-col items-center justify-center gap-1 bg-[#142a42] text-[#7cb8ff] hover:bg-[#1a3552] transition-colors text-[10.5px] font-semibold"
        >
          <CandlestickChart className="h-4 w-4" />
          Chart
        </button>
        <button
          type="button"
          onClick={() => {
            onSetSwiped(false);
            onToggleExpand();
          }}
          className="flex-1 flex flex-col items-center justify-center gap-1 bg-[#1a293b] text-[#f5c451] hover:bg-[#22364e] transition-colors text-[10.5px] font-semibold border-l border-[#223449]"
        >
          <Info className="h-4 w-4" />
          {isExpanded ? 'Hide' : 'Details'}
        </button>
        <button
          type="button"
          onClick={() => {
            onSetSwiped(false);
            onClosePosition(p.id, 'MANUAL');
          }}
          className="flex-1 flex flex-col items-center justify-center gap-1 bg-[#4b1f2c] text-[#ff8a96] hover:bg-[#612839] transition-colors text-[10.5px] font-semibold border-l border-[#223449]"
        >
          <X className="h-4 w-4" />
          Close
        </button>
      </div>

      {/* Sliding Position Surface */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onClick={handleCardClick}
        style={{
          transform: `translate3d(${currentOffset}px, 0, 0)`,
          transition: dragOffset === null ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
        className="relative bg-[#101e2e] hover:bg-[#132234] p-4 flex flex-col gap-2.5 touch-pan-y select-none cursor-pointer"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-mono font-bold text-[#edf4fc]">{p.symbol}</span>
              <span
                className={`text-xs font-mono font-bold ${
                  p.side === 'BUY' ? 'text-[#20c997]' : 'text-[#ff5968]'
                }`}
              >
                {p.side}
              </span>
              {trailingActive ? (
                <span className="text-[10px] font-medium text-[#20c997]">Trailing</span>
              ) : breakEvenArmed ? (
                <span className="text-[10px] font-medium text-[#f5c451]">Break-even</span>
              ) : null}
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#6f859c] transition-transform ${
                  isExpanded ? 'rotate-180 text-[#f5c451]' : ''
                }`}
              />
            </div>
            <p className="mt-0.5 text-[11px] font-mono tabular-nums text-[#8ea3b9] truncate">
              <strong className="text-[#edf4fc] font-semibold">{lotInfo.shortLabel}</strong> ·{' '}
              {p.qty.toFixed(qtyDigits)} {meta.unit} · {formatMoney(p.amount)}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right font-mono tabular-nums">
              <p className={`text-sm font-bold ${pnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'}`}>
                {formatSignedMoney(pnl)}
              </p>
              <p className={`text-[11px] ${pnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'}`}>
                {formatPct(movePct)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onInspectSymbol(p.symbol)}
              aria-label={`Open ${p.symbol} chart`}
              className="hidden sm:flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#0d1928] border border-[#223449] text-[#7cb8ff] hover:border-[#3c6088] hover:bg-[#14263b] transition-colors"
            >
              <CandlestickChart className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onClosePosition(p.id, 'MANUAL')}
              aria-label={`Close ${p.symbol} position`}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#3c1e28] text-[#ff8a96] hover:bg-[#4e2634] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clean 3-column Entry / Live / TP / SL row + progress meter */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-3 gap-1 text-[10.5px] font-mono tabular-nums text-[#8ea3b9]">
            <span className="text-left truncate">
              {stopLabel} {formatPrice(slPrice)}
            </span>
            <span className="text-center truncate">
              <strong className="text-[#edf4fc] font-medium">{formatPrice(livePx)}</strong>
            </span>
            <span className="text-right truncate">TP {formatPrice(tpPrice)}</span>
          </div>
          <div className="relative h-1.5 w-full rounded-full bg-[#081321] overflow-hidden">
            <div
              className={`h-full transition-all duration-150 ${
                movePct >= 0 ? 'bg-[#20c997]' : 'bg-[#ff5968]'
              }`}
              style={{width: `${progressPct}%`}}
            />
            <div
              className="absolute top-0 bottom-0 w-px bg-[#f5c451]/75"
              style={{left: `${entryMarkerPct}%`}}
            />
          </div>
        </div>

        {/* Expandable More Details Drawer */}
        {isExpanded && (
          <div className="mt-1 pt-3 border-t border-[#223449] space-y-3">
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-[11px] font-mono tabular-nums">
              <div>
                <dt className="text-[#6f859c] font-sans">Entry price</dt>
                <dd className="text-[#edf4fc] mt-0.5">{formatPrice(p.entry)}</dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Live price</dt>
                <dd className="text-[#edf4fc] mt-0.5">{formatPrice(livePx)}</dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Price delta</dt>
                <dd className={`mt-0.5 ${priceDiff >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'}`}>
                  {priceDiff >= 0 ? '+' : '-'}
                  {formatPrice(Math.abs(priceDiff))}
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Margin used</dt>
                <dd className="text-[#edf4fc] mt-0.5">{formatMoney(p.amount)}</dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Position value</dt>
                <dd className="text-[#edf4fc] mt-0.5">{formatMoney(notional)}</dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Lot size</dt>
                <dd className="text-[#f5c451] mt-0.5 font-semibold">
                  {lotInfo.shortLabel}{' '}
                  <span className="font-normal text-[#8ea3b9]">({lotInfo.tierLabel})</span>
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Quantity (1 lot = {lotInfo.contractLabel})</dt>
                <dd className="text-[#edf4fc] mt-0.5">
                  {p.qty.toFixed(qtyDigits)} {meta.unit}
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Target (TP)</dt>
                <dd className="text-[#20c997] mt-0.5">
                  {formatPrice(tpPrice)} ({formatSignedMoney(tpPnlEst)})
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">{stopLabel}</dt>
                <dd className="text-[#ff5968] mt-0.5">
                  {formatPrice(slPrice)} ({formatSignedMoney(slPnlEst)})
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Distance TP / SL</dt>
                <dd className="text-[#edf4fc] mt-0.5">
                  {Math.max(0, distToTpPct).toFixed(2)}% / {Math.max(0, distToSlPct).toFixed(2)}%
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Risk / Reward</dt>
                <dd className="text-[#f5c451] mt-0.5">1 : {rrRatio.toFixed(2)}</dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Peak move</dt>
                <dd className="text-[#edf4fc] mt-0.5">
                  {formatPct(Math.max(0, p.peakMovePct ?? 0))}
                </dd>
              </div>
              <div>
                <dt className="text-[#6f859c] font-sans">Hold time</dt>
                <dd className="text-[#edf4fc] mt-0.5">{formatDuration(p.openedAt, now)}</dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#8ea3b9]">
              <span className="font-mono tabular-nums">
                Opened {formatDateTime(p.openedAt)} · {meta.provider === 'binance' ? 'Binance Spot' : 'Yahoo Finance'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onInspectSymbol(p.symbol)}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#142a42] border border-[#2d4e73] text-xs font-semibold text-[#7cb8ff] hover:bg-[#1a3552] transition-colors"
              >
                <CandlestickChart className="h-3.5 w-3.5" />
                Open Chart
              </button>
              <button
                type="button"
                onClick={() => onClosePosition(p.id, 'MANUAL')}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3c1e28] border border-[#5d2c3c] text-xs font-semibold text-[#ff8a96] hover:bg-[#4e2634] transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                Close Trade
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function TradesView({
  balance,
  positions,
  prices,
  settings,
  wins,
  losses,
  lastPnl,
  scannerOn,
  bgStatus,
  onToggleBot,
  onClosePosition,
  onBulkClose,
  onInspectSymbol,
  onGoChart,
}: TradesViewProps) {
  const [swipedId, setSwipedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (positions.length === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [positions.length]);

  const floating = positions.reduce((sum, p) => sum + calcPositionPnl(p, prices[p.symbol]), 0);
  const used = positions.reduce((sum, p) => sum + p.amount, 0);
  const equity = balance + used + floating;

  const stats = [
    {label: 'Balance', value: formatMoney(balance), cls: 'text-[#edf4fc]'},
    {label: 'Equity', value: formatMoney(equity), cls: 'text-[#edf4fc]'},
    {
      label: 'Floating P/L',
      value: formatSignedMoney(floating),
      cls: floating >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]',
    },
    {label: 'Used Margin', value: formatMoney(used), cls: 'text-[#edf4fc]'},
    {label: 'Free Margin', value: formatMoney(balance), cls: 'text-[#edf4fc]'},
    {
      label: 'Open Positions',
      value: `${positions.length} / ${settings.maxPositions}`,
      cls: 'text-[#edf4fc]',
    },
    {label: 'Wins / Losses', value: `${wins} / ${losses}`, cls: 'text-[#edf4fc]'},
    {
      label: 'Last Closed P/L',
      value: formatSignedMoney(lastPnl),
      cls: lastPnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Account Overview Grid */}
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#223449]">
          <h2 className="text-base font-bold text-[#edf4fc]">Account Overview · Paper</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-y divide-[#223449]/75">
          {stats.map((item) => (
            <div key={item.label} className="p-4">
              <p className="text-xs text-[#8ea3b9]">{item.label}</p>
              <p className={`mt-1 text-lg font-mono font-bold tabular-nums ${item.cls}`}>
                {item.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Background Bot Engine Banner */}
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  bgStatus?.running || scannerOn
                    ? 'bg-[#20c997]'
                    : positions.length > 0
                      ? 'bg-[#f5c451]'
                      : 'bg-[#6f859c]'
                }`}
              />
              <h3 className="text-sm font-bold text-[#edf4fc]">
                {bgStatus?.running || scannerOn
                  ? 'Background Bot Active'
                  : positions.length > 0
                    ? 'Monitoring Open Trades in Background'
                    : 'Background Bot Paused'}
              </h3>
            </div>
            <p className="text-[11.5px] text-[#8ea3b9] mt-1">
              {bgStatus?.lastTickAt
                ? `Last server check ${formatDateTime(bgStatus.lastTickAt)} · ${bgStatus.ticksCount} background ticks`
                : 'Server background monitor stays ready even if you close the app or switch tabs.'}
              {settings.stopAfterLastTrade
                ? ' · Stops after last trade closes'
                : ' · Stays ON after last trade closes'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleBot}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              scannerOn
                ? 'bg-[#3c1e28] border border-[#5d2c3c] text-[#ff8a96] hover:bg-[#4e2634]'
                : 'bg-[#20c997] text-[#061b15] hover:bg-[#3ad7a8]'
            }`}
          >
            {scannerOn ? 'Pause Bot' : 'Start Background Bot'}
          </button>
        </div>

        {bgStatus && bgStatus.events.length > 0 && (
          <div className="pt-2.5 border-t border-[#223449]/75 space-y-1">
            {bgStatus.events.slice(0, 3).map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
              >
                <span
                  className={
                    ev.kind === 'CLOSE'
                      ? 'text-[#f5c451]'
                      : ev.kind === 'OPEN'
                        ? 'text-[#20c997]'
                        : 'text-[#8ea3b9]'
                  }
                >
                  {ev.message}
                </span>
                <span className="text-[#6f859c] shrink-0">{formatDateTime(ev.t)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Open Positions */}
      <div className="rounded-xl bg-[#101e2e] border border-[#223449] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-[#223449]">
          <div>
            <h3 className="text-sm font-bold text-[#edf4fc]">
              Running Trades ({positions.length})
            </h3>
            <p className="text-xs text-[#8ea3b9]">
              TP +{settings.tp}% · SL -{settings.sl}%
              {settings.breakEvenTrigger > 0 ? ` · BE +${settings.breakEvenTrigger}%` : ''}
              {settings.trailingStop > 0 ? ` · Trail ${settings.trailingStop}%` : ''}
            </p>
            {positions.length > 0 && (
              <p className="text-[11px] text-[#6f859c] mt-0.5">
                Lot size shown per active trade · Swipe left for Chart, Details &amp; Close, or tap to expand.
              </p>
            )}
          </div>

          <select
            aria-label="Bulk close positions"
            defaultValue=""
            disabled={positions.length === 0}
            onChange={(e) => {
              const mode = e.target.value as 'all' | 'positive' | 'negative' | '';
              e.target.value = '';
              if (mode) onBulkClose(mode);
            }}
            className="min-h-[38px] rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-xs font-medium text-[#edf4fc] disabled:opacity-45 focus:outline-none focus:border-[#f5c451]"
          >
            <option value="">Bulk close…</option>
            <option value="all">Close all</option>
            <option value="positive">Close profitable</option>
            <option value="negative">Close losing</option>
          </select>
        </div>

        {positions.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm font-semibold text-[#edf4fc]">No open paper positions</p>
            <p className="text-xs text-[#8ea3b9] max-w-md mx-auto">
              Open a manual Paper Buy or Paper Sell from the Market Chart, or enable Auto Paper Trading with the scanner running.
            </p>
            <button
              type="button"
              onClick={onGoChart}
              className="min-h-[40px] px-4 rounded-lg bg-[#152538] text-[#edf4fc] border border-[#2e455f] text-xs font-semibold hover:bg-[#1c3048] transition-colors whitespace-nowrap"
            >
              Open market chart
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#223449]">
            {positions.map((p) => (
              <SwipePositionRow
                key={p.id}
                position={p}
                livePx={prices[p.symbol] ?? p.entry}
                now={now}
                settings={settings}
                isSwipedOpen={swipedId === p.id}
                isExpanded={expandedId === p.id}
                onSetSwiped={(open) => setSwipedId(open ? p.id : null)}
                onToggleExpand={() =>
                  setExpandedId((curr) => (curr === p.id ? null : p.id))
                }
                onInspectSymbol={onInspectSymbol}
                onClosePosition={onClosePosition}
              />
            ))}
          </div>
        )}
      </div>

      <p className="text-xs leading-relaxed text-[#8ea3b9]">
        P/L formula verified per tick: BUY = (Live − Entry) × Qty · SELL = (Entry − Live) × Qty. Positions naturally fluctuate above and below zero with live market movement after entry.
      </p>
    </div>
  );
}

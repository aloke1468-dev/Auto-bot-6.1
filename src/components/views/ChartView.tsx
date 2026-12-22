import {Check, RefreshCw, Search, X} from 'lucide-react';
import {useMemo, useState} from 'react';
import {
  MODE_RULES,
  STRATEGY_PRESETS,
  calcOrderSizing,
  calcPositionMovePct,
  calcPositionPnl,
} from '../../lib/algo';
import {formatLotSize, formatMoney, formatPct, formatPrice, formatSignedMoney} from '../../lib/format';
import {CATEGORY_LABELS, getInstrumentMeta} from '../../lib/instruments';
import type {
  AnalysisResult,
  AssetCategory,
  BotSettings,
  Candle,
  CandleSwingForecast,
  Position,
  TestnetStatus,
  Timeframe,
  TradeSide,
} from '../../types';
import {CandlestickChart} from '../CandlestickChart';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M'];
const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1h',
  '4h': '4h',
  '1d': '1d',
  '1w': '1w',
  '1M': '1M',
};
const CATEGORIES: Array<'all' | AssetCategory> = ['all', 'crypto', 'stocks', 'forex', 'metals', 'indices'];

interface ChartViewProps {
  symbol: string;
  coins: string[];
  catalogCount: number;
  settings: BotSettings;
  candles: Candle[];
  livePrice?: number;
  analysis: AnalysisResult | null;
  candleForecast: CandleSwingForecast | null;
  loading: boolean;
  error: string | null;
  balance: number;
  openPosition?: Position | null;
  tradeBusy: boolean;
  testnetStatus: TestnetStatus | null;
  onSelectSymbol: (symbol: string) => void;
  onOpenMarketPicker: () => void;
  onSelectTimeframe: (tf: Timeframe) => void;
  onToggleIndicator: (
    key:
      | 'showEma'
      | 'showVwap'
      | 'showBollinger'
      | 'showSupertrend'
      | 'showVolume'
      | 'showRsi'
      | 'showMacd'
      | 'showPatterns',
  ) => void;
  onSetAllIndicators: (enabled: boolean) => void;
  onRefresh: () => void;
  onManualTrade: (side: TradeSide) => void;
  onSendTestnetOrder: (side: TradeSide) => void;
  onClosePosition: (id: string, reason: string) => void;
}

export function ChartView({
  symbol,
  coins,
  catalogCount,
  settings,
  candles,
  livePrice,
  analysis,
  candleForecast,
  loading,
  error,
  balance,
  openPosition,
  tradeBusy,
  testnetStatus,
  onSelectSymbol,
  onOpenMarketPicker,
  onSelectTimeframe,
  onToggleIndicator,
  onSetAllIndicators,
  onRefresh,
  onManualTrade,
  onSendTestnetOrder,
  onClosePosition,
}: ChartViewProps) {
  const [catFilter, setCatFilter] = useState<'all' | AssetCategory>('all');
  const [fitLevels, setFitLevels] = useState(false);

  const meta = getInstrumentMeta(symbol);
  const filteredSymbols = useMemo(() => {
    const baseList =
      catFilter === 'all'
        ? coins
        : coins.filter((s) => getInstrumentMeta(s).category === catFilter);
    const merged = baseList.includes(symbol) ? baseList : [symbol, ...baseList];
    return merged.length > 0 ? merged : [symbol];
  }, [catFilter, coins, symbol]);

  const handleCategoryPick = (cat: 'all' | AssetCategory) => {
    setCatFilter(cat);
    if (cat !== 'all') {
      const matches = coins.filter((s) => getInstrumentMeta(s).category === cat);
      if (matches.length > 0 && !matches.includes(symbol)) {
        onSelectSymbol(matches[0]);
      }
    }
  };

  const displayPrice = livePrice ?? candles[candles.length - 1]?.c ?? 0;
  const firstOpen = candles.length > 0 ? candles[0].o : 0;
  const periodChangePct = firstOpen > 0 && displayPrice > 0 ? ((displayPrice - firstOpen) / firstOpen) * 100 : 0;

  const sizing = calcOrderSizing(balance, displayPrice || 1, settings);
  const modeRule = MODE_RULES[settings.botMode];
  const presetInfo = STRATEGY_PRESETS[settings.strategyPreset] ?? STRATEGY_PRESETS.PRO_TREND;
  const maxScore = analysis ? Math.max(analysis.buy, analysis.sell) : 0;
  const checkBias = analysis && analysis.sell > analysis.buy ? 'SELL' : 'BUY';

  const indicatorButtons: Array<{
    key:
      | 'showEma'
      | 'showVwap'
      | 'showBollinger'
      | 'showSupertrend'
      | 'showVolume'
      | 'showRsi'
      | 'showMacd'
      | 'showPatterns';
    label: string;
    active: boolean;
  }> = [
    {key: 'showPatterns', label: 'Patterns', active: settings.showPatterns},
    {key: 'showEma', label: 'EMA 9/21/50', active: settings.showEma},
    {key: 'showVwap', label: 'VWAP', active: settings.showVwap},
    {key: 'showSupertrend', label: 'Supertrend', active: settings.showSupertrend},
    {key: 'showBollinger', label: 'Bollinger', active: settings.showBollinger},
    {key: 'showVolume', label: 'Volume', active: settings.showVolume},
    {key: 'showRsi', label: 'RSI 14', active: settings.showRsi},
    {key: 'showMacd', label: 'MACD', active: settings.showMacd},
  ];
  const allOn = indicatorButtons.every((b) => b.active);

  const posPnl = openPosition ? calcPositionPnl(openPosition, displayPrice || openPosition.entry) : 0;
  const posMovePct = openPosition ? calcPositionMovePct(openPosition, displayPrice || openPosition.entry) : 0;
  const testnetReady = Boolean(
    testnetStatus?.configured &&
      testnetStatus?.connected &&
      testnetStatus?.canTrade &&
      meta.provider === 'binance',
  );

  const signalColor =
    analysis?.signal === 'BUY'
      ? 'text-[#20c997]'
      : analysis?.signal === 'SELL'
        ? 'text-[#ff5968]'
        : 'text-[#f5c451]';

  const sizingLabel =
    settings.sizingMode === 'lot'
      ? `Lot ${settings.lotSize} ${meta.unit}`
      : settings.sizingMode === 'fixed'
        ? `Fixed ${formatMoney(settings.fixedMargin)}`
        : `Risk ${settings.risk}%`;

  return (
    <div className="space-y-4">
      {/* Toolbar & Primary Symbol Header */}
      <div className="flex flex-col gap-3 rounded-xl bg-[#101e2e] border border-[#223449] p-4">
        {/* Category Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#223449]/75">
          <div className="flex items-center gap-1 overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleCategoryPick(cat)}
                className={`min-h-[32px] px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  catFilter === cat
                    ? 'bg-[#1a2e44] text-[#f5c451]'
                    : 'text-[#8ea3b9] hover:text-[#edf4fc] hover:bg-[#152538]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#8ea3b9] whitespace-nowrap">
            {meta.name} · {meta.provider === 'binance' ? 'Binance Spot' : 'Yahoo Market Data'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <select
                aria-label="Select tradable market"
                value={symbol}
                onChange={(e) => onSelectSymbol(e.target.value)}
                className="min-h-[40px] w-44 sm:w-52 rounded-lg bg-[#0d1928] border border-[#223449] px-3 py-2 text-xs font-mono font-semibold text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
              >
                {filteredSymbols.map((s) => {
                  const m = getInstrumentMeta(s);
                  return (
                    <option key={s} value={s}>
                      {s} — {m.name}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                onClick={onOpenMarketPicker}
                className="min-h-[40px] px-3 rounded-lg bg-[#1a2e44] border border-[#345070] text-xs font-semibold text-[#f5c451] hover:bg-[#233d59] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Search className="h-3.5 w-3.5" />
                {catalogCount >= 1000 ? `${Math.floor(catalogCount / 100) * 100}+` : `${catalogCount}`} Markets
              </button>
            </div>

            <div className="flex items-baseline gap-2.5">
              <span className="text-2xl sm:text-[28px] font-mono font-bold tabular-nums tracking-tight text-[#edf4fc]">
                {displayPrice > 0 ? formatPrice(displayPrice) : 'Loading…'}
              </span>
              {firstOpen > 0 && displayPrice > 0 && (
                <span
                  className={`text-xs font-mono font-semibold tabular-nums ${
                    periodChangePct >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'
                  }`}
                >
                  {formatPct(periodChangePct)} · {candles.length} bars
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
            {/* Timeframe Selector + Refresh on one row on mobile */}
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <div className="flex items-center gap-0.5 rounded-lg bg-[#081321] p-1 border border-[#223449] overflow-x-auto max-w-full">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => onSelectTimeframe(tf)}
                    title={tf === '1M' ? '1 Month' : tf === '4h' ? '4 Hours' : tf}
                    className={`min-h-[32px] px-2.5 text-xs font-mono font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      settings.timeframe === tf
                        ? 'bg-[#1a2e44] text-[#f5c451]'
                        : 'text-[#8ea3b9] hover:text-[#edf4fc]'
                    }`}
                  >
                    {TIMEFRAME_LABELS[tf]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Refresh chart data"
                className="sm:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-[#0d1928] border border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc] hover:border-[#2e455f] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {openPosition && (
                <button
                  type="button"
                  onClick={() => setFitLevels((prev) => !prev)}
                  className={`min-h-[38px] sm:min-h-[40px] px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    fitLevels
                      ? 'bg-[#1a2e44] border-[#f5c451]/60 text-[#f5c451]'
                      : 'bg-[#0d1928] border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc]'
                  }`}
                >
                  TP/SL Fit
                </button>
              )}
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label="Refresh chart data"
                className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[#0d1928] border border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc] hover:border-[#2e455f] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        {/* Manual Indicators Toggle Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-[#223449]/75">
          {indicatorButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => onToggleIndicator(btn.key)}
              className={`min-h-[32px] px-2.5 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                btn.active
                  ? 'bg-[#1a2e44] border-[#345070] text-[#f5c451]'
                  : 'bg-[#0d1928] border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc]'
              }`}
            >
              {btn.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSetAllIndicators(!allOn)}
            className="min-h-[32px] px-2.5 text-[11px] font-medium rounded-md border border-[#223449] bg-[#081321] text-[#8ea3b9] hover:text-[#edf4fc] transition-colors whitespace-nowrap shrink-0 ml-auto"
          >
            {allOn ? 'Clear all' : 'All on'}
          </button>
        </div>
      </div>

      {/* Main Chart + Order/Signal Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_324px] gap-4 items-stretch">
        <div className="rounded-xl bg-[#101e2e] border border-[#223449] overflow-hidden flex flex-col">
          <CandlestickChart
            candles={candles}
            livePrice={livePrice}
            showEma={settings.showEma}
            showVwap={settings.showVwap}
            showBollinger={settings.showBollinger}
            showSupertrend={settings.showSupertrend}
            showVolume={settings.showVolume}
            showRsi={settings.showRsi}
            showMacd={settings.showMacd}
            showPatterns={settings.showPatterns}
            candleForecast={candleForecast}
            fitLevels={fitLevels}
            openPosition={openPosition}
            timeframe={settings.timeframe}
            tpPct={openPosition?.tpPctUsed ?? settings.tp}
            slPct={openPosition?.slPctUsed ?? settings.sl}
            loading={loading}
            error={error}
            onRetry={onRefresh}
          />
          {analysis && (
            <div className="px-3.5 py-2 border-t border-[#223449] bg-[#0a1524] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-[#8ea3b9]">
              <span>
                Regime:{' '}
                <strong
                  className={
                    analysis.quant.regime === 'TRENDING_BULL'
                      ? 'text-[#20c997]'
                      : analysis.quant.regime === 'TRENDING_BEAR' || analysis.quant.regime === 'HIGH_VOL_CHOP'
                        ? 'text-[#ff5968]'
                        : analysis.quant.regime === 'SQUEEZE'
                          ? 'text-[#f5c451]'
                          : 'text-[#edf4fc]'
                  }
                >
                  {analysis.quant.regimeLabel}
                </strong>
              </span>
              <span>
                Flow:{' '}
                <strong className={analysis.quant.orderFlowDelta >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'}>
                  {analysis.quant.orderFlowDelta >= 0 ? '+' : ''}
                  {analysis.quant.orderFlowDelta}%
                </strong>
              </span>
              <span>
                Z: <strong className="text-[#edf4fc]">{analysis.quant.zScore.toFixed(2)}</strong>
              </span>
              <span>
                SMC:{' '}
                <strong
                  className={
                    analysis.quant.liquiditySweep === 'BULL_SWEEP' || analysis.quant.fvgSignal === 'BULL_FVG'
                      ? 'text-[#20c997]'
                      : analysis.quant.liquiditySweep === 'BEAR_SWEEP' || analysis.quant.fvgSignal === 'BEAR_FVG'
                        ? 'text-[#ff5968]'
                        : 'text-[#edf4fc]'
                  }
                >
                  {analysis.quant.liquiditySweep === 'BULL_SWEEP'
                    ? 'Bull Sweep'
                    : analysis.quant.liquiditySweep === 'BEAR_SWEEP'
                      ? 'Bear Sweep'
                      : analysis.quant.fvgSignal === 'BULL_FVG'
                        ? 'Bull FVG'
                        : analysis.quant.fvgSignal === 'BEAR_FVG'
                          ? 'Bear FVG'
                          : 'Neutral'}
                </strong>
              </span>
              <span className="ml-auto">
                ATR SL/TP:{' '}
                <strong className="text-[#f5c451]">
                  -{analysis.quant.recommendedSlPct.toFixed(2)}% / +{analysis.quant.recommendedTpPct.toFixed(2)}%
                </strong>
              </span>
            </div>
          )}
          {candleForecast && (
            <div className="px-3.5 py-2 border-t border-[#223449]/75 bg-[#081321] flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-[#8ea3b9]">
              <span>
                Swing 5–10b:{' '}
                <strong
                  className={
                    candleForecast.bias === 'BULL'
                      ? 'text-[#20c997]'
                      : candleForecast.bias === 'BEAR'
                        ? 'text-[#ff5968]'
                        : 'text-[#f5c451]'
                  }
                >
                  {candleForecast.activePatterns[0]?.name ?? 'No recent pattern'}
                </strong>
              </span>
              <span>
                5b:{' '}
                <strong className={candleForecast.bullProb5 >= 50 ? 'text-[#20c997]' : 'text-[#ff5968]'}>
                  {candleForecast.bullProb5 >= 50
                    ? `${candleForecast.bullProb5}% Up`
                    : `${candleForecast.bearProb5}% Down`}
                </strong>
              </span>
              <span>
                10b:{' '}
                <strong className={candleForecast.bullProb10 >= 50 ? 'text-[#20c997]' : 'text-[#ff5968]'}>
                  {candleForecast.bullProb10 >= 50
                    ? `${candleForecast.bullProb10}% Up`
                    : `${candleForecast.bearProb10}% Down`}
                </strong>
                {candleForecast.expectedMove10Pct !== 0
                  ? ` (${candleForecast.expectedMove10Pct >= 0 ? '+' : ''}${candleForecast.expectedMove10Pct.toFixed(2)}%)`
                  : ''}
              </span>
              <span className="ml-auto">
                n={candleForecast.sampleCount} ·{' '}
                <strong
                  className={
                    candleForecast.reliability === 'Reliable'
                      ? 'text-[#20c997]'
                      : candleForecast.reliability === 'Avoid'
                        ? 'text-[#ff5968]'
                        : 'text-[#f5c451]'
                  }
                >
                  {candleForecast.reliability}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 flex flex-col gap-4">
          <div className="flex items-baseline justify-between border-b border-[#223449] pb-3">
            <div>
              <p className="text-xs text-[#8ea3b9]">Algo Signal · {presetInfo.short}</p>
              <p className={`text-2xl font-display font-bold tracking-tight ${signalColor}`}>
                {analysis ? analysis.signal : 'WAIT'}
              </p>
              {analysis?.signal === 'WAIT' && analysis.waitReason && (
                <p className="mt-1 text-[11px] text-[#8ea3b9] leading-snug">{analysis.waitReason}</p>
              )}
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <p className="text-xs text-[#8ea3b9]">{modeRule.label}</p>
              <p className="text-sm font-semibold text-[#edf4fc]">
                {maxScore} / 100
                <span className="text-[#8ea3b9] font-normal"> · min {modeRule.threshold}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#8ea3b9]">
                <span className="text-[#20c997]">{analysis?.buy ?? 0}B</span>
                {' / '}
                <span className="text-[#ff5968]">{analysis?.sell ?? 0}S</span>
              </p>
            </div>
          </div>

          {analysis && analysis.checks.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-[#8ea3b9]">
                Formula checks ({checkBias === 'BUY' ? 'Buy bias' : 'Sell bias'})
              </p>
              <ul className="divide-y divide-[#223449]/75 text-xs">
                {analysis.checks.map((chk) => {
                  const pass = checkBias === 'BUY' ? chk.buyPass : chk.sellPass;
                  return (
                    <li key={chk.id} className="flex items-start justify-between gap-2 py-1.5">
                      <div className="min-w-0">
                        <p className="text-[#edf4fc] leading-tight">{chk.label}</p>
                        <p className="text-[11px] font-mono tabular-nums text-[#8ea3b9] leading-tight mt-0.5">
                          {chk.detail}
                        </p>
                      </div>
                      <span
                        className={`mt-0.5 shrink-0 ${pass ? 'text-[#20c997]' : 'text-[#ff5968]'}`}
                        aria-label={pass ? 'Passed' : 'Failed'}
                      >
                        {pass ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Paper Execution Block */}
          <div className="mt-auto pt-3 border-t border-[#223449] space-y-2.5">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span className="text-[#8ea3b9]">Order ({sizingLabel})</span>
              <span className="text-[#edf4fc] font-semibold">
                {sizing.amount >= 5 ? formatMoney(sizing.amount) : 'Below $5 min'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8ea3b9]">
              <span>
                Est. {displayPrice > 0 ? formatLotSize(sizing.qty, meta.category, meta.symbol, meta.unit) : '--'} ({displayPrice > 0 ? sizing.qty.toFixed(meta.category === 'stocks' ? 3 : 5) : '--'} {meta.unit})
              </span>
              <span>Free {formatMoney(balance)}</span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8ea3b9]">
              <span>
                TP +{settings.tp}% · SL -{settings.sl}%
                {settings.breakEvenTrigger > 0 ? ` · BE ${settings.breakEvenTrigger}%` : ''}
              </span>
              {sizing.cappedByMax && <span className="text-[#f5c451]">Capped at max</span>}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={tradeBusy}
                onClick={() => onManualTrade('BUY')}
                className="min-h-[44px] rounded-lg bg-[#20c997] text-[#061b15] text-xs font-bold tracking-wide hover:bg-[#3ad7a8] active:scale-[0.99] transition-all disabled:opacity-55 whitespace-nowrap"
              >
                Paper Buy
              </button>
              <button
                type="button"
                disabled={tradeBusy}
                onClick={() => onManualTrade('SELL')}
                className="min-h-[44px] rounded-lg bg-[#ff5968] text-[#07111e] text-xs font-bold tracking-wide hover:bg-[#ff7280] active:scale-[0.99] transition-all disabled:opacity-55 whitespace-nowrap"
              >
                Paper Sell
              </button>
            </div>

            {testnetReady && (
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={tradeBusy}
                  onClick={() => onSendTestnetOrder('BUY')}
                  className="min-h-[36px] rounded-lg bg-[#0d1928] border border-[#20c997]/45 text-[#20c997] text-[11px] font-semibold hover:bg-[#14263a] transition-colors whitespace-nowrap"
                >
                  Testnet Buy
                </button>
                <button
                  type="button"
                  disabled={tradeBusy}
                  onClick={() => onSendTestnetOrder('SELL')}
                  className="min-h-[36px] rounded-lg bg-[#0d1928] border border-[#ff5968]/45 text-[#ff5968] text-[11px] font-semibold hover:bg-[#14263a] transition-colors whitespace-nowrap"
                >
                  Testnet Sell
                </button>
              </div>
            )}

            {openPosition && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#223449] text-xs font-mono tabular-nums">
                <div className="min-w-0">
                  <p className="text-[#edf4fc] font-semibold truncate">
                    Open {openPosition.side} · {formatLotSize(openPosition.qty, meta.category, meta.symbol, meta.unit)} @ {formatPrice(openPosition.entry)}
                  </p>
                  <p className={posPnl >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'}>
                    {formatSignedMoney(posPnl)} ({formatPct(posMovePct)})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onClosePosition(openPosition.id, 'MANUAL')}
                  className="min-h-[36px] px-3 rounded-lg bg-[#3c1e28] text-[#ff8a96] text-xs font-semibold hover:bg-[#4e2634] transition-colors whitespace-nowrap shrink-0"
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="text-xs leading-relaxed text-[#8ea3b9]">
        Toggle EMA, VWAP, Supertrend, Bollinger Bands, Volume, RSI 14, and MACD manually above the chart. Auto-bot runs <strong className="text-[#edf4fc] font-medium">{presetInfo.short}</strong> ({presetInfo.indicators}) on closed {settings.timeframe} candles.
      </p>
    </div>
  );
}

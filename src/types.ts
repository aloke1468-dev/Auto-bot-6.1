export type BotMode = 'SUPER' | 'AGGRESSIVE' | 'BALANCED' | 'FOCUS';
export type StrategyPreset = 'QUANT_MTF' | 'PRO_TREND' | 'SCALP_MOMENTUM' | 'SWING_REVERSION' | 'CLASSIC';
export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d' | '1w' | '1M';
export type MarketRegime = 'TRENDING_BULL' | 'TRENDING_BEAR' | 'SQUEEZE' | 'HIGH_VOL_CHOP' | 'RANGING';
export type SlTpMode = 'pct' | 'atr';
export type Signal = 'BUY' | 'SELL' | 'WAIT';
export type TradeSide = 'BUY' | 'SELL';
export type TabId = 'chart' | 'scanner' | 'trades' | 'ai' | 'history' | 'settings';
export type ConnectionState = 'connecting' | 'live' | 'error';
export type AssetCategory = 'crypto' | 'metals' | 'stocks' | 'forex' | 'indices';
export type MarketProvider = 'binance' | 'yahoo';
export type SizingMode = 'risk' | 'lot' | 'fixed' | 'kelly';

export interface InstrumentMeta {
  symbol: string;
  name: string;
  category: AssetCategory;
  provider: MarketProvider;
  yahooSymbol?: string;
  unit: string;
}

export interface Candle {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface ModeRule {
  label: string;
  description: string;
  threshold: number;
  minAdx: number;
}

export interface SignalCheck {
  id: string;
  label: string;
  detail: string;
  buyPass: boolean;
  sellPass: boolean;
}

export interface QuantMetrics {
  regime: MarketRegime;
  regimeLabel: string;
  zScore: number;
  bbSqueeze: boolean;
  bbPercentile: number;
  liquiditySweep: 'BULL_SWEEP' | 'BEAR_SWEEP' | 'NONE';
  fvgSignal: 'BULL_FVG' | 'BEAR_FVG' | 'NONE';
  orderFlowDelta: number; // -100 to +100 CLV volume-weighted proxy
  atrRatio: number; // current ATR / avg ATR
  recommendedSlPct: number;
  recommendedTpPct: number;
}

export interface AnalysisResult {
  signal: Signal;
  buy: number;
  sell: number;
  r: number;
  adx: number;
  plusDI: number;
  minusDI: number;
  atr: number;
  atrPct: number;
  macdLine: number;
  macdSig: number;
  macdHist: number;
  macdPrevHist: number;
  macdRising: boolean;
  e9: number;
  e21: number;
  e50: number;
  vwap: number;
  supertrend: number;
  supertrendDir: 'UP' | 'DOWN' | '--';
  bbUpper: number;
  bbMid: number;
  bbLower: number;
  bbWidthPct: number;
  strategyPreset: StrategyPreset;
  emaState: 'BULLISH' | 'BEARISH' | 'MIXED' | '--';
  volOK: boolean;
  atrOK: boolean;
  extendedBuy: boolean;
  extendedSell: boolean;
  checks: SignalCheck[];
  waitReason: string;
  price: number;
  threshold: number;
  minAdx: number;
  signalCandleTime: number;
  quant: QuantMetrics;
  mtfTrend?: 'BULL' | 'BEAR' | 'NEUTRAL';
}

export interface Position {
  id: string;
  symbol: string;
  side: TradeSide;
  entry: number;
  amount: number;
  qty: number;
  openedAt: number;
  peakMovePct?: number;
  stopOverridePct?: number;
  breakEvenArmed?: boolean;
  slPctUsed?: number;
  tpPctUsed?: number;
  entrySource?: 'MANUAL' | 'AUTO' | 'AI';
}

export interface TradeHistoryEntry {
  id: string;
  symbol: string;
  side: TradeSide;
  entry: number;
  exit: number;
  amount: number;
  qty: number;
  pnl: number;
  pnlPct: number;
  reason: string;
  openedAt: number;
  closedAt: number;
}

export interface EquityPoint {
  t: number;
  equity: number;
  balance: number;
  tradeIndex: number;
  label: string;
}

export interface ScannerRow {
  symbol: string;
  analysis?: AnalysisResult;
  error?: string;
  updatedAt: number;
}

export type PatternDirection = 'BULL' | 'BEAR' | 'NEUTRAL';
export type PatternReliability = 'Reliable' | 'Moderate' | 'Mixed' | 'Avoid' | 'Low Sample';

export interface CandlePatternDetection {
  index: number;
  time: number;
  id: string;
  name: string;
  tag: string;
  direction: PatternDirection;
  span: 1 | 2 | 3;
  conviction: 1 | 2 | 3;
  anchorPrice: number;
}

export interface CandlePatternStats {
  id: string;
  name: string;
  tag: string;
  direction: PatternDirection;
  count: number;
  eval5Count: number;
  wins5: number;
  sumRet5: number;
  hitRate5: number;
  avgRet5: number;
  eval10Count: number;
  wins10: number;
  sumRet10: number;
  hitRate10: number;
  avgRet10: number;
  sumMfe10: number;
  sumMae10: number;
  avgMfe10: number;
  avgMae10: number;
  reliability: PatternReliability;
}

export interface CandleSwingForecast {
  symbol: string;
  timeframe: Timeframe;
  horizon: '5-10';
  barsEvaluated: number;
  lastClosedTime: number;
  activePatterns: CandlePatternDetection[];
  bias: PatternDirection;
  bullProb5: number;
  bearProb5: number;
  bullProb10: number;
  bearProb10: number;
  expectedMove5Pct: number;
  expectedMove10Pct: number;
  avgMfe10Pct: number;
  avgMae10Pct: number;
  sampleCount: number;
  reliability: PatternReliability;
  regimeAligned: boolean | null;
  summary: string;
  detections: CandlePatternDetection[];
  patternStats: CandlePatternStats[];
}

export interface CandleMemoryEntry {
  id: string;
  name: string;
  tag: string;
  direction: PatternDirection;
  count: number;
  eval5Count: number;
  wins5: number;
  sumRet5: number;
  eval10Count: number;
  wins10: number;
  sumRet10: number;
  sumMfe10: number;
  sumMae10: number;
}

export interface CandleMemory {
  patterns: Record<string, CandleMemoryEntry>;
  observedKeys: string[];
  marketsLearned: string[];
  totalObservations: number;
  lastLearnedAt: number | null;
}

export interface BotSettings {
  botMode: BotMode;
  startBalance: number;
  sizingMode: SizingMode;
  lotSize: number;
  fixedMargin: number;
  risk: number;
  maxOrder: number;
  maxPositions: number;
  slTpMode: SlTpMode;
  tp: number;
  sl: number;
  atrTpMult: number;
  atrSlMult: number;
  breakEvenTrigger: number;
  trailingStop: number;
  entryCooldownSec: number;
  mtfConfirm: boolean;
  dailyLossLimitPct: number;
  maxLossStreak: number;
  interval: 10 | 15 | 30;
  autoTrade: boolean;
  aiCoTrade: boolean;
  autoWebLearn: boolean;
  keepRunningInBg: boolean;
  stopAfterLastTrade: boolean;
  timeframe: Timeframe;
  showEma: boolean;
  showVwap: boolean;
  showBollinger: boolean;
  showSupertrend: boolean;
  showVolume: boolean;
  showRsi: boolean;
  showMacd: boolean;
  showPatterns: boolean;
  strategyPreset: StrategyPreset;
  coins: string[];
}

export type AiProposedAction =
  | {
      type: 'OPEN_PAPER_TRADE';
      label: string;
      symbol: string;
      side: TradeSide;
      note?: string;
    }
  | {
      type: 'CLOSE_POSITION';
      label: string;
      symbol: string;
      note?: string;
    }
  | {
      type: 'UPDATE_SETTINGS';
      label: string;
      patch: Partial<
        Pick<
          BotSettings,
          | 'botMode'
          | 'strategyPreset'
          | 'sizingMode'
          | 'slTpMode'
          | 'timeframe'
          | 'tp'
          | 'sl'
          | 'atrTpMult'
          | 'atrSlMult'
          | 'breakEvenTrigger'
          | 'trailingStop'
          | 'risk'
          | 'lotSize'
          | 'fixedMargin'
          | 'maxOrder'
          | 'maxPositions'
          | 'entryCooldownSec'
          | 'mtfConfirm'
          | 'dailyLossLimitPct'
          | 'maxLossStreak'
          | 'autoTrade'
          | 'aiCoTrade'
        >
      >;
      note?: string;
    }
  | {
      type: 'SET_SCANNER';
      label: string;
      enabled: boolean;
      note?: string;
    }
  | {
      type: 'SWITCH_SYMBOL';
      label: string;
      symbol: string;
      note?: string;
    };

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: AiProposedAction[];
  appliedActionKeys?: string[];
  learnedLessons?: string[];
  createdAt: number;
}

export interface AiWebSource {
  url: string;
  title: string;
}

export interface AiWebResearchNote {
  id: string;
  symbol: string;
  topic: string;
  summary: string;
  takeaways: string[];
  sources: AiWebSource[];
  createdAt: number;
}

export interface AiMemory {
  lessons: string[];
  summary: string;
  lastReviewedTradeCount: number;
  lastUpdatedAt: number | null;
  approvedCount: number;
  blockedCount: number;
  candleMemory: CandleMemory;
  webResearch: AiWebResearchNote[];
  lastWebResearchAt: number | null;
}

export interface AiTradeDecision {
  decision: 'APPROVE' | 'SKIP';
  confidence: number;
  reason: string;
  lessonApplied: string;
}

export interface BacktestTrade {
  entryTime: number;
  exitTime: number;
  side: TradeSide;
  entry: number;
  exit: number;
  pnl: number;
  pnlPct: number;
  reason: string;
  barsHeld: number;
}

export interface BacktestSummary {
  preset: StrategyPreset;
  symbol: string;
  timeframe: Timeframe;
  barsTested: number;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  netPnl: number;
  netReturnPct: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  sharpeEstimate: number;
  expectancy: number;
  equityCurve: number[];
  trades: BacktestTrade[];
}

export interface PersistedState {
  version: number;
  settings: BotSettings;
  balance: number;
  positions: Position[];
  history: TradeHistoryEntry[];
  equityCurve: EquityPoint[];
  wins: number;
  losses: number;
  lastPnl: number;
  selectedSymbol: string;
  scannerOn: boolean;
  lastBgSyncAt: number;
  aiMemory: AiMemory;
  aiMessages: AiChatMessage[];
}

export interface BgBotEvent {
  id: string;
  t: number;
  kind: 'OPEN' | 'CLOSE' | 'STOP' | 'START' | 'INFO';
  symbol?: string;
  message: string;
}

export interface BgBotState {
  initialized: boolean;
  running: boolean;
  balance: number;
  positions: Position[];
  history: TradeHistoryEntry[];
  equityCurve: EquityPoint[];
  wins: number;
  losses: number;
  lastPnl: number;
  lastTickAt: number | null;
  lastScanAt: number | null;
  ticksCount: number;
  serverMutatedAt: number;
  clientSyncedAt: number;
  events: BgBotEvent[];
  stopAfterLastTrade: boolean;
  keepRunningInBg: boolean;
}

export interface PerformanceStats {
  totalTrades: number;
  winRate: number;
  totalRealizedPnl: number;
  totalReturnPct: number;
  profitFactor: number | null;
  avgWin: number;
  avgLoss: number;
  maxDrawdown: number;
  maxDrawdownPct: number;
  bestTrade: number | null;
  worstTrade: number | null;
}

export interface ToastItem {
  id: string;
  kind: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
}

export interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  onConfirm: () => void;
}

export interface BrokerBalance {
  asset: string;
  free: number;
  locked: number;
}

export type BrokerAdapterId =
  | 'binance_testnet'
  | 'alpaca_paper'
  | 'oanda_practice'
  | 'bybit_testnet'
  | 'okx_demo'
  | 'kraken_demo'
  | 'deribit_testnet'
  | 'coinbase_sandbox'
  | 'bitget_demo'
  | 'kucoin_sandbox'
  | 'gateio_testnet'
  | 'tradier_sandbox'
  | 'ig_demo'
  | 'capital_demo'
  | 'twelvedata_api'
  | 'finnhub_api'
  | 'polygon_api'
  | 'alphavantage_api'
  | 'eodhd_api'
  | 'tiingo_api';

export interface BrokerAdapterStatus {
  id: BrokerAdapterId;
  kind: 'paper' | 'data';
  name: string;
  assets: string;
  endpoint: string;
  portalUrl: string;
  envKeys: string[];
  configured: boolean;
  connected?: boolean;
  canTrade?: boolean;
  balances?: BrokerBalance[];
  error?: string;
  hint?: string;
  checkedAt?: number;
}

export interface TestnetStatus {
  configured: boolean;
  endpoint: string;
  connected?: boolean;
  canTrade?: boolean;
  balances?: BrokerBalance[];
  error?: string;
  checkedAt?: number;
}

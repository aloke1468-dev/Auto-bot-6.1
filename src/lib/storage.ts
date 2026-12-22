import {DEFAULT_WATCHLIST_SYMBOLS} from './instruments';
import type {
  AiChatMessage,
  AiMemory,
  BotSettings,
  CandleMemory,
  CandleMemoryEntry,
  PersistedState,
  SizingMode,
  SlTpMode,
  StrategyPreset,
} from '../types';

const STORAGE_KEY = 'mrbot6_1_terminal_state';
const LEGACY_SETTINGS_KEY = 'mrbot6_settings';
export const STATE_VERSION = 6;

export const DEFAULT_CANDLE_MEMORY: CandleMemory = {
  patterns: {},
  observedKeys: [],
  marketsLearned: [],
  totalObservations: 0,
  lastLearnedAt: null,
};

export const DEFAULT_AI_MEMORY: AiMemory = {
  lessons: [],
  summary: 'No trade history reviewed yet. Run Learn Now after closing a few paper trades so the assistant adapts to your results.',
  lastReviewedTradeCount: 0,
  lastUpdatedAt: null,
  approvedCount: 0,
  blockedCount: 0,
  candleMemory: DEFAULT_CANDLE_MEMORY,
  webResearch: [],
  lastWebResearchAt: null,
};

export const DEFAULT_SETTINGS: BotSettings = {
  botMode: 'BALANCED',
  startBalance: 1000,
  sizingMode: 'risk',
  lotSize: 0.01,
  fixedMargin: 50,
  risk: 0.5,
  maxOrder: 100,
  maxPositions: 6,
  slTpMode: 'atr',
  tp: 1.5,
  sl: 1.0,
  atrTpMult: 2.5,
  atrSlMult: 1.5,
  breakEvenTrigger: 0.6,
  trailingStop: 0.5,
  entryCooldownSec: 60,
  mtfConfirm: true,
  dailyLossLimitPct: 3.0,
  maxLossStreak: 3,
  interval: 15,
  autoTrade: false,
  aiCoTrade: false,
  autoWebLearn: false,
  keepRunningInBg: true,
  stopAfterLastTrade: false,
  timeframe: '5m',
  showEma: true,
  showVwap: true,
  showBollinger: false,
  showSupertrend: true,
  showVolume: true,
  showRsi: false,
  showMacd: false,
  showPatterns: true,
  strategyPreset: 'QUANT_MTF',
  coins: [...DEFAULT_WATCHLIST_SYMBOLS],
};

export function createInitialState(): PersistedState {
  const now = Date.now();
  return {
    version: STATE_VERSION,
    settings: {...DEFAULT_SETTINGS, coins: [...DEFAULT_WATCHLIST_SYMBOLS]},
    balance: DEFAULT_SETTINGS.startBalance,
    positions: [],
    history: [],
    equityCurve: [
      {
        t: now,
        equity: DEFAULT_SETTINGS.startBalance,
        balance: DEFAULT_SETTINGS.startBalance,
        tradeIndex: 0,
        label: 'Start',
      },
    ],
    wins: 0,
    losses: 0,
    lastPnl: 0,
    selectedSymbol: 'BTCUSDT',
    scannerOn: false,
    lastBgSyncAt: 0,
    aiMemory: {
      ...DEFAULT_AI_MEMORY,
      lessons: [],
      webResearch: [],
      candleMemory: {patterns: {}, observedKeys: [], marketsLearned: [], totalObservations: 0, lastLearnedAt: null},
    },
    aiMessages: [],
  };
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeCandleMemory(raw: unknown): CandleMemory {
  if (!raw || typeof raw !== 'object') {
    return {patterns: {}, observedKeys: [], marketsLearned: [], totalObservations: 0, lastLearnedAt: null};
  }
  const r = raw as Partial<CandleMemory>;
  const patterns: Record<string, CandleMemoryEntry> = {};
  if (r.patterns && typeof r.patterns === 'object') {
    for (const [key, val] of Object.entries(r.patterns)) {
      if (!val || typeof val !== 'object') continue;
      const e = val as Partial<CandleMemoryEntry>;
      if (typeof e.id !== 'string' || typeof e.name !== 'string' || typeof e.tag !== 'string') continue;
      const dir = e.direction === 'BULL' || e.direction === 'BEAR' ? e.direction : 'NEUTRAL';
      patterns[key] = {
        id: e.id,
        name: e.name,
        tag: e.tag,
        direction: dir,
        count: Math.max(0, Math.round(Number(e.count) || 0)),
        eval5Count: Math.max(0, Math.round(Number(e.eval5Count) || 0)),
        wins5: Math.max(0, Math.round(Number(e.wins5) || 0)),
        sumRet5: Number.isFinite(Number(e.sumRet5)) ? Number(e.sumRet5) : 0,
        eval10Count: Math.max(0, Math.round(Number(e.eval10Count) || 0)),
        wins10: Math.max(0, Math.round(Number(e.wins10) || 0)),
        sumRet10: Number.isFinite(Number(e.sumRet10)) ? Number(e.sumRet10) : 0,
        sumMfe10: Number.isFinite(Number(e.sumMfe10)) ? Number(e.sumMfe10) : 0,
        sumMae10: Number.isFinite(Number(e.sumMae10)) ? Number(e.sumMae10) : 0,
      };
    }
  }
  const observedKeys = Array.isArray(r.observedKeys)
    ? r.observedKeys.filter((k): k is string => typeof k === 'string').slice(-1800)
    : [];
  const marketsLearned = Array.isArray(r.marketsLearned)
    ? Array.from(new Set(r.marketsLearned.filter((m): m is string => typeof m === 'string'))).slice(-120)
    : [];
  return {
    patterns,
    observedKeys,
    marketsLearned,
    totalObservations: Math.max(0, Math.round(Number(r.totalObservations) || 0)),
    lastLearnedAt: Number.isFinite(Number(r.lastLearnedAt)) ? Number(r.lastLearnedAt) : null,
  };
}

export function loadPersistedState(): PersistedState {
  const fallback = createInitialState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const rawSettings = parsed.settings ?? ({} as Partial<BotSettings>);
      const validModes = ['SUPER', 'AGGRESSIVE', 'BALANCED', 'FOCUS'];
      const validSizing: SizingMode[] = ['risk', 'lot', 'fixed', 'kelly'];
      const validSlTp: SlTpMode[] = ['pct', 'atr'];
      const validPresets: StrategyPreset[] = ['QUANT_MTF', 'PRO_TREND', 'SCALP_MOMENTUM', 'SWING_REVERSION', 'CLASSIC'];
      const validIntervals = [10, 15, 30];
      const validTimeframes = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M'];
      const prevCoins =
        Array.isArray(rawSettings.coins) && rawSettings.coins.length > 0
          ? rawSettings.coins.filter((s) => typeof s === 'string' && /^[A-Z0-9.\-=^]{1,24}$/.test(s))
          : [...DEFAULT_WATCHLIST_SYMBOLS];

      // Upgrade older saved watchlists (< v3) cleanly by appending newly added Gold, Silver, Stocks & top coins
      const coins =
        (parsed.version ?? 0) < 3
          ? Array.from(new Set([...prevCoins, ...DEFAULT_WATCHLIST_SYMBOLS]))
          : prevCoins.length > 0
            ? prevCoins
            : [...DEFAULT_WATCHLIST_SYMBOLS];

      const settings: BotSettings = {
        botMode: validModes.includes(String(rawSettings.botMode))
          ? (rawSettings.botMode as BotSettings['botMode'])
          : DEFAULT_SETTINGS.botMode,
        startBalance: clamp(Number(rawSettings.startBalance), 10, 10_000_000, DEFAULT_SETTINGS.startBalance),
        sizingMode: validSizing.includes(rawSettings.sizingMode as SizingMode)
          ? (rawSettings.sizingMode as SizingMode)
          : DEFAULT_SETTINGS.sizingMode,
        lotSize: clamp(Number(rawSettings.lotSize), 0.000001, 100_000, DEFAULT_SETTINGS.lotSize),
        fixedMargin: clamp(Number(rawSettings.fixedMargin), 5, 1_000_000, DEFAULT_SETTINGS.fixedMargin),
        risk: clamp(Number(rawSettings.risk), 0.1, 2, DEFAULT_SETTINGS.risk),
        maxOrder: clamp(Number(rawSettings.maxOrder), 5, 1_000_000, DEFAULT_SETTINGS.maxOrder),
        maxPositions: Math.round(clamp(Number(rawSettings.maxPositions), 1, 18, DEFAULT_SETTINGS.maxPositions)),
        slTpMode: validSlTp.includes(rawSettings.slTpMode as SlTpMode)
          ? (rawSettings.slTpMode as SlTpMode)
          : DEFAULT_SETTINGS.slTpMode,
        tp: clamp(Number(rawSettings.tp), 0.1, 100, DEFAULT_SETTINGS.tp),
        sl: clamp(Number(rawSettings.sl), 0.1, 100, DEFAULT_SETTINGS.sl),
        atrTpMult: clamp(Number(rawSettings.atrTpMult), 0.5, 10, DEFAULT_SETTINGS.atrTpMult),
        atrSlMult: clamp(Number(rawSettings.atrSlMult), 0.5, 6, DEFAULT_SETTINGS.atrSlMult),
        breakEvenTrigger: clamp(Number(rawSettings.breakEvenTrigger), 0, 50, DEFAULT_SETTINGS.breakEvenTrigger),
        trailingStop: clamp(Number(rawSettings.trailingStop), 0, 50, DEFAULT_SETTINGS.trailingStop),
        entryCooldownSec: Math.round(clamp(Number(rawSettings.entryCooldownSec), 0, 3600, DEFAULT_SETTINGS.entryCooldownSec)),
        mtfConfirm: typeof rawSettings.mtfConfirm === 'boolean' ? rawSettings.mtfConfirm : DEFAULT_SETTINGS.mtfConfirm,
        dailyLossLimitPct: clamp(Number(rawSettings.dailyLossLimitPct), 0, 50, DEFAULT_SETTINGS.dailyLossLimitPct),
        maxLossStreak: Math.round(clamp(Number(rawSettings.maxLossStreak), 0, 20, DEFAULT_SETTINGS.maxLossStreak)),
        interval: validIntervals.includes(Number(rawSettings.interval))
          ? (Number(rawSettings.interval) as BotSettings['interval'])
          : DEFAULT_SETTINGS.interval,
        autoTrade: Boolean(rawSettings.autoTrade),
        aiCoTrade: Boolean(rawSettings.aiCoTrade),
        autoWebLearn: Boolean(rawSettings.autoWebLearn),
        keepRunningInBg:
          typeof rawSettings.keepRunningInBg === 'boolean'
            ? rawSettings.keepRunningInBg
            : DEFAULT_SETTINGS.keepRunningInBg,
        stopAfterLastTrade:
          typeof rawSettings.stopAfterLastTrade === 'boolean'
            ? rawSettings.stopAfterLastTrade
            : DEFAULT_SETTINGS.stopAfterLastTrade,
        timeframe: validTimeframes.includes(String(rawSettings.timeframe))
          ? (rawSettings.timeframe as BotSettings['timeframe'])
          : DEFAULT_SETTINGS.timeframe,
        showEma: typeof rawSettings.showEma === 'boolean' ? rawSettings.showEma : true,
        showVwap: typeof rawSettings.showVwap === 'boolean' ? rawSettings.showVwap : true,
        showBollinger: typeof rawSettings.showBollinger === 'boolean' ? rawSettings.showBollinger : false,
        showSupertrend: typeof rawSettings.showSupertrend === 'boolean' ? rawSettings.showSupertrend : true,
        showVolume: typeof rawSettings.showVolume === 'boolean' ? rawSettings.showVolume : true,
        showRsi: typeof rawSettings.showRsi === 'boolean' ? rawSettings.showRsi : false,
        showMacd: typeof rawSettings.showMacd === 'boolean' ? rawSettings.showMacd : false,
        showPatterns: typeof rawSettings.showPatterns === 'boolean' ? rawSettings.showPatterns : true,
        strategyPreset: validPresets.includes(rawSettings.strategyPreset as StrategyPreset)
          ? (rawSettings.strategyPreset as StrategyPreset)
          : DEFAULT_SETTINGS.strategyPreset,
        coins,
      };

      const selectedSymbol =
        typeof parsed.selectedSymbol === 'string' && settings.coins.includes(parsed.selectedSymbol)
          ? parsed.selectedSymbol
          : settings.coins[0];

      const balance = Number.isFinite(Number(parsed.balance))
        ? Number(parsed.balance)
        : settings.startBalance;

      const positions = Array.isArray(parsed.positions) ? parsed.positions : [];
      const history = Array.isArray(parsed.history) ? parsed.history : [];
      const equityCurve =
        Array.isArray(parsed.equityCurve) && parsed.equityCurve.length > 0
          ? parsed.equityCurve
          : [
              {
                t: Date.now(),
                equity: balance,
                balance,
                tradeIndex: 0,
                label: 'Start',
              },
            ];

      const rawMem = parsed.aiMemory;
      const aiMemory: AiMemory =
        rawMem && typeof rawMem === 'object'
          ? {
              lessons: Array.isArray(rawMem.lessons)
                ? rawMem.lessons.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 20)
                : [],
              summary: typeof rawMem.summary === 'string' && rawMem.summary.trim()
                ? rawMem.summary
                : DEFAULT_AI_MEMORY.summary,
              lastReviewedTradeCount: Number.isFinite(Number(rawMem.lastReviewedTradeCount))
                ? Number(rawMem.lastReviewedTradeCount)
                : 0,
              lastUpdatedAt: Number.isFinite(Number(rawMem.lastUpdatedAt)) ? Number(rawMem.lastUpdatedAt) : null,
              approvedCount: Number.isFinite(Number(rawMem.approvedCount)) ? Number(rawMem.approvedCount) : 0,
              blockedCount: Number.isFinite(Number(rawMem.blockedCount)) ? Number(rawMem.blockedCount) : 0,
              candleMemory: sanitizeCandleMemory(rawMem.candleMemory),
              webResearch: Array.isArray(rawMem.webResearch)
                ? rawMem.webResearch
                    .filter(
                      (n) =>
                        n &&
                        typeof n === 'object' &&
                        typeof n.id === 'string' &&
                        typeof n.summary === 'string',
                    )
                    .slice(0, 10)
                : [],
              lastWebResearchAt: Number.isFinite(Number(rawMem.lastWebResearchAt))
                ? Number(rawMem.lastWebResearchAt)
                : null,
            }
          : {
              ...DEFAULT_AI_MEMORY,
              lessons: [],
              webResearch: [],
              candleMemory: {patterns: {}, observedKeys: [], marketsLearned: [], totalObservations: 0, lastLearnedAt: null},
            };

      const aiMessages: AiChatMessage[] = Array.isArray(parsed.aiMessages)
        ? parsed.aiMessages
            .filter(
              (m): m is AiChatMessage =>
                Boolean(m) &&
                typeof m.id === 'string' &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.text === 'string',
            )
            .slice(-40)
        : [];

      return {
        version: STATE_VERSION,
        settings,
        balance,
        positions,
        history,
        equityCurve,
        wins: Number.isFinite(Number(parsed.wins)) ? Number(parsed.wins) : 0,
        losses: Number.isFinite(Number(parsed.losses)) ? Number(parsed.losses) : 0,
        lastPnl: Number.isFinite(Number(parsed.lastPnl)) ? Number(parsed.lastPnl) : 0,
        selectedSymbol,
        scannerOn: Boolean(parsed.scannerOn),
        lastBgSyncAt: Number.isFinite(Number(parsed.lastBgSyncAt)) ? Number(parsed.lastBgSyncAt) : 0,
        aiMemory,
        aiMessages,
      };
    }

    const legacy = localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (legacy) {
      const s = JSON.parse(legacy) as Partial<Record<string, unknown>>;
      if (s && typeof s === 'object') {
        const next = {...fallback};
        if (typeof s.botMode === 'string' && ['SUPER', 'AGGRESSIVE', 'BALANCED', 'FOCUS'].includes(s.botMode)) {
          next.settings.botMode = s.botMode as BotSettings['botMode'];
        }
        if (s.risk) next.settings.risk = clamp(Number(s.risk), 0.1, 2, next.settings.risk);
        if (s.maxOrder) next.settings.maxOrder = clamp(Number(s.maxOrder), 5, 1_000_000, next.settings.maxOrder);
        if (s.maxPositions) {
          next.settings.maxPositions = Math.round(clamp(Number(s.maxPositions), 1, 18, next.settings.maxPositions));
        }
        if (s.tp) next.settings.tp = clamp(Number(s.tp), 0.1, 100, next.settings.tp);
        if (s.sl) next.settings.sl = clamp(Number(s.sl), 0.1, 100, next.settings.sl);
        if ([10, 15, 30].includes(Number(s.interval))) {
          next.settings.interval = Number(s.interval) as BotSettings['interval'];
        }
        if (typeof s.autoTrade === 'boolean') next.settings.autoTrade = s.autoTrade;
        return next;
      }
    }
  } catch {
    // Ignore storage read errors and start fresh
  }
  return fallback;
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors cleanly
  }
}

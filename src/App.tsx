import {
  Activity,
  CandlestickChart as ChartIcon,
  History,
  Radar,
  Settings,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ConfirmModal, ToastStack} from './components/FeedbackUI';
import {SymbolPickerModal} from './components/SymbolPickerModal';
import {AiAssistantView} from './components/views/AiAssistantView';
import {ChartView} from './components/views/ChartView';
import {HistoryView} from './components/views/HistoryView';
import {ScannerView} from './components/views/ScannerView';
import {SettingsView} from './components/views/SettingsView';
import {TradesView} from './components/views/TradesView';
import {
  buildHistoryBreakdown,
  requestAiSignalReview,
  runAiLearnFromHistory,
  runAiWebResearch,
  sendAiChat,
} from './lib/aiApi';
import {
  MODE_RULES,
  STRATEGY_PRESETS,
  analyse,
  buildHistoryCsv,
  calcCircuitBreakerState,
  calcEffectiveStopMovePct,
  calcOrderSizing,
  calcPositionMovePct,
  calcPositionPnl,
  classifyHigherTimeframeTrend,
  getHigherTimeframe,
  resolveEffectiveSlTp,
} from './lib/algo';
import {
  buildCompactCandleContext,
  evaluateCandlePatterns,
  mergeCandleMemory,
  summarizeCandleMemory,
} from './lib/candlePatterns';
import {computeLotInfo, formatMoney, formatPrice, formatSignedMoney} from './lib/format';
import {
  getAllCatalogInstruments,
  getInstrumentMeta,
  mergeLiveCatalog,
} from './lib/instruments';
import {
  fetchBgState,
  fetchBrokersStatus,
  fetchCandles,
  fetchHealth,
  fetchMarketCatalog,
  fetchPrice,
  fetchPrices,
  submitTestnetOrder,
  syncBgState,
} from './lib/marketApi';
import {DEFAULT_CANDLE_MEMORY, STATE_VERSION, loadPersistedState, savePersistedState} from './lib/storage';
import type {
  AiChatMessage,
  AiMemory,
  AiProposedAction,
  AnalysisResult,
  BgBotState,
  BotSettings,
  BrokerAdapterStatus,
  Candle,
  ConfirmState,
  ConnectionState,
  EquityPoint,
  InstrumentMeta,
  PersistedState,
  Position,
  ScannerRow,
  StrategyPreset,
  TabId,
  TestnetStatus,
  Timeframe,
  ToastItem,
  TradeHistoryEntry,
  TradeSide,
} from './types';

const NAV_ITEMS: Array<{id: TabId; label: string; shortLabel: string; icon: typeof ChartIcon}> = [
  {id: 'chart', label: 'Chart', shortLabel: 'Chart', icon: ChartIcon},
  {id: 'scanner', label: 'Scanner & Lab', shortLabel: 'Scan', icon: Radar},
  {id: 'trades', label: 'Trades', shortLabel: 'Trades', icon: Wallet},
  {id: 'ai', label: 'AI Copilot', shortLabel: 'AI', icon: Sparkles},
  {id: 'history', label: 'History', shortLabel: 'History', icon: History},
  {id: 'settings', label: 'Settings', shortLabel: 'Setup', icon: Settings},
];

const VIEW_TITLES: Record<TabId, string> = {
  chart: 'Market Chart',
  scanner: 'Quant Scanner & Backtest Lab',
  trades: 'Trades & Account',
  ai: 'AI Trading Copilot',
  history: 'History & Analytics',
  settings: 'Settings',
};

const SCAN_BATCH_SIZE = 5;

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const initialRef = useRef<PersistedState | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadPersistedState();
  }
  const initial = initialRef.current;

  const [activeTab, setActiveTab] = useState<TabId>('chart');
  const [settings, setSettings] = useState<BotSettings>(initial.settings);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initial.selectedSymbol);
  const [balance, setBalance] = useState<number>(initial.balance);
  const [positions, setPositions] = useState<Position[]>(initial.positions);
  const [history, setHistory] = useState<TradeHistoryEntry[]>(initial.history);
  const [equityCurve, setEquityCurve] = useState<EquityPoint[]>(initial.equityCurve);
  const [wins, setWins] = useState<number>(initial.wins);
  const [losses, setLosses] = useState<number>(initial.losses);
  const [lastPnl, setLastPnl] = useState<number>(initial.lastPnl);

  // Live market state
  const [candles, setCandles] = useState<Candle[]>([]);
  const [chartLoading, setChartLoading] = useState<boolean>(true);
  const [chartError, setChartError] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [clockText, setClockText] = useState<string>(() =>
    new Date().toLocaleTimeString('en-US', {hour12: false}),
  );
  const [tradeBusy, setTradeBusy] = useState<boolean>(false);

  // Scanner & background bot state (persisted so reopening app never shuts bot off)
  const [scannerOn, setScannerOn] = useState<boolean>(initial.scannerOn);
  const [bgStatus, setBgStatus] = useState<BgBotState | null>(null);
  const [scanBusy, setScanBusy] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState({done: 0, total: 0});
  const [scanResults, setScanResults] = useState<ScannerRow[]>([]);
  const [countdown, setCountdown] = useState<number>(0);

  // UI feedback, AI Copilot state & Multi-broker study status
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [brokers, setBrokers] = useState<BrokerAdapterStatus[]>([]);
  const [brokersLoading, setBrokersLoading] = useState<boolean>(false);
  const [testnetStatus, setTestnetStatus] = useState<TestnetStatus | null>(null);
  const [aiMemory, setAiMemory] = useState<AiMemory>(initial.aiMemory);
  const [aiMessages, setAiMessages] = useState<AiChatMessage[]>(initial.aiMessages);
  const [aiChatBusy, setAiChatBusy] = useState<boolean>(false);
  const [aiLearnBusy, setAiLearnBusy] = useState<boolean>(false);
  const [aiResearchBusy, setAiResearchBusy] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [marketPickerOpen, setMarketPickerOpen] = useState<boolean>(false);
  const [catalog, setCatalog] = useState<InstrumentMeta[]>(() => getAllCatalogInstruments());
  const [catalogLoading, setCatalogLoading] = useState<boolean>(false);

  // Mutable refs for timers & async loops (prevents stale closures)
  const balanceRef = useRef(balance);
  const positionsRef = useRef(positions);
  const pricesRef = useRef(prices);
  const settingsRef = useRef(settings);
  const historyRef = useRef(history);
  const aiMemoryRef = useRef(aiMemory);
  const scannerOnRef = useRef(scannerOn);
  const scanBusyRef = useRef(scanBusy);
  const nextScanAtRef = useRef<number>(0);
  const scanTimeoutRef = useRef<number | null>(null);
  const historyLenRef = useRef(history.length);
  const lastAutoEntryAtRef = useRef<number>(0);
  const lastAutoCandleRef = useRef<Record<string, number>>({});
  const breakerToastAtRef = useRef<number>(0);
  const lastBgSyncAtRef = useRef<number>(initial.lastBgSyncAt);
  const bgReadyRef = useRef<boolean>(false);
  const hydratingBgRef = useRef<boolean>(false);

  balanceRef.current = balance;
  positionsRef.current = positions;
  pricesRef.current = prices;
  settingsRef.current = settings;
  historyRef.current = history;
  aiMemoryRef.current = aiMemory;
  scannerOnRef.current = scannerOn;
  scanBusyRef.current = scanBusy;
  historyLenRef.current = history.length;

  const pushToast = useCallback(
    (kind: ToastItem['kind'], title: string, message?: string) => {
      const id = makeId();
      setToasts((prev) => [...prev.slice(-3), {id, kind, title, message}]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4200);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Persist account, quant settings, scannerOn & AI memory/messages to localStorage
  useEffect(() => {
    savePersistedState({
      version: STATE_VERSION,
      settings,
      balance,
      positions,
      history,
      equityCurve,
      wins,
      losses,
      lastPnl,
      selectedSymbol,
      scannerOn,
      lastBgSyncAt: lastBgSyncAtRef.current,
      aiMemory,
      aiMessages,
    });
  }, [
    settings,
    balance,
    positions,
    history,
    equityCurve,
    wins,
    losses,
    lastPnl,
    selectedSymbol,
    scannerOn,
    aiMemory,
    aiMessages,
  ]);

  const activeAnalysis = useMemo(
    () =>
      candles.length > 0
        ? analyse(candles, settings.botMode, settings.timeframe, settings.strategyPreset)
        : null,
    [candles, settings.botMode, settings.timeframe, settings.strategyPreset],
  );

  const activeCandleForecast = useMemo(
    () =>
      candles.length >= 10
        ? evaluateCandlePatterns(candles, selectedSymbol, settings.timeframe, activeAnalysis)
        : null,
    [candles, selectedSymbol, settings.timeframe, activeAnalysis],
  );

  // Load 1,000+ live Binance/Yahoo catalog on mount
  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    fetchMarketCatalog()
      .then((liveItems) => {
        if (!active) return;
        if (liveItems.length > 0) {
          mergeLiveCatalog(liveItems);
          setCatalog([...getAllCatalogInstruments()]);
        }
      })
      .catch(() => {
        // Keep built-in + 490+ Yahoo catalog usable offline
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Automatically learn closed-bar 5 & 10 candle pattern outcomes as charts load
  useEffect(() => {
    if (!activeCandleForecast || candles.length < 25) return;
    const {memory: nextCandleMem, added} = mergeCandleMemory(
      aiMemoryRef.current.candleMemory,
      candles,
      activeCandleForecast,
    );
    if (added > 0) {
      setAiMemory((prev) => ({
        ...prev,
        candleMemory: nextCandleMem,
      }));
    }
  }, [activeCandleForecast, candles]);

  const activeOpenPosition = useMemo(
    () => positions.find((p) => p.symbol === selectedSymbol) ?? null,
    [positions, selectedSymbol],
  );

  const accountSummary = useMemo(() => {
    const floating = positions.reduce((sum, p) => sum + calcPositionPnl(p, prices[p.symbol]), 0);
    const used = positions.reduce((sum, p) => sum + p.amount, 0);
    return {
      floating,
      used,
      equity: balance + used + floating,
    };
  }, [balance, positions, prices]);

  // Open a simulated position atomically against refs (supports Half-Kelly & dynamic ATR SL/TP)
  const openPosition = useCallback(
    (
      symbol: string,
      side: TradeSide,
      price: number,
      source: 'MANUAL' | 'AUTO' | 'AI' = 'MANUAL',
      analysisHint?: AnalysisResult | null,
    ): boolean => {
      const cfg = settingsRef.current;
      const currentPositions = positionsRef.current;
      const currentBalance = balanceRef.current;

      if (currentPositions.length >= cfg.maxPositions) return false;
      if (currentPositions.some((p) => p.symbol === symbol)) return false;

      const slTp = resolveEffectiveSlTp(cfg, analysisHint);
      const sizing = calcOrderSizing(currentBalance, price, {
        ...cfg,
        sl: slTp.slPct,
        history: historyRef.current,
      });
      const amount = sizing.amount;
      if (amount < 5 || amount > currentBalance || !Number.isFinite(price) || price <= 0) {
        return false;
      }

      const nextPos: Position = {
        id: makeId(),
        symbol,
        side,
        entry: price,
        amount,
        qty: sizing.qty,
        openedAt: Date.now(),
        slPctUsed: slTp.slPct,
        tpPctUsed: slTp.tpPct,
        entrySource: source,
      };

      positionsRef.current = [...currentPositions, nextPos];
      balanceRef.current = currentBalance - amount;
      pricesRef.current = {...pricesRef.current, [symbol]: price};

      setPositions(positionsRef.current);
      setBalance(balanceRef.current);
      setPrices(pricesRef.current);

      const meta = getInstrumentMeta(symbol);
      const tag = source === 'AUTO' ? 'Auto ' : source === 'AI' ? 'AI ' : '';
      pushToast(
        'success',
        `${tag}${side} ${symbol}`,
        `Opened ${sizing.qty.toFixed(meta.category === 'stocks' ? 3 : 5)} ${meta.unit} (${formatMoney(amount)}) · SL -${slTp.slPct}% / TP +${slTp.tpPct}%`,
      );
      return true;
    },
    [pushToast],
  );

  // Close a simulated position and record equity snapshot
  const closePosition = useCallback(
    (id: string, reason = 'MANUAL') => {
      const currentPositions = positionsRef.current;
      const idx = currentPositions.findIndex((p) => p.id === id);
      if (idx < 0) return;

      const target = currentPositions[idx];
      const exitPrice = pricesRef.current[target.symbol] ?? target.entry;
      const pnl = calcPositionPnl(target, exitPrice);
      const pnlPct = calcPositionMovePct(target, exitPrice);
      const remaining = currentPositions.filter((p) => p.id !== id);
      const nextBalance = balanceRef.current + target.amount + pnl;

      const remainingUsed = remaining.reduce((sum, p) => sum + p.amount, 0);
      const remainingFloating = remaining.reduce(
        (sum, p) => sum + calcPositionPnl(p, pricesRef.current[p.symbol]),
        0,
      );
      const equityAfter = nextBalance + remainingUsed + remainingFloating;

      const now = Date.now();
      const entry: TradeHistoryEntry = {
        id: makeId(),
        symbol: target.symbol,
        side: target.side,
        entry: target.entry,
        exit: exitPrice,
        amount: target.amount,
        qty: target.qty,
        pnl,
        pnlPct,
        reason,
        openedAt: target.openedAt,
        closedAt: now,
      };

      positionsRef.current = remaining;
      balanceRef.current = nextBalance;
      const nextIndex = historyLenRef.current + 1;
      historyLenRef.current = nextIndex;

      setPositions(remaining);
      setBalance(nextBalance);
      setLastPnl(pnl);
      if (pnl > 0) setWins((w) => w + 1);
      else if (pnl < 0) setLosses((l) => l + 1);
      setHistory((prev) => [entry, ...prev]);
      setEquityCurve((prev) => [
        ...prev,
        {
          t: now,
          equity: equityAfter,
          balance: nextBalance,
          tradeIndex: nextIndex,
          label: `${target.symbol} ${target.side} (${reason})`,
        },
      ]);

      pushToast(
        pnl >= 0 ? 'success' : 'warning',
        `Closed ${target.symbol} (${reason})`,
        `${formatSignedMoney(pnl)} · Exit ${formatPrice(exitPrice)}`,
      );

      if (remaining.length === 0 && settingsRef.current.stopAfterLastTrade && scannerOnRef.current) {
        scannerOnRef.current = false;
        setScannerOn(false);
        setCountdown(0);
        if (scanTimeoutRef.current !== null) {
          window.clearTimeout(scanTimeoutRef.current);
          scanTimeoutRef.current = null;
        }
        pushToast('info', 'Bot auto-stopped', 'Stopped automatically after your last open trade closed.');
      }
    },
    [pushToast],
  );

  // Manual trade action from ChartView
  const handleManualTrade = useCallback(
    async (side: TradeSide) => {
      if (tradeBusy) return;
      setTradeBusy(true);
      try {
        const px = await fetchPrice(selectedSymbol);
        setPrices((prev) => ({...prev, [selectedSymbol]: px}));
        pricesRef.current = {...pricesRef.current, [selectedSymbol]: px};
        setConnectionState('live');
        setLastCheckedAt(Date.now());

        const opened = openPosition(selectedSymbol, side, px, 'MANUAL', activeAnalysis);
        if (!opened) {
          if (positionsRef.current.some((p) => p.symbol === selectedSymbol)) {
            pushToast('warning', 'Duplicate symbol', `You already hold an open ${selectedSymbol} position.`);
          } else if (positionsRef.current.length >= settingsRef.current.maxPositions) {
            pushToast(
              'warning',
              'Position limit reached',
              `Maximum of ${settingsRef.current.maxPositions} open positions allowed.`,
            );
          } else {
            pushToast('error', 'Insufficient paper balance', 'Order amount is below the $5 minimum margin.');
          }
        }
      } catch (err) {
        setConnectionState('error');
        pushToast(
          'error',
          'Market price unavailable',
          err instanceof Error ? err.message : 'Check data connection and retry.',
        );
      } finally {
        setTradeBusy(false);
      }
    },
    [openPosition, pushToast, selectedSymbol, tradeBusy],
  );

  // Bulk close with in-app confirm modal
  const handleBulkClose = useCallback(
    (mode: 'all' | 'positive' | 'negative') => {
      const matching = positionsRef.current.filter((p) => {
        if (mode === 'all') return true;
        const val = calcPositionPnl(p, pricesRef.current[p.symbol]);
        return mode === 'positive' ? val > 0 : val < 0;
      });
      if (matching.length === 0) {
        pushToast('info', 'No matching positions', `No open ${mode === 'positive' ? 'profitable' : mode === 'negative' ? 'losing' : ''} trades to close.`);
        return;
      }
      setConfirmState({
        title: `Close ${matching.length} paper position${matching.length > 1 ? 's' : ''}?`,
        message:
          mode === 'all'
            ? 'All open simulated positions will be closed at the latest cached market prices.'
            : `All currently ${mode === 'positive' ? 'profitable' : 'losing'} open positions will be closed at the latest cached prices.`,
        confirmLabel: `Close ${matching.length}`,
        tone: 'danger',
        onConfirm: () => {
          for (const pos of matching) {
            closePosition(pos.id, `BULK ${mode.toUpperCase()}`);
          }
        },
      });
    },
    [closePosition, pushToast],
  );

  // Load chart candles & live price
  const loadChartData = useCallback(
    async (symbol: string, timeframe: Timeframe, showLoader = true) => {
      if (showLoader) setChartLoading(true);
      setChartError(null);
      try {
        const [nextCandles, livePx] = await Promise.all([
          fetchCandles(symbol, timeframe, 100),
          fetchPrice(symbol),
        ]);
        setCandles(nextCandles);
        setPrices((prev) => ({...prev, [symbol]: livePx}));
        pricesRef.current = {...pricesRef.current, [symbol]: livePx};
        setConnectionState('live');
        setLastCheckedAt(Date.now());
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach Binance public data proxy.';
        setChartError(msg);
        setConnectionState('error');
      } finally {
        if (showLoader) setChartLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadChartData(selectedSymbol, settings.timeframe, true);
    const id = window.setInterval(() => {
      void loadChartData(selectedSymbol, settings.timeframe, false);
    }, 15000);
    return () => window.clearInterval(id);
  }, [selectedSymbol, settings.timeframe, loadChartData]);

  // Live TP/SL monitor (polls batched prices only while positions are open)
  useEffect(() => {
    let active = true;
    const tickPrices = async () => {
      const current = positionsRef.current;
      if (current.length === 0) return;
      const symbols = Array.from(new Set(current.map((p) => p.symbol)));
      try {
        const {prices: fresh} = await fetchPrices(symbols);
        if (!active) return;
        const merged = {...pricesRef.current, ...fresh};
        pricesRef.current = merged;
        setPrices(merged);
        setConnectionState('live');
        setLastCheckedAt(Date.now());

        const {tp, sl, breakEvenTrigger, trailingStop} = settingsRef.current;
        let positionsMutated = false;
        const updatedPositions = positionsRef.current.map((p) => {
          const px = merged[p.symbol];
          if (!px) return p;
          const move = calcPositionMovePct(p, px);
          const nextPeak = Math.max(p.peakMovePct ?? 0, move);
          const posSl = p.slPctUsed ?? sl;
          const evalState = calcEffectiveStopMovePct(
            {...p, peakMovePct: nextPeak},
            posSl,
            breakEvenTrigger,
            trailingStop,
          );
          const nextOverride = evalState.hasOverride ? evalState.stopMovePct : undefined;
          if (
            nextPeak !== (p.peakMovePct ?? 0) ||
            nextOverride !== p.stopOverridePct ||
            evalState.breakEvenArmed !== Boolean(p.breakEvenArmed)
          ) {
            positionsMutated = true;
            return {
              ...p,
              peakMovePct: nextPeak,
              stopOverridePct: nextOverride,
              breakEvenArmed: evalState.breakEvenArmed,
            };
          }
          return p;
        });

        if (positionsMutated) {
          positionsRef.current = updatedPositions;
          setPositions(updatedPositions);
        }

        for (const p of [...positionsRef.current]) {
          const px = merged[p.symbol];
          if (!px) continue;
          const posSl = p.slPctUsed ?? sl;
          const posTp = p.tpPctUsed ?? tp;
          const move = calcPositionMovePct(p, px);
          const {stopMovePct, breakEvenArmed, trailingActive} = calcEffectiveStopMovePct(
            p,
            posSl,
            breakEvenTrigger,
            trailingStop,
          );
          if (move >= posTp) {
            closePosition(p.id, 'TAKE PROFIT');
          } else if (move <= stopMovePct) {
            const reason = trailingActive
              ? 'TRAILING STOP'
              : breakEvenArmed
                ? 'BREAK-EVEN STOP'
                : 'STOP LOSS';
            closePosition(p.id, reason);
          }
        }
      } catch {
        // Keep last known prices silently during transient hiccups
      }
    };

    const intervalId = window.setInterval(() => {
      void tickPrices();
    }, 2000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [closePosition]);

  // Scanner engine with bounded concurrency
  const runScanOnce = useCallback(async () => {
    if (!scannerOnRef.current || scanBusyRef.current) return;
    scanBusyRef.current = true;
    setScanBusy(true);

    const cfg = settingsRef.current;
    const list = [...cfg.coins];
    setScanProgress({done: 0, total: list.length});

    const collected: ScannerRow[] = [];
    const candidates: Array<{
      symbol: string;
      signal: TradeSide;
      score: number;
      signalCandleTime: number;
      analysis: AnalysisResult;
      candleForecast: ReturnType<typeof evaluateCandlePatterns> | null;
    }> = [];

    for (let i = 0; i < list.length; i += SCAN_BATCH_SIZE) {
      if (!scannerOnRef.current) break;
      const batch = list.slice(i, i + SCAN_BATCH_SIZE);
      const batchRows = await Promise.all(
        batch.map(async (sym): Promise<ScannerRow> => {
          try {
            const c = await fetchCandles(sym, cfg.timeframe, 100);
            const analysis = analyse(c, cfg.botMode, cfg.timeframe, cfg.strategyPreset);
            const candleFc = c.length >= 25 ? evaluateCandlePatterns(c, sym, cfg.timeframe, analysis) : null;
            if (candleFc) {
              const merged = mergeCandleMemory(aiMemoryRef.current.candleMemory, c, candleFc);
              if (merged.added > 0) {
                aiMemoryRef.current = {...aiMemoryRef.current, candleMemory: merged.memory};
                setAiMemory((prev) => ({...prev, candleMemory: merged.memory}));
              }
            }
            if (analysis.signal !== 'WAIT') {
              candidates.push({
                symbol: sym,
                signal: analysis.signal,
                score: Math.max(analysis.buy, analysis.sell),
                signalCandleTime: analysis.signalCandleTime,
                analysis,
                candleForecast: candleFc,
              });
            }
            // Use live forming candle price and avoid overwriting fresher 2s monitor prices on open positions
            const liveBarPrice = c[c.length - 1]?.c ?? analysis.price;
            const hasOpenPos = positionsRef.current.some((p) => p.symbol === sym);
            if (liveBarPrice > 0 && (!hasOpenPos || !pricesRef.current[sym])) {
              pricesRef.current = {...pricesRef.current, [sym]: liveBarPrice};
            }
            return {symbol: sym, analysis, updatedAt: Date.now()};
          } catch (err) {
            return {
              symbol: sym,
              error: err instanceof Error ? err.message : 'Data error',
              updatedAt: Date.now(),
            };
          }
        }),
      );

      collected.push(...batchRows);
      setScanProgress({done: collected.length, total: list.length});
      setScanResults([...collected]);
    }

    if (collected.some((row) => !row.error)) {
      setConnectionState('live');
      setLastCheckedAt(Date.now());
      setPrices({...pricesRef.current});
    }

    // Optional Auto Paper Trading with circuit breaker, MTF confirmation & AI Co-Trade gatekeeper
    const cooldownMs = Math.max(0, cfg.entryCooldownSec || 0) * 1000;
    const cooldownElapsed = Date.now() - lastAutoEntryAtRef.current >= cooldownMs;
    if (
      scannerOnRef.current &&
      cfg.autoTrade &&
      cooldownElapsed &&
      candidates.length > 0 &&
      positionsRef.current.length < cfg.maxPositions
    ) {
      const breaker = calcCircuitBreakerState(
        historyRef.current,
        cfg.startBalance,
        cfg.dailyLossLimitPct,
        cfg.maxLossStreak,
      );
      if (breaker.tripped) {
        if (Date.now() - breakerToastAtRef.current > 120_000) {
          breakerToastAtRef.current = Date.now();
          pushToast('warning', 'Auto-trade paused (risk guard)', breaker.reason);
        }
      } else {
        candidates.sort((a, b) => b.score - a.score);
        for (const candidate of candidates) {
          if (positionsRef.current.length >= cfg.maxPositions) break;
          if (positionsRef.current.some((p) => p.symbol === candidate.symbol)) continue;
          if (lastAutoCandleRef.current[candidate.symbol] === candidate.signalCandleTime) continue;

          try {
            let htfTrend: 'BULL' | 'BEAR' | 'NEUTRAL' = 'NEUTRAL';
            if (cfg.mtfConfirm) {
              const htf = getHigherTimeframe(cfg.timeframe);
              if (htf !== cfg.timeframe) {
                const htfCandles = await fetchCandles(candidate.symbol, htf, 70);
                htfTrend = classifyHigherTimeframeTrend(htfCandles);
                const conflicts =
                  (candidate.signal === 'BUY' && htfTrend === 'BEAR') ||
                  (candidate.signal === 'SELL' && htfTrend === 'BULL');
                if (conflicts) {
                  lastAutoCandleRef.current[candidate.symbol] = candidate.signalCandleTime;
                  continue;
                }
              }
            }

            if (cfg.aiCoTrade) {
              try {
                const decision = await requestAiSignalReview({
                  candidate: {
                    symbol: candidate.symbol,
                    signal: candidate.signal,
                    score: candidate.score,
                    timeframe: cfg.timeframe,
                    htfTrend,
                    regime: candidate.analysis.quant.regime,
                    orderFlowDelta: candidate.analysis.quant.orderFlowDelta,
                    zScore: Number(candidate.analysis.quant.zScore.toFixed(2)),
                    liquiditySweep: candidate.analysis.quant.liquiditySweep,
                    fvgSignal: candidate.analysis.quant.fvgSignal,
                    rsi: Number(candidate.analysis.r.toFixed(1)),
                    adx: Number(candidate.analysis.adx.toFixed(1)),
                  },
                  candleForecast: buildCompactCandleContext(
                    candidate.candleForecast,
                    aiMemoryRef.current.candleMemory,
                  ),
                  lessons: aiMemoryRef.current.lessons,
                  historySummary: buildHistoryBreakdown(historyRef.current),
                });
                lastAutoCandleRef.current[candidate.symbol] = candidate.signalCandleTime;
                if (decision.decision === 'SKIP') {
                  setAiMemory((prev) => ({...prev, blockedCount: prev.blockedCount + 1}));
                  pushToast(
                    'info',
                    `AI skipped ${candidate.signal} ${candidate.symbol}`,
                    decision.reason,
                  );
                  continue;
                }
                setAiMemory((prev) => ({...prev, approvedCount: prev.approvedCount + 1}));
              } catch (err) {
                // Never bypass AI gatekeeper silently on error
                setAiError(err instanceof Error ? err.message : 'AI Co-Trade review failed.');
                pushToast(
                  'warning',
                  'AI Co-Trade skipped entry',
                  err instanceof Error ? err.message : 'Check GEMINI_API_KEY in Settings > Secrets.',
                );
                break;
              }
            }

            const px = await fetchPrice(candidate.symbol);
            if (openPosition(candidate.symbol, candidate.signal, px, cfg.aiCoTrade ? 'AI' : 'AUTO', candidate.analysis)) {
              lastAutoEntryAtRef.current = Date.now();
              lastAutoCandleRef.current[candidate.symbol] = candidate.signalCandleTime;
              break;
            }
          } catch {
            // Skip candidate on transient price fetch failure
          }
        }
      }
    }

    scanBusyRef.current = false;
    setScanBusy(false);
  }, [openPosition, pushToast]);

  const scheduleNextScan = useCallback(() => {
    if (!scannerOnRef.current) return;
    const delayMs = (settingsRef.current.interval || 15) * 1000;
    nextScanAtRef.current = Date.now() + delayMs;
    setCountdown(settingsRef.current.interval);
    void runScanOnce();
    if (scanTimeoutRef.current !== null) {
      window.clearTimeout(scanTimeoutRef.current);
    }
    scanTimeoutRef.current = window.setTimeout(scheduleNextScan, delayMs);
  }, [runScanOnce]);

  const startScanner = useCallback(() => {
    if (scannerOnRef.current) return;
    scannerOnRef.current = true;
    setScannerOn(true);
    pushToast(
      'info',
      'Scanner started',
      `Analyzing ${settingsRef.current.coins.length} markets every ${settingsRef.current.interval}s (${settingsRef.current.timeframe})`,
    );
    scheduleNextScan();
  }, [pushToast, scheduleNextScan]);

  const stopScanner = useCallback(() => {
    scannerOnRef.current = false;
    setScannerOn(false);
    setCountdown(0);
    if (scanTimeoutRef.current !== null) {
      window.clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
    pushToast('info', 'Scanner stopped');
  }, [pushToast]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (scanTimeoutRef.current !== null) {
        window.clearTimeout(scanTimeoutRef.current);
      }
    };
  }, []);

  // Auto-resume scanner loop on reopen if it was running when app closed
  useEffect(() => {
    if (initial.scannerOn && scanTimeoutRef.current === null) {
      scheduleNextScan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bi-directional sync with server-side background paper-trading engine
  useEffect(() => {
    let active = true;
    const applyServerBg = (bg: BgBotState, isInitial: boolean) => {
      if (!active) return;
      setBgStatus(bg);
      if (bg.initialized && bg.serverMutatedAt > lastBgSyncAtRef.current) {
        hydratingBgRef.current = true;
        lastBgSyncAtRef.current = bg.serverMutatedAt;
        balanceRef.current = bg.balance;
        positionsRef.current = bg.positions;
        historyRef.current = bg.history;
        historyLenRef.current = bg.history.length;
        scannerOnRef.current = bg.running;
        setBalance(bg.balance);
        setPositions(bg.positions);
        setHistory(bg.history);
        if (bg.equityCurve.length > 0) setEquityCurve(bg.equityCurve);
        setWins(bg.wins);
        setLosses(bg.losses);
        setLastPnl(bg.lastPnl);
        setScannerOn(bg.running);
        const latestEvent = bg.events[0];
        if (latestEvent && (isInitial || latestEvent.kind === 'CLOSE' || latestEvent.kind === 'OPEN' || latestEvent.kind === 'STOP')) {
          pushToast(
            latestEvent.kind === 'CLOSE' ? 'success' : latestEvent.kind === 'OPEN' ? 'info' : 'warning',
            isInitial ? 'Updated from background bot' : 'Background bot update',
            latestEvent.message,
          );
        }
        window.setTimeout(() => {
          hydratingBgRef.current = false;
        }, 600);
        return true;
      }
      return false;
    };

    const pullOrInit = async (isInitial: boolean) => {
      try {
        const bg = await fetchBgState();
        if (!active) return;
        const adopted = applyServerBg(bg, isInitial);
        if (isInitial && !adopted && !bg.initialized) {
          const synced = await syncBgState({
            running: scannerOnRef.current,
            balance: balanceRef.current,
            positions: positionsRef.current,
            history: historyRef.current,
            equityCurve,
            wins,
            losses,
            lastPnl,
            settings: settingsRef.current,
          });
          if (active) setBgStatus(synced);
        }
        bgReadyRef.current = true;
      } catch {
        // Silent retry on next interval
      }
    };

    void pullOrInit(true);
    const pollId = window.setInterval(() => void pullOrInit(false), 10_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void pullOrInit(false);
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      active = false;
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push local changes to server background engine whenever user trades or toggles bot
  useEffect(() => {
    if (!bgReadyRef.current || hydratingBgRef.current) return;
    const timer = window.setTimeout(() => {
      void syncBgState({
        running: scannerOn,
        balance,
        positions,
        history,
        equityCurve,
        wins,
        losses,
        lastPnl,
        settings,
      })
        .then((bg) => setBgStatus(bg))
        .catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [scannerOn, balance, positions, history, equityCurve, wins, losses, lastPnl, settings]);

  // Clock & countdown 1s heartbeat
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(new Date().toLocaleTimeString('en-US', {hour12: false}));
      if (scannerOnRef.current) {
        setCountdown(Math.max(0, Math.ceil((nextScanAtRef.current - Date.now()) / 1000)));
      } else {
        setCountdown(0);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleSelectTimeframe = useCallback((tf: Timeframe) => {
    setSettings((prev) => ({...prev, timeframe: tf}));
  }, []);

  const handleSaveSettings = useCallback(
    (next: BotSettings) => {
      setSettings(next);
      pushToast('success', 'Settings saved', `${MODE_RULES[next.botMode].label} · Auto trade ${next.autoTrade ? 'On' : 'Off'}`);
    },
    [pushToast],
  );

  const handleResetAccount = useCallback(
    (startBal: number) => {
      setConfirmState({
        title: 'Reset paper account?',
        message: `Your balance will reset to ${formatMoney(startBal)}, clearing all open positions, completed trade history, wins/losses, and equity curve data.`,
        confirmLabel: 'Reset account',
        tone: 'danger',
        onConfirm: () => {
          const now = Date.now();
          balanceRef.current = startBal;
          positionsRef.current = [];
          historyLenRef.current = 0;
          setBalance(startBal);
          setPositions([]);
          setHistory([]);
          setWins(0);
          setLosses(0);
          setLastPnl(0);
          setEquityCurve([
            {t: now, equity: startBal, balance: startBal, tradeIndex: 0, label: 'Reset'},
          ]);
          setSettings((prev) => ({...prev, startBalance: startBal}));
          pushToast('info', 'Paper account reset', `Balance restored to ${formatMoney(startBal)}`);
        },
      });
    },
    [pushToast],
  );

  const handleAddCoin = useCallback(
    (raw: string) => {
      const sym = raw.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '');
      if (sym.length < 1 || sym.length > 20) {
        pushToast('error', 'Invalid symbol', 'Enter a crypto pair (e.g. MKRUSDT), metal (XAUUSD), or stock ticker (INTC, TSM).');
        return;
      }
      if (settingsRef.current.coins.includes(sym)) {
        pushToast('warning', 'Already in watchlist', `${sym} is already being tracked.`);
        return;
      }
      const meta = getInstrumentMeta(sym);
      setSettings((prev) => ({...prev, coins: [...prev.coins, sym]}));
      pushToast(
        'success',
        `Added ${sym}`,
        `Tracked via ${meta.provider === 'binance' ? 'Binance Spot' : 'Yahoo Finance'}.`,
      );
    },
    [pushToast],
  );

  const handleRemoveCoin = useCallback(
    (sym: string) => {
      if (settingsRef.current.coins.length <= 1) {
        pushToast('warning', 'Watchlist minimum', 'Keep at least one market in the watchlist.');
        return;
      }
      if (positionsRef.current.some((p) => p.symbol === sym)) {
        pushToast('warning', 'Position open', `Close your open ${sym} position before removing it.`);
        return;
      }
      setSettings((prev) => {
        const nextCoins = prev.coins.filter((c) => c !== sym);
        if (selectedSymbol === sym && nextCoins.length > 0) {
          setSelectedSymbol(nextCoins[0]);
        }
        return {...prev, coins: nextCoins};
      });
      setScanResults((prev) => prev.filter((r) => r.symbol !== sym));
      pushToast('info', `Removed ${sym}`);
    },
    [pushToast, selectedSymbol],
  );

  const handleCheckConnection = useCallback(async () => {
    setConnectionState('connecting');
    try {
      await fetchHealth();
      const px = await fetchPrice(selectedSymbol);
      setPrices((prev) => ({...prev, [selectedSymbol]: px}));
      setConnectionState('live');
      setLastCheckedAt(Date.now());
      pushToast('success', 'Data feed healthy', `${selectedSymbol} live at ${formatPrice(px)}`);
    } catch (err) {
      setConnectionState('error');
      pushToast(
        'error',
        'Connection check failed',
        err instanceof Error ? err.message : 'Unable to reach Binance public proxy.',
      );
    }
  }, [pushToast, selectedSymbol]);

  const handleCheckBrokers = useCallback(async (notify = false) => {
    setBrokersLoading(true);
    try {
      const list = await fetchBrokersStatus();
      setBrokers(list);
      const binance = list.find((b) => b.id === 'binance_testnet');
      if (binance) {
        setTestnetStatus({
          configured: binance.configured,
          endpoint: binance.endpoint,
          connected: binance.connected,
          canTrade: binance.canTrade,
          balances: binance.balances,
          error: binance.error,
          checkedAt: binance.checkedAt,
        });
      }
      if (notify) {
        const connectedCount = list.filter((b) => b.configured && b.connected).length;
        pushToast(
          connectedCount > 0 ? 'success' : 'info',
          'Broker status refreshed',
          connectedCount > 0
            ? `${connectedCount} sandbox broker${connectedCount > 1 ? 's' : ''} connected.`
            : 'Add sandbox keys in AI Studio Secrets to enable broker study accounts.',
        );
      }
    } catch (err) {
      if (notify) {
        pushToast('error', 'Broker check failed', err instanceof Error ? err.message : 'Unable to reach server.');
      }
    } finally {
      setBrokersLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void handleCheckBrokers(false);
  }, [handleCheckBrokers]);

  const handleSendTestnetOrder = useCallback(
    (side: TradeSide) => {
      const livePx = pricesRef.current[selectedSymbol] || 1;
      const sizing = calcOrderSizing(balanceRef.current, livePx, settingsRef.current);
      const quoteQty = Math.max(5, Math.min(10000, Number(sizing.amount.toFixed(2))));
      setConfirmState({
        title: `Send Testnet ${side} order?`,
        message: `Submit a market ${side} study order for ${quoteQty} USDT of ${selectedSymbol} to Binance Spot Testnet (testnet.binance.vision). No real funds are used.`,
        confirmLabel: `Send Testnet ${side}`,
        tone: side === 'BUY' ? 'primary' : 'danger',
        onConfirm: () => {
          void (async () => {
            setTradeBusy(true);
            try {
              const order = await submitTestnetOrder(selectedSymbol, side, quoteQty);
              pushToast(
                'success',
                `Testnet ${order.side} #${order.orderId}`,
                `${order.symbol} · Qty ${order.executedQty} · ${order.status}`,
              );
              void handleCheckBrokers(false);
            } catch (err) {
              pushToast(
                'error',
                'Testnet order failed',
                err instanceof Error ? err.message : 'Order rejected by Binance Spot Testnet.',
              );
            } finally {
              setTradeBusy(false);
            }
          })();
        },
      });
    },
    [handleCheckBrokers, pushToast, selectedSymbol],
  );

  const handleDownloadCsv = useCallback(() => {
    if (history.length === 0) return;
    const csv = buildHistoryCsv(history);
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MRBOT_PRO_6_1_HISTORY_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    pushToast('success', 'CSV exported', `${history.length} trades saved.`);
  }, [history, pushToast]);

  const handleInspectSymbol = useCallback((sym: string) => {
    setSelectedSymbol(sym);
    setActiveTab('chart');
  }, []);

  const handleApplyPreset = useCallback(
    (preset: StrategyPreset, timeframe: Timeframe) => {
      setSettings((prev) => ({...prev, strategyPreset: preset, timeframe}));
      pushToast(
        'success',
        'Strategy applied',
        `${STRATEGY_PRESETS[preset].short} active on ${timeframe}.`,
      );
    },
    [pushToast],
  );

  // Build compact live terminal snapshot for Gemini AI Copilot
  const buildAiSnapshot = useCallback(() => {
    const cfg = settingsRef.current;
    const topScanner = [...scanResults]
      .filter((r) => r.analysis)
      .sort((a, b) => Math.max(b.analysis!.buy, b.analysis!.sell) - Math.max(a.analysis!.buy, a.analysis!.sell))
      .slice(0, 8)
      .map((r) => ({
        symbol: r.symbol,
        signal: r.analysis!.signal,
        buy: r.analysis!.buy,
        sell: r.analysis!.sell,
        regime: r.analysis!.quant.regime,
        flow: r.analysis!.quant.orderFlowDelta,
        smc:
          r.analysis!.quant.liquiditySweep !== 'NONE'
            ? r.analysis!.quant.liquiditySweep
            : r.analysis!.quant.fvgSignal,
      }));

    return {
      activeSymbol: selectedSymbol,
      livePrice: pricesRef.current[selectedSymbol] ?? activeAnalysis?.price ?? 0,
      account: {
        balance: Number(balanceRef.current.toFixed(2)),
        equity: Number(accountSummary.equity.toFixed(2)),
        floatingPnl: Number(accountSummary.floating.toFixed(2)),
        wins,
        losses,
      },
      settings: {
        botMode: cfg.botMode,
        strategyPreset: cfg.strategyPreset,
        timeframe: cfg.timeframe,
        sizingMode: cfg.sizingMode,
        slTpMode: cfg.slTpMode,
        tp: cfg.tp,
        sl: cfg.sl,
        atrTpMult: cfg.atrTpMult,
        atrSlMult: cfg.atrSlMult,
        risk: cfg.risk,
        maxOrder: cfg.maxOrder,
        maxPositions: cfg.maxPositions,
        breakEvenTrigger: cfg.breakEvenTrigger,
        trailingStop: cfg.trailingStop,
        mtfConfirm: cfg.mtfConfirm,
        dailyLossLimitPct: cfg.dailyLossLimitPct,
        maxLossStreak: cfg.maxLossStreak,
        autoTrade: cfg.autoTrade,
        aiCoTrade: cfg.aiCoTrade,
      },
      activeAnalysis: activeAnalysis
        ? {
            signal: activeAnalysis.signal,
            buy: activeAnalysis.buy,
            sell: activeAnalysis.sell,
            rsi: Number(activeAnalysis.r.toFixed(1)),
            adx: Number(activeAnalysis.adx.toFixed(1)),
            supertrend: activeAnalysis.supertrendDir,
            quant: activeAnalysis.quant,
            waitReason: activeAnalysis.waitReason,
          }
        : null,
      openPositions: positionsRef.current.map((p) => {
        const meta = getInstrumentMeta(p.symbol);
        const lotInfo = computeLotInfo(p.qty, meta.category, p.symbol, meta.unit);
        return {
          symbol: p.symbol,
          side: p.side,
          qty: Number(p.qty.toFixed(meta.category === 'stocks' ? 3 : 5)),
          unit: meta.unit,
          lotSize: lotInfo.shortLabel,
          lotDetail: lotInfo.detailLabel,
          margin: Number(p.amount.toFixed(2)),
          entry: p.entry,
          live: pricesRef.current[p.symbol] ?? p.entry,
          pnl: Number(calcPositionPnl(p, pricesRef.current[p.symbol]).toFixed(2)),
          pnlPct: Number(calcPositionMovePct(p, pricesRef.current[p.symbol]).toFixed(2)),
        };
      }),
      topScanner,
      candleForecast: buildCompactCandleContext(activeCandleForecast, aiMemoryRef.current.candleMemory),
      historyBreakdown: buildHistoryBreakdown(historyRef.current),
      learnedLessons: aiMemoryRef.current.lessons,
      recentWebResearch: aiMemoryRef.current.webResearch.slice(0, 3).map((w) => ({
        symbol: w.symbol,
        summary: w.summary,
        takeaways: w.takeaways,
      })),
    };
  }, [accountSummary.equity, accountSummary.floating, activeAnalysis, activeCandleForecast, losses, scanResults, selectedSymbol, wins]);

  const handleAiSendMessage = useCallback(
    async (text: string) => {
      const userMsg: AiChatMessage = {
        id: makeId(),
        role: 'user',
        text,
        createdAt: Date.now(),
      };
      setAiMessages((prev) => [...prev.slice(-38), userMsg]);
      setAiError(null);
      setAiChatBusy(true);
      try {
        const recentHistory = [...aiMessages.slice(-8), userMsg].map((m) => ({
          role: m.role,
          text: m.text,
        }));
        const result = await sendAiChat({
          message: text,
          history: recentHistory,
          snapshot: buildAiSnapshot(),
        });
        if (result.newLessons.length > 0 || result.memorySummary) {
          setAiMemory((prev) => {
            const merged = Array.from(new Set([...result.newLessons, ...prev.lessons])).slice(0, 16);
            return {
              ...prev,
              lessons: merged,
              summary: result.memorySummary || prev.summary,
              lastUpdatedAt: Date.now(),
            };
          });
        }
        const assistantMsg: AiChatMessage = {
          id: makeId(),
          role: 'assistant',
          text: result.reply,
          actions: result.actions,
          learnedLessons: result.newLessons,
          appliedActionKeys: [],
          createdAt: Date.now(),
        };
        setAiMessages((prev) => [...prev.slice(-38), assistantMsg]);
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Unable to reach Gemini AI Copilot.');
      } finally {
        setAiChatBusy(false);
      }
    },
    [aiMessages, buildAiSnapshot],
  );

  const handleAiLearnNow = useCallback(async () => {
    setAiError(null);
    setAiLearnBusy(true);
    try {
      const breakdown = buildHistoryBreakdown(historyRef.current);
      const res = await runAiLearnFromHistory({
        historyBreakdown: breakdown,
        currentSettings: {
          botMode: settingsRef.current.botMode,
          strategyPreset: settingsRef.current.strategyPreset,
          timeframe: settingsRef.current.timeframe,
          slTpMode: settingsRef.current.slTpMode,
          tp: settingsRef.current.tp,
          sl: settingsRef.current.sl,
          risk: settingsRef.current.risk,
          sizingMode: settingsRef.current.sizingMode,
          mtfConfirm: settingsRef.current.mtfConfirm,
          dailyLossLimitPct: settingsRef.current.dailyLossLimitPct,
          maxLossStreak: settingsRef.current.maxLossStreak,
        },
        existingLessons: aiMemoryRef.current.lessons,
        candleForecast: buildCompactCandleContext(activeCandleForecast, aiMemoryRef.current.candleMemory),
        learnedCandlePatterns: summarizeCandleMemory(aiMemoryRef.current.candleMemory)
          .slice(0, 10)
          .map((p) => ({
            name: p.name,
            dir: p.direction,
            n: p.eval10Count,
            hit5: p.hitRate5,
            hit10: p.hitRate10,
            avg10: p.avgRet10,
            reliability: p.reliability,
          })),
      });
      setAiMemory((prev) => ({
        ...prev,
        summary: res.summary,
        lessons: Array.from(new Set([...res.lessons, ...prev.lessons])).slice(0, 16),
        lastReviewedTradeCount: historyRef.current.length,
        lastUpdatedAt: Date.now(),
      }));
      const coachMsg: AiChatMessage = {
        id: makeId(),
        role: 'assistant',
        text: `History learning complete (${breakdown.totalTrades} closed trades reviewed):\n${res.summary}`,
        learnedLessons: res.lessons,
        actions: res.suggestedAction ? [res.suggestedAction] : [],
        appliedActionKeys: [],
        createdAt: Date.now(),
      };
      setAiMessages((prev) => [...prev.slice(-38), coachMsg]);
      pushToast('success', 'AI memory updated', `${res.lessons.length} rule(s) saved from your history.`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to review trade history.');
    } finally {
      setAiLearnBusy(false);
    }
  }, [pushToast]);

  const handleApplyAiAction = useCallback(
    async (messageId: string, actionIndex: number, action: AiProposedAction) => {
      let ok = false;
      if (action.type === 'SWITCH_SYMBOL') {
        if (!settingsRef.current.coins.includes(action.symbol)) {
          setSettings((prev) => ({...prev, coins: [...prev.coins, action.symbol]}));
        }
        setSelectedSymbol(action.symbol);
        setActiveTab('chart');
        ok = true;
      } else if (action.type === 'SET_SCANNER') {
        if (action.enabled) startScanner();
        else stopScanner();
        ok = true;
      } else if (action.type === 'UPDATE_SETTINGS') {
        setSettings((prev) => ({...prev, ...action.patch}));
        pushToast('success', 'AI settings applied', action.label);
        ok = true;
      } else if (action.type === 'CLOSE_POSITION') {
        const pos = positionsRef.current.find((p) => p.symbol === action.symbol);
        if (pos) {
          closePosition(pos.id, 'AI CLOSE');
          ok = true;
        } else {
          pushToast('warning', 'No open position', `No open ${action.symbol} trade to close.`);
        }
      } else if (action.type === 'OPEN_PAPER_TRADE') {
        try {
          const px = await fetchPrice(action.symbol);
          const hint = action.symbol === selectedSymbol ? activeAnalysis : null;
          ok = openPosition(action.symbol, action.side, px, 'AI', hint);
          if (!ok) {
            pushToast('warning', 'Paper order blocked', 'Check duplicate symbol, position cap, or free balance.');
          }
        } catch (err) {
          pushToast('error', 'Price fetch failed', err instanceof Error ? err.message : 'Try again.');
        }
      }

      if (ok) {
        setAiMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  appliedActionKeys: Array.from(new Set([...(m.appliedActionKeys ?? []), String(actionIndex)])),
                }
              : m,
          ),
        );
      }
    },
    [activeAnalysis, closePosition, openPosition, pushToast, selectedSymbol, startScanner, stopScanner],
  );

  const handleRemoveAiLesson = useCallback((idx: number) => {
    setAiMemory((prev) => ({
      ...prev,
      lessons: prev.lessons.filter((_, i) => i !== idx),
    }));
  }, []);

  const handleClearAiChat = useCallback(() => {
    setAiMessages([]);
    setAiError(null);
  }, []);

  const handleToggleCoTrade = useCallback(
    (enabled: boolean) => {
      setSettings((prev) => ({...prev, aiCoTrade: enabled}));
      pushToast(
        enabled ? 'success' : 'info',
        enabled ? 'AI Co-Trade enabled' : 'AI Co-Trade paused',
        enabled
          ? 'Scanner auto-entries will now be screened by Gemini against candle patterns & learned rules.'
          : 'Scanner auto-entries will run on quant rules alone.',
      );
    },
    [pushToast],
  );

  const handleAiResearchNow = useCallback(
    async (silent = false, mode: 'market' | 'strategy' = 'market') => {
      if (aiResearchBusy) return;
      setAiResearchBusy(true);
      if (!silent) setAiError(null);
      try {
        const res = await runAiWebResearch({
          symbol: selectedSymbol,
          timeframe: settingsRef.current.timeframe,
          activePattern: activeCandleForecast?.activePatterns[0]?.name,
          mode,
        });
        const note = {
          id: makeId(),
          symbol: res.symbol,
          topic: res.topic,
          summary: res.summary,
          takeaways: res.takeaways,
          sources: res.sources,
          createdAt: res.createdAt,
        };
        setAiMemory((prev) => ({
          ...prev,
          webResearch: [note, ...prev.webResearch].slice(0, 10),
          lastWebResearchAt: res.createdAt,
          lessons:
            res.takeaways.length > 0
              ? Array.from(new Set([...res.takeaways.slice(0, 1), ...prev.lessons])).slice(0, 16)
              : prev.lessons,
        }));
        if (!silent) {
          pushToast(
            'success',
            mode === 'strategy' ? 'Trader strategies studied' : 'Web research updated',
            `${res.sources.length} public source(s) cited.`,
          );
        }
      } catch (err) {
        if (!silent) {
          setAiError(err instanceof Error ? err.message : 'Unable to run web research.');
        }
      } finally {
        setAiResearchBusy(false);
      }
    },
    [activeCandleForecast, aiResearchBusy, pushToast, selectedSymbol],
  );

  const handleToggleAutoWebLearn = useCallback(
    (enabled: boolean) => {
      setSettings((prev) => ({...prev, autoWebLearn: enabled}));
      pushToast(
        enabled ? 'success' : 'info',
        enabled ? 'Auto web research ON' : 'Auto web research OFF',
        enabled
          ? 'Refreshes public Google & YouTube trading notes every 30 min while this app is open.'
          : 'Background web research paused.',
      );
    },
    [pushToast],
  );

  // Automatic background Google Search grounding refresh every 30 min (alternates market catalysts & trader strategies)
  useEffect(() => {
    if (!settings.autoWebLearn) return;
    const last = aiMemoryRef.current.lastWebResearchAt ?? 0;
    const THIRTY_MIN = 30 * 60 * 1000;
    let tick = 0;
    if (Date.now() - last > THIRTY_MIN) {
      void handleAiResearchNow(true, 'strategy');
    }
    const id = window.setInterval(() => {
      tick += 1;
      void handleAiResearchNow(true, tick % 2 === 0 ? 'strategy' : 'market');
    }, THIRTY_MIN);
    return () => window.clearInterval(id);
  }, [settings.autoWebLearn, handleAiResearchNow]);

  const handleResetCandleMemory = useCallback(() => {
    setAiMemory((prev) => ({
      ...prev,
      candleMemory: {...DEFAULT_CANDLE_MEMORY, patterns: {}, observedKeys: [], marketsLearned: []},
    }));
    pushToast('info', 'Candle memory cleared', 'Pattern statistics will re-learn from fresh closed bars.');
  }, [pushToast]);

  const handleToggleWatchlistSymbol = useCallback(
    (symbol: string) => {
      const upper = symbol.trim().toUpperCase();
      if (!upper) return;
      if (settingsRef.current.coins.includes(upper)) {
        if (positionsRef.current.some((p) => p.symbol === upper)) {
          pushToast('warning', 'Open position active', `Close ${upper} before removing it from watchlist.`);
          return;
        }
        setSettings((prev) => ({...prev, coins: prev.coins.filter((c) => c !== upper)}));
      } else {
        setSettings((prev) => ({...prev, coins: [...prev.coins, upper]}));
        pushToast('success', 'Added to watchlist', `${upper} added to scanner watchlist.`);
      }
    },
    [pushToast],
  );

  const connLabel =
    connectionState === 'live'
      ? 'Live Feeds'
      : connectionState === 'error'
        ? 'Feed Error'
        : 'Connecting…';

  const connDotColor =
    connectionState === 'live'
      ? 'bg-[#20c997]'
      : connectionState === 'error'
        ? 'bg-[#ff5968]'
        : 'bg-[#f5c451]';

  return (
    <div className="min-h-screen bg-[#07111e] text-[#edf4fc] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[232px] lg:fixed lg:inset-y-0 lg:left-0 bg-[#0d1928] border-r border-[#223449] z-30">
        <div className="h-14 flex items-center px-5 border-b border-[#223449]">
          <span className="font-display text-lg font-extrabold tracking-tight text-[#edf4fc] whitespace-nowrap">
            MR.BOT <span className="text-[#f5c451]">PRO 6.1</span>
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map(({id, label, icon: Icon}) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`w-full min-h-[42px] flex items-center justify-between px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1a2b3e] text-[#edf4fc]'
                    : 'text-[#8ea3b9] hover:text-[#edf4fc] hover:bg-[#132234]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#f5c451]' : 'text-[#8ea3b9]'}`} />
                  {label}
                </span>
                {id === 'trades' && positions.length > 0 && (
                  <span className="text-xs font-mono tabular-nums text-[#f5c451]">
                    {positions.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quiet Paper Equity Summary */}
        <div className="p-4 border-t border-[#223449] space-y-2.5 text-xs font-mono tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-[#8ea3b9] font-sans">Paper equity</span>
            <span className="font-semibold text-[#edf4fc]">{formatMoney(accountSummary.equity)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#8ea3b9] font-sans">Floating P/L</span>
            <span
              className={`font-semibold ${
                accountSummary.floating >= 0 ? 'text-[#20c997]' : 'text-[#ff5968]'
              }`}
            >
              {formatSignedMoney(accountSummary.floating)}
            </span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-[#223449]/70 text-[11px] text-[#8ea3b9]">
            <span className="flex items-center gap-1.5 font-sans">
              <span className={`h-1.5 w-1.5 rounded-full ${connDotColor}`} aria-hidden="true" />
              {connLabel}
            </span>
            <span>{clockText}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[232px]">
        {/* Top Bar (3-zone contract on desktop, ultra-compact on mobile) */}
        <header className="sticky top-0 z-20 h-12 lg:h-14 bg-[#0d1928]/95 backdrop-blur-md border-b border-[#223449] px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-base font-extrabold tracking-tight text-[#edf4fc] whitespace-nowrap shrink-0">
              MR.BOT <span className="text-[#f5c451]">6.1</span>
            </span>
            <h1 className="hidden lg:block font-display text-base font-bold text-[#edf4fc] whitespace-nowrap truncate">
              {VIEW_TITLES[activeTab]}
            </h1>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#8ea3b9] whitespace-nowrap shrink-0">
            <span>Paper Simulator</span>
            <span aria-hidden="true">·</span>
            <span>{MODE_RULES[settings.botMode].label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#edf4fc]">{formatMoney(accountSummary.equity)}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="lg:hidden inline-flex items-center gap-1.5 text-[11px] text-[#8ea3b9] whitespace-nowrap">
              <span className={`h-1.5 w-1.5 rounded-full ${connDotColor}`} aria-hidden="true" />
              {connLabel}
            </span>
            <button
              type="button"
              onClick={scannerOn ? stopScanner : startScanner}
              className={`min-h-[34px] px-3.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                scannerOn
                  ? 'bg-[#3c1e28] text-[#ff8a96] border border-[#ff5968]/35 hover:bg-[#4e2634]'
                  : 'bg-[#20c997] text-[#061b15] hover:bg-[#3ad7a8]'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              {scannerOn ? `Stop (${countdown}s)` : 'Start scanner'}
            </button>
          </div>
        </header>

        {/* Active Workspace View */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-4 lg:px-6 pt-4 pb-24 lg:pb-8">
          {activeTab === 'chart' && (
            <ChartView
              symbol={selectedSymbol}
              coins={settings.coins}
              catalogCount={catalog.length}
              settings={settings}
              candles={candles}
              livePrice={prices[selectedSymbol]}
              analysis={activeAnalysis}
              candleForecast={activeCandleForecast}
              loading={chartLoading}
              error={chartError}
              balance={balance}
              openPosition={activeOpenPosition}
              tradeBusy={tradeBusy}
              testnetStatus={testnetStatus}
              onSelectSymbol={setSelectedSymbol}
              onOpenMarketPicker={() => setMarketPickerOpen(true)}
              onSelectTimeframe={handleSelectTimeframe}
              onToggleIndicator={(key) =>
                setSettings((prev) => ({...prev, [key]: !prev[key]}))
              }
              onSetAllIndicators={(enabled) =>
                setSettings((prev) => ({
                  ...prev,
                  showEma: enabled,
                  showVwap: enabled,
                  showBollinger: enabled,
                  showSupertrend: enabled,
                  showVolume: enabled,
                  showRsi: enabled,
                  showMacd: enabled,
                  showPatterns: enabled,
                }))
              }
              onRefresh={() => void loadChartData(selectedSymbol, settings.timeframe, true)}
              onManualTrade={(side) => void handleManualTrade(side)}
              onSendTestnetOrder={handleSendTestnetOrder}
              onClosePosition={closePosition}
            />
          )}

          {activeTab === 'scanner' && (
            <ScannerView
              settings={settings}
              defaultSymbol={selectedSymbol}
              scannerOn={scannerOn}
              scanBusy={scanBusy}
              countdown={countdown}
              progress={scanProgress}
              results={scanResults}
              positions={positions}
              onStartScanner={startScanner}
              onStopScanner={stopScanner}
              onInspectSymbol={handleInspectSymbol}
              onGoSettings={() => setActiveTab('settings')}
              onApplyPreset={handleApplyPreset}
            />
          )}

          {activeTab === 'ai' && (
            <AiAssistantView
              settings={settings}
              memory={aiMemory}
              candleForecast={activeCandleForecast}
              messages={aiMessages}
              tradeCount={history.length}
              chatBusy={aiChatBusy}
              learnBusy={aiLearnBusy}
              researchBusy={aiResearchBusy}
              error={aiError}
              onSendMessage={(txt) => void handleAiSendMessage(txt)}
              onLearnNow={() => void handleAiLearnNow()}
              onResearchNow={(mode) => void handleAiResearchNow(false, mode ?? 'market')}
              onToggleCoTrade={handleToggleCoTrade}
              onToggleAutoWebLearn={handleToggleAutoWebLearn}
              onResetCandleMemory={handleResetCandleMemory}
              onApplyAction={(mid, idx, action) => void handleApplyAiAction(mid, idx, action)}
              onRemoveLesson={handleRemoveAiLesson}
              onClearChat={handleClearAiChat}
              onClearError={() => setAiError(null)}
            />
          )}

          {activeTab === 'trades' && (
            <TradesView
              balance={balance}
              positions={positions}
              prices={prices}
              settings={settings}
              wins={wins}
              losses={losses}
              lastPnl={lastPnl}
              scannerOn={scannerOn}
              bgStatus={bgStatus}
              onToggleBot={() => {
                if (scannerOn) stopScanner();
                else startScanner();
              }}
              onClosePosition={closePosition}
              onBulkClose={handleBulkClose}
              onInspectSymbol={handleInspectSymbol}
              onGoChart={() => setActiveTab('chart')}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              startingBalance={settings.startBalance}
              history={history}
              equityCurve={equityCurve}
              onDownloadCsv={handleDownloadCsv}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              selectedSymbol={selectedSymbol}
              selectedPrice={prices[selectedSymbol] ?? candles[candles.length - 1]?.c ?? 0}
              balance={balance}
              positions={positions}
              connectionState={connectionState}
              lastCheckedAt={lastCheckedAt}
              brokers={brokers}
              brokersLoading={brokersLoading}
              catalogCount={catalog.length}
              onSaveSettings={handleSaveSettings}
              onResetAccount={handleResetAccount}
              onAddCoin={handleAddCoin}
              onRemoveCoin={handleRemoveCoin}
              onOpenMarketPicker={() => setMarketPickerOpen(true)}
              onCheckConnection={() => void handleCheckConnection()}
              onCheckBrokers={() => void handleCheckBrokers(true)}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (6 clean items, >=44px touch targets) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[#0d1928]/95 backdrop-blur-md border-t border-[#223449] grid grid-cols-6 items-stretch"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map(({id, shortLabel, icon: Icon}) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active ? 'text-[#f5c451] bg-[#152538]/70' : 'text-[#8ea3b9]'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span>{shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-blocking Toasts, Market Browser & In-App Confirmation Modal */}
      <SymbolPickerModal
        open={marketPickerOpen}
        instruments={catalog}
        watchlist={settings.coins}
        selectedSymbol={selectedSymbol}
        catalogLoading={catalogLoading}
        onClose={() => setMarketPickerOpen(false)}
        onSelectSymbol={(sym) => {
          setSelectedSymbol(sym);
          setActiveTab('chart');
        }}
        onToggleWatchlist={handleToggleWatchlistSymbol}
      />
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <ConfirmModal state={confirmState} onCancel={() => setConfirmState(null)} />
    </div>
  );
}

import {Check, ChevronDown, Copy, ExternalLink, Plus, RefreshCw, RotateCcw, Search, X} from 'lucide-react';
import {useEffect, useMemo, useState} from 'react';
import {MODE_RULES, STRATEGY_PRESETS, calcOrderSizing} from '../../lib/algo';
import {formatLotSize, formatMoney, formatPrice} from '../../lib/format';
import {CATEGORY_LABELS, getInstrumentMeta} from '../../lib/instruments';
import type {
  AssetCategory,
  BotMode,
  BotSettings,
  BrokerAdapterId,
  BrokerAdapterStatus,
  ConnectionState,
  Position,
  SizingMode,
  SlTpMode,
  StrategyPreset,
} from '../../types';

const BROKER_GUIDES: Record<BrokerAdapterId, string[]> = {
  binance_testnet: [
    'Open testnet.binance.vision and sign in with GitHub.',
    'Tap Generate HMAC_SHA256 Key (do not use a live binance.com key).',
    'Add the two secret names below in AI Studio Secrets, then tap Verify.',
  ],
  alpaca_paper: [
    'Open your Alpaca Paper Dashboard and switch to the Paper account.',
    'Under API Keys, generate a new Paper Key ID and Secret Key.',
    'Save both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  oanda_practice: [
    'Create or open a free OANDA Demo/Practice account (Gold, Silver, Forex & Oil).',
    'Go to Manage API Access to generate a Personal Access Token and note your Account ID.',
    'Save both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  bybit_testnet: [
    'Open testnet.bybit.com and create a free testnet account.',
    'Go to API Management and create a testnet System-Generated API Key.',
    'Save both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  okx_demo: [
    'Open OKX Demo Trading and switch to Simulated Trading mode.',
    'Create a Demo API Key and remember the Passphrase you choose.',
    'Save all three secret names below in AI Studio Secrets, then tap Verify.',
  ],
  kraken_demo: [
    'Open demo-futures.kraken.com and sign in to the demo environment.',
    'Open Settings → API to create a demo API Key and Base64 Secret.',
    'Save both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  deribit_testnet: [
    'Open test.deribit.com and register a free testnet account.',
    'Open Account → API to create a Client ID and Client Secret.',
    'Save both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  twelvedata_api: [
    'Create a free account at twelvedata.com (supports Stocks, Forex, Gold & Silver).',
    'Copy your single API key from the Dashboard.',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
  finnhub_api: [
    'Create a free account at finnhub.io (supports Stocks, ETFs, Forex & Crypto).',
    'Copy your single API key from the Dashboard.',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
  polygon_api: [
    'Create a free account at polygon.io (supports US Stocks, Options & Forex).',
    'Copy your single API key from the Keys page.',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
  coinbase_sandbox: [
    'Open public.sandbox.exchange.coinbase.com and create a sandbox profile.',
    'Generate a sandbox API Key and Secret.',
    'Add both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  bitget_demo: [
    'Open Bitget and switch to Demo Trading mode.',
    'Create a Demo API Key, Secret, and Passphrase.',
    'Add all three secret names below in AI Studio Secrets, then tap Verify.',
  ],
  kucoin_sandbox: [
    'Open sandbox.kucoin.com and register a sandbox account.',
    'Create a Sandbox API Key, Secret, and Passphrase.',
    'Add all three secret names below in AI Studio Secrets, then tap Verify.',
  ],
  gateio_testnet: [
    'Open gate.io/testnet and sign in to Futures Testnet.',
    'Generate a Testnet API Key and Secret.',
    'Add both secret names below in AI Studio Secrets, then tap Verify.',
  ],
  tradier_sandbox: [
    'Create a free developer account at developer.tradier.com.',
    'Copy your Sandbox Access Token (1 key only).',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
  ig_demo: [
    'Open labs.ig.com and create a free Demo account.',
    'Generate a Demo API Key and note your Demo Username/Password.',
    'Add all three secret names below in AI Studio Secrets, then tap Verify.',
  ],
  capital_demo: [
    'Open capital.com and enable API access in Settings on your Demo account.',
    'Generate an API Key and note your Demo Email & API Password.',
    'Add all three secret names below in AI Studio Secrets, then tap Verify.',
  ],
  alphavantage_api: [
    'Claim a free API key at alphavantage.co (Stocks, Forex & Crypto).',
    'Copy your single API key.',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
  eodhd_api: [
    'Create a free account at eodhd.com (Global Stocks, ETFs & Forex).',
    'Copy your API Token from Settings.',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
  tiingo_api: [
    'Create a free account at tiingo.com (US Stocks, ETFs & Crypto).',
    'Copy your API Token from Account → API.',
    'Add the secret name below in AI Studio Secrets, then tap Verify.',
  ],
};

interface SettingsViewProps {
  settings: BotSettings;
  selectedSymbol: string;
  selectedPrice: number;
  balance: number;
  positions: Position[];
  connectionState: ConnectionState;
  lastCheckedAt: number | null;
  brokers: BrokerAdapterStatus[];
  brokersLoading: boolean;
  catalogCount: number;
  onSaveSettings: (next: BotSettings) => void;
  onResetAccount: (startBalance: number) => void;
  onAddCoin: (symbol: string) => void;
  onRemoveCoin: (symbol: string) => void;
  onOpenMarketPicker: () => void;
  onCheckConnection: () => void;
  onCheckBrokers: () => void;
}

const MODES: BotMode[] = ['SUPER', 'AGGRESSIVE', 'BALANCED', 'FOCUS'];
const PRESETS: StrategyPreset[] = ['QUANT_MTF', 'PRO_TREND', 'SCALP_MOMENTUM', 'SWING_REVERSION', 'CLASSIC'];
const SIZING_MODES: Array<{id: SizingMode; label: string; hint: string}> = [
  {id: 'risk', label: 'Risk %', hint: 'Auto-size from balance × risk ÷ SL'},
  {id: 'kelly', label: 'Half-Kelly', hint: 'Adapts risk % from trade history'},
  {id: 'lot', label: 'Lot size', hint: 'Fixed unit count (coins, oz, shares)'},
  {id: 'fixed', label: 'Fixed $', hint: 'Fixed USDT/USD order margin'},
];
const CATEGORIES: Array<'all' | AssetCategory> = ['all', 'crypto', 'stocks', 'forex', 'metals', 'indices'];

interface DraftFields {
  botMode: BotMode;
  strategyPreset: StrategyPreset;
  sizingMode: SizingMode;
  slTpMode: SlTpMode;
  lotSize: string;
  fixedMargin: string;
  startBalance: string;
  risk: string;
  maxOrder: string;
  maxPositions: string;
  tp: string;
  sl: string;
  atrTpMult: string;
  atrSlMult: string;
  breakEvenTrigger: string;
  trailingStop: string;
  entryCooldownSec: string;
  mtfConfirm: boolean;
  dailyLossLimitPct: string;
  maxLossStreak: string;
  interval: 10 | 15 | 30;
  autoTrade: boolean;
  aiCoTrade: boolean;
  keepRunningInBg: boolean;
  stopAfterLastTrade: boolean;
}

function toDraft(s: BotSettings): DraftFields {
  return {
    botMode: s.botMode,
    strategyPreset: s.strategyPreset,
    sizingMode: s.sizingMode,
    slTpMode: s.slTpMode,
    lotSize: String(s.lotSize),
    fixedMargin: String(s.fixedMargin),
    startBalance: String(s.startBalance),
    risk: String(s.risk),
    maxOrder: String(s.maxOrder),
    maxPositions: String(s.maxPositions),
    tp: String(s.tp),
    sl: String(s.sl),
    atrTpMult: String(s.atrTpMult),
    atrSlMult: String(s.atrSlMult),
    breakEvenTrigger: String(s.breakEvenTrigger),
    trailingStop: String(s.trailingStop),
    entryCooldownSec: String(s.entryCooldownSec),
    mtfConfirm: s.mtfConfirm,
    dailyLossLimitPct: String(s.dailyLossLimitPct),
    maxLossStreak: String(s.maxLossStreak),
    interval: s.interval,
    autoTrade: s.autoTrade,
    aiCoTrade: s.aiCoTrade,
    keepRunningInBg: s.keepRunningInBg,
    stopAfterLastTrade: s.stopAfterLastTrade,
  };
}

export function SettingsView({
  settings,
  selectedSymbol,
  selectedPrice,
  balance,
  positions,
  connectionState,
  lastCheckedAt,
  brokers,
  brokersLoading,
  catalogCount,
  onSaveSettings,
  onResetAccount,
  onAddCoin,
  onRemoveCoin,
  onOpenMarketPicker,
  onCheckConnection,
  onCheckBrokers,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<DraftFields>(() => toDraft(settings));
  const [newCoin, setNewCoin] = useState('');
  const [watchCat, setWatchCat] = useState<'all' | AssetCategory>('all');
  const [brokerFilter, setBrokerFilter] = useState<'all' | 'paper' | 'data'>('all');
  const [selectedBrokerId, setSelectedBrokerId] = useState<BrokerAdapterId>('binance_testnet');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setDraft(toDraft(settings));
  }, [settings]);

  const activeMeta = getInstrumentMeta(selectedSymbol);

  const parsedSizing = useMemo(() => {
    return calcOrderSizing(balance, selectedPrice || 1, {
      sizingMode: draft.sizingMode,
      lotSize: Number(draft.lotSize) || 0.01,
      fixedMargin: Number(draft.fixedMargin) || 50,
      risk: Number(draft.risk) || 0.5,
      sl: Number(draft.sl) || 1,
      maxOrder: Number(draft.maxOrder) || 100,
    });
  }, [balance, draft.fixedMargin, draft.lotSize, draft.maxOrder, draft.risk, draft.sizingMode, draft.sl, selectedPrice]);

  const isDirty = useMemo(() => {
    return JSON.stringify(draft) !== JSON.stringify(toDraft(settings));
  }, [draft, settings]);

  const visibleCoins = useMemo(() => {
    if (watchCat === 'all') return settings.coins;
    return settings.coins.filter((c) => getInstrumentMeta(c).category === watchCat);
  }, [settings.coins, watchCat]);

  const filteredBrokers = useMemo(() => {
    if (brokerFilter === 'all') return brokers;
    return brokers.filter((b) => b.kind === brokerFilter);
  }, [brokerFilter, brokers]);

  const selectedBroker = useMemo(() => {
    return brokers.find((b) => b.id === selectedBrokerId) ?? brokers[0] ?? null;
  }, [brokers, selectedBrokerId]);

  const paperCount = brokers.filter((b) => b.kind === 'paper').length;
  const dataCount = brokers.filter((b) => b.kind === 'data').length;
  const connectedCount = brokers.filter((b) => b.configured && b.connected).length;

  const handleCopyText = async (text: string, token: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(token);
      window.setTimeout(() => setCopiedKey((curr) => (curr === token ? null : curr)), 1600);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clamped: BotSettings = {
      ...settings,
      botMode: draft.botMode,
      strategyPreset: draft.strategyPreset,
      sizingMode: draft.sizingMode,
      slTpMode: draft.slTpMode,
      lotSize: Math.max(0.000001, Math.min(100_000, Number(draft.lotSize) || 0.01)),
      fixedMargin: Math.max(5, Number(draft.fixedMargin) || 50),
      startBalance: Math.max(10, Number(draft.startBalance) || 1000),
      risk: Math.max(0.1, Math.min(2, Number(draft.risk) || 0.5)),
      maxOrder: Math.max(5, Number(draft.maxOrder) || 100),
      maxPositions: Math.max(1, Math.min(18, Math.round(Number(draft.maxPositions) || 6))),
      tp: Math.max(0.1, Number(draft.tp) || 1.5),
      sl: Math.max(0.1, Number(draft.sl) || 1.0),
      atrTpMult: Math.max(0.5, Math.min(10, Number(draft.atrTpMult) || 2.5)),
      atrSlMult: Math.max(0.5, Math.min(6, Number(draft.atrSlMult) || 1.5)),
      breakEvenTrigger: Math.max(0, Math.min(50, Number(draft.breakEvenTrigger) || 0)),
      trailingStop: Math.max(0, Math.min(50, Number(draft.trailingStop) || 0)),
      entryCooldownSec: Math.max(0, Math.min(3600, Math.round(Number(draft.entryCooldownSec) || 0))),
      mtfConfirm: draft.mtfConfirm,
      dailyLossLimitPct: Math.max(0, Math.min(50, Number(draft.dailyLossLimitPct) || 0)),
      maxLossStreak: Math.max(0, Math.min(20, Math.round(Number(draft.maxLossStreak) || 0))),
      interval: draft.interval,
      autoTrade: draft.autoTrade,
      aiCoTrade: draft.aiCoTrade,
      keepRunningInBg: draft.keepRunningInBg,
      stopAfterLastTrade: draft.stopAfterLastTrade,
    };
    onSaveSettings(clamped);
  };

  const handleAddCoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCoin.trim()) return;
    onAddCoin(newCoin);
    setNewCoin('');
  };

  const connLabel =
    connectionState === 'live'
      ? 'Multi-asset live'
      : connectionState === 'error'
        ? 'Unavailable'
        : 'Checking…';

  const connColor =
    connectionState === 'live'
      ? 'text-[#20c997]'
      : connectionState === 'error'
        ? 'text-[#ff5968]'
        : 'text-[#f5c451]';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-4 items-start">
      {/* Algo, Lot Size & Risk Settings Form */}
      <form
        onSubmit={handleSave}
        className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 sm:p-5 space-y-5"
      >
        <div>
          <h2 className="text-base font-bold text-[#edf4fc]">Algo, Lot Size & Risk Settings</h2>
          <p className="text-xs text-[#8ea3b9] mt-0.5">
            Configure strategy strictness, order sizing (Risk %, Lot Size, or Fixed Margin), and automated stop protections.
          </p>
        </div>

        {/* Auto-Bot Indicator Strategy Preset */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-[#8ea3b9]">Auto-bot indicator suite</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PRESETS.map((preset) => {
              const info = STRATEGY_PRESETS[preset];
              const active = draft.strategyPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDraft((prev) => ({...prev, strategyPreset: preset}))}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    active
                      ? 'bg-[#1a2e44] border-[#20c997]'
                      : 'bg-[#0d1928] border-[#223449] hover:border-[#2e455f]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#edf4fc]">{info.short}</span>
                    {active && <Check className="h-3.5 w-3.5 text-[#20c997] shrink-0" />}
                  </div>
                  <p className="mt-1 text-[10.5px] leading-snug text-[#8ea3b9]">{info.indicators}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bot Mode Selector */}
        <div className="space-y-2 pt-3 border-t border-[#223449]">
          <label className="block text-xs font-medium text-[#8ea3b9]">Bot mode</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {MODES.map((mode) => {
              const rule = MODE_RULES[mode];
              const active = draft.botMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDraft((prev) => ({...prev, botMode: mode}))}
                  className={`text-left rounded-lg border p-3 transition-colors ${
                    active
                      ? 'bg-[#1a2e44] border-[#f5c451]'
                      : 'bg-[#0d1928] border-[#223449] hover:border-[#2e455f]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#edf4fc]">{rule.label}</span>
                    {active && <Check className="h-3.5 w-3.5 text-[#f5c451] shrink-0" />}
                  </div>
                  <p className="mt-1 text-[11px] font-mono tabular-nums text-[#8ea3b9]">
                    Score ≥ {rule.threshold} · ADX ≥ {rule.minAdx}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Order Sizing & Lot Size */}
        <div className="space-y-3 pt-3 border-t border-[#223449]">
          <label className="block text-xs font-medium text-[#8ea3b9]">Order sizing mode</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SIZING_MODES.map((sm) => {
              const active = draft.sizingMode === sm.id;
              return (
                <button
                  key={sm.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({...prev, sizingMode: sm.id}))}
                  className={`min-h-[42px] rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#1a2e44] border-[#f5c451] text-[#edf4fc]'
                      : 'bg-[#0d1928] border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc]'
                  }`}
                >
                  {sm.label}
                </button>
              );
            })}
          </div>

          {draft.sizingMode === 'lot' && (
            <div className="space-y-2">
              <label className="block space-y-1.5">
                <span className="text-xs text-[#8ea3b9]">Lot size (units per trade — e.g. 0.01 oz/BTC, 1 share)</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={draft.lotSize}
                  onChange={(e) =>
                    setDraft((prev) => ({...prev, lotSize: e.target.value.replace(/[^0-9.]/g, '')}))
                  }
                  className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {['0.001', '0.01', '0.05', '0.1', '0.5', '1', '5'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDraft((prev) => ({...prev, lotSize: preset}))}
                    className="min-h-[30px] px-2.5 rounded-md bg-[#0d1928] border border-[#223449] text-[11px] font-mono text-[#8ea3b9] hover:text-[#edf4fc] hover:border-[#2e455f] transition-colors"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          )}

          {draft.sizingMode === 'fixed' && (
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8ea3b9]">Fixed order margin (USDT/USD)</span>
              <input
                type="text"
                inputMode="decimal"
                value={draft.fixedMargin}
                onChange={(e) =>
                  setDraft((prev) => ({...prev, fixedMargin: e.target.value.replace(/[^0-9.]/g, '')}))
                }
                className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
              />
            </label>
          )}
        </div>

        {/* Numeric Risk & Execution Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-[#223449]">
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Starting paper balance (USDT)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.startBalance}
              onChange={(e) =>
                setDraft((prev) => ({...prev, startBalance: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Risk per trade (0.1–2%)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.risk}
              onChange={(e) =>
                setDraft((prev) => ({...prev, risk: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Maximum order cap (USDT)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.maxOrder}
              onChange={(e) =>
                setDraft((prev) => ({...prev, maxOrder: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Maximum open positions (1–18)</span>
            <input
              type="text"
              inputMode="numeric"
              value={draft.maxPositions}
              onChange={(e) =>
                setDraft((prev) => ({...prev, maxPositions: e.target.value.replace(/[^0-9]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Take profit (%)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.tp}
              onChange={(e) =>
                setDraft((prev) => ({...prev, tp: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Stop loss (%)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.sl}
              onChange={(e) =>
                setDraft((prev) => ({...prev, sl: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Break-even trigger (%, 0 = off)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.breakEvenTrigger}
              onChange={(e) =>
                setDraft((prev) => ({...prev, breakEvenTrigger: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Trailing stop gap (%, 0 = off)</span>
            <input
              type="text"
              inputMode="decimal"
              value={draft.trailingStop}
              onChange={(e) =>
                setDraft((prev) => ({...prev, trailingStop: e.target.value.replace(/[^0-9.]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Auto-entry cooldown (seconds)</span>
            <input
              type="text"
              inputMode="numeric"
              value={draft.entryCooldownSec}
              onChange={(e) =>
                setDraft((prev) => ({...prev, entryCooldownSec: e.target.value.replace(/[^0-9]/g, '')}))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-[#8ea3b9]">Scanner interval</span>
            <select
              value={draft.interval}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  interval: Number(e.target.value) as BotSettings['interval'],
                }))
              }
              className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
            >
              <option value={10}>10 seconds</option>
              <option value={15}>15 seconds</option>
              <option value={30}>30 seconds</option>
            </select>
          </label>
        </div>

        {/* Live Order Sizing Preview */}
        <div className="rounded-lg bg-[#0a1524] px-3.5 py-2.5 text-xs font-mono tabular-nums space-y-1">
          <div className="flex items-center justify-between gap-2 text-[#8ea3b9]">
            <span>Preview on {selectedSymbol} ({selectedPrice > 0 ? formatPrice(selectedPrice) : 'live'})</span>
            <strong className="text-[#edf4fc] font-semibold">
              {parsedSizing.amount >= 5 ? formatMoney(parsedSizing.amount) : 'Below $5 min'}
            </strong>
          </div>
          {selectedPrice > 0 && (
            <p className="text-[11px] text-[#8ea3b9]">
              Est. {formatLotSize(parsedSizing.qty, activeMeta.category, activeMeta.symbol, activeMeta.unit)} ({parsedSizing.qty.toFixed(activeMeta.category === 'stocks' ? 3 : 5)} {activeMeta.unit})
              {parsedSizing.cappedByMax ? ' · Capped by max order' : ''}
              {parsedSizing.cappedByBalance ? ' · Capped by free balance' : ''}
            </p>
          )}
        </div>

        {/* Quant Risk Controls: Dynamic ATR SL/TP & Circuit Breakers */}
        <div className="space-y-3 pt-3 border-t border-[#223449]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#8ea3b9]">Stop-loss & Take-profit mode</span>
            <div className="inline-flex rounded-lg bg-[#0d1928] border border-[#223449] p-0.5">
              {(['atr', 'pct'] as SlTpMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDraft((prev) => ({...prev, slTpMode: m}))}
                  className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    draft.slTpMode === m ? 'bg-[#1a2e44] text-[#20c997]' : 'text-[#8ea3b9] hover:text-[#edf4fc]'
                  }`}
                >
                  {m === 'atr' ? 'Dynamic ATR' : 'Fixed %'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {draft.slTpMode === 'atr' && (
              <>
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#8ea3b9]">ATR Take-Profit multiplier (× ATR)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.atrTpMult}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, atrTpMult: e.target.value.replace(/[^0-9.]/g, '')}))
                    }
                    className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-[#8ea3b9]">ATR Stop-Loss multiplier (× ATR)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.atrSlMult}
                    onChange={(e) =>
                      setDraft((prev) => ({...prev, atrSlMult: e.target.value.replace(/[^0-9.]/g, '')}))
                    }
                    className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
                  />
                </label>
              </>
            )}
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8ea3b9]">Daily loss circuit breaker (%, 0 = off)</span>
              <input
                type="text"
                inputMode="decimal"
                value={draft.dailyLossLimitPct}
                onChange={(e) =>
                  setDraft((prev) => ({...prev, dailyLossLimitPct: e.target.value.replace(/[^0-9.]/g, '')}))
                }
                className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-[#8ea3b9]">Max consecutive losses (0 = off)</span>
              <input
                type="text"
                inputMode="numeric"
                value={draft.maxLossStreak}
                onChange={(e) =>
                  setDraft((prev) => ({...prev, maxLossStreak: e.target.value.replace(/[^0-9]/g, '')}))
                }
                className="min-h-[40px] w-full rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-sm font-mono tabular-nums text-[#edf4fc] focus:outline-none focus:border-[#f5c451]"
              />
            </label>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-[#223449]">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#edf4fc]">Multi-timeframe (MTF) confirmation</p>
              <p className="text-xs text-[#8ea3b9]">
                Checks the higher timeframe trend before auto-trading so entries align with larger flow.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.mtfConfirm}
              onChange={(e) => setDraft((prev) => ({...prev, mtfConfirm: e.target.checked}))}
              className="h-5 w-5 rounded accent-[#20c997] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#edf4fc]">Auto paper trading</p>
              <p className="text-xs text-[#8ea3b9]">
                Opens simulated positions when scanner confirms eligible setups (respecting cooldown & circuit breakers).
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.autoTrade}
              onChange={(e) => setDraft((prev) => ({...prev, autoTrade: e.target.checked}))}
              className="h-5 w-5 rounded accent-[#20c997] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#edf4fc]">AI Co-Trade Gatekeeper</p>
              <p className="text-xs text-[#8ea3b9]">
                Routes scanner auto-entries through Gemini AI using your learned history lessons before entering.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.aiCoTrade}
              onChange={(e) => setDraft((prev) => ({...prev, aiCoTrade: e.target.checked}))}
              className="h-5 w-5 rounded accent-[#f5c451] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#edf4fc]">Keep running in background</p>
              <p className="text-xs text-[#8ea3b9]">
                Server monitors open positions (TP/SL/trailing stop) and runs auto-trading even when you close the app/tab.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.keepRunningInBg}
              onChange={(e) => setDraft((prev) => ({...prev, keepRunningInBg: e.target.checked}))}
              className="h-5 w-5 rounded accent-[#20c997] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-semibold text-[#edf4fc]">Auto-stop after last trade closes</p>
              <p className="text-xs text-[#8ea3b9]">
                Leave OFF so the bot stays active in the background after your last trade closes.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.stopAfterLastTrade}
              onChange={(e) => setDraft((prev) => ({...prev, stopAfterLastTrade: e.target.checked}))}
              className="h-5 w-5 rounded accent-[#f5c451] shrink-0"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="submit"
            className="min-h-[44px] flex-1 sm:flex-none px-6 rounded-lg bg-[#20c997] text-[#061b15] text-xs font-bold hover:bg-[#3ad7a8] transition-colors whitespace-nowrap"
          >
            {isDirty ? 'Save changes' : 'Save settings'}
          </button>
          <button
            type="button"
            onClick={() => onResetAccount(Math.max(10, Number(draft.startBalance) || 1000))}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-lg bg-[#152538] border border-[#2e455f] text-xs font-semibold text-[#edf4fc] hover:bg-[#1c3048] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset paper account
          </button>
        </div>
        {isDirty && (
          <p className="text-[11px] text-[#f5c451]">
            You have unsaved changes. Tap Save changes to apply them immediately.
          </p>
        )}
      </form>

      {/* Right Column: Multi-Asset Watchlist + Data Feeds + Multi-Broker Study Hub */}
      <div className="space-y-4">
        <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#edf4fc]">Multi-Asset Watchlist</h3>
              <span className="text-[11px] font-mono tabular-nums text-[#8ea3b9]">
                {settings.coins.length} watched · {catalogCount.toLocaleString()} available
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenMarketPicker}
              className="min-h-[34px] px-3 rounded-lg bg-[#1a2e44] border border-[#345070] text-[11px] font-semibold text-[#f5c451] hover:bg-[#233d59] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Search className="h-3.5 w-3.5" />
              Browse {catalogCount >= 1000 ? `${Math.floor(catalogCount / 100) * 100}+` : catalogCount}
            </button>
          </div>

          <form onSubmit={handleAddCoinSubmit} className="flex gap-2">
            <input
              type="text"
              value={newCoin}
              onChange={(e) => setNewCoin(e.target.value)}
              placeholder="Crypto (MKRUSDT) or Stock (INTC, TSM)"
              className="min-h-[40px] flex-1 rounded-lg bg-[#0d1928] border border-[#223449] px-3 text-xs font-mono uppercase text-[#edf4fc] placeholder:normal-case placeholder:text-[#6f859c] focus:outline-none focus:border-[#f5c451]"
            />
            <button
              type="submit"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#152538] border border-[#2e455f] text-xs font-semibold text-[#edf4fc] hover:bg-[#1c3048] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </form>

          <div className="flex items-center gap-1 overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setWatchCat(cat)}
                className={`min-h-[28px] px-2.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  watchCat === cat
                    ? 'bg-[#1a2e44] text-[#f5c451]'
                    : 'text-[#8ea3b9] hover:text-[#edf4fc]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-[220px] overflow-y-auto pr-1">
            {visibleCoins.map((coin) => {
              const locked = positions.some((p) => p.symbol === coin);
              const m = getInstrumentMeta(coin);
              return (
                <span
                  key={coin}
                  title={m.name}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d1928] border border-[#223449] px-2.5 py-1.5 text-[11px] font-mono text-[#edf4fc]"
                >
                  {coin}
                  <button
                    type="button"
                    onClick={() => onRemoveCoin(coin)}
                    aria-label={`Remove ${coin}`}
                    className={`transition-colors ${
                      locked
                        ? 'text-[#6f859c] cursor-not-allowed'
                        : 'text-[#8ea3b9] hover:text-[#ff5968]'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
          <p className="text-[11px] leading-relaxed text-[#8ea3b9]">
            Add any Binance USDT coin (e.g. <span className="font-mono text-[#edf4fc]">MKRUSDT</span>), metal alias (<span className="font-mono text-[#edf4fc]">XAUUSD</span>, <span className="font-mono text-[#edf4fc]">XAGUSD</span>), or global company ticker (e.g. <span className="font-mono text-[#edf4fc]">UBER</span>, <span className="font-mono text-[#edf4fc]">DIS</span>, <span className="font-mono text-[#edf4fc]">RELIANCE.NS</span>).
          </p>
        </div>

        {/* Public Data Feed */}
        <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#edf4fc]">Live Public Data Feeds</h3>
          <dl className="divide-y divide-[#223449]/75 text-xs">
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#8ea3b9]">Crypto feed</dt>
              <dd className="font-mono text-[#edf4fc]">Binance Public Spot</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#8ea3b9]">Metals / Stocks feed</dt>
              <dd className="font-mono text-[#edf4fc]">Yahoo Finance Live</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#8ea3b9]">Status</dt>
              <dd className={`font-mono font-semibold ${connColor}`}>{connLabel}</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#8ea3b9]">Last verified</dt>
              <dd className="font-mono tabular-nums text-[#edf4fc]">
                {lastCheckedAt ? new Date(lastCheckedAt).toLocaleTimeString('en-US', {hour12: false}) : '--'}
              </dd>
            </div>
          </dl>
          <button
            type="button"
            onClick={onCheckConnection}
            className="min-h-[40px] w-full rounded-lg bg-[#152538] border border-[#2e455f] text-xs font-semibold text-[#edf4fc] hover:bg-[#1c3048] transition-colors"
          >
            Test live feeds
          </button>
        </div>

        {/* Multi-Broker Selector & Setup Hub */}
        <div className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#edf4fc]">Connect Broker or Market API</h3>
              <p className="text-[11px] text-[#8ea3b9]">
                {connectedCount > 0
                  ? `${connectedCount} connected · ${brokers.length} available`
                  : `Choose from ${brokers.length} sandbox brokers & 1-key data feeds`}
              </p>
            </div>
            <button
              type="button"
              onClick={onCheckBrokers}
              disabled={brokersLoading}
              aria-label="Verify broker API connections"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#0d1928] border border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc] transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${brokersLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Interactive Broker Selector Dropdown */}
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-[#8ea3b9]">
              1. Tap to choose a broker
            </label>
            <button
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              aria-expanded={pickerOpen}
              className="w-full flex items-center justify-between gap-3 rounded-lg bg-[#0d1928] border border-[#2e455f] hover:border-[#f5c451] px-3.5 py-2.5 text-left transition-colors"
            >
              {selectedBroker ? (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        !selectedBroker.configured
                          ? 'bg-[#f5c451]'
                          : selectedBroker.connected
                            ? 'bg-[#20c997]'
                            : 'bg-[#ff5968]'
                      }`}
                    />
                    <span className="text-xs font-bold text-[#edf4fc] truncate">
                      {selectedBroker.name}
                    </span>
                    <span className="text-[10px] font-mono text-[#6f859c] shrink-0">
                      {selectedBroker.envKeys.length} {selectedBroker.envKeys.length === 1 ? 'key' : 'keys'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#8ea3b9] truncate pl-4">
                    {selectedBroker.assets}
                  </p>
                </div>
              ) : (
                <span className="text-xs text-[#8ea3b9]">Loading broker list…</span>
              )}
              <ChevronDown
                className={`h-4 w-4 text-[#8ea3b9] shrink-0 transition-transform ${
                  pickerOpen ? 'rotate-180 text-[#f5c451]' : ''
                }`}
              />
            </button>

            {/* Expandable Full Broker Picker List */}
            {pickerOpen && (
              <div className="rounded-lg bg-[#081321] border border-[#223449] overflow-hidden">
                <div className="flex items-center gap-1 p-1.5 border-b border-[#223449] overflow-x-auto">
                  {(
                    [
                      {id: 'all', label: `All (${brokers.length})`},
                      {id: 'paper', label: `Paper (${paperCount})`},
                      {id: 'data', label: `1-Key Data (${dataCount})`},
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setBrokerFilter(tab.id)}
                      className={`min-h-[30px] px-2.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        brokerFilter === tab.id
                          ? 'bg-[#1a2e44] text-[#f5c451]'
                          : 'text-[#8ea3b9] hover:text-[#edf4fc]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="max-h-[260px] overflow-y-auto divide-y divide-[#223449]/60">
                  {filteredBrokers.map((broker) => {
                    const isActive = broker.id === selectedBroker?.id;
                    const statusLabel = !broker.configured
                      ? 'Setup'
                      : broker.connected
                        ? 'Live'
                        : 'Error';
                    const statusCls = !broker.configured
                      ? 'text-[#f5c451]'
                      : broker.connected
                        ? 'text-[#20c997]'
                        : 'text-[#ff5968]';
                    return (
                      <button
                        key={broker.id}
                        type="button"
                        onClick={() => {
                          setSelectedBrokerId(broker.id);
                          setPickerOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                          isActive ? 'bg-[#15283d]' : 'hover:bg-[#0f1d2e]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#edf4fc] truncate">
                              {broker.name}
                            </span>
                            {isActive && <Check className="h-3 w-3 text-[#f5c451] shrink-0" />}
                          </div>
                          <p className="text-[10.5px] text-[#8ea3b9] truncate">
                            {broker.assets} · {broker.envKeys.length}{' '}
                            {broker.envKeys.length === 1 ? 'key' : 'keys'}
                          </p>
                        </div>
                        <span className={`text-[10.5px] font-mono font-semibold shrink-0 ${statusCls}`}>
                          {statusLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Focused Selected Broker Details & Connection Steps */}
          {selectedBroker && (() => {
            const statusText = !selectedBroker.configured
              ? 'Not configured'
              : selectedBroker.connected
                ? 'Connected'
                : 'Auth error';
            const statusCls = !selectedBroker.configured
              ? 'text-[#f5c451]'
              : selectedBroker.connected
                ? 'text-[#20c997]'
                : 'text-[#ff5968]';
            const steps = BROKER_GUIDES[selectedBroker.id] ?? [];
            const envTemplate = selectedBroker.envKeys.map((k) => `${k}=`).join('\n');

            return (
              <div className="rounded-lg bg-[#0a1524] border border-[#223449] p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#edf4fc]">
                      2. {selectedBroker.name} Setup Details
                    </p>
                    <p className="text-[11px] font-mono text-[#8ea3b9] truncate">
                      {selectedBroker.endpoint}
                    </p>
                  </div>
                  <span className={`text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 ${statusCls}`}>
                    {statusText}
                  </span>
                </div>

                {/* Live balances or verified note */}
                {selectedBroker.configured &&
                  selectedBroker.connected &&
                  selectedBroker.balances &&
                  selectedBroker.balances.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 rounded bg-[#0d1928] px-2.5 py-2 text-[11px] font-mono tabular-nums text-[#8ea3b9]">
                      {selectedBroker.balances.slice(0, 6).map((b) => (
                        <span key={b.asset}>
                          {b.asset}{' '}
                          <strong className="text-[#edf4fc] font-medium">
                            {b.free >= 100 ? b.free.toFixed(2) : b.free.toFixed(4)}
                          </strong>
                        </span>
                      ))}
                    </div>
                  )}

                {selectedBroker.configured && selectedBroker.connected && selectedBroker.hint && (
                  <p className="text-[11px] text-[#20c997]">{selectedBroker.hint}</p>
                )}

                {selectedBroker.configured && !selectedBroker.connected && selectedBroker.error && (
                  <div className="rounded bg-[#2b141c] border border-[#5d2c3c] px-2.5 py-2 space-y-1">
                    <p className="text-[11px] font-medium text-[#ff8a96]">{selectedBroker.error}</p>
                    {selectedBroker.hint && (
                      <p className="text-[11px] text-[#edf4fc]/80 leading-snug">{selectedBroker.hint}</p>
                    )}
                  </div>
                )}

                {/* Broker-specific 3-step instructions */}
                <ol className="space-y-1 text-[11px] text-[#8ea3b9] list-decimal list-inside leading-relaxed">
                  {steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>

                {/* Required Secret variable names (copyable) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-medium text-[#8ea3b9]">
                      Required Secret names (add in AI Studio Secrets)
                    </span>
                    {selectedBroker.envKeys.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(envTemplate, `ALL:${selectedBroker.id}`)}
                        className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#f5c451] hover:underline"
                      >
                        {copiedKey === `ALL:${selectedBroker.id}` ? (
                          <>
                            <Check className="h-3 w-3" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy all
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {selectedBroker.envKeys.map((keyName) => {
                      const isCopied = copiedKey === keyName;
                      return (
                        <button
                          key={keyName}
                          type="button"
                          onClick={() => handleCopyText(keyName, keyName)}
                          className="w-full flex items-center justify-between gap-2 rounded bg-[#0d1928] border border-[#223449] px-2.5 py-2 text-[10.5px] font-mono text-[#edf4fc] hover:border-[#345070] transition-colors"
                        >
                          <span className="break-all text-left">{keyName}</span>
                          {isCopied ? (
                            <Check className="h-3 w-3 text-[#20c997] shrink-0" />
                          ) : (
                            <Copy className="h-3 w-3 text-[#8ea3b9] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Action row */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <a
                    href={selectedBroker.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#142a42] border border-[#2d4e73] px-2 text-xs font-semibold text-[#7cb8ff] hover:bg-[#1a3552] transition-colors whitespace-nowrap"
                  >
                    Get API key <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                  <button
                    type="button"
                    onClick={onCheckBrokers}
                    disabled={brokersLoading}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#20c997] px-2 text-xs font-bold text-[#061b15] hover:bg-[#3ad7a8] transition-colors disabled:opacity-55 whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3 w-3 shrink-0 ${brokersLoading ? 'animate-spin' : ''}`} />
                    Verify now
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Compact All-Brokers Status Strip */}
          {brokers.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10.5px] font-medium text-[#6f859c]">Quick switch all brokers</p>
              <div className="flex flex-wrap gap-1.5">
                {brokers.map((broker) => {
                  const active = broker.id === selectedBroker?.id;
                  const dot = !broker.configured
                    ? 'bg-[#6f859c]'
                    : broker.connected
                      ? 'bg-[#20c997]'
                      : 'bg-[#ff5968]';
                  return (
                    <button
                      key={broker.id}
                      type="button"
                      onClick={() => {
                        setSelectedBrokerId(broker.id);
                        setPickerOpen(false);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors ${
                        active
                          ? 'bg-[#1a2e44] border-[#f5c451]/70 text-[#edf4fc]'
                          : 'bg-[#0d1928] border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc]'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                      {broker.name.replace(' Trading', '').replace(' API', '')}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-[#8ea3b9] pt-2 border-t border-[#223449]/75">
            For your protection, private API keys are entered only in AI Studio&apos;s server-side Secrets panel—never inside browser forms or local storage. All adapters lock strictly to sandbox, paper, or read-only endpoints.
          </p>
        </div>
      </div>
    </div>
  );
}

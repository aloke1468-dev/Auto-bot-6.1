import {
  ArrowRight,
  Brain,
  CandlestickChart,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {summarizeCandleMemory} from '../../lib/candlePatterns';
import type {
  AiChatMessage,
  AiMemory,
  AiProposedAction,
  BotSettings,
  CandleSwingForecast,
} from '../../types';

interface AiAssistantViewProps {
  settings: BotSettings;
  memory: AiMemory;
  candleForecast: CandleSwingForecast | null;
  messages: AiChatMessage[];
  tradeCount: number;
  chatBusy: boolean;
  learnBusy: boolean;
  researchBusy: boolean;
  error: string | null;
  onSendMessage: (text: string) => void;
  onLearnNow: () => void;
  onResearchNow: (mode?: 'market' | 'strategy') => void;
  onToggleCoTrade: (enabled: boolean) => void;
  onToggleAutoWebLearn: (enabled: boolean) => void;
  onResetCandleMemory: () => void;
  onApplyAction: (messageId: string, actionIndex: number, action: AiProposedAction) => void;
  onRemoveLesson: (index: number) => void;
  onClearChat: () => void;
  onClearError: () => void;
}

const QUICK_PROMPTS = [
  'Analyze live candles & next 5-10 bars',
  'Audit my losing trades & suggest fixes',
  'Best setup right now across watchlist?',
  'Tune bot risk & ATR stops for me',
];

function summarizeAction(action: AiProposedAction): string {
  if (action.type === 'OPEN_PAPER_TRADE') return `Paper ${action.side} ${action.symbol}`;
  if (action.type === 'CLOSE_POSITION') return `Close open ${action.symbol}`;
  if (action.type === 'SWITCH_SYMBOL') return `Inspect ${action.symbol} chart`;
  if (action.type === 'SET_SCANNER') return action.enabled ? 'Start live scanner' : 'Stop live scanner';
  const keys = Object.entries(action.patch)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .slice(0, 5)
    .join(' · ');
  return keys || 'Update bot configuration';
}

function reliabilityClass(label: string): string {
  if (label === 'Reliable') return 'text-[#20c997]';
  if (label === 'Moderate') return 'text-[#f5c451]';
  if (label === 'Avoid') return 'text-[#ff5968]';
  return 'text-[#8ea3b9]';
}

export function AiAssistantView({
  settings,
  memory,
  candleForecast,
  messages,
  tradeCount,
  chatBusy,
  learnBusy,
  researchBusy,
  error,
  onSendMessage,
  onLearnNow,
  onResearchNow,
  onToggleCoTrade,
  onToggleAutoWebLearn,
  onResetCandleMemory,
  onApplyAction,
  onRemoveLesson,
  onClearChat,
  onClearError,
}: AiAssistantViewProps) {
  const [input, setInput] = useState('');
  const [showCandleBoard, setShowCandleBoard] = useState(true);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
  }, [messages.length, chatBusy]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = input.trim();
    if (!cleaned || chatBusy) return;
    setInput('');
    onSendMessage(cleaned);
  };

  const learnedPatterns = useMemo(
    () => summarizeCandleMemory(memory.candleMemory),
    [memory.candleMemory],
  );
  const unreviewedCount = Math.max(0, tradeCount - memory.lastReviewedTradeCount);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] gap-4 items-start">
      {/* Main Interactive Copilot Column */}
      <section className="rounded-xl bg-[#101e2e] border border-[#223449] flex flex-col min-h-[540px] max-h-[calc(100vh-140px)] overflow-hidden">
        {/* Header Bar */}
        <div className="px-4 py-3 border-b border-[#223449] flex flex-wrap items-center justify-between gap-2.5 bg-[#0d1928]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#f5c451] shrink-0" />
              <h2 className="text-sm font-bold text-[#edf4fc] truncate">AI Trading Copilot</h2>
              <span className="text-[10px] font-mono text-[#20c997] px-1.5 py-0.5 rounded bg-[#20c997]/10">
                Paper only
              </span>
            </div>
            <p className="text-[11px] text-[#8ea3b9] mt-0.5">
              Learns from closed candles (5–10b), trade history & Google web research.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLearnNow}
              disabled={learnBusy}
              className="min-h-[34px] px-3 rounded-lg bg-[#1a2e44] border border-[#2e455f] text-[11px] font-semibold text-[#edf4fc] hover:bg-[#223b56] transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Brain className="h-3.5 w-3.5 text-[#f5c451]" />
              {learnBusy ? 'Learning…' : unreviewedCount > 0 ? `Learn (${unreviewedCount} new)` : 'Learn now'}
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#0d1928] border border-[#223449] text-[#8ea3b9] hover:text-[#edf4fc] transition-colors"
                aria-label="Clear chat"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Real Error Banner */}
        {error && (
          <div className="mx-4 mt-3 rounded-lg bg-[#3c1e28] border border-[#ff5968]/40 px-3 py-2 text-xs text-[#ff9aa4] flex items-start justify-between gap-2">
            <span className="leading-relaxed">{error}</span>
            <button type="button" onClick={onClearError} className="shrink-0 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 space-y-4">
              <div className="h-11 w-11 rounded-xl bg-[#1a2e44] border border-[#2e455f] flex items-center justify-center">
                <Sparkles className="h-5 w-5 text-[#f5c451]" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-bold text-[#edf4fc]">Your live candle, research & risk copilot</p>
                <p className="text-xs text-[#8ea3b9] leading-relaxed">
                  Ask what your live candlesticks suggest for the next 5–10 bars, audit losing trades, pull fresh web/YouTube research summaries, or apply one-tap paper trade settings.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onSendMessage(q)}
                    disabled={chatBusy}
                    className="min-h-[34px] px-3 rounded-lg bg-[#0d1928] border border-[#223449] text-xs text-[#cbd9e8] hover:border-[#f5c451]/60 hover:text-[#edf4fc] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2`}>
                  <div
                    className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-[#1a2e44] text-[#edf4fc] border border-[#2e455f]'
                        : 'bg-[#0a1524] text-[#dce8f5] border border-[#223449]'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {!isUser && msg.learnedLessons && msg.learnedLessons.length > 0 && (
                    <div className="max-w-[90%] rounded-lg bg-[#162739]/80 border border-[#f5c451]/25 px-3 py-2 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#f5c451]">
                        Saved to memory
                      </p>
                      {msg.learnedLessons.map((lesson, i) => (
                        <p key={i} className="text-[11px] text-[#dce8f5]">
                          • {lesson}
                        </p>
                      ))}
                    </div>
                  )}

                  {!isUser && msg.actions && msg.actions.length > 0 && (
                    <div className="w-full max-w-[90%] space-y-1.5">
                      {msg.actions.map((action, idx) => {
                        const actionKey = `${idx}`;
                        const applied = msg.appliedActionKeys?.includes(actionKey);
                        const isBuy = action.type === 'OPEN_PAPER_TRADE' && action.side === 'BUY';
                        const isSell = action.type === 'OPEN_PAPER_TRADE' && action.side === 'SELL';
                        return (
                          <div
                            key={actionKey}
                            className="rounded-lg bg-[#0d1928] border border-[#223449] px-3 py-2 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#edf4fc] truncate">{action.label}</p>
                              <p className="text-[10.5px] font-mono text-[#8ea3b9] truncate">
                                {summarizeAction(action)}
                              </p>
                              {action.note && (
                                <p className="text-[10.5px] text-[#8ea3b9] mt-0.5">{action.note}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={applied}
                              onClick={() => onApplyAction(msg.id, idx, action)}
                              className={`min-h-[34px] px-3 rounded-lg text-[11px] font-bold shrink-0 inline-flex items-center gap-1 transition-colors ${
                                applied
                                  ? 'bg-[#1a2e44] text-[#20c997] cursor-default'
                                  : isBuy
                                    ? 'bg-[#20c997] text-[#061b15] hover:bg-[#3ad7a8]'
                                    : isSell
                                      ? 'bg-[#ff5968] text-[#07111e] hover:bg-[#ff7280]'
                                      : 'bg-[#f5c451] text-[#0b1320] hover:bg-[#ffd270]'
                              }`}
                            >
                              {applied ? (
                                <>
                                  <Check className="h-3 w-3" /> Applied
                                </>
                              ) : (
                                <>
                                  Apply <ArrowRight className="h-3 w-3" />
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
          {chatBusy && (
            <div className="flex items-center gap-2 text-xs text-[#8ea3b9] px-1">
              <span className="h-2 w-2 rounded-full bg-[#f5c451] animate-pulse" />
              Analyzing live candles, regime & history…
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input Composer */}
        <form onSubmit={handleSubmit} className="p-3 border-t border-[#223449] bg-[#0d1928] flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about next 5-10 candles, losing trades, or risk…"
            className="min-h-[42px] flex-1 rounded-lg bg-[#07111e] border border-[#223449] px-3 text-xs text-[#edf4fc] placeholder:text-[#6f859c] focus:outline-none focus:border-[#f5c451]"
          />
          <button
            type="submit"
            disabled={chatBusy || !input.trim()}
            className="min-h-[42px] px-4 rounded-lg bg-[#20c997] text-[#061b15] text-xs font-bold hover:bg-[#3ad7a8] transition-colors disabled:opacity-45 inline-flex items-center gap-1.5 shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </section>

      {/* Right Column: Co-Trade Guard + Candle Memory + Web Research + Trade Lessons */}
      <div className="space-y-4">
        {/* AI Co-Trade Gatekeeper Card */}
        <section className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#20c997] shrink-0" />
                <h3 className="text-sm font-bold text-[#edf4fc]">AI Co-Trade Gatekeeper</h3>
              </div>
              <p className="text-xs text-[#8ea3b9] mt-1 leading-relaxed">
                Screens every auto-trade signal against quant regime, higher-timeframe trend, 5–10 bar candle pattern probability, and learned trade lessons.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.aiCoTrade}
              onChange={(e) => onToggleCoTrade(e.target.checked)}
              aria-label="Enable AI Co-Trade Gatekeeper"
              className="h-5 w-5 rounded accent-[#20c997] shrink-0 mt-0.5 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#223449] text-center font-mono tabular-nums">
            <div className="rounded-lg bg-[#0d1928] py-2 px-1">
              <p className="text-[10px] font-sans text-[#8ea3b9]">Approved</p>
              <p className="text-sm font-bold text-[#20c997]">{memory.approvedCount}</p>
            </div>
            <div className="rounded-lg bg-[#0d1928] py-2 px-1">
              <p className="text-[10px] font-sans text-[#8ea3b9]">Skipped</p>
              <p className="text-sm font-bold text-[#ff5968]">{memory.blockedCount}</p>
            </div>
            <div className="rounded-lg bg-[#0d1928] py-2 px-1">
              <p className="text-[10px] font-sans text-[#8ea3b9]">Patterns</p>
              <p className="text-sm font-bold text-[#f5c451]">{memory.candleMemory.totalObservations}</p>
            </div>
          </div>

          <p className="text-[11px] text-[#8ea3b9]">
            Auto-trade:{' '}
            <strong className={settings.autoTrade ? 'text-[#20c997]' : 'text-[#edf4fc]'}>
              {settings.autoTrade ? 'On' : 'Off'}
            </strong>
            {' · '}
            Co-Trade:{' '}
            <strong className={settings.aiCoTrade ? 'text-[#20c997]' : 'text-[#edf4fc]'}>
              {settings.aiCoTrade ? 'Active' : 'Standby'}
            </strong>
            . Strictly simulated paper orders.
          </p>
        </section>

        {/* Learned Candle Patterns Leaderboard */}
        <section className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowCandleBoard((prev) => !prev)}
              className="flex items-center gap-2 text-left min-w-0"
            >
              <CandlestickChart className="h-4 w-4 text-[#f5c451] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#edf4fc] truncate">Learned Candle Patterns</h3>
                <p className="text-[10.5px] font-mono text-[#8ea3b9]">
                  {memory.candleMemory.totalObservations} closed obs · {memory.candleMemory.marketsLearned.length} chart(s)
                </p>
              </div>
              {showCandleBoard ? (
                <ChevronUp className="h-4 w-4 text-[#8ea3b9] shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#8ea3b9] shrink-0" />
              )}
            </button>
            {memory.candleMemory.totalObservations > 0 && (
              <button
                type="button"
                onClick={onResetCandleMemory}
                className="min-h-[28px] px-2 rounded-md bg-[#0d1928] border border-[#223449] text-[10.5px] text-[#8ea3b9] hover:text-[#edf4fc] inline-flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            )}
          </div>

          {candleForecast && (
            <div className="rounded-lg bg-[#0a1524] border border-[#223449] px-3 py-2 text-[11px] leading-snug text-[#cbd9e8]">
              <span className="font-mono text-[#f5c451] mr-1.5">
                {candleForecast.symbol} {candleForecast.timeframe}
              </span>
              {candleForecast.summary}
            </div>
          )}

          {showCandleBoard && (
            learnedPatterns.length === 0 ? (
              <p className="text-xs text-[#8ea3b9]">
                Open charts or run the scanner—closed-bar 5 &amp; 10 candle outcomes automatically accumulate here without double-counting.
              </p>
            ) : (
              <div className="max-h-[230px] overflow-y-auto divide-y divide-[#223449]/70 text-[11px]">
                {learnedPatterns.slice(0, 12).map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[#edf4fc] font-medium truncate">
                        <span
                          className={
                            p.direction === 'BULL'
                              ? 'text-[#20c997] mr-1'
                              : p.direction === 'BEAR'
                                ? 'text-[#ff5968] mr-1'
                                : 'text-[#f5c451] mr-1'
                          }
                        >
                          {p.direction === 'BULL' ? '▲' : p.direction === 'BEAR' ? '▼' : '◆'}
                        </span>
                        {p.name}
                      </p>
                      <p className="text-[10px] font-mono text-[#8ea3b9]">
                        n={p.eval10Count} · 5b {p.hitRate5.toFixed(0)}% · 10b {p.hitRate10.toFixed(0)}% · avg{' '}
                        {p.avgRet10 >= 0 ? '+' : ''}
                        {p.avgRet10.toFixed(2)}%
                      </p>
                    </div>
                    <span className={`text-[10px] font-semibold shrink-0 ${reliabilityClass(p.reliability)}`}>
                      {p.reliability}
                    </span>
                  </div>
                ))}
              </div>
            )
          )}
        </section>

        {/* Live Google Search & Public YouTube Research Feed */}
        <section className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-[#38bdf8] shrink-0" />
                <h3 className="text-sm font-bold text-[#edf4fc]">Google &amp; YouTube Research</h3>
              </div>
              <p className="text-[11px] text-[#8ea3b9] mt-1 leading-relaxed">
                Uses live Google Search grounding to gather public articles &amp; YouTube summaries every 30 min while open. Never guarantees earnings.
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoWebLearn}
              onChange={(e) => onToggleAutoWebLearn(e.target.checked)}
              aria-label="Enable automatic background web research"
              className="h-5 w-5 rounded accent-[#38bdf8] shrink-0 mt-0.5 cursor-pointer"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onResearchNow('market')}
                disabled={researchBusy}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#1a2e44] border border-[#2e455f] text-[11px] font-semibold text-[#edf4fc] hover:bg-[#223b56] transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Globe className="h-3.5 w-3.5 text-[#38bdf8]" />
                {researchBusy ? 'Researching…' : 'Market news'}
              </button>
              <button
                type="button"
                onClick={() => onResearchNow('strategy')}
                disabled={researchBusy}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#1a2e44] border border-[#f5c451]/35 text-[11px] font-semibold text-[#f5c451] hover:bg-[#223b56] transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                <Brain className="h-3.5 w-3.5" />
                Study trader strategies
              </button>
            </div>
            {memory.lastWebResearchAt && (
              <span className="text-[10px] font-mono text-[#8ea3b9]">
                Last {new Date(memory.lastWebResearchAt).toLocaleTimeString('en-US', {hour12: false})}
              </span>
            )}
          </div>

          {memory.webResearch.length === 0 ? (
            <p className="text-xs text-[#8ea3b9]">
              Tap <strong className="text-[#edf4fc]">Research now</strong> or toggle auto-research to pull live market context and cited sources.
            </p>
          ) : (
            <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
              {memory.webResearch.slice(0, 4).map((note) => (
                <div key={note.id} className="rounded-lg bg-[#0a1524] border border-[#223449] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#8ea3b9]">
                    <span className="text-[#38bdf8] font-semibold">{note.symbol}</span>
                    <span>{new Date(note.createdAt).toLocaleTimeString('en-US', {hour12: false})}</span>
                  </div>
                  <p className="text-[11px] text-[#dce8f5] leading-snug">{note.summary}</p>
                  {note.takeaways.length > 0 && (
                    <ul className="space-y-0.5 text-[10.5px] text-[#b4c6da]">
                      {note.takeaways.map((t, i) => (
                        <li key={i}>• {t}</li>
                      ))}
                    </ul>
                  )}
                  {note.sources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {note.sources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded bg-[#101e2e] border border-[#223449] px-1.5 py-0.5 text-[10px] text-[#38bdf8] hover:text-[#7dd3fc] max-w-full truncate"
                        >
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate max-w-[160px]">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Learned Memory from History */}
        <section className="rounded-xl bg-[#101e2e] border border-[#223449] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-[#f5c451]" />
              <h3 className="text-sm font-bold text-[#edf4fc]">Learned Rules Memory</h3>
            </div>
            {memory.lastUpdatedAt && (
              <span className="text-[10px] font-mono text-[#8ea3b9]">
                {new Date(memory.lastUpdatedAt).toLocaleTimeString('en-US', {hour12: false})}
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-[#cbd9e8] bg-[#0a1524] rounded-lg p-3 border border-[#223449]">
            {memory.summary}
          </p>

          {memory.lessons.length === 0 ? (
            <p className="text-xs text-[#8ea3b9]">
              No saved rules yet. Close a few paper trades and tap <strong className="text-[#edf4fc]">Learn now</strong> to extract rules from both trades and candles.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {memory.lessons.map((lesson, idx) => (
                <li
                  key={`${idx}-${lesson.slice(0, 12)}`}
                  className="rounded-lg bg-[#0d1928] border border-[#223449] px-3 py-2 text-xs text-[#dce8f5] flex items-start justify-between gap-2"
                >
                  <span className="leading-snug">{lesson}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveLesson(idx)}
                    className="text-[#6f859c] hover:text-[#ff5968] shrink-0"
                    aria-label="Remove lesson"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

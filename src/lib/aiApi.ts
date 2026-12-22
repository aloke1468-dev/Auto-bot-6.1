import type {
  AiProposedAction,
  AiTradeDecision,
  TradeHistoryEntry,
} from '../types';

export interface HistoryBreakdown {
  totalTrades: number;
  winRate: number;
  totalPnl: number;
  avgWin: number;
  avgLoss: number;
  bySymbol: Array<{symbol: string; trades: number; wins: number; pnl: number}>;
  bySide: Array<{side: string; trades: number; wins: number; pnl: number}>;
  byReason: Array<{reason: string; trades: number; pnl: number}>;
  recentTrades: Array<{
    symbol: string;
    side: string;
    pnl: number;
    pnlPct: number;
    reason: string;
    holdMin: number;
  }>;
}

export function buildHistoryBreakdown(history: TradeHistoryEntry[]): HistoryBreakdown {
  const wins = history.filter((h) => h.pnl > 0);
  const losses = history.filter((h) => h.pnl < 0);
  const totalPnl = history.reduce((s, h) => s + h.pnl, 0);
  const avgWin = wins.length > 0 ? wins.reduce((s, h) => s + h.pnl, 0) / wins.length : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, h) => s + h.pnl, 0) / losses.length : 0;

  const symMap = new Map<string, {trades: number; wins: number; pnl: number}>();
  const sideMap = new Map<string, {trades: number; wins: number; pnl: number}>();
  const reasonMap = new Map<string, {trades: number; pnl: number}>();

  for (const h of history) {
    const sm = symMap.get(h.symbol) ?? {trades: 0, wins: 0, pnl: 0};
    sm.trades += 1;
    if (h.pnl > 0) sm.wins += 1;
    sm.pnl += h.pnl;
    symMap.set(h.symbol, sm);

    const sd = sideMap.get(h.side) ?? {trades: 0, wins: 0, pnl: 0};
    sd.trades += 1;
    if (h.pnl > 0) sd.wins += 1;
    sd.pnl += h.pnl;
    sideMap.set(h.side, sd);

    const rs = reasonMap.get(h.reason) ?? {trades: 0, pnl: 0};
    rs.trades += 1;
    rs.pnl += h.pnl;
    reasonMap.set(h.reason, rs);
  }

  return {
    totalTrades: history.length,
    winRate: history.length > 0 ? Number(((wins.length / history.length) * 100).toFixed(1)) : 0,
    totalPnl: Number(totalPnl.toFixed(2)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    bySymbol: Array.from(symMap.entries())
      .map(([symbol, v]) => ({symbol, trades: v.trades, wins: v.wins, pnl: Number(v.pnl.toFixed(2))}))
      .sort((a, b) => a.pnl - b.pnl)
      .slice(0, 12),
    bySide: Array.from(sideMap.entries()).map(([side, v]) => ({
      side,
      trades: v.trades,
      wins: v.wins,
      pnl: Number(v.pnl.toFixed(2)),
    })),
    byReason: Array.from(reasonMap.entries()).map(([reason, v]) => ({
      reason,
      trades: v.trades,
      pnl: Number(v.pnl.toFixed(2)),
    })),
    recentTrades: history.slice(0, 20).map((h) => ({
      symbol: h.symbol,
      side: h.side,
      pnl: Number(h.pnl.toFixed(2)),
      pnlPct: Number(h.pnlPct.toFixed(2)),
      reason: h.reason,
      holdMin: Math.max(0, Math.round((h.closedAt - h.openedAt) / 60000)),
    })),
  };
}

export async function sendAiChat(payload: {
  message: string;
  history: Array<{role: 'user' | 'assistant'; text: string}>;
  snapshot: Record<string, unknown>;
}): Promise<{
  reply: string;
  actions: AiProposedAction[];
  newLessons: string[];
  memorySummary?: string;
}> {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    reply?: string;
    actions?: AiProposedAction[];
    newLessons?: string[];
    memorySummary?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `AI chat request failed (${res.status})`);
  }
  return {
    reply: data.reply || 'Done.',
    actions: Array.isArray(data.actions) ? data.actions : [],
    newLessons: Array.isArray(data.newLessons) ? data.newLessons : [],
    memorySummary: data.memorySummary,
  };
}

export async function runAiLearnFromHistory(payload: Record<string, unknown>): Promise<{
  summary: string;
  lessons: string[];
  suggestedAction: AiProposedAction | null;
}> {
  const res = await fetch('/api/ai/learn', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    summary?: string;
    lessons?: string[];
    suggestedAction?: AiProposedAction | null;
  };
  if (!res.ok) {
    throw new Error(data.error || `AI learning request failed (${res.status})`);
  }
  return {
    summary: data.summary || 'History review complete.',
    lessons: Array.isArray(data.lessons) ? data.lessons : [],
    suggestedAction: data.suggestedAction ?? null,
  };
}

export async function requestAiSignalReview(payload: Record<string, unknown>): Promise<AiTradeDecision> {
  const res = await fetch('/api/ai/review-signal', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<AiTradeDecision> & {error?: string};
  if (!res.ok) {
    throw new Error(data.error || `AI signal review failed (${res.status})`);
  }
  return {
    decision: data.decision === 'APPROVE' ? 'APPROVE' : 'SKIP',
    confidence: Number(data.confidence) || 50,
    reason: data.reason || 'Reviewed.',
    lessonApplied: data.lessonApplied || '',
  };
}

export async function runAiWebResearch(payload: {
  symbol: string;
  timeframe: string;
  topic?: string;
  activePattern?: string;
  mode?: 'market' | 'strategy';
}): Promise<{
  topic: string;
  symbol: string;
  summary: string;
  takeaways: string[];
  sources: Array<{url: string; title: string}>;
  createdAt: number;
}> {
  const res = await fetch('/api/ai/research', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    topic?: string;
    symbol?: string;
    summary?: string;
    takeaways?: string[];
    sources?: Array<{url: string; title: string}>;
    createdAt?: number;
  };
  if (!res.ok) {
    throw new Error(data.error || `AI web research failed (${res.status})`);
  }
  return {
    topic: data.topic || `${payload.symbol} market research`,
    symbol: data.symbol || payload.symbol,
    summary: data.summary || 'Research complete.',
    takeaways: Array.isArray(data.takeaways) ? data.takeaways : [],
    sources: Array.isArray(data.sources) ? data.sources : [],
    createdAt: Number(data.createdAt) || Date.now(),
  };
}

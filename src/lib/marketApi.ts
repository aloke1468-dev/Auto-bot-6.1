import type {
  BrokerAdapterStatus,
  Candle,
  InstrumentMeta,
  TestnetStatus,
  Timeframe,
  TradeSide,
} from '../types';

export interface HealthResponse {
  status: string;
  providers?: string[];
  provider?: string;
  timestamp: number;
}

export async function fetchMarketCatalog(): Promise<InstrumentMeta[]> {
  const response = await fetch('/api/market/catalog', {cache: 'no-store'});
  if (!response.ok) {
    throw new Error(`Catalog HTTP ${response.status}`);
  }
  const data = (await response.json()) as {instruments?: InstrumentMeta[]};
  return Array.isArray(data.instruments) ? data.instruments : [];
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health', {cache: 'no-store'});
  if (!response.ok) {
    throw new Error(`Proxy health HTTP ${response.status}`);
  }
  return (await response.json()) as HealthResponse;
}

export async function fetchPrice(symbol: string): Promise<number> {
  const response = await fetch(
    `/api/market/price?symbol=${encodeURIComponent(symbol)}`,
    {cache: 'no-store'},
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {error?: string};
    throw new Error(body.error || `Price HTTP ${response.status}`);
  }
  const data = (await response.json()) as {price: number};
  if (!Number.isFinite(data.price) || data.price <= 0) {
    throw new Error('Invalid price received');
  }
  return data.price;
}

export async function fetchPrices(
  symbols: string[],
): Promise<{prices: Record<string, number>; errors: Record<string, string>}> {
  if (symbols.length === 0) return {prices: {}, errors: {}};
  const response = await fetch(
    `/api/market/prices?symbols=${encodeURIComponent(symbols.join(','))}`,
    {cache: 'no-store'},
  );
  if (!response.ok) {
    throw new Error(`Prices HTTP ${response.status}`);
  }
  const data = (await response.json()) as {
    prices: Record<string, number>;
    errors?: Record<string, string>;
  };
  return {prices: data.prices ?? {}, errors: data.errors ?? {}};
}

export async function fetchCandles(
  symbol: string,
  interval: Timeframe = '5m',
  limit = 100,
): Promise<Candle[]> {
  const response = await fetch(
    `/api/market/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    {cache: 'no-store'},
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {error?: string};
    throw new Error(body.error || `Candles HTTP ${response.status}`);
  }
  const data = (await response.json()) as {candles: Candle[]};
  if (!Array.isArray(data.candles)) {
    throw new Error('Invalid candles payload');
  }
  return data.candles;
}

export async function fetchBrokersStatus(): Promise<BrokerAdapterStatus[]> {
  const response = await fetch('/api/brokers/status', {cache: 'no-store'});
  if (!response.ok) {
    throw new Error(`Brokers HTTP ${response.status}`);
  }
  const data = (await response.json()) as {brokers: BrokerAdapterStatus[]};
  return Array.isArray(data.brokers) ? data.brokers : [];
}

export async function fetchTestnetStatus(): Promise<TestnetStatus> {
  const response = await fetch('/api/testnet/status', {cache: 'no-store'});
  if (!response.ok) {
    throw new Error(`Testnet HTTP ${response.status}`);
  }
  return (await response.json()) as TestnetStatus;
}

export async function submitTestnetOrder(
  symbol: string,
  side: TradeSide,
  quoteOrderQty: number,
): Promise<{orderId: number; symbol: string; side: string; status: string; executedQty: string}> {
  const response = await fetch('/api/testnet/order', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({symbol, side, quoteOrderQty}),
  });
  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    orderId?: number;
    symbol?: string;
    side?: string;
    status?: string;
    executedQty?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || `Testnet order HTTP ${response.status}`);
  }
  return {
    orderId: Number(body.orderId ?? 0),
    symbol: String(body.symbol ?? symbol),
    side: String(body.side ?? side),
    status: String(body.status ?? 'UNKNOWN'),
    executedQty: String(body.executedQty ?? '0'),
  };
}

export async function fetchBgState(): Promise<import('../types').BgBotState> {
  const response = await fetch('/api/bg/state', {cache: 'no-store'});
  if (!response.ok) {
    throw new Error(`BG state HTTP ${response.status}`);
  }
  return (await response.json()) as import('../types').BgBotState;
}

export async function syncBgState(payload: {
  running: boolean;
  balance: number;
  positions: import('../types').Position[];
  history: import('../types').TradeHistoryEntry[];
  equityCurve: import('../types').EquityPoint[];
  wins: number;
  losses: number;
  lastPnl: number;
  settings: import('../types').BotSettings;
  clientSyncedAt?: number;
}): Promise<import('../types').BgBotState> {
  const response = await fetch('/api/bg/sync', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`BG sync HTTP ${response.status}`);
  }
  return (await response.json()) as import('../types').BgBotState;
}

export async function controlBgBot(payload: {
  running?: boolean;
  stopAfterLastTrade?: boolean;
  keepRunningInBg?: boolean;
}): Promise<import('../types').BgBotState> {
  const response = await fetch('/api/bg/control', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`BG control HTTP ${response.status}`);
  }
  return (await response.json()) as import('../types').BgBotState;
}

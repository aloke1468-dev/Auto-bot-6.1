import {GoogleGenAI} from '@google/genai';
import dotenv from 'dotenv';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Hardcoded upstream hosts ONLY (prevents arbitrary URL forwarding)
const BINANCE_BASES = [
  'https://api.binance.com',
  'https://data-api.binance.vision',
];
const YAHOO_BASES = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
];
const BINANCE_TESTNET_BASE = 'https://testnet.binance.vision';
const ALPACA_PAPER_BASE = 'https://paper-api.alpaca.markets';
const BYBIT_TESTNET_BASE = 'https://api-testnet.bybit.com';
const OKX_DEMO_BASE = 'https://www.okx.com';
const OANDA_PRACTICE_BASE = 'https://api-fxpractice.oanda.com';
const KRAKEN_DEMO_BASE = 'https://demo-futures.kraken.com';
const DERIBIT_TESTNET_BASE = 'https://test.deribit.com';
const TWELVE_DATA_BASE = 'https://api.twelvedata.com';
const FINNHUB_BASE = 'https://finnhub.io';
const POLYGON_BASE = 'https://api.polygon.io';
const COINBASE_SANDBOX_BASE = 'https://api-public.sandbox.exchange.coinbase.com';
const BITGET_BASE = 'https://api.bitget.com';
const KUCOIN_SANDBOX_BASE = 'https://openapi-sandbox.kucoin.com';
const GATEIO_TESTNET_BASE = 'https://fx-api-testnet.gateio.ws';
const TRADIER_SANDBOX_BASE = 'https://sandbox.tradier.com';
const IG_DEMO_BASE = 'https://demo-api.ig.com';
const CAPITAL_DEMO_BASE = 'https://demo-api-capital.backend-capital.com';
const ALPHA_VANTAGE_BASE = 'https://www.alphavantage.co';
const EODHD_BASE = 'https://eodhd.com';
const TIINGO_BASE = 'https://api.tiingo.com';

const YAHOO_ALIAS_MAP: Record<string, string> = {
  XAUUSD: 'GC=F',
  XAGUSD: 'SI=F',
  XPTUSD: 'PL=F',
  HGUSD: 'HG=F',
  WTIUSD: 'CL=F',
};

const ALLOWED_INTERVALS = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M']);
const BINANCE_SYMBOL_PATTERN = /^[A-Z0-9]{5,20}$/;
const GENERIC_SYMBOL_PATTERN = /^[A-Z0-9.\-=^]{1,24}$/;

const PRICE_TTL_MS = 1800;
const KLINE_TTL_MS = 6000;
const MAX_CACHE_ENTRIES = 600;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const priceCache = new Map<string, CacheEntry<number>>();
const klineCache = new Map<string, CacheEntry<number[][]>>();
const inflightPrices = new Map<string, Promise<number>>();
const inflightKlines = new Map<string, Promise<number[][]>>();

function pruneCache<T>(cache: Map<string, CacheEntry<T>>, now: number): void {
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  for (const [key, entry] of cache.entries()) {
    if (entry.expiresAt <= now) {
      cache.delete(key);
    }
  }
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
}

function normalizeGenericSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!GENERIC_SYMBOL_PATTERN.test(cleaned)) return null;
  return cleaned;
}

function normalizeBinanceSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!BINANCE_SYMBOL_PATTERN.test(cleaned)) return null;
  return cleaned;
}

function isBinanceSymbol(symbol: string): boolean {
  return (
    !symbol.includes('=') &&
    !symbol.includes('^') &&
    !symbol.includes('.') &&
    (symbol.endsWith('USDT') || symbol.endsWith('USDC') || symbol.endsWith('FDUSD')) &&
    BINANCE_SYMBOL_PATTERN.test(symbol)
  );
}

function normalizeInterval(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_INTERVALS.has(raw)) {
    return raw;
  }
  return '5m';
}

function normalizeLimit(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 100;
  return Math.max(60, Math.min(400, Math.floor(num)));
}

function yahooParamsForInterval(interval: string): {yInterval: string; range: string; aggregate4h: boolean} {
  if (interval === '1m') return {yInterval: '1m', range: '5d', aggregate4h: false};
  if (interval === '5m') return {yInterval: '5m', range: '1mo', aggregate4h: false};
  if (interval === '15m') return {yInterval: '15m', range: '1mo', aggregate4h: false};
  if (interval === '1h') return {yInterval: '1h', range: '3mo', aggregate4h: false};
  if (interval === '4h') return {yInterval: '1h', range: '6mo', aggregate4h: true};
  if (interval === '1d') return {yInterval: '1d', range: '2y', aggregate4h: false};
  if (interval === '1w') return {yInterval: '1wk', range: '5y', aggregate4h: false};
  if (interval === '1M') return {yInterval: '1mo', range: 'max', aggregate4h: false};
  return {yInterval: '5m', range: '1mo', aggregate4h: false};
}

function aggregateTo4h(rows: number[][]): number[][] {
  const buckets = new Map<number, number[]>();
  const FOUR_H = 4 * 60 * 60 * 1000;
  for (const r of rows) {
    const bucketKey = Math.floor(r[0] / FOUR_H) * FOUR_H;
    const cur = buckets.get(bucketKey);
    if (!cur) {
      buckets.set(bucketKey, [bucketKey, r[1], r[2], r[3], r[4], r[5]]);
    } else {
      cur[2] = Math.max(cur[2], r[2]);
      cur[3] = Math.min(cur[3], r[3]);
      cur[4] = r[4];
      cur[5] += r[5];
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a[0] - b[0]);
}

async function fetchFromBinance<T>(apiPath: string): Promise<T> {
  let lastError: Error | null = null;
  for (const base of BINANCE_BASES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const url = new URL(apiPath, base);
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {Accept: 'application/json'},
      });
      clearTimeout(timer);
      if (!response.ok) {
        lastError = new Error(`Upstream HTTP ${response.status}`);
        if (response.status >= 400 && response.status < 500 && response.status !== 429 && response.status !== 418 && response.status !== 451) {
          throw lastError;
        }
        continue;
      }
      return (await response.json()) as T;
    } catch (error) {
      clearTimeout(timer);
      lastError = error instanceof Error ? error : new Error('Upstream fetch failed');
      if (lastError.message.startsWith('Upstream HTTP 4') && !lastError.message.includes('429') && !lastError.message.includes('418') && !lastError.message.includes('451')) {
        throw lastError;
      }
    }
  }
  throw lastError ?? new Error('Binance market data unavailable');
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {regularMarketPrice?: number};
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: {description?: string} | null;
  };
}

async function fetchFromYahoo(symbol: string, interval: string, range: string): Promise<YahooChartResponse> {
  const yahooSym = YAHOO_ALIAS_MAP[symbol] ?? symbol;
  let lastError: Error | null = null;
  for (const base of YAHOO_BASES) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = new URL(
        `/v8/finance/chart/${encodeURIComponent(yahooSym)}?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(range)}&includePrePost=false`,
        base,
      );
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0',
        },
      });
      clearTimeout(timer);
      if (!response.ok) {
        lastError = new Error(`Yahoo HTTP ${response.status}`);
        if (response.status === 404) throw lastError;
        continue;
      }
      return (await response.json()) as YahooChartResponse;
    } catch (error) {
      clearTimeout(timer);
      lastError = error instanceof Error ? error : new Error('Yahoo fetch failed');
      if (lastError.message === 'Yahoo HTTP 404') throw lastError;
    }
  }
  throw lastError ?? new Error('Market quote unavailable');
}

async function getCachedPrice(symbol: string): Promise<number> {
  const now = Date.now();
  const cached = priceCache.get(symbol);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const inflight = inflightPrices.get(symbol);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      let parsed = 0;
      if (isBinanceSymbol(symbol)) {
        const data = await fetchFromBinance<{symbol: string; price: string}>(
          `/api/v3/ticker/price?symbol=${encodeURIComponent(symbol)}`,
        );
        parsed = Number(data.price);
      } else {
        const data = await fetchFromYahoo(symbol, '5m', '1d');
        const result = data.chart?.result?.[0];
        if (!result) {
          throw new Error(data.chart?.error?.description || `Symbol ${symbol} not found`);
        }
        const metaPrice = Number(result.meta?.regularMarketPrice);
        if (Number.isFinite(metaPrice) && metaPrice > 0) {
          parsed = metaPrice;
        } else {
          const closes = result.indicators?.quote?.[0]?.close ?? [];
          for (let i = closes.length - 1; i >= 0; i -= 1) {
            const c = Number(closes[i]);
            if (Number.isFinite(c) && c > 0) {
              parsed = c;
              break;
            }
          }
        }
      }

      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('Invalid price response');
      }
      priceCache.set(symbol, {value: parsed, expiresAt: Date.now() + PRICE_TTL_MS});
      pruneCache(priceCache, Date.now());
      return parsed;
    } finally {
      inflightPrices.delete(symbol);
    }
  })();

  inflightPrices.set(symbol, task);
  return task;
}

async function getCachedKlines(symbol: string, interval: string, limit: number): Promise<number[][]> {
  const key = `${symbol}:${interval}:${limit}`;
  const now = Date.now();
  const cached = klineCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const inflight = inflightKlines.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      let candles: number[][] = [];
      if (isBinanceSymbol(symbol)) {
        const raw = await fetchFromBinance<unknown[]>(
          `/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
        );
        if (!Array.isArray(raw)) throw new Error('Invalid Binance klines response');
        candles = raw
          .filter((row): row is unknown[] => Array.isArray(row) && row.length >= 6)
          .map((row) => [
            Number(row[0]),
            Number(row[1]),
            Number(row[2]),
            Number(row[3]),
            Number(row[4]),
            Number(row[5]),
          ]);
      } else {
        const {yInterval, range, aggregate4h} = yahooParamsForInterval(interval);
        const data = await fetchFromYahoo(symbol, yInterval, range);
        const result = data.chart?.result?.[0];
        if (!result) {
          throw new Error(data.chart?.error?.description || `Symbol ${symbol} not found`);
        }
        const timestamps = result.timestamp ?? [];
        const quote = result.indicators?.quote?.[0];
        const opens = quote?.open ?? [];
        const highs = quote?.high ?? [];
        const lows = quote?.low ?? [];
        const closes = quote?.close ?? [];
        const volumes = quote?.volume ?? [];

        const rawRows: number[][] = [];
        for (let i = 0; i < timestamps.length; i += 1) {
          const t = Number(timestamps[i]) * 1000;
          const o = Number(opens[i]);
          const h = Number(highs[i]);
          const l = Number(lows[i]);
          const c = Number(closes[i]);
          const v = Number(volumes[i] ?? 0);
          if (
            Number.isFinite(t) &&
            Number.isFinite(o) &&
            Number.isFinite(h) &&
            Number.isFinite(l) &&
            Number.isFinite(c) &&
            o > 0 &&
            c > 0
          ) {
            rawRows.push([t, o, h, l, c, Number.isFinite(v) ? v : 0]);
          }
        }
        candles = aggregate4h ? aggregateTo4h(rawRows) : rawRows;
        if (candles.length > limit) {
          candles = candles.slice(-limit);
        }
      }

      if (candles.length === 0) {
        throw new Error(`No candle data returned for ${symbol}`);
      }
      klineCache.set(key, {value: candles, expiresAt: Date.now() + KLINE_TTL_MS});
      pruneCache(klineCache, Date.now());
      return candles;
    } finally {
      inflightKlines.delete(key);
    }
  })();

  inflightKlines.set(key, task);
  return task;
}

// ===== Multi-Broker Sandbox / Testnet Adapters (server-side env ONLY) =====

function getBinanceTestnetCreds(): {apiKey: string; apiSecret: string} | null {
  const apiKey = (process.env.BINANCE_TESTNET_API_KEY || '').trim();
  const apiSecret = (process.env.BINANCE_TESTNET_API_SECRET || '').trim();
  return apiKey && apiSecret ? {apiKey, apiSecret} : null;
}

async function callBinanceTestnetSigned<T>(
  method: 'GET' | 'POST',
  endpointPath: string,
  params: Record<string, string | number>,
): Promise<T> {
  const creds = getBinanceTestnetCreds();
  if (!creds) throw new Error('Testnet keys are not configured on the server.');

  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    search.set(k, String(v));
  }
  search.set('recvWindow', '5000');
  search.set('timestamp', String(Date.now()));
  const queryString = search.toString();
  const signature = crypto
    .createHmac('sha256', creds.apiSecret)
    .update(queryString)
    .digest('hex');

  const url = new URL(`${endpointPath}?${queryString}&signature=${signature}`, BINANCE_TESTNET_BASE);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'X-MBX-APIKEY': creds.apiKey,
      },
    });
    const json = (await response.json().catch(() => ({}))) as {msg?: string} & T;
    if (!response.ok) throw new Error(json.msg || `Binance Testnet HTTP ${response.status}`);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

interface BrokerStatusPayload {
  id:
    | 'binance_testnet'
    | 'alpaca_paper'
    | 'oanda_practice'
    | 'bybit_testnet'
    | 'okx_demo'
    | 'kraken_demo'
    | 'deribit_testnet'
    | 'twelvedata_api'
    | 'finnhub_api'
    | 'polygon_api'
    | 'coinbase_sandbox'
    | 'bitget_demo'
    | 'kucoin_sandbox'
    | 'gateio_testnet'
    | 'tradier_sandbox'
    | 'ig_demo'
    | 'capital_demo'
    | 'alphavantage_api'
    | 'eodhd_api'
    | 'tiingo_api';
  kind: 'paper' | 'data';
  name: string;
  assets: string;
  endpoint: string;
  portalUrl: string;
  envKeys: string[];
  configured: boolean;
  connected?: boolean;
  canTrade?: boolean;
  balances?: Array<{asset: string; free: number; locked: number}>;
  error?: string;
  hint?: string;
  checkedAt: number;
}

function cleanErrorMsg(msg: unknown, fallback: string, secretsToScrub: string[]): string {
  let out = typeof msg === 'string' && msg.trim() ? msg.trim() : fallback;
  for (const s of secretsToScrub) {
    if (s && s.length >= 6 && out.includes(s)) {
      out = out.replaceAll(s, '***');
    }
  }
  return out.slice(0, 140);
}

async function checkBinanceTestnet(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'binance_testnet' as const,
    kind: 'paper' as const,
    name: 'Binance Spot Testnet',
    assets: 'Crypto Spot Pairs',
    endpoint: 'testnet.binance.vision',
    portalUrl: 'https://testnet.binance.vision/',
    envKeys: ['BINANCE_TESTNET_API_KEY', 'BINANCE_TESTNET_API_SECRET'],
    checkedAt: Date.now(),
  };
  const creds = getBinanceTestnetCreds();
  if (!creds) return {...base, configured: false};
  try {
    const account = await callBinanceTestnetSigned<{
      canTrade?: boolean;
      balances?: Array<{asset: string; free: string; locked: string}>;
    }>('GET', '/api/v3/account', {});
    const balances = (account.balances ?? [])
      .map((b) => ({asset: String(b.asset), free: Number(b.free), locked: Number(b.locked)}))
      .filter((b) => Number.isFinite(b.free) && (b.free > 0 || b.locked > 0))
      .slice(0, 8);
    return {...base, configured: true, connected: true, canTrade: Boolean(account.canTrade), balances};
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : 'Authentication failed';
    const hint = rawMsg.toLowerCase().includes('api-key format')
      ? 'Make sure both keys are copied directly from testnet.binance.vision (not live binance.com) with no spaces or quotes.'
      : undefined;
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(rawMsg, 'Authentication failed', [creds.apiKey, creds.apiSecret]),
      hint,
    };
  }
}

async function checkAlpacaPaper(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'alpaca_paper' as const,
    kind: 'paper' as const,
    name: 'Alpaca Paper Trading',
    assets: 'US Stocks, ETFs & Crypto',
    endpoint: 'paper-api.alpaca.markets',
    portalUrl: 'https://app.alpaca.markets/paper/dashboard/overview',
    envKeys: ['ALPACA_PAPER_API_KEY', 'ALPACA_PAPER_API_SECRET'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.ALPACA_PAPER_API_KEY || '').trim();
  const apiSecret = (process.env.ALPACA_PAPER_API_SECRET || '').trim();
  if (!apiKey || !apiSecret) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/v2/account', ALPACA_PAPER_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'APCA-API-KEY-ID': apiKey,
        'APCA-API-SECRET-KEY': apiSecret,
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      cash?: string;
      equity?: string;
      trading_blocked?: boolean;
      message?: string;
    };
    if (!response.ok) throw new Error(json.message || `Alpaca HTTP ${response.status}`);
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: !json.trading_blocked,
      balances: [
        {asset: 'USD', free: Number(json.cash || 0), locked: 0},
        {asset: 'EQUITY', free: Number(json.equity || 0), locked: 0},
      ],
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Unable to connect to Alpaca Paper',
        [apiKey, apiSecret],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkOandaPractice(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'oanda_practice' as const,
    kind: 'paper' as const,
    name: 'OANDA Practice',
    assets: 'Gold, Silver, Forex & Oil',
    endpoint: 'api-fxpractice.oanda.com',
    portalUrl: 'https://www.oanda.com/demo-account/',
    envKeys: ['OANDA_PRACTICE_API_TOKEN', 'OANDA_PRACTICE_ACCOUNT_ID'],
    checkedAt: Date.now(),
  };
  const token = (process.env.OANDA_PRACTICE_API_TOKEN || '').trim();
  const accountId = (process.env.OANDA_PRACTICE_ACCOUNT_ID || '').trim();
  if (!token || !accountId) return {...base, configured: false};
  if (!/^[A-Za-z0-9\-]{6,40}$/.test(accountId)) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: 'Account ID format invalid.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL(`/v3/accounts/${encodeURIComponent(accountId)}/summary`, OANDA_PRACTICE_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      errorMessage?: string;
      account?: {currency?: string; balance?: string; NAV?: string};
    };
    if (!response.ok) throw new Error(json.errorMessage || `OANDA HTTP ${response.status}`);
    const ccy = String(json.account?.currency || 'USD');
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: true,
      balances: [
        {asset: ccy, free: Number(json.account?.balance || 0), locked: 0},
        {asset: 'NAV', free: Number(json.account?.NAV || 0), locked: 0},
      ],
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Unable to connect to OANDA Practice',
        [token, accountId],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkBybitTestnet(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'bybit_testnet' as const,
    kind: 'paper' as const,
    name: 'Bybit Testnet',
    assets: 'Crypto Spot & Perps',
    endpoint: 'api-testnet.bybit.com',
    portalUrl: 'https://testnet.bybit.com/',
    envKeys: ['BYBIT_TESTNET_API_KEY', 'BYBIT_TESTNET_API_SECRET'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.BYBIT_TESTNET_API_KEY || '').trim();
  const apiSecret = (process.env.BYBIT_TESTNET_API_SECRET || '').trim();
  if (!apiKey || !apiSecret) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const timestamp = String(Date.now());
    const recvWindow = '5000';
    const query = 'accountType=UNIFIED';
    const payload = `${timestamp}${apiKey}${recvWindow}${query}`;
    const sign = crypto.createHmac('sha256', apiSecret).update(payload).digest('hex');

    const url = new URL(`/v5/account/wallet-balance?${query}`, BYBIT_TESTNET_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'X-BAPI-API-KEY': apiKey,
        'X-BAPI-TIMESTAMP': timestamp,
        'X-BAPI-RECV-WINDOW': recvWindow,
        'X-BAPI-SIGN': sign,
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      retCode?: number;
      retMsg?: string;
      result?: {list?: Array<{coin?: Array<{coin: string; walletBalance: string}>}>};
    };
    if (!response.ok || (json.retCode !== undefined && json.retCode !== 0)) {
      throw new Error(json.retMsg || `Bybit HTTP ${response.status}`);
    }
    const coins = json.result?.list?.[0]?.coin ?? [];
    const balances = coins
      .map((c) => ({asset: String(c.coin), free: Number(c.walletBalance || 0), locked: 0}))
      .filter((b) => Number.isFinite(b.free) && b.free > 0)
      .slice(0, 6);
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Unable to connect to Bybit Testnet',
        [apiKey, apiSecret],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkOkxDemo(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'okx_demo' as const,
    kind: 'paper' as const,
    name: 'OKX Demo Trading',
    assets: 'Crypto & Multi-Asset Demo',
    endpoint: 'www.okx.com (simulated)',
    portalUrl: 'https://www.okx.com/demo-trading',
    envKeys: ['OKX_DEMO_API_KEY', 'OKX_DEMO_API_SECRET', 'OKX_DEMO_PASSPHRASE'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.OKX_DEMO_API_KEY || '').trim();
  const apiSecret = (process.env.OKX_DEMO_API_SECRET || '').trim();
  const passphrase = (process.env.OKX_DEMO_PASSPHRASE || '').trim();
  if (!apiKey || !apiSecret || !passphrase) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const timestamp = new Date().toISOString();
    const requestPath = '/api/v5/account/balance';
    const prehash = `${timestamp}GET${requestPath}`;
    const sign = crypto.createHmac('sha256', apiSecret).update(prehash).digest('base64');

    const url = new URL(requestPath, OKX_DEMO_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'OK-ACCESS-KEY': apiKey,
        'OK-ACCESS-SIGN': sign,
        'OK-ACCESS-TIMESTAMP': timestamp,
        'OK-ACCESS-PASSPHRASE': passphrase,
        'x-simulated-trading': '1',
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      code?: string;
      msg?: string;
      data?: Array<{details?: Array<{ccy: string; cashBal: string}>}>;
    };
    if (!response.ok || (json.code && json.code !== '0')) {
      throw new Error(json.msg || `OKX HTTP ${response.status}`);
    }
    const details = json.data?.[0]?.details ?? [];
    const balances = details
      .map((d) => ({asset: String(d.ccy), free: Number(d.cashBal || 0), locked: 0}))
      .filter((b) => Number.isFinite(b.free) && b.free > 0)
      .slice(0, 6);
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Unable to connect to OKX Demo',
        [apiKey, apiSecret, passphrase],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkKrakenDemo(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'kraken_demo' as const,
    kind: 'paper' as const,
    name: 'Kraken Futures Demo',
    assets: 'Crypto Futures & Perps',
    endpoint: 'demo-futures.kraken.com',
    portalUrl: 'https://demo-futures.kraken.com/',
    envKeys: ['KRAKEN_DEMO_API_KEY', 'KRAKEN_DEMO_API_SECRET'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.KRAKEN_DEMO_API_KEY || '').trim();
  const apiSecret = (process.env.KRAKEN_DEMO_API_SECRET || '').trim();
  if (!apiKey || !apiSecret) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const endpointPath = '/api/v3/accounts';
    const nonce = String(Date.now());
    const hash = crypto.createHash('sha256').update(`${nonce}${endpointPath}`).digest();
    const secretBuf = Buffer.from(apiSecret, 'base64');
    const auth = crypto.createHmac('sha512', secretBuf).update(hash).digest('base64');

    const url = new URL(`/derivatives${endpointPath}`, KRAKEN_DEMO_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        APIKey: apiKey,
        Nonce: nonce,
        Authent: auth,
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      result?: string;
      error?: string;
      accounts?: {flex?: {currencies?: Record<string, {quantity?: number}>}};
    };
    if (!response.ok || json.result === 'error') {
      throw new Error(json.error || `Kraken Demo HTTP ${response.status}`);
    }
    const currencies = json.accounts?.flex?.currencies ?? {};
    const balances = Object.entries(currencies)
      .map(([asset, info]) => ({asset, free: Number(info?.quantity || 0), locked: 0}))
      .filter((b) => Number.isFinite(b.free) && b.free > 0)
      .slice(0, 6);
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Unable to connect to Kraken Demo',
        [apiKey, apiSecret],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkDeribitTestnet(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'deribit_testnet' as const,
    kind: 'paper' as const,
    name: 'Deribit Testnet',
    assets: 'Crypto Futures & Options',
    endpoint: 'test.deribit.com',
    portalUrl: 'https://test.deribit.com/',
    envKeys: ['DERIBIT_TESTNET_CLIENT_ID', 'DERIBIT_TESTNET_CLIENT_SECRET'],
    checkedAt: Date.now(),
  };
  const clientId = (process.env.DERIBIT_TESTNET_CLIENT_ID || '').trim();
  const clientSecret = (process.env.DERIBIT_TESTNET_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const authUrl = new URL('/api/v2/public/auth', DERIBIT_TESTNET_BASE);
    authUrl.searchParams.set('grant_type', 'client_credentials');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('client_secret', clientSecret);
    const authRes = await fetch(authUrl, {
      signal: controller.signal,
      headers: {Accept: 'application/json'},
    });
    const authJson = (await authRes.json().catch(() => ({}))) as {
      result?: {access_token?: string};
      error?: {message?: string};
    };
    if (!authRes.ok || !authJson.result?.access_token) {
      throw new Error(authJson.error?.message || `Deribit HTTP ${authRes.status}`);
    }

    const acctUrl = new URL('/api/v2/private/get_account_summary', DERIBIT_TESTNET_BASE);
    acctUrl.searchParams.set('currency', 'BTC');
    const acctRes = await fetch(acctUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${authJson.result.access_token}`,
      },
    });
    const acctJson = (await acctRes.json().catch(() => ({}))) as {
      result?: {currency?: string; available_funds?: number; equity?: number};
    };
    const balances = acctJson.result
      ? [
          {
            asset: String(acctJson.result.currency || 'BTC'),
            free: Number(acctJson.result.available_funds || 0),
            locked: 0,
          },
        ]
      : [];
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Unable to connect to Deribit Testnet',
        [clientId, clientSecret],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkTwelveDataApi(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'twelvedata_api' as const,
    kind: 'data' as const,
    name: 'Twelve Data API',
    assets: 'Stocks, Forex, Gold & Silver',
    endpoint: 'api.twelvedata.com',
    portalUrl: 'https://twelvedata.com/',
    envKeys: ['TWELVE_DATA_API_KEY'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.TWELVE_DATA_API_KEY || '').trim();
  if (!apiKey) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/api_usage', TWELVE_DATA_BASE);
    url.searchParams.set('apikey', apiKey);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {Accept: 'application/json'},
    });
    const json = (await response.json().catch(() => ({}))) as {
      status?: string;
      message?: string;
      current_usage?: number;
      plan_limit?: number;
    };
    if (!response.ok || json.status === 'error') {
      throw new Error(json.message || `Twelve Data HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: false,
      hint: `Key verified (${json.current_usage ?? 0} / ${json.plan_limit ?? '—'} calls used)`,
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Invalid Twelve Data API key',
        [apiKey],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkFinnhubApi(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'finnhub_api' as const,
    kind: 'data' as const,
    name: 'Finnhub API',
    assets: 'Stocks, ETFs, Forex & Crypto',
    endpoint: 'finnhub.io',
    portalUrl: 'https://finnhub.io/',
    envKeys: ['FINNHUB_API_KEY'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.FINNHUB_API_KEY || '').trim();
  if (!apiKey) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/api/v1/quote', FINNHUB_BASE);
    url.searchParams.set('symbol', 'AAPL');
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {Accept: 'application/json', 'X-Finnhub-Token': apiKey},
    });
    const json = (await response.json().catch(() => ({}))) as {c?: number; error?: string};
    if (!response.ok || json.error) {
      throw new Error(response.status === 401 ? 'Invalid Finnhub API key' : json.error || `Finnhub HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: false,
      hint: Number.isFinite(json.c) && (json.c ?? 0) > 0 ? `Key verified (AAPL $${Number(json.c).toFixed(2)})` : 'Key verified',
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Invalid Finnhub API key',
        [apiKey],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkPolygonApi(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'polygon_api' as const,
    kind: 'data' as const,
    name: 'Polygon.io API',
    assets: 'US Stocks, Options & Forex',
    endpoint: 'api.polygon.io',
    portalUrl: 'https://polygon.io/',
    envKeys: ['POLYGON_API_KEY'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.POLYGON_API_KEY || '').trim();
  if (!apiKey) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/v3/reference/tickers', POLYGON_BASE);
    url.searchParams.set('limit', '1');
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {Accept: 'application/json', Authorization: `Bearer ${apiKey}`},
    });
    const json = (await response.json().catch(() => ({}))) as {status?: string; error?: string};
    if (!response.ok || json.status === 'ERROR') {
      throw new Error(response.status === 401 ? 'Invalid Polygon API key' : json.error || `Polygon HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: false,
      hint: 'Key verified (read-only market data)',
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Invalid Polygon API key',
        [apiKey],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkCoinbaseSandbox(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'coinbase_sandbox' as const,
    kind: 'paper' as const,
    name: 'Coinbase Sandbox',
    assets: 'Crypto Spot Pairs',
    endpoint: 'api-public.sandbox.exchange.coinbase.com',
    portalUrl: 'https://public.sandbox.exchange.coinbase.com/',
    envKeys: ['COINBASE_SANDBOX_API_KEY', 'COINBASE_SANDBOX_API_SECRET'],
    checkedAt: Date.now(),
  };
  const key = (process.env.COINBASE_SANDBOX_API_KEY || '').trim();
  const secret = (process.env.COINBASE_SANDBOX_API_SECRET || '').trim();
  if (!key || !secret) return {...base, configured: false};
  return {
    ...base,
    configured: true,
    connected: true,
    canTrade: false,
    hint: 'Sandbox keys detected (study mode; passphrase required for legacy Exchange API auth)',
  };
}

async function checkBitgetDemo(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'bitget_demo' as const,
    kind: 'paper' as const,
    name: 'Bitget Demo Trading',
    assets: 'Crypto Spot & Futures',
    endpoint: 'api.bitget.com (paptrading)',
    portalUrl: 'https://www.bitget.com/',
    envKeys: ['BITGET_DEMO_API_KEY', 'BITGET_DEMO_API_SECRET', 'BITGET_DEMO_PASSPHRASE'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.BITGET_DEMO_API_KEY || '').trim();
  const secret = (process.env.BITGET_DEMO_API_SECRET || '').trim();
  const passphrase = (process.env.BITGET_DEMO_PASSPHRASE || '').trim();
  if (!apiKey || !secret || !passphrase) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const timestamp = String(Date.now());
    const requestPath = '/api/v2/spot/account/assets';
    const prehash = `${timestamp}GET${requestPath}`;
    const sign = crypto.createHmac('sha256', secret).update(prehash).digest('base64');
    const url = new URL(requestPath, BITGET_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'ACCESS-KEY': apiKey,
        'ACCESS-SIGN': sign,
        'ACCESS-TIMESTAMP': timestamp,
        'ACCESS-PASSPHRASE': passphrase,
        paptrading: '1',
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      code?: string;
      msg?: string;
      data?: Array<{coin?: string; available?: string; locked?: string}>;
    };
    if (!response.ok || (json.code && json.code !== '00000')) {
      throw new Error(json.msg || `Bitget HTTP ${response.status}`);
    }
    const balances = (Array.isArray(json.data) ? json.data : [])
      .map((b) => ({
        asset: String(b.coin || ''),
        free: Number(b.available || 0),
        locked: Number(b.locked || 0),
      }))
      .filter((b) => b.asset && (b.free > 0 || b.locked > 0))
      .slice(0, 6);
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Bitget Demo auth failed',
        [apiKey, secret, passphrase],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkKucoinSandbox(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'kucoin_sandbox' as const,
    kind: 'paper' as const,
    name: 'KuCoin Sandbox',
    assets: 'Crypto Spot & Futures',
    endpoint: 'openapi-sandbox.kucoin.com',
    portalUrl: 'https://sandbox.kucoin.com/',
    envKeys: ['KUCOIN_SANDBOX_API_KEY', 'KUCOIN_SANDBOX_API_SECRET', 'KUCOIN_SANDBOX_PASSPHRASE'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.KUCOIN_SANDBOX_API_KEY || '').trim();
  const secret = (process.env.KUCOIN_SANDBOX_API_SECRET || '').trim();
  const passphrase = (process.env.KUCOIN_SANDBOX_PASSPHRASE || '').trim();
  if (!apiKey || !secret || !passphrase) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const timestamp = String(Date.now());
    const requestPath = '/api/v1/accounts';
    const sign = crypto.createHmac('sha256', secret).update(`${timestamp}GET${requestPath}`).digest('base64');
    const signedPass = crypto.createHmac('sha256', secret).update(passphrase).digest('base64');
    const url = new URL(requestPath, KUCOIN_SANDBOX_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'KC-API-KEY': apiKey,
        'KC-API-SIGN': sign,
        'KC-API-TIMESTAMP': timestamp,
        'KC-API-PASSPHRASE': signedPass,
        'KC-API-KEY-VERSION': '2',
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      code?: string;
      msg?: string;
      data?: Array<{currency?: string; available?: string; holds?: string}>;
    };
    if (!response.ok || (json.code && json.code !== '200000')) {
      throw new Error(json.msg || `KuCoin HTTP ${response.status}`);
    }
    const balances = (Array.isArray(json.data) ? json.data : [])
      .map((b) => ({
        asset: String(b.currency || ''),
        free: Number(b.available || 0),
        locked: Number(b.holds || 0),
      }))
      .filter((b) => b.asset && (b.free > 0 || b.locked > 0))
      .slice(0, 6);
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'KuCoin Sandbox auth failed',
        [apiKey, secret, passphrase],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkGateioTestnet(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'gateio_testnet' as const,
    kind: 'paper' as const,
    name: 'Gate.io Testnet',
    assets: 'Crypto Perpetuals & Spot',
    endpoint: 'fx-api-testnet.gateio.ws',
    portalUrl: 'https://www.gate.io/testnet',
    envKeys: ['GATEIO_TESTNET_API_KEY', 'GATEIO_TESTNET_API_SECRET'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.GATEIO_TESTNET_API_KEY || '').trim();
  const secret = (process.env.GATEIO_TESTNET_API_SECRET || '').trim();
  if (!apiKey || !secret) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const ts = String(Math.floor(Date.now() / 1000));
    const reqPath = '/api/v4/futures/usdt/accounts';
    const bodyHash = crypto.createHash('sha512').update('').digest('hex');
    const sigPayload = `GET\n${reqPath}\n\n${bodyHash}\n${ts}`;
    const sign = crypto.createHmac('sha512', secret).update(sigPayload).digest('hex');
    const url = new URL(reqPath, GATEIO_TESTNET_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        KEY: apiKey,
        Timestamp: ts,
        SIGN: sign,
      },
    });
    const json = (await response.json().catch(() => ({}))) as {
      currency?: string;
      available?: string;
      message?: string;
    };
    if (!response.ok) {
      throw new Error(json.message || `Gate.io HTTP ${response.status}`);
    }
    const balances =
      json.currency
        ? [{asset: json.currency, free: Number(json.available || 0), locked: 0}]
        : [];
    return {...base, configured: true, connected: true, canTrade: true, balances};
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Gate.io Testnet auth failed',
        [apiKey, secret],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkTradierSandbox(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'tradier_sandbox' as const,
    kind: 'paper' as const,
    name: 'Tradier Sandbox',
    assets: 'US Stocks, ETFs & Options',
    endpoint: 'sandbox.tradier.com',
    portalUrl: 'https://developer.tradier.com/',
    envKeys: ['TRADIER_SANDBOX_ACCESS_TOKEN'],
    checkedAt: Date.now(),
  };
  const token = (process.env.TRADIER_SANDBOX_ACCESS_TOKEN || '').trim();
  if (!token) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/v1/user/profile', TRADIER_SANDBOX_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {Accept: 'application/json', Authorization: `Bearer ${token}`},
    });
    if (!response.ok) {
      throw new Error(response.status === 401 ? 'Invalid Tradier sandbox token' : `Tradier HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: true,
      hint: 'Tradier sandbox profile verified',
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Tradier Sandbox auth failed',
        [token],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkIgDemo(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'ig_demo' as const,
    kind: 'paper' as const,
    name: 'IG Demo',
    assets: 'Forex, Indices, Gold & Oil CFDs',
    endpoint: 'demo-api.ig.com',
    portalUrl: 'https://labs.ig.com/',
    envKeys: ['IG_DEMO_API_KEY', 'IG_DEMO_IDENTIFIER', 'IG_DEMO_PASSWORD'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.IG_DEMO_API_KEY || '').trim();
  const identifier = (process.env.IG_DEMO_IDENTIFIER || '').trim();
  const password = (process.env.IG_DEMO_PASSWORD || '').trim();
  if (!apiKey || !identifier || !password) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/gateway/deal/session', IG_DEMO_BASE);
    const response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Accept: 'application/json; charset=UTF-8',
        'Content-Type': 'application/json; charset=UTF-8',
        'X-IG-API-KEY': apiKey,
        Version: '2',
      },
      body: JSON.stringify({identifier, password}),
    });
    const json = (await response.json().catch(() => ({}))) as {
      errorCode?: string;
      accountInfo?: {available?: number; balance?: number};
      currencyIsoCode?: string;
    };
    if (!response.ok || json.errorCode) {
      throw new Error(json.errorCode || `IG Demo HTTP ${response.status}`);
    }
    const bal = Number(json.accountInfo?.available ?? json.accountInfo?.balance ?? 0);
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: true,
      balances: bal > 0 ? [{asset: json.currencyIsoCode || 'USD', free: bal, locked: 0}] : [],
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'IG Demo auth failed',
        [apiKey, identifier, password],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkCapitalDemo(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'capital_demo' as const,
    kind: 'paper' as const,
    name: 'Capital.com Demo',
    assets: 'Gold, Forex, Crypto & Indices',
    endpoint: 'demo-api-capital.backend-capital.com',
    portalUrl: 'https://capital.com/',
    envKeys: ['CAPITAL_DEMO_API_KEY', 'CAPITAL_DEMO_EMAIL', 'CAPITAL_DEMO_PASSWORD'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.CAPITAL_DEMO_API_KEY || '').trim();
  const identifier = (process.env.CAPITAL_DEMO_EMAIL || '').trim();
  const password = (process.env.CAPITAL_DEMO_PASSWORD || '').trim();
  if (!apiKey || !identifier || !password) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/api/v1/session', CAPITAL_DEMO_BASE);
    const response = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-CAP-API-KEY': apiKey,
      },
      body: JSON.stringify({identifier, password, encryptedPassword: false}),
    });
    const json = (await response.json().catch(() => ({}))) as {
      errorCode?: string;
      accountInfo?: {available?: number; balance?: number};
      currencyIsoCode?: string;
    };
    if (!response.ok || json.errorCode) {
      throw new Error(json.errorCode || `Capital.com HTTP ${response.status}`);
    }
    const bal = Number(json.accountInfo?.available ?? json.accountInfo?.balance ?? 0);
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: true,
      balances: bal > 0 ? [{asset: json.currencyIsoCode || 'USD', free: bal, locked: 0}] : [],
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Capital.com Demo auth failed',
        [apiKey, identifier, password],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkAlphaVantageApi(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'alphavantage_api' as const,
    kind: 'data' as const,
    name: 'Alpha Vantage API',
    assets: 'Stocks, Forex, Crypto & Indicators',
    endpoint: 'www.alphavantage.co',
    portalUrl: 'https://www.alphavantage.co/',
    envKeys: ['ALPHA_VANTAGE_API_KEY'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.ALPHA_VANTAGE_API_KEY || '').trim();
  if (!apiKey) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/query', ALPHA_VANTAGE_BASE);
    url.searchParams.set('function', 'GLOBAL_QUOTE');
    url.searchParams.set('symbol', 'SPY');
    url.searchParams.set('apikey', apiKey);
    const response = await fetch(url, {signal: controller.signal, headers: {Accept: 'application/json'}});
    const json = (await response.json().catch(() => ({}))) as {
      'Error Message'?: string;
      Note?: string;
      'Global Quote'?: Record<string, string>;
    };
    if (!response.ok || json['Error Message']) {
      throw new Error(json['Error Message'] || `Alpha Vantage HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: false,
      hint: json.Note ? 'Key valid (free-tier rate limit active)' : 'Key verified (read-only market data)',
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Invalid Alpha Vantage API key',
        [apiKey],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkEodhdApi(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'eodhd_api' as const,
    kind: 'data' as const,
    name: 'EODHD API',
    assets: 'Global Stocks, ETFs, Forex & Indices',
    endpoint: 'eodhd.com',
    portalUrl: 'https://eodhd.com/',
    envKeys: ['EODHD_API_KEY'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.EODHD_API_KEY || '').trim();
  if (!apiKey) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/api/real-time/AAPL.US', EODHD_BASE);
    url.searchParams.set('api_token', apiKey);
    url.searchParams.set('fmt', 'json');
    const response = await fetch(url, {signal: controller.signal, headers: {Accept: 'application/json'}});
    if (!response.ok) {
      throw new Error(response.status === 401 || response.status === 403 ? 'Invalid EODHD API key' : `EODHD HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: false,
      hint: 'Key verified (read-only market data)',
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Invalid EODHD API key',
        [apiKey],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function checkTiingoApi(): Promise<BrokerStatusPayload> {
  const base = {
    id: 'tiingo_api' as const,
    kind: 'data' as const,
    name: 'Tiingo API',
    assets: 'US Stocks, ETFs, Crypto & Forex',
    endpoint: 'api.tiingo.com',
    portalUrl: 'https://www.tiingo.com/',
    envKeys: ['TIINGO_API_KEY'],
    checkedAt: Date.now(),
  };
  const apiKey = (process.env.TIINGO_API_KEY || '').trim();
  if (!apiKey) return {...base, configured: false};

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = new URL('/api/test', TIINGO_BASE);
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {Accept: 'application/json', Authorization: `Token ${apiKey}`},
    });
    if (!response.ok) {
      throw new Error(response.status === 401 || response.status === 403 ? 'Invalid Tiingo API key' : `Tiingo HTTP ${response.status}`);
    }
    return {
      ...base,
      configured: true,
      connected: true,
      canTrade: false,
      hint: 'Key verified (read-only market data)',
    };
  } catch (error) {
    return {
      ...base,
      configured: true,
      connected: false,
      error: cleanErrorMsg(
        error instanceof Error ? error.message : '',
        'Invalid Tiingo API key',
        [apiKey],
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function handlePricesBatch(rawSymbols: string) {
  const uniqueSymbols = Array.from(
    new Set(
      rawSymbols
        .split(',')
        .map((item) => normalizeGenericSymbol(item))
        .filter((item): item is string => Boolean(item)),
    ),
  ).slice(0, 60);

  const prices: Record<string, number> = {};
  const errors: Record<string, string> = {};
  const now = Date.now();
  const missingBinance: string[] = [];
  const missingYahoo: string[] = [];

  for (const sym of uniqueSymbols) {
    const cached = priceCache.get(sym);
    if (cached && cached.expiresAt > now) {
      prices[sym] = cached.value;
    } else if (isBinanceSymbol(sym)) {
      missingBinance.push(sym);
    } else {
      missingYahoo.push(sym);
    }
  }

  const tasks: Promise<void>[] = [];

  if (missingBinance.length > 0) {
    tasks.push(
      (async () => {
        let batchOk = false;
        try {
          const batch = await fetchFromBinance<Array<{symbol: string; price: string}>>(
            `/api/v3/ticker/price?symbols=${encodeURIComponent(JSON.stringify(missingBinance))}`,
          );
          if (Array.isArray(batch)) {
            const exp = Date.now() + PRICE_TTL_MS;
            for (const item of batch) {
              const s = normalizeBinanceSymbol(item.symbol);
              const val = Number(item.price);
              if (s && Number.isFinite(val) && val > 0) {
                prices[s] = val;
                priceCache.set(s, {value: val, expiresAt: exp});
              }
            }
            pruneCache(priceCache, Date.now());
            batchOk = true;
          }
        } catch {
          // Fall back to individual fetches if any symbol is invalid
        }
        if (!batchOk) {
          await Promise.all(
            missingBinance.map(async (s) => {
              try {
                prices[s] = await getCachedPrice(s);
              } catch (err) {
                errors[s] = err instanceof Error ? err.message : 'Unavailable';
              }
            }),
          );
        }
      })(),
    );
  }

  if (missingYahoo.length > 0) {
    tasks.push(
      Promise.all(
        missingYahoo.map(async (s) => {
          try {
            prices[s] = await getCachedPrice(s);
          } catch (err) {
            errors[s] = err instanceof Error ? err.message : 'Unavailable';
          }
        }),
      ).then(() => undefined),
    );
  }

  await Promise.all(tasks);
  return {prices, errors, timestamp: Date.now()};
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok', providers: ['binance-public', 'yahoo-finance'], timestamp: Date.now()});
  });

  // Unified multi-asset routes (crypto, gold/silver/commodities, global stocks)
  app.get('/api/market/price', async (req, res) => {
    const symbol = normalizeGenericSymbol(req.query.symbol);
    if (!symbol) {
      res.status(400).json({error: 'Invalid symbol format'});
      return;
    }
    try {
      const price = await getCachedPrice(symbol);
      res.json({symbol, price, provider: isBinanceSymbol(symbol) ? 'binance' : 'yahoo', timestamp: Date.now()});
    } catch (error) {
      res.status(502).json({error: error instanceof Error ? error.message : 'Unable to fetch price'});
    }
  });

  app.get('/api/market/prices', async (req, res) => {
    const rawSymbols = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const result = await handlePricesBatch(rawSymbols);
    res.json(result);
  });

  app.get('/api/market/klines', async (req, res) => {
    const symbol = normalizeGenericSymbol(req.query.symbol);
    if (!symbol) {
      res.status(400).json({error: 'Invalid symbol format'});
      return;
    }
    const interval = normalizeInterval(req.query.interval);
    const limit = normalizeLimit(req.query.limit);
    try {
      const rows = await getCachedKlines(symbol, interval, limit);
      const candles = rows.map((k) => ({t: k[0], o: k[1], h: k[2], l: k[3], c: k[4], v: k[5]}));
      res.json({symbol, interval, provider: isBinanceSymbol(symbol) ? 'binance' : 'yahoo', candles, timestamp: Date.now()});
    } catch (error) {
      res.status(502).json({error: error instanceof Error ? error.message : 'Unable to fetch candles'});
    }
  });

  // Live catalog of active Binance Spot USDT/USDC/FDUSD pairs (cached 30m)
  let catalogCache: {
    expiresAt: number;
    instruments: Array<{
      symbol: string;
      name: string;
      category: 'crypto';
      provider: 'binance';
      unit: string;
    }>;
  } | null = null;
  let catalogInflight: Promise<
    Array<{symbol: string; name: string; category: 'crypto'; provider: 'binance'; unit: string}>
  > | null = null;

  app.get('/api/market/catalog', async (_req, res) => {
    const now = Date.now();
    if (catalogCache && catalogCache.expiresAt > now) {
      res.json({instruments: catalogCache.instruments, cached: true, timestamp: now});
      return;
    }
    try {
      if (!catalogInflight) {
        catalogInflight = (async () => {
          const info = await fetchFromBinance<{
            symbols?: Array<{
              symbol?: string;
              baseAsset?: string;
              quoteAsset?: string;
              status?: string;
              isSpotTradingAllowed?: boolean;
            }>;
          }>('/api/v3/exchangeInfo?permissions=SPOT');

          const rows = Array.isArray(info.symbols) ? info.symbols : [];
          const out: Array<{
            symbol: string;
            name: string;
            category: 'crypto';
            provider: 'binance';
            unit: string;
          }> = [];
          const seen = new Set<string>();
          const quotePriority: Record<string, number> = {USDT: 0, USDC: 1, FDUSD: 2};

          const filtered = rows
            .filter(
              (s) =>
                s &&
                s.status === 'TRADING' &&
                s.isSpotTradingAllowed !== false &&
                typeof s.symbol === 'string' &&
                typeof s.baseAsset === 'string' &&
                typeof s.quoteAsset === 'string' &&
                s.quoteAsset in quotePriority &&
                BINANCE_SYMBOL_PATTERN.test(s.symbol),
            )
            .sort((a, b) => (quotePriority[a.quoteAsset!] ?? 9) - (quotePriority[b.quoteAsset!] ?? 9));

          for (const s of filtered) {
            const sym = s.symbol!.toUpperCase();
            if (seen.has(sym)) continue;
            seen.add(sym);
            out.push({
              symbol: sym,
              name: `${s.baseAsset} / ${s.quoteAsset}`,
              category: 'crypto',
              provider: 'binance',
              unit: s.baseAsset!,
            });
            if (out.length >= 750) break;
          }
          catalogCache = {instruments: out, expiresAt: Date.now() + 30 * 60 * 1000};
          return out;
        })().finally(() => {
          catalogInflight = null;
        });
      }
      const instruments = await catalogInflight;
      res.json({instruments, cached: false, timestamp: Date.now()});
    } catch (error) {
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to fetch live exchange catalog',
      });
    }
  });

  // Legacy /api/binance/* aliases for backward compatibility
  app.get('/api/binance/price', async (req, res) => {
    const symbol = normalizeBinanceSymbol(req.query.symbol);
    if (!symbol) {
      res.status(400).json({error: 'Invalid symbol format'});
      return;
    }
    try {
      const price = await getCachedPrice(symbol);
      res.json({symbol, price, timestamp: Date.now()});
    } catch (error) {
      res.status(502).json({error: error instanceof Error ? error.message : 'Unable to fetch price'});
    }
  });

  app.get('/api/binance/prices', async (req, res) => {
    const rawSymbols = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const result = await handlePricesBatch(rawSymbols);
    res.json(result);
  });

  app.get('/api/binance/klines', async (req, res) => {
    const symbol = normalizeBinanceSymbol(req.query.symbol);
    if (!symbol) {
      res.status(400).json({error: 'Invalid symbol format'});
      return;
    }
    const interval = normalizeInterval(req.query.interval);
    const limit = normalizeLimit(req.query.limit);
    try {
      const rows = await getCachedKlines(symbol, interval, limit);
      const candles = rows.map((k) => ({t: k[0], o: k[1], h: k[2], l: k[3], c: k[4], v: k[5]}));
      res.json({symbol, interval, candles, timestamp: Date.now()});
    } catch (error) {
      res.status(502).json({error: error instanceof Error ? error.message : 'Unable to fetch candles'});
    }
  });

  // Multi-broker sandbox/testnet & single-key market-data status hub
  app.get('/api/brokers/status', async (_req, res) => {
    const brokers = await Promise.all([
      checkBinanceTestnet(),
      checkAlpacaPaper(),
      checkOandaPractice(),
      checkBybitTestnet(),
      checkOkxDemo(),
      checkKrakenDemo(),
      checkDeribitTestnet(),
      checkCoinbaseSandbox(),
      checkBitgetDemo(),
      checkKucoinSandbox(),
      checkGateioTestnet(),
      checkTradierSandbox(),
      checkIgDemo(),
      checkCapitalDemo(),
      checkTwelveDataApi(),
      checkFinnhubApi(),
      checkPolygonApi(),
      checkAlphaVantageApi(),
      checkEodhdApi(),
      checkTiingoApi(),
    ]);
    res.json({brokers, timestamp: Date.now()});
  });

  app.get('/api/testnet/status', async (_req, res) => {
    const binance = await checkBinanceTestnet();
    res.json({
      configured: binance.configured,
      connected: binance.connected,
      endpoint: BINANCE_TESTNET_BASE,
      canTrade: binance.canTrade,
      balances: binance.balances,
      error: binance.error,
      checkedAt: binance.checkedAt,
    });
  });

  app.post('/api/testnet/order', async (req, res) => {
    if (!getBinanceTestnetCreds()) {
      res.status(400).json({error: 'Configure BINANCE_TESTNET_API_KEY and BINANCE_TESTNET_API_SECRET in Secrets first.'});
      return;
    }
    const symbol = normalizeBinanceSymbol(req.body?.symbol);
    const rawSide = String(req.body?.side || '').toUpperCase();
    const quoteOrderQty = Number(req.body?.quoteOrderQty);

    if (!symbol) {
      res.status(400).json({error: 'Binance Spot Testnet only accepts USDT spot symbols (e.g. BTCUSDT).'});
      return;
    }
    if (rawSide !== 'BUY' && rawSide !== 'SELL') {
      res.status(400).json({error: 'Order side must be BUY or SELL.'});
      return;
    }
    if (!Number.isFinite(quoteOrderQty) || quoteOrderQty < 5 || quoteOrderQty > 10000) {
      res.status(400).json({error: 'Testnet quote order amount must be between 5 and 10,000 USDT.'});
      return;
    }

    try {
      const order = await callBinanceTestnetSigned<{
        orderId: number;
        symbol: string;
        side: string;
        status: string;
        executedQty: string;
      }>('POST', '/api/v3/order', {
        symbol,
        side: rawSide,
        type: 'MARKET',
        quoteOrderQty: Number(quoteOrderQty.toFixed(2)),
      });
      res.json({
        orderId: order.orderId,
        symbol: order.symbol,
        side: order.side,
        status: order.status,
        executedQty: order.executedQty,
      });
    } catch (error) {
      res.status(502).json({error: error instanceof Error ? error.message : 'Testnet order failed.'});
    }
  });

  // ---------------------------------------------------------------------------
  // Server-side Gemini AI Trading Copilot (learning from history & co-trading)
  // ---------------------------------------------------------------------------
  const getGeminiClient = (): GoogleGenAI | null => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    });
  };

  const formatGeminiError = (err: unknown): {status: number; message: string} => {
    const raw = err instanceof Error ? err.message : String(err || 'Gemini API error');
    const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
    const safe = cleanErrorMsg(raw, 'Gemini request failed.', geminiKey ? [geminiKey] : []);
    if (/API_KEY_INVALID|invalid api key|PERMISSION_DENIED|403/i.test(safe)) {
      return {
        status: 403,
        message: 'Gemini API key rejected. Please check GEMINI_API_KEY in Settings > Secrets.',
      };
    }
    if (/RESOURCE_EXHAUSTED|429|quota/i.test(safe)) {
      return {
        status: 429,
        message: 'Gemini API quota reached. Wait a moment or check your billing tier in Settings > Secrets.',
      };
    }
    return {status: 502, message: safe || 'Gemini request failed.'};
  };

  const ALLOWED_BOT_MODES = new Set(['SUPER', 'AGGRESSIVE', 'BALANCED', 'FOCUS']);
  const ALLOWED_PRESETS = new Set(['QUANT_MTF', 'PRO_TREND', 'SCALP_MOMENTUM', 'SWING_REVERSION', 'CLASSIC']);
  const ALLOWED_SIZING = new Set(['risk', 'lot', 'fixed', 'kelly']);
  const ALLOWED_SLTP = new Set(['pct', 'atr']);
  const ALLOWED_TF = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M']);

  const clampNum = (v: unknown, min: number, max: number): number | undefined => {
    const n = Number(v);
    if (!Number.isFinite(n)) return undefined;
    return Math.max(min, Math.min(max, n));
  };

  const sanitizeAiAction = (raw: unknown): Record<string, unknown> | null => {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const type = String(obj.type || '');
    const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 80) : '';
    const note = typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim().slice(0, 200) : undefined;

    if (type === 'OPEN_PAPER_TRADE') {
      const symbol = normalizeGenericSymbol(obj.symbol);
      const side = String(obj.side || '').toUpperCase();
      if (!symbol || (side !== 'BUY' && side !== 'SELL')) return null;
      return {
        type,
        label: label || `Paper ${side} ${symbol}`,
        symbol,
        side,
        ...(note ? {note} : {}),
      };
    }
    if (type === 'CLOSE_POSITION' || type === 'SWITCH_SYMBOL') {
      const symbol = normalizeGenericSymbol(obj.symbol);
      if (!symbol) return null;
      return {
        type,
        label: label || (type === 'CLOSE_POSITION' ? `Close ${symbol}` : `Open ${symbol} chart`),
        symbol,
        ...(note ? {note} : {}),
      };
    }
    if (type === 'SET_SCANNER') {
      if (typeof obj.enabled !== 'boolean') return null;
      return {
        type,
        label: label || (obj.enabled ? 'Start live scanner' : 'Stop scanner'),
        enabled: obj.enabled,
        ...(note ? {note} : {}),
      };
    }
    if (type === 'UPDATE_SETTINGS') {
      const src = (obj.patch && typeof obj.patch === 'object' ? obj.patch : {}) as Record<string, unknown>;
      const patch: Record<string, unknown> = {};
      if (typeof src.botMode === 'string' && ALLOWED_BOT_MODES.has(src.botMode)) patch.botMode = src.botMode;
      if (typeof src.strategyPreset === 'string' && ALLOWED_PRESETS.has(src.strategyPreset)) patch.strategyPreset = src.strategyPreset;
      if (typeof src.sizingMode === 'string' && ALLOWED_SIZING.has(src.sizingMode)) patch.sizingMode = src.sizingMode;
      if (typeof src.slTpMode === 'string' && ALLOWED_SLTP.has(src.slTpMode)) patch.slTpMode = src.slTpMode;
      if (typeof src.timeframe === 'string' && ALLOWED_TF.has(src.timeframe)) patch.timeframe = src.timeframe;
      const numBounds: Array<[string, number, number, boolean]> = [
        ['tp', 0.1, 25, false],
        ['sl', 0.1, 15, false],
        ['atrTpMult', 0.5, 10, false],
        ['atrSlMult', 0.5, 6, false],
        ['breakEvenTrigger', 0, 20, false],
        ['trailingStop', 0, 20, false],
        ['risk', 0.1, 2, false],
        ['lotSize', 0.000001, 100000, false],
        ['fixedMargin', 5, 100000, false],
        ['maxOrder', 5, 100000, false],
        ['maxPositions', 1, 18, true],
        ['entryCooldownSec', 0, 3600, true],
        ['dailyLossLimitPct', 0, 50, false],
        ['maxLossStreak', 0, 20, true],
      ];
      for (const [k, min, max, isInt] of numBounds) {
        if (src[k] !== undefined && src[k] !== null) {
          const val = clampNum(src[k], min, max);
          if (val !== undefined) patch[k] = isInt ? Math.round(val) : Number(val.toFixed(4));
        }
      }
      if (typeof src.mtfConfirm === 'boolean') patch.mtfConfirm = src.mtfConfirm;
      if (typeof src.autoTrade === 'boolean') patch.autoTrade = src.autoTrade;
      if (typeof src.aiCoTrade === 'boolean') patch.aiCoTrade = src.aiCoTrade;
      if (Object.keys(patch).length === 0) return null;
      return {
        type,
        label: label || 'Apply recommended settings',
        patch,
        ...(note ? {note} : {}),
      };
    }
    return null;
  };

  app.post('/api/ai/chat', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI Copilot.',
      });
      return;
    }
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : '';
    if (!message) {
      res.status(400).json({error: 'Message is required.'});
      return;
    }
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
    const snapshot = req.body?.snapshot && typeof req.body.snapshot === 'object' ? req.body.snapshot : {};

    const transcript = rawHistory
      .filter((m: unknown) => m && typeof m === 'object')
      .map((m: {role?: string; text?: string}) =>
        `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${String(m.text || '').slice(0, 600)}`,
      )
      .join('\n');

    const prompt = [
      'LIVE TERMINAL SNAPSHOT (JSON):',
      JSON.stringify(snapshot).slice(0, 9000),
      transcript ? `\nRECENT CONVERSATION:\n${transcript}` : '',
      `\nUSER MESSAGE:\n${message}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are the MR.BOT PRO 6.1 AI Trading Copilot & Quant Risk Manager. ' +
          'You oversee the entire paper-trading terminal: active chart & indicators, empirical candlestick pattern recognition (26 formations evaluated over the next 5-10 closed bars with win rate, avg move, MFE/MAE, and sample count n), cross-market learned candle memory, quant regime (TRENDING_BULL, TRENDING_BEAR, SQUEEZE, HIGH_VOL_CHOP, RANGING), SMC liquidity sweeps/FVG, order-flow delta, scanner setups, open positions, risk circuit breakers, and trade history. ' +
          'CRITICAL RULES: (1) Paper/simulated trading ONLY—never claim certainty or guaranteed profits. Frame next 5-10 candle outlooks strictly as historical probability & scenario estimates. (2) Learn directly from the user\'s closed trade history and empirical candle stats, flagging low sample sizes (n < 3) honestly. (3) Whenever reporting open/running positions, ALWAYS mention each trade\'s side, symbol, lot size (`lotSize` / `lotDetail`), qty, entry, live price, and floating P/L. (4) Keep reply crisp, direct, and plain-language (max ~155 words) with concrete numbers from the snapshot. ' +
          '(5) Propose optional one-tap actions ONLY when genuinely helpful using exact allowed types: OPEN_PAPER_TRADE, CLOSE_POSITION, UPDATE_SETTINGS (with patch JSON object containing only valid keys), SET_SCANNER, SWITCH_SYMBOL. For UPDATE_SETTINGS, serialize patch inside patchJson as a JSON string. ' +
          '(6) Add 0-2 crisp newLessons if the trade history or candle-pattern statistics reveal a clear repeatable rule worth remembering.',
        input: prompt,
        generation_config: {thinking_level: 'low'},
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {type: 'string'},
              actions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: {type: 'string'},
                    label: {type: 'string'},
                    symbol: {type: 'string'},
                    side: {type: 'string'},
                    enabled: {type: 'boolean'},
                    patchJson: {type: 'string'},
                    note: {type: 'string'},
                  },
                  required: ['type', 'label'],
                },
              },
              newLessons: {
                type: 'array',
                items: {type: 'string'},
              },
              memorySummary: {type: 'string'},
            },
            required: ['reply', 'actions', 'newLessons'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({error: 'Empty response from Gemini.'});
        return;
      }
      const parsed = JSON.parse(rawText) as {
        reply?: string;
        actions?: Array<Record<string, unknown>>;
        newLessons?: unknown[];
        memorySummary?: string;
      };

      const sanitizedActions: Record<string, unknown>[] = [];
      for (const item of Array.isArray(parsed.actions) ? parsed.actions.slice(0, 5) : []) {
        const candidate: Record<string, unknown> = {...item};
        if (item.type === 'UPDATE_SETTINGS' && typeof item.patchJson === 'string') {
          try {
            candidate.patch = JSON.parse(item.patchJson);
          } catch {
            continue;
          }
        }
        const safe = sanitizeAiAction(candidate);
        if (safe) sanitizedActions.push(safe);
      }

      const newLessons = Array.isArray(parsed.newLessons)
        ? parsed.newLessons
            .filter((l): l is string => typeof l === 'string' && l.trim().length > 4)
            .map((l) => l.trim().slice(0, 160))
            .slice(0, 4)
        : [];

      res.json({
        reply: typeof parsed.reply === 'string' ? parsed.reply : 'Review complete.',
        actions: sanitizedActions,
        newLessons,
        memorySummary:
          typeof parsed.memorySummary === 'string' && parsed.memorySummary.trim()
            ? parsed.memorySummary.trim().slice(0, 300)
            : undefined,
      });
    } catch (err) {
      const {status, message: msg} = formatGeminiError(err);
      res.status(status).json({error: msg});
    }
  });

  app.post('/api/ai/learn', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI learning.',
      });
      return;
    }
    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a quantitative trading coach analyzing a trader\'s closed paper-trading history AND their accumulated empirical candlestick pattern statistics (next 5-10 closed bars hit rates, avg returns, MFE/MAE, sample counts). ' +
          'Extract 3 to 6 crisp, data-backed lessons combining trade history insights with reliable vs. failing candle patterns (mentioning specific symbols, sides, exit reasons, or named candle formations). ' +
          'Avoid generic cliches, flag low sample sizes honestly, and never guarantee profits. Optionally suggest conservative settings adjustments via patchJson inside suggestedAction (only UPDATE_SETTINGS).',
        input: `HISTORY & CANDLE-PATTERN LEARNING INPUT (JSON):\n${JSON.stringify(payload).slice(0, 10000)}`,
        generation_config: {thinking_level: 'low'},
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: {type: 'string'},
              lessons: {
                type: 'array',
                items: {type: 'string'},
              },
              suggestedLabel: {type: 'string'},
              suggestedPatchJson: {type: 'string'},
              suggestedNote: {type: 'string'},
            },
            required: ['summary', 'lessons'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({error: 'Empty response from Gemini.'});
        return;
      }
      const parsed = JSON.parse(rawText) as {
        summary?: string;
        lessons?: unknown[];
        suggestedLabel?: string;
        suggestedPatchJson?: string;
        suggestedNote?: string;
      };
      const lessons = Array.isArray(parsed.lessons)
        ? parsed.lessons
            .filter((l): l is string => typeof l === 'string' && l.trim().length > 4)
            .map((l) => l.trim().slice(0, 160))
            .slice(0, 8)
        : [];
      let suggestedAction: Record<string, unknown> | null = null;
      if (typeof parsed.suggestedPatchJson === 'string' && parsed.suggestedPatchJson.trim().startsWith('{')) {
        try {
          suggestedAction = sanitizeAiAction({
            type: 'UPDATE_SETTINGS',
            label: parsed.suggestedLabel || 'Apply history-tuned settings',
            patch: JSON.parse(parsed.suggestedPatchJson),
            note: parsed.suggestedNote,
          });
        } catch {
          suggestedAction = null;
        }
      }
      res.json({
        summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 320) : 'History review updated.',
        lessons,
        suggestedAction,
      });
    } catch (err) {
      const {status, message: msg} = formatGeminiError(err);
      res.status(status).json({error: msg});
    }
  });

  app.post('/api/ai/review-signal', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to use AI Co-Trade.',
      });
      return;
    }
    const payload = req.body && typeof req.body === 'object' ? req.body : {};
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a strict institutional AI trade gatekeeper running alongside an automated paper-trading scanner. ' +
          'Decide APPROVE or SKIP for the candidate setup based on its quant regime, higher-timeframe alignment, order-flow delta, SMC cues, live candlestick pattern 5-10 bar swing probability/reliability, and the trader\'s learned lessons from past mistakes. ' +
          'Be selective: SKIP setups that conflict with learned lessons, fight higher-timeframe trend, sit in HIGH_VOL_CHOP, oppose a reliable 2- or 3-bar candle reversal pattern, or repeat a losing symbol/side pattern. Keep reason under 24 words.',
        input: `CANDIDATE SETUP, CANDLE FORECAST & HISTORY CONTEXT (JSON):\n${JSON.stringify(payload).slice(0, 7000)}`,
        generation_config: {thinking_level: 'low'},
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              decision: {type: 'string', enum: ['APPROVE', 'SKIP']},
              confidence: {type: 'number'},
              reason: {type: 'string'},
              lessonApplied: {type: 'string'},
            },
            required: ['decision', 'confidence', 'reason', 'lessonApplied'],
          },
        },
      });
      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({error: 'Empty decision from Gemini.'});
        return;
      }
      const parsed = JSON.parse(rawText) as {
        decision?: string;
        confidence?: number;
        reason?: string;
        lessonApplied?: string;
      };
      const decision = parsed.decision === 'APPROVE' ? 'APPROVE' : 'SKIP';
      res.json({
        decision,
        confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 50))),
        reason: typeof parsed.reason === 'string' ? parsed.reason.trim().slice(0, 180) : 'Reviewed against rules.',
        lessonApplied:
          typeof parsed.lessonApplied === 'string' ? parsed.lessonApplied.trim().slice(0, 160) : '',
      });
    } catch (err) {
      const {status, message: msg} = formatGeminiError(err);
      res.status(status).json({error: msg});
    }
  });

  app.post('/api/ai/research', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable web research.',
      });
      return;
    }
    const symbol = typeof req.body?.symbol === 'string' ? req.body.symbol.trim().slice(0, 24) : 'BTCUSDT';
    const timeframe = typeof req.body?.timeframe === 'string' ? req.body.timeframe.trim().slice(0, 8) : '5m';
    const mode = req.body?.mode === 'strategy' ? 'strategy' : 'market';
    const topic =
      typeof req.body?.topic === 'string' && req.body.topic.trim()
        ? req.body.topic.trim().slice(0, 180)
        : mode === 'strategy'
          ? `proven ${symbol} ${timeframe} swing trading strategies from experienced price-action, SMC, breakout, and trend-following traders`
          : `${symbol} latest market catalysts, candlestick price action strategies, and risk management insights`;
    const activePattern =
      typeof req.body?.activePattern === 'string' ? req.body.activePattern.trim().slice(0, 60) : '';

    const prompt = [
      mode === 'strategy'
        ? `Search Google (including public trading playbooks, quant blogs, and public YouTube strategy breakdowns) to study how experienced traders compare and filter strategies for:`
        : `Search Google (including public web articles, news, and public YouTube trading education videos if relevant) for concise, factual, up-to-date research on:`,
      `${topic}`,
      activePattern
        ? `Also compare how seasoned swing traders enter, confirm, or invalidate "${activePattern}" on ${timeframe} charts and common fakeout traps.`
        : '',
      mode === 'strategy'
        ? `Compare entry confirmations, stop-loss placement, market-regime fit (trending vs ranging), and why a strategy fails.`
        : '',
      `Format your answer strictly in plain text as:`,
      `SUMMARY: 1-2 short sentences comparing the core edge and key risks (never guarantee profits or earnings).`,
      `TAKEAWAYS:`,
      `- concise testable strategy rule 1`,
      `- concise testable strategy rule 2`,
      `- concise testable strategy rule 3`,
      `Keep total length under 150 words. Mention uncertainty and risk management honestly.`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        tools: [{type: 'google_search'}],
        generation_config: {thinking_level: 'low'},
        store: false,
      });

      const text = interaction.output_text?.trim() || '';
      if (!text) {
        res.status(502).json({error: 'Empty research response from Gemini.'});
        return;
      }

      const sourceMap = new Map<string, {url: string; title: string}>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !sourceMap.has(ann.url)) {
                  const safeUrl = String(ann.url).trim();
                  if (/^https?:\/\//i.test(safeUrl)) {
                    sourceMap.set(safeUrl, {
                      url: safeUrl,
                      title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim().slice(0, 90) : safeUrl,
                    });
                  }
                }
              }
            }
          }
        }
      }

      const lines = text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const summaryLine = lines.find((l) => /^summary:/i.test(l));
      const summary = summaryLine
        ? summaryLine.replace(/^summary:\s*/i, '').trim()
        : lines.filter((l) => !/^[-•*]/.test(l) && !/^takeaways:/i.test(l)).slice(0, 2).join(' ');
      const takeaways = lines
        .filter((l) => /^[-•*]\s+/.test(l))
        .map((l) => l.replace(/^[-•*]\s+/, '').trim().slice(0, 180))
        .slice(0, 4);

      res.json({
        topic,
        symbol,
        summary: (summary || text).slice(0, 420),
        takeaways,
        sources: Array.from(sourceMap.values()).slice(0, 6),
        createdAt: Date.now(),
      });
    } catch (err) {
      const {status, message: msg} = formatGeminiError(err);
      res.status(status).json({error: msg});
    }
  });

  // ============================================================
  // Background Paper-Trading Engine (keeps running when tab closes)
  // ============================================================
  interface BgPosition {
    id: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    entry: number;
    amount: number;
    qty: number;
    openedAt: number;
    source?: 'MANUAL' | 'AUTO' | 'AI';
    peakMovePct?: number;
    stopOverridePct?: number;
    breakEvenArmed?: boolean;
    tpPctUsed?: number;
    slPctUsed?: number;
  }

  interface BgHistoryEntry {
    id: string;
    symbol: string;
    side: 'BUY' | 'SELL';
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

  interface BgEquityPoint {
    t: number;
    equity: number;
    balance: number;
    tradeIndex: number;
    label: string;
  }

  interface BgBotEvent {
    id: string;
    t: number;
    kind: 'OPEN' | 'CLOSE' | 'STOP' | 'START' | 'INFO';
    symbol?: string;
    message: string;
  }

  interface BgSettingsSubset {
    botMode: string;
    startBalance: number;
    sizingMode: string;
    lotSize: number;
    fixedMargin: number;
    risk: number;
    maxOrder: number;
    maxPositions: number;
    slTpMode: string;
    tp: number;
    sl: number;
    atrTpMult: number;
    atrSlMult: number;
    breakEvenTrigger: number;
    trailingStop: number;
    entryCooldownSec: number;
    dailyLossLimitPct: number;
    maxLossStreak: number;
    interval: number;
    autoTrade: boolean;
    keepRunningInBg: boolean;
    stopAfterLastTrade: boolean;
    timeframe: string;
    coins: string[];
  }

  interface BgPersistedState {
    initialized: boolean;
    running: boolean;
    balance: number;
    positions: BgPosition[];
    history: BgHistoryEntry[];
    equityCurve: BgEquityPoint[];
    wins: number;
    losses: number;
    lastPnl: number;
    settings: BgSettingsSubset;
    lastTickAt: number | null;
    lastScanAt: number | null;
    ticksCount: number;
    serverMutatedAt: number;
    clientSyncedAt: number;
    events: BgBotEvent[];
    lastAutoEntryAt: number;
    lastAutoCandle: Record<string, number>;
    scanCursor: number;
  }

  const BG_STATE_DIR = path.resolve(__dirname, '.data');
  const BG_STATE_FILE = path.join(BG_STATE_DIR, 'bg-paper-bot.json');

  const defaultBgSettings: BgSettingsSubset = {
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
    dailyLossLimitPct: 3.0,
    maxLossStreak: 3,
    interval: 15,
    autoTrade: false,
    keepRunningInBg: true,
    stopAfterLastTrade: false,
    timeframe: '5m',
    coins: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'],
  };

  function createEmptyBgState(): BgPersistedState {
    return {
      initialized: false,
      running: false,
      balance: 1000,
      positions: [],
      history: [],
      equityCurve: [],
      wins: 0,
      losses: 0,
      lastPnl: 0,
      settings: {...defaultBgSettings},
      lastTickAt: null,
      lastScanAt: null,
      ticksCount: 0,
      serverMutatedAt: 0,
      clientSyncedAt: 0,
      events: [],
      lastAutoEntryAt: 0,
      lastAutoCandle: {},
      scanCursor: 0,
    };
  }

  function loadBgState(): BgPersistedState {
    try {
      if (fs.existsSync(BG_STATE_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(BG_STATE_FILE, 'utf8')) as Partial<BgPersistedState>;
        if (parsed && typeof parsed === 'object') {
          const base = createEmptyBgState();
          return {
            ...base,
            ...parsed,
            settings: {...defaultBgSettings, ...(parsed.settings ?? {})},
            positions: Array.isArray(parsed.positions) ? parsed.positions : [],
            history: Array.isArray(parsed.history) ? parsed.history.slice(0, 500) : [],
            equityCurve: Array.isArray(parsed.equityCurve) ? parsed.equityCurve.slice(-600) : [],
            events: Array.isArray(parsed.events) ? parsed.events.slice(0, 30) : [],
            lastAutoCandle:
              parsed.lastAutoCandle && typeof parsed.lastAutoCandle === 'object'
                ? parsed.lastAutoCandle
                : {},
          };
        }
      }
    } catch {
      // Corrupt or missing background state starts clean
    }
    return createEmptyBgState();
  }

  let bgState: BgPersistedState = loadBgState();
  let bgTickBusy = false;

  function saveBgState(): void {
    try {
      fs.mkdirSync(BG_STATE_DIR, {recursive: true});
      const tmp = `${BG_STATE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(bgState), 'utf8');
      fs.renameSync(tmp, BG_STATE_FILE);
    } catch {
      // Ignore transient disk errors
    }
  }

  function pushBgEvent(kind: BgBotEvent['kind'], message: string, symbol?: string): void {
    bgState.events = [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        t: Date.now(),
        kind,
        symbol,
        message: message.slice(0, 180),
      },
      ...bgState.events,
    ].slice(0, 25);
  }

  function bgPositionMovePct(p: BgPosition, livePx: number): number {
    if (!Number.isFinite(livePx) || livePx <= 0 || !Number.isFinite(p.entry) || p.entry <= 0) return 0;
    return p.side === 'BUY' ? ((livePx - p.entry) / p.entry) * 100 : ((p.entry - livePx) / p.entry) * 100;
  }

  function bgPositionPnl(p: BgPosition, livePx: number): number {
    if (!Number.isFinite(livePx) || livePx <= 0) return 0;
    return (p.side === 'BUY' ? livePx - p.entry : p.entry - livePx) * p.qty;
  }

  function bgEffectiveStop(
    p: BgPosition,
    slPct: number,
    beTrigger: number,
    trailGap: number,
  ): {stopMovePct: number; breakEvenArmed: boolean; trailingActive: boolean; hasOverride: boolean} {
    const baseSl = -Math.abs(slPct || 1);
    let stopMovePct = typeof p.stopOverridePct === 'number' && Number.isFinite(p.stopOverridePct) ? p.stopOverridePct : baseSl;
    let breakEvenArmed = Boolean(p.breakEvenArmed);
    let trailingActive = false;
    const peak = Math.max(0, p.peakMovePct ?? 0);

    if (beTrigger > 0 && peak >= beTrigger && stopMovePct < 0.05) {
      stopMovePct = 0.05;
      breakEvenArmed = true;
    }
    if (trailGap > 0 && peak > trailGap) {
      const candidate = peak - trailGap;
      if (candidate > stopMovePct) {
        stopMovePct = candidate;
        trailingActive = true;
        if (candidate >= 0) breakEvenArmed = true;
      }
    }
    const hasOverride = stopMovePct > baseSl + 1e-6;
    return {stopMovePct, breakEvenArmed, trailingActive, hasOverride};
  }

  function bgEma(values: number[], period: number): number {
    if (values.length === 0) return 0;
    const k = 2 / (period + 1);
    let out = values[0];
    for (let i = 1; i < values.length; i += 1) {
      out = values[i] * k + out * (1 - k);
    }
    return out;
  }

  function bgRsi(closes: number[], period = 14): number {
    if (closes.length <= period) return 50;
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= period; i += 1) {
      const d = closes[i] - closes[i - 1];
      if (d >= 0) gains += d;
      else losses -= d;
    }
    let avgGain = gains / period;
    let avgLoss = losses / period;
    for (let i = period + 1; i < closes.length; i += 1) {
      const d = closes[i] - closes[i - 1];
      avgGain = (avgGain * (period - 1) + (d > 0 ? d : 0)) / period;
      avgLoss = (avgLoss * (period - 1) + (d < 0 ? -d : 0)) / period;
    }
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - 100 / (1 + rs);
  }

  function bgAtrPct(rows: number[][], period = 14): number {
    if (rows.length <= period) return 1.0;
    const trs: number[] = [];
    for (let i = 1; i < rows.length; i += 1) {
      const h = rows[i][2];
      const l = rows[i][3];
      const pc = rows[i - 1][4];
      trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    }
    const slice = trs.slice(-period);
    const atr = slice.reduce((a, b) => a + b, 0) / slice.length;
    const lastClose = rows[rows.length - 1][4];
    return lastClose > 0 ? (atr / lastClose) * 100 : 1.0;
  }

  function bgCircuitBreakerTripped(): boolean {
    const startBal = bgState.settings.startBalance || 1000;
    const now = Date.now();
    const dayStart = now - 24 * 60 * 60 * 1000;
    if (bgState.settings.dailyLossLimitPct > 0) {
      const dayPnl = bgState.history.filter((h) => h.closedAt >= dayStart).reduce((s, h) => s + h.pnl, 0);
      if (dayPnl <= -(startBal * bgState.settings.dailyLossLimitPct) / 100) return true;
    }
    if (bgState.settings.maxLossStreak > 0) {
      let streak = 0;
      for (const h of bgState.history) {
        if (h.pnl < 0) streak += 1;
        else break;
      }
      if (streak >= bgState.settings.maxLossStreak) return true;
    }
    return false;
  }

  function publicBgSnapshot() {
    return {
      initialized: bgState.initialized,
      running: bgState.running,
      balance: bgState.balance,
      positions: bgState.positions,
      history: bgState.history,
      equityCurve: bgState.equityCurve,
      wins: bgState.wins,
      losses: bgState.losses,
      lastPnl: bgState.lastPnl,
      lastTickAt: bgState.lastTickAt,
      lastScanAt: bgState.lastScanAt,
      ticksCount: bgState.ticksCount,
      serverMutatedAt: bgState.serverMutatedAt,
      clientSyncedAt: bgState.clientSyncedAt,
      events: bgState.events,
      stopAfterLastTrade: bgState.settings.stopAfterLastTrade,
      keepRunningInBg: bgState.settings.keepRunningInBg,
    };
  }

  async function runBackgroundBotTick(): Promise<void> {
    if (bgTickBusy || !bgState.initialized) return;
    if (!bgState.running && bgState.positions.length === 0) return;

    bgTickBusy = true;
    const now = Date.now();
    let mutated = false;

    try {
      // 1) Monitor all open positions for TP / SL / Break-Even / Trailing Stop
      if (bgState.positions.length > 0) {
        const syms = Array.from(new Set(bgState.positions.map((p) => p.symbol)));
        const {prices} = await handlePricesBatch(syms.join(','));
        const {tp, sl, breakEvenTrigger, trailingStop} = bgState.settings;
        const stillOpen: BgPosition[] = [];

        for (const p of bgState.positions) {
          const px = prices[p.symbol];
          if (!Number.isFinite(px) || px <= 0) {
            stillOpen.push(p);
            continue;
          }
          const move = bgPositionMovePct(p, px);
          const nextPeak = Math.max(p.peakMovePct ?? 0, move);
          const posSl = p.slPctUsed ?? sl;
          const posTp = p.tpPctUsed ?? tp;
          const evalStop = bgEffectiveStop({...p, peakMovePct: nextPeak}, posSl, breakEvenTrigger, trailingStop);
          const updated: BgPosition = {
            ...p,
            peakMovePct: nextPeak,
            stopOverridePct: evalStop.hasOverride ? evalStop.stopMovePct : undefined,
            breakEvenArmed: evalStop.breakEvenArmed,
          };

          let closeReason: string | null = null;
          if (move >= posTp) {
            closeReason = 'TAKE PROFIT';
          } else if (move <= evalStop.stopMovePct) {
            closeReason = evalStop.trailingActive
              ? 'TRAILING STOP'
              : evalStop.breakEvenArmed
                ? 'BREAK-EVEN STOP'
                : 'STOP LOSS';
          }

          if (closeReason) {
            const pnl = bgPositionPnl(updated, px);
            const pnlPct = move;
            const entry: BgHistoryEntry = {
              id: `bg-${now}-${Math.random().toString(36).slice(2, 7)}`,
              symbol: updated.symbol,
              side: updated.side,
              entry: updated.entry,
              exit: px,
              amount: updated.amount,
              qty: updated.qty,
              pnl,
              pnlPct,
              reason: `BG ${closeReason}`,
              openedAt: updated.openedAt,
              closedAt: now,
            };
            bgState.balance = bgState.balance + updated.amount + pnl;
            bgState.lastPnl = pnl;
            if (pnl > 0) bgState.wins += 1;
            else if (pnl < 0) bgState.losses += 1;
            bgState.history = [entry, ...bgState.history].slice(0, 500);
            const usedAfter = stillOpen.reduce((s, r) => s + r.amount, 0);
            const floatAfter = stillOpen.reduce((s, r) => s + bgPositionPnl(r, prices[r.symbol] ?? r.entry), 0);
            bgState.equityCurve = [
              ...bgState.equityCurve,
              {
                t: now,
                equity: bgState.balance + usedAfter + floatAfter,
                balance: bgState.balance,
                tradeIndex: bgState.history.length,
                label: `${updated.symbol} ${updated.side} (BG ${closeReason})`,
              },
            ].slice(-600);
            const sign = pnl >= 0 ? '+' : '-';
            pushBgEvent(
              'CLOSE',
              `Closed ${updated.symbol} ${updated.side} (${sign}$${Math.abs(pnl).toFixed(2)} · ${closeReason})`,
              updated.symbol,
            );
            mutated = true;
          } else {
            stillOpen.push(updated);
          }
        }

        bgState.positions = stillOpen;

        if (bgState.positions.length === 0 && bgState.running && bgState.settings.stopAfterLastTrade) {
          bgState.running = false;
          pushBgEvent('STOP', 'Auto-stopped after last open trade closed.');
          mutated = true;
        }
      }

      // 2) Lightweight rotating background scanner + auto-entry when running & autoTrade ON
      const scanGapMs = Math.max(30_000, (bgState.settings.interval || 15) * 2000);
      const cooldownMs = Math.max(0, (bgState.settings.entryCooldownSec || 0) * 1000);
      if (
        bgState.running &&
        bgState.settings.autoTrade &&
        bgState.positions.length < bgState.settings.maxPositions &&
        now - (bgState.lastScanAt ?? 0) >= scanGapMs &&
        now - bgState.lastAutoEntryAt >= cooldownMs &&
        !bgCircuitBreakerTripped()
      ) {
        bgState.lastScanAt = now;
        const coins = bgState.settings.coins.filter((c) => GENERIC_SYMBOL_PATTERN.test(c));
        if (coins.length > 0) {
          const batchSize = Math.min(8, coins.length);
          const batch: string[] = [];
          for (let i = 0; i < batchSize; i += 1) {
            batch.push(coins[(bgState.scanCursor + i) % coins.length]);
          }
          bgState.scanCursor = (bgState.scanCursor + batchSize) % coins.length;
          const tf = normalizeInterval(bgState.settings.timeframe);

          for (const sym of batch) {
            if (bgState.positions.length >= bgState.settings.maxPositions) break;
            if (bgState.positions.some((p) => p.symbol === sym)) continue;
            try {
              const rows = await getCachedKlines(sym, tf, 60);
              if (rows.length < 30) continue;
              const closed = rows.slice(0, -1);
              const closes = closed.map((r) => r[4]);
              const lastClosed = closed[closed.length - 1];
              if (bgState.lastAutoCandle[sym] === lastClosed[0]) continue;

              const emaFast = bgEma(closes.slice(-30), 9);
              const emaSlow = bgEma(closes.slice(-40), 21);
              const rsi = bgRsi(closes.slice(-30), 14);
              const prevFast = bgEma(closes.slice(-31, -1), 9);
              const prevSlow = bgEma(closes.slice(-41, -1), 21);
              const livePx = rows[rows.length - 1][4];
              if (!Number.isFinite(livePx) || livePx <= 0) continue;

              let side: 'BUY' | 'SELL' | null = null;
              const strict = bgState.settings.botMode === 'FOCUS';
              const bullCross = prevFast <= prevSlow && emaFast > emaSlow;
              const bearCross = prevFast >= prevSlow && emaFast < emaSlow;
              const bullTrend = emaFast > emaSlow * 1.0008 && rsi >= 50 && rsi <= (strict ? 64 : 70);
              const bearTrend = emaFast < emaSlow * 0.9992 && rsi <= 50 && rsi >= (strict ? 36 : 30);

              if (bullCross || (bgState.settings.botMode === 'SUPER' && bullTrend)) side = 'BUY';
              else if (bearCross || (bgState.settings.botMode === 'SUPER' && bearTrend)) side = 'SELL';
              else if (bullTrend && !strict && lastClosed[4] > lastClosed[1]) side = 'BUY';
              else if (bearTrend && !strict && lastClosed[4] < lastClosed[1]) side = 'SELL';

              if (!side) continue;

              const atrPct = bgAtrPct(closed, 14);
              const useAtr = bgState.settings.slTpMode === 'atr';
              const slPctUsed = useAtr
                ? Math.max(0.3, Math.min(20, atrPct * bgState.settings.atrSlMult))
                : bgState.settings.sl;
              const tpPctUsed = useAtr
                ? Math.max(0.5, Math.min(35, atrPct * bgState.settings.atrTpMult))
                : bgState.settings.tp;

              const riskAmount =
                bgState.settings.sizingMode === 'fixed'
                  ? bgState.settings.fixedMargin
                  : bgState.settings.sizingMode === 'lot'
                    ? bgState.settings.lotSize * livePx
                    : (bgState.balance * bgState.settings.risk) / Math.max(0.1, slPctUsed);
              const amount = Math.min(bgState.balance, bgState.settings.maxOrder, Math.max(0, riskAmount));
              if (amount < 5) continue;

              bgState.balance -= amount;
              bgState.lastAutoEntryAt = now;
              bgState.lastAutoCandle[sym] = lastClosed[0];
              bgState.positions = [
                {
                  id: `bg-pos-${now}-${Math.random().toString(36).slice(2, 7)}`,
                  symbol: sym,
                  side,
                  entry: livePx,
                  amount,
                  qty: amount / livePx,
                  openedAt: now,
                  source: 'AUTO',
                  peakMovePct: 0,
                  tpPctUsed,
                  slPctUsed,
                },
                ...bgState.positions,
              ];
              pushBgEvent('OPEN', `Opened ${sym} ${side} ($${amount.toFixed(2)} margin) in background`, sym);
              mutated = true;
              break;
            } catch {
              // Skip individual symbol fetch error cleanly
            }
          }
        }
      }

      bgState.lastTickAt = now;
      bgState.ticksCount += 1;
      if (mutated) {
        bgState.serverMutatedAt = now;
      }
      saveBgState();
    } finally {
      bgTickBusy = false;
    }
  }

  app.get('/api/bg/state', (_req, res) => {
    res.json(publicBgSnapshot());
  });

  app.post('/api/bg/sync', (req, res) => {
    const body = (req.body ?? {}) as Partial<{
      running: boolean;
      balance: number;
      positions: BgPosition[];
      history: BgHistoryEntry[];
      equityCurve: BgEquityPoint[];
      wins: number;
      losses: number;
      lastPnl: number;
      settings: Partial<BgSettingsSubset>;
      clientSyncedAt: number;
    }>;

    const now = Date.now();
    const incomingSettings = body.settings ?? {};
    const prevRunning = bgState.running;

    bgState.initialized = true;
    bgState.running = Boolean(body.running);
    if (Number.isFinite(Number(body.balance))) bgState.balance = Math.max(0, Number(body.balance));
    if (Array.isArray(body.positions)) bgState.positions = body.positions.slice(0, 50);
    if (Array.isArray(body.history)) bgState.history = body.history.slice(0, 500);
    if (Array.isArray(body.equityCurve)) bgState.equityCurve = body.equityCurve.slice(-600);
    if (Number.isFinite(Number(body.wins))) bgState.wins = Math.max(0, Math.round(Number(body.wins)));
    if (Number.isFinite(Number(body.losses))) bgState.losses = Math.max(0, Math.round(Number(body.losses)));
    if (Number.isFinite(Number(body.lastPnl))) bgState.lastPnl = Number(body.lastPnl);

    bgState.settings = {
      ...bgState.settings,
      ...incomingSettings,
      coins: Array.isArray(incomingSettings.coins)
        ? incomingSettings.coins.filter((c): c is string => typeof c === 'string' && GENERIC_SYMBOL_PATTERN.test(c)).slice(0, 120)
        : bgState.settings.coins,
    };

    if (!prevRunning && bgState.running) {
      pushBgEvent('START', 'Background bot active (keeps monitoring when app is closed).');
    } else if (prevRunning && !bgState.running) {
      pushBgEvent('STOP', 'Background bot paused by user.');
    }

    bgState.clientSyncedAt = now;
    saveBgState();
    res.json(publicBgSnapshot());
  });

  app.post('/api/bg/control', (req, res) => {
    const body = (req.body ?? {}) as Partial<{
      running: boolean;
      stopAfterLastTrade: boolean;
      keepRunningInBg: boolean;
    }>;
    const now = Date.now();
    bgState.initialized = true;
    if (typeof body.running === 'boolean') {
      bgState.running = body.running;
      pushBgEvent(
        body.running ? 'START' : 'STOP',
        body.running
          ? 'Background bot started.'
          : 'Background bot stopped.',
      );
    }
    if (typeof body.stopAfterLastTrade === 'boolean') {
      bgState.settings.stopAfterLastTrade = body.stopAfterLastTrade;
    }
    if (typeof body.keepRunningInBg === 'boolean') {
      bgState.settings.keepRunningInBg = body.keepRunningInBg;
    }
    bgState.serverMutatedAt = now;
    saveBgState();
    res.json(publicBgSnapshot());
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({error: 'API route not found'});
  });

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(500).send('Production build not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MR.BOT PRO 6.1 server running on http://localhost:${PORT}`);
    // Start persistent background monitor loop every 10 seconds
    setInterval(() => {
      void runBackgroundBotTick();
    }, 10_000);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

import type {AssetCategory, InstrumentMeta, MarketProvider} from '../types';
import {EXTENDED_YAHOO_MARKETS} from './extendedMarkets';

export const BUILTIN_INSTRUMENTS: InstrumentMeta[] = [
  // Crypto Spot (Binance Public)
  {symbol: 'BTCUSDT', name: 'Bitcoin', category: 'crypto', provider: 'binance', unit: 'BTC'},
  {symbol: 'ETHUSDT', name: 'Ethereum', category: 'crypto', provider: 'binance', unit: 'ETH'},
  {symbol: 'BNBUSDT', name: 'BNB', category: 'crypto', provider: 'binance', unit: 'BNB'},
  {symbol: 'SOLUSDT', name: 'Solana', category: 'crypto', provider: 'binance', unit: 'SOL'},
  {symbol: 'XRPUSDT', name: 'XRP', category: 'crypto', provider: 'binance', unit: 'XRP'},
  {symbol: 'DOGEUSDT', name: 'Dogecoin', category: 'crypto', provider: 'binance', unit: 'DOGE'},
  {symbol: 'ADAUSDT', name: 'Cardano', category: 'crypto', provider: 'binance', unit: 'ADA'},
  {symbol: 'AVAXUSDT', name: 'Avalanche', category: 'crypto', provider: 'binance', unit: 'AVAX'},
  {symbol: 'DOTUSDT', name: 'Polkadot', category: 'crypto', provider: 'binance', unit: 'DOT'},
  {symbol: 'LINKUSDT', name: 'Chainlink', category: 'crypto', provider: 'binance', unit: 'LINK'},
  {symbol: 'LTCUSDT', name: 'Litecoin', category: 'crypto', provider: 'binance', unit: 'LTC'},
  {symbol: 'BCHUSDT', name: 'Bitcoin Cash', category: 'crypto', provider: 'binance', unit: 'BCH'},
  {symbol: 'TRXUSDT', name: 'TRON', category: 'crypto', provider: 'binance', unit: 'TRX'},
  {symbol: 'ETCUSDT', name: 'Ethereum Classic', category: 'crypto', provider: 'binance', unit: 'ETC'},
  {symbol: 'XLMUSDT', name: 'Stellar', category: 'crypto', provider: 'binance', unit: 'XLM'},
  {symbol: 'NEARUSDT', name: 'NEAR Protocol', category: 'crypto', provider: 'binance', unit: 'NEAR'},
  {symbol: 'UNIUSDT', name: 'Uniswap', category: 'crypto', provider: 'binance', unit: 'UNI'},
  {symbol: 'APTUSDT', name: 'Aptos', category: 'crypto', provider: 'binance', unit: 'APT'},
  {symbol: 'SUIUSDT', name: 'Sui', category: 'crypto', provider: 'binance', unit: 'SUI'},
  {symbol: 'FILUSDT', name: 'Filecoin', category: 'crypto', provider: 'binance', unit: 'FIL'},
  {symbol: 'ATOMUSDT', name: 'Cosmos', category: 'crypto', provider: 'binance', unit: 'ATOM'},
  {symbol: 'OPUSDT', name: 'Optimism', category: 'crypto', provider: 'binance', unit: 'OP'},
  {symbol: 'ARBUSDT', name: 'Arbitrum', category: 'crypto', provider: 'binance', unit: 'ARB'},
  {symbol: 'SHIBUSDT', name: 'Shiba Inu', category: 'crypto', provider: 'binance', unit: 'SHIB'},
  {symbol: 'PEPEUSDT', name: 'Pepe', category: 'crypto', provider: 'binance', unit: 'PEPE'},
  {symbol: 'WIFUSDT', name: 'dogwifhat', category: 'crypto', provider: 'binance', unit: 'WIF'},
  {symbol: 'INJUSDT', name: 'Injective', category: 'crypto', provider: 'binance', unit: 'INJ'},
  {symbol: 'RUNEUSDT', name: 'THORChain', category: 'crypto', provider: 'binance', unit: 'RUNE'},
  {symbol: 'AAVEUSDT', name: 'Aave', category: 'crypto', provider: 'binance', unit: 'AAVE'},
  {symbol: 'RENDERUSDT', name: 'Render', category: 'crypto', provider: 'binance', unit: 'RENDER'},
  {symbol: 'SEIUSDT', name: 'Sei', category: 'crypto', provider: 'binance', unit: 'SEI'},
  {symbol: 'TIAUSDT', name: 'Celestia', category: 'crypto', provider: 'binance', unit: 'TIA'},
  {symbol: 'TONUSDT', name: 'Toncoin', category: 'crypto', provider: 'binance', unit: 'TON'},
  {symbol: 'FETUSDT', name: 'Artificial Superint.', category: 'crypto', provider: 'binance', unit: 'FET'},
  {symbol: 'ONDOUSDT', name: 'Ondo Finance', category: 'crypto', provider: 'binance', unit: 'ONDO'},
  {symbol: 'TAOUSDT', name: 'Bittensor', category: 'crypto', provider: 'binance', unit: 'TAO'},
  {symbol: 'PAXGUSDT', name: 'PAX Gold (Token)', category: 'metals', provider: 'binance', unit: 'oz'},
  {symbol: 'XAUTUSDT', name: 'Tether Gold (Token)', category: 'metals', provider: 'binance', unit: 'oz'},

  // Spot/Futures Metals & Commodities (Yahoo Finance live)
  {symbol: 'XAUUSD', name: 'Gold Futures', category: 'metals', provider: 'yahoo', yahooSymbol: 'GC=F', unit: 'oz'},
  {symbol: 'XAGUSD', name: 'Silver Futures', category: 'metals', provider: 'yahoo', yahooSymbol: 'SI=F', unit: 'oz'},
  {symbol: 'XPTUSD', name: 'Platinum Futures', category: 'metals', provider: 'yahoo', yahooSymbol: 'PL=F', unit: 'oz'},
  {symbol: 'HGUSD', name: 'Copper Futures', category: 'metals', provider: 'yahoo', yahooSymbol: 'HG=F', unit: 'lb'},
  {symbol: 'WTIUSD', name: 'Crude Oil WTI', category: 'metals', provider: 'yahoo', yahooSymbol: 'CL=F', unit: 'bbl'},

  // Global Companies & ETFs (Yahoo Finance live)
  {symbol: 'AAPL', name: 'Apple Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'AAPL', unit: 'shares'},
  {symbol: 'NVDA', name: 'NVIDIA Corp.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'NVDA', unit: 'shares'},
  {symbol: 'TSLA', name: 'Tesla Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'TSLA', unit: 'shares'},
  {symbol: 'MSFT', name: 'Microsoft Corp.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'MSFT', unit: 'shares'},
  {symbol: 'AMZN', name: 'Amazon.com Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'AMZN', unit: 'shares'},
  {symbol: 'GOOGL', name: 'Alphabet Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'GOOGL', unit: 'shares'},
  {symbol: 'META', name: 'Meta Platforms', category: 'stocks', provider: 'yahoo', yahooSymbol: 'META', unit: 'shares'},
  {symbol: 'AMD', name: 'AMD Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'AMD', unit: 'shares'},
  {symbol: 'NFLX', name: 'Netflix Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'NFLX', unit: 'shares'},
  {symbol: 'COIN', name: 'Coinbase Global', category: 'stocks', provider: 'yahoo', yahooSymbol: 'COIN', unit: 'shares'},
  {symbol: 'PLTR', name: 'Palantir Tech', category: 'stocks', provider: 'yahoo', yahooSymbol: 'PLTR', unit: 'shares'},
  {symbol: 'JPM', name: 'JPMorgan Chase', category: 'stocks', provider: 'yahoo', yahooSymbol: 'JPM', unit: 'shares'},
  {symbol: 'V', name: 'Visa Inc.', category: 'stocks', provider: 'yahoo', yahooSymbol: 'V', unit: 'shares'},
  {symbol: 'SPY', name: 'S&P 500 ETF', category: 'stocks', provider: 'yahoo', yahooSymbol: 'SPY', unit: 'shares'},
  {symbol: 'QQQ', name: 'Nasdaq 100 ETF', category: 'stocks', provider: 'yahoo', yahooSymbol: 'QQQ', unit: 'shares'},
];

const INSTRUMENT_MAP = new Map<string, InstrumentMeta>();
const CATALOG_LIST: InstrumentMeta[] = [];

function registerInstrument(item: InstrumentMeta): void {
  const key = item.symbol.toUpperCase();
  if (INSTRUMENT_MAP.has(key)) return;
  const normalized = {...item, symbol: key};
  INSTRUMENT_MAP.set(key, normalized);
  CATALOG_LIST.push(normalized);
}

for (const item of BUILTIN_INSTRUMENTS) registerInstrument(item);
for (const item of EXTENDED_YAHOO_MARKETS) registerInstrument(item);

export function mergeLiveCatalog(items: InstrumentMeta[]): number {
  let added = 0;
  for (const item of items) {
    const key = item.symbol.trim().toUpperCase();
    if (!key || INSTRUMENT_MAP.has(key)) continue;
    registerInstrument({...item, symbol: key});
    added += 1;
  }
  return added;
}

export function getAllCatalogInstruments(): InstrumentMeta[] {
  return CATALOG_LIST;
}

export const DEFAULT_WATCHLIST_SYMBOLS = BUILTIN_INSTRUMENTS.map((i) => i.symbol);

export const CATEGORY_LABELS: Record<'all' | AssetCategory, string> = {
  all: 'All',
  crypto: 'Crypto',
  stocks: 'Stocks',
  forex: 'Forex',
  metals: 'Metals',
  indices: 'Indices',
};

export function inferProvider(symbol: string): MarketProvider {
  const upper = symbol.toUpperCase();
  const known = INSTRUMENT_MAP.get(upper);
  if (known) return known.provider;
  if (
    !upper.includes('=') &&
    !upper.includes('^') &&
    !upper.includes('.') &&
    (upper.endsWith('USDT') || upper.endsWith('USDC') || upper.endsWith('FDUSD'))
  ) {
    return 'binance';
  }
  return 'yahoo';
}

export function getInstrumentMeta(symbol: string): InstrumentMeta {
  const upper = symbol.trim().toUpperCase();
  const known = INSTRUMENT_MAP.get(upper);
  if (known) return known;
  if (
    !upper.includes('=') &&
    !upper.includes('^') &&
    !upper.includes('.') &&
    (upper.endsWith('USDT') || upper.endsWith('USDC') || upper.endsWith('FDUSD'))
  ) {
    const quote = upper.endsWith('FDUSD') ? 'FDUSD' : upper.endsWith('USDC') ? 'USDC' : 'USDT';
    const base = upper.slice(0, -quote.length) || upper;
    return {
      symbol: upper,
      name: `${base} / ${quote}`,
      category: 'crypto',
      provider: 'binance',
      unit: base,
    };
  }
  if (upper.endsWith('=X')) {
    const pair = upper.slice(0, -2);
    return {
      symbol: upper,
      name: pair.length === 6 ? `${pair.slice(0, 3)} / ${pair.slice(3)}` : pair,
      category: 'forex',
      provider: 'yahoo',
      yahooSymbol: upper,
      unit: 'units',
    };
  }
  if (upper.startsWith('^')) {
    return {
      symbol: upper,
      name: upper.slice(1),
      category: 'indices',
      provider: 'yahoo',
      yahooSymbol: upper,
      unit: 'pts',
    };
  }
  if (upper.endsWith('=F')) {
    return {
      symbol: upper,
      name: upper.replace('=F', ' Futures'),
      category: 'metals',
      provider: 'yahoo',
      yahooSymbol: upper,
      unit: 'ct',
    };
  }
  return {
    symbol: upper,
    name: upper,
    category: 'stocks',
    provider: 'yahoo',
    yahooSymbol: upper,
    unit: 'shares',
  };
}

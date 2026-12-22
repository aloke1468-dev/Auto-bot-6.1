import type {AssetCategory} from '../types';

export function formatMoney(value: number, decimals = 2): string {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${num < 0 ? '-$' : '$'}${formatted}`;
}

export function formatSignedMoney(value: number, decimals = 2): string {
  const num = Number(value || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (num > 0) return `+$${formatted}`;
  if (num < 0) return `-$${formatted}`;
  return `$${formatted}`;
}

export function formatPrice(value: number): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num) || num <= 0) return '--';
  if (num >= 1000) {
    return `$${num.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
  }
  if (num >= 10) {
    return `$${num.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 3})}`;
  }
  if (num >= 1) {
    return `$${num.toLocaleString('en-US', {minimumFractionDigits: 3, maximumFractionDigits: 4})}`;
  }
  if (num >= 0.01) {
    return `$${num.toFixed(5)}`;
  }
  return `$${num.toFixed(8)}`;
}

export function formatAxisPrice(value: number): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return '--';
  if (num >= 1000) return num.toLocaleString('en-US', {maximumFractionDigits: 1});
  if (num >= 10) return num.toFixed(2);
  if (num >= 1) return num.toFixed(3);
  if (num >= 0.01) return num.toFixed(5);
  return num.toFixed(8);
}

export function formatCompactNumber(value: number): string {
  const num = Number(value || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toFixed(2);
}

export function formatPct(value: number, signed = true): string {
  const num = Number(value || 0);
  const sign = signed && num > 0 ? '+' : '';
  return `${sign}${num.toFixed(2)}%`;
}

export function formatTimeShort(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export interface LotInfo {
  lots: number;
  contractSize: number;
  contractLabel: string;
  tierLabel: string;
  shortLabel: string;
  detailLabel: string;
}

export function computeLotInfo(
  qty: number,
  category: AssetCategory,
  symbol: string,
  unit: string,
): LotInfo {
  const safeQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
  const upper = symbol.toUpperCase();

  let contractSize = 1;
  let contractLabel = `1 ${unit}`;

  if (category === 'forex') {
    contractSize = 100_000;
    contractLabel = '100,000 units';
  } else if (category === 'metals') {
    if (upper.includes('XAU') || upper === 'GC=F' || upper.startsWith('PAXG') || upper.startsWith('XAUT')) {
      contractSize = 100;
      contractLabel = '100 oz';
    } else if (upper.includes('XAG') || upper === 'SI=F') {
      contractSize = 5_000;
      contractLabel = '5,000 oz';
    } else if (upper.includes('XPT') || upper === 'PL=F') {
      contractSize = 50;
      contractLabel = '50 oz';
    } else if (upper.includes('WTI') || upper === 'CL=F' || upper === 'BZ=F') {
      contractSize = 1_000;
      contractLabel = '1,000 bbl';
    } else if (upper.includes('HG') || upper === 'HG=F') {
      contractSize = 25_000;
      contractLabel = '25,000 lb';
    } else {
      contractSize = 1;
      contractLabel = `1 ${unit}`;
    }
  } else if (category === 'stocks') {
    contractSize = 100;
    contractLabel = '100 shares';
  } else if (category === 'indices') {
    contractSize = 1;
    contractLabel = '1 index ct';
  } else {
    contractSize = 1;
    contractLabel = `1 ${unit}`;
  }

  const lots = safeQty / contractSize;

  let formattedLots: string;
  if (lots >= 100) formattedLots = lots.toFixed(1);
  else if (lots >= 10) formattedLots = lots.toFixed(2);
  else if (lots >= 1) formattedLots = lots.toFixed(category === 'crypto' ? 3 : 2);
  else if (lots >= 0.01) formattedLots = lots.toFixed(category === 'forex' ? 2 : 4);
  else if (lots >= 0.001) formattedLots = lots.toFixed(4);
  else if (lots > 0) formattedLots = lots.toFixed(5);
  else formattedLots = '0.00';

  let tierLabel = 'Spot';
  if (category === 'forex') {
    tierLabel = lots >= 1 ? 'Standard' : lots >= 0.1 ? 'Mini' : lots >= 0.01 ? 'Micro' : 'Nano';
  } else if (category === 'stocks') {
    tierLabel = lots >= 1 ? 'Board lot' : 'Fractional';
  } else if (category === 'metals') {
    tierLabel = lots >= 1 ? 'Standard' : 'Mini/Micro';
  } else if (category === 'indices') {
    tierLabel = 'Contract';
  }

  const unitWord = Math.abs(lots - 1) < 1e-6 ? 'lot' : 'lots';
  const shortLabel = `${formattedLots} ${unitWord}`;
  const detailLabel = `${shortLabel} (1 lot = ${contractLabel})`;

  return {
    lots,
    contractSize,
    contractLabel,
    tierLabel,
    shortLabel,
    detailLabel,
  };
}

export function formatLotSize(
  qty: number,
  category: AssetCategory,
  symbol: string,
  unit: string,
): string {
  return computeLotInfo(qty, category, symbol, unit).shortLabel;
}

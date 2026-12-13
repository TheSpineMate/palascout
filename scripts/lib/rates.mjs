import { readJsonUtf8, writeJsonUtf8 } from './fs-utf8.mjs';

export const ECB_DAILY_XML_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

const CURRENCY_SYMBOLS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  CAD: 'CA$',
  AUD: 'A$',
  CHF: 'CHF ',
  SEK: 'SEK ',
  DKK: 'DKK ',
  NOK: 'NOK ',
  PLN: 'PLN ',
  NZD: 'NZ$'
};

/**
 * Parses ECB daily XML feed into { date, rates }.
 */
export function parseEcbXml(xmlText) {
  const timeMatch = xmlText.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/i);
  if (!timeMatch) {
    throw new Error('Could not find <Cube time="YYYY-MM-DD"> in ECB XML');
  }
  const date = timeMatch[1];
  const rates = { EUR: 1 };
  const cubeRegex = /currency=['"]([A-Z]{3})['"]\s+rate=['"]([0-9.]+)['"]/gi;
  let match;
  while ((match = cubeRegex.exec(xmlText)) !== null) {
    const code = match[1].toUpperCase();
    const rate = Number(match[2]);
    if (Number.isFinite(rate) && rate > 0) {
      rates[code] = rate;
    }
  }
  const required = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'SEK', 'DKK', 'NOK', 'PLN', 'NZD'];
  for (const req of required) {
    if (!rates[req]) {
      throw new Error(`ECB XML missing required currency: ${req}`);
    }
  }
  return { date, rates };
}

/**
 * Updates data/rates.json from official ECB XML feed.
 * Keeps existing rates.json intact if offline or unreachable.
 */
export async function updateEcbRates(ratesFilePath, fetchImpl = globalThis.fetch) {
  const existing = readJsonUtf8(ratesFilePath, {
    base: 'EUR',
    date: '2026-12-11',
    source: 'ECB',
    rates: {
      EUR: 1,
      USD: 1.082,
      GBP: 0.83505,
      CAD: 1.5524,
      AUD: 1.6561,
      CHF: 0.9297,
      SEK: 11.2785,
      DKK: 7.4751,
      NOK: 10.726,
      PLN: 4.4675,
      NZD: 2.0065
    }
  });

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let res;
    try {
      res = await fetchImpl(ECB_DAILY_XML_URL, {
        headers: {
          'User-Agent': 'PalaScout/1.0 (+https://palascout.com)',
          'Accept': 'application/xml,text/xml,*/*'
        },
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const xml = await res.text();
    const parsed = parseEcbXml(xml);
    const mergedRates = { ...(existing?.rates || {}), ...parsed.rates, EUR: 1 };
    const updated = {
      base: 'EUR',
      date: parsed.date,
      source: 'ECB',
      rates: mergedRates
    };
    writeJsonUtf8(ratesFilePath, updated);
    return { updated: true, data: updated };
  } catch (err) {
    return {
      updated: false,
      error: err?.message || String(err),
      data: existing
    };
  }
}

/**
 * Converts a numeric amount from `fromCurrency` to `toCurrency` using EUR-based ECB rates.
 */
export function convertCurrency(amount, fromCurrency, toCurrency, ratesData) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return NaN;
  const from = String(fromCurrency || 'USD').toUpperCase();
  const to = String(toCurrency || 'USD').toUpperCase();
  if (from === to) return num;

  const rates = ratesData?.rates || ratesData || {};
  const fromRate = from === 'EUR' ? 1 : Number(rates[from]);
  const toRate = to === 'EUR' ? 1 : Number(rates[to]);
  if (!Number.isFinite(fromRate) || fromRate <= 0 || !Number.isFinite(toRate) || toRate <= 0) {
    throw new Error(`Missing valid exchange rate for ${from} -> ${to}`);
  }
  const inEur = num / fromRate;
  return inEur * toRate;
}

/**
 * Rounds currency cleanly to 2 decimals.
 */
export function roundUsd(amount) {
  return Math.round(Number(amount) * 100) / 100;
}

/**
 * Formats a price cleanly in a given currency (e.g. "$249.99", "€189.95", "£169.00").
 */
export function formatMoney(amount, currency = 'USD', { wholeIfClean = false } = {}) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '';
  const code = String(currency || 'USD').toUpperCase();
  const sym = CURRENCY_SYMBOLS[code] || `${code} `;

  const rounded = Math.round(num * 100) / 100;
  if (wholeIfClean && Math.abs(rounded - Math.round(rounded)) < 0.005) {
    return `${sym}${Math.round(rounded).toLocaleString('en-US')}`;
  }
  return `${sym}${rounded.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

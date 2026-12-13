import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonUtf8, writeJsonUtf8 } from './lib/fs-utf8.mjs';
import { updateEcbRates } from './lib/rates.mjs';
import { downloadStoreCatalog, runWithConcurrency, MAX_CONCURRENT_STORES, compileSkipMatcher } from './lib/download.mjs';
import { normalizeCatalog } from './lib/normalize.mjs';
import { updatePriceHistory, getTodayUtcDateStr } from './lib/history.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CACHE_STORES_DIR = path.join(ROOT_DIR, '.cache', 'stores');

/**
 * Strictly guards `data/price-history.json` so local developer runs NEVER pollute production history.
 * Only records when `!fromCacheOnly` AND (`process.env.GITHUB_ACTIONS === 'true'` OR `--record-history`).
 */
export function shouldRecordPriceHistory({ fromCacheOnly = false, env = process.env, argv = process.argv } = {}) {
  if (fromCacheOnly) return false;
  return env?.GITHUB_ACTIONS === 'true' || (Array.isArray(argv) && argv.includes('--record-history'));
}

async function main() {
  const startedAt = Date.now();
  const fromCacheOnly = process.argv.includes('--from-cache');
  const config = readJsonUtf8(path.join(ROOT_DIR, 'site.config.json'));
  const stores = readJsonUtf8(path.join(DATA_DIR, 'stores.json'), []);
  const affiliatesList = readJsonUtf8(path.join(DATA_DIR, 'affiliates.json'), []);
  const existingStatus = readJsonUtf8(path.join(DATA_DIR, 'store-status.json'), { stores: {} });

  const ratesPath = path.join(DATA_DIR, 'rates.json');
  let ratesData;
  let fetchResults;
  const enabledStores = stores.filter((s) => s.enabled !== false);

  if (fromCacheOnly) {
    console.log(`[PalaScout] Rebuilding catalog offline from .cache/stores/ (${enabledStores.length} enabled of ${stores.length} stores)...`);
    ratesData = readJsonUtf8(ratesPath);
    fetchResults = enabledStores.map((store) => {
      const cacheFile = path.join(CACHE_STORES_DIR, `${store.id}.json`);
      const cached = readJsonUtf8(cacheFile, null);
      const expectedCur = String(store.currency).toUpperCase();
      const isSkippedHandle = compileSkipMatcher(store.skipHandles);
      if (cached && String(cached.currency || '').toUpperCase() === expectedCur && Array.isArray(cached.products)) {
        const products = cached.products.filter((p) => !isSkippedHandle(p?.handle));
        return {
          ok: true,
          status: 'ok',
          usingBackup: false,
          storeId: store.id,
          currency: expectedCur,
          fetchedAt: cached.fetchedAt,
          lastSuccessAt: cached.fetchedAt,
          pagesFetched: cached.pagesFetched || 0,
          stopReason: cached.stopReason || 'from_cache',
          products,
          error: null
        };
      }
      return {
        ok: false,
        status: 'failed',
        usingBackup: false,
        storeId: store.id,
        currency: expectedCur,
        fetchedAt: new Date().toISOString(),
        lastSuccessAt: null,
        pagesFetched: 0,
        stopReason: 'missing_cache',
        products: [],
        error: 'No matching cache file in .cache/stores/'
      };
    });
  } else {
    console.log(`[PalaScout] Starting polite price collection across ${enabledStores.length} enabled stores...`);

    // 1. Update ECB exchange rates (gracefully keeps existing rates.json if offline)
    const ratesResult = await updateEcbRates(ratesPath);
    if (ratesResult.updated) {
      console.log(`[Rates] Updated ECB rates (${ratesResult.data.date}).`);
    } else {
      console.warn(`[Rates] Kept existing rates.json (${ratesResult.data.date}) - reason: ${ratesResult.error}`);
    }
    ratesData = ratesResult.data;

    // 2. Download enabled Shopify stores politely (max 4 in parallel, 900ms between pages, strict cart_currency check)
    fetchResults = await runWithConcurrency(
      enabledStores,
      MAX_CONCURRENT_STORES,
      async (store) => {
        const res = await downloadStoreCatalog(store, { cacheDir: CACHE_STORES_DIR });
        const badge = res.status === 'ok'
          ? `OK (${res.products.length} raw, ${res.pagesFetched}p)`
          : res.status === 'cached'
            ? `BACKUP-72H (${res.products.length} raw - ${res.error})`
            : `FAILED (${res.error})`;
        console.log(`  [${store.id}] ${store.domain} (${store.currency}) -> ${badge}`);
        return res;
      }
    );
  }

  // 3. Normalize & merge catalog
  const { catalog, overlapReport, mergeAudit, storeGearCounts } = normalizeCatalog({
    storePayloads: fetchResults.filter((r) => r.ok),
    stores,
    ratesData,
    affiliatesList
  });

  writeJsonUtf8(path.join(DATA_DIR, 'catalog.json'), catalog);
  writeJsonUtf8(path.join(DATA_DIR, 'store-overlap-report.json'), overlapReport);
  writeJsonUtf8(path.join(DATA_DIR, 'merge-audit.json'), mergeAudit);

  // 4. Update store-status.json (preserving lastSuccessAt when a store fails without 72h backup)
  const overlapByStore = new Map(overlapReport.stores.map((s) => [s.storeId, s]));
  const resultByStore = new Map(fetchResults.map((r) => [r.storeId, r]));
  const updatedStoresStatus = {};

  for (const store of stores) {
    const prev = existingStatus?.stores?.[store.id] || {};
    if (store.enabled === false) {
      updatedStoresStatus[store.id] = {
        id: store.id,
        name: store.name,
        domain: store.domain,
        country: store.country,
        zone: store.zone || '',
        currency: store.currency,
        type: store.type,
        status: 'disabled',
        usingBackup: false,
        lastSuccessAt: prev.lastSuccessAt || null,
        fetchedAt: null,
        pagesFetched: 0,
        rawProductCount: 0,
        gearProductCount: 0,
        inStockGearCount: 0,
        comparedCount: 0,
        bestPriceCount: 0,
        error: null
      };
      continue;
    }

    const r = resultByStore.get(store.id);
    const gCounts = storeGearCounts.get(store.id) || { gearProductCount: 0, inStockGearCount: 0 };
    const ov = overlapByStore.get(store.id) || { participatesInComparisons: 0, bestPriceCount: 0 };

    const keepNewer = (a, b) => (a && b ? (a >= b ? a : b) : a || b || null);
    updatedStoresStatus[store.id] = {
      id: store.id,
      name: store.name,
      domain: store.domain,
      country: store.country,
      zone: store.zone || '',
      currency: store.currency,
      type: store.type,
      status: r?.status || 'failed',
      usingBackup: Boolean(r?.usingBackup),
      lastSuccessAt: fromCacheOnly ? keepNewer(prev.lastSuccessAt, r?.lastSuccessAt) : (r?.lastSuccessAt || prev.lastSuccessAt || null),
      fetchedAt: fromCacheOnly ? keepNewer(prev.fetchedAt, r?.fetchedAt) : (r?.fetchedAt || new Date().toISOString()),
      pagesFetched: r?.pagesFetched || 0,
      rawProductCount: r?.products?.length || 0,
      gearProductCount: gCounts.gearProductCount,
      inStockGearCount: gCounts.inStockGearCount,
      comparedCount: ov.participatesInComparisons,
      bestPriceCount: ov.bestPriceCount,
      error: r?.error || null
    };
  }

  writeJsonUtf8(path.join(DATA_DIR, 'store-status.json'), {
    updatedAt: fromCacheOnly && existingStatus?.updatedAt ? existingStatus.updatedAt : new Date().toISOString(),
    stores: updatedStoresStatus
  });

  // 5. Update price-history.json ONLY on GitHub Actions or explicit `--record-history`
  if (shouldRecordPriceHistory({ fromCacheOnly })) {
    const historyPath = path.join(DATA_DIR, 'price-history.json');
    const existingHistory = readJsonUtf8(historyPath, { floorDate: config.historyFloorDate, products: {} });
    const updatedHistory = updatePriceHistory({
      historyData: existingHistory,
      catalogProducts: catalog.products,
      floorDate: config.historyFloorDate,
      maxInactiveDays: config.historyMaxInactiveDays || 120,
      todayDateStr: getTodayUtcDateStr()
    });
    writeJsonUtf8(historyPath, updatedHistory);
    console.log(`[History] Updated price-history.json (floorDate: ${config.historyFloorDate}).`);
  } else {
    console.log('[History] Skipped price-history.json update (local/cache run without GITHUB_ACTIONS=true or --record-history).');
  }

  // 6. Print Golden Rule #4 Overlap Report Summary
  const okCount = fetchResults.filter((r) => r.status === 'ok').length;
  const cachedCount = fetchResults.filter((r) => r.status === 'cached').length;
  const failedCount = fetchResults.filter((r) => r.status === 'failed').length;
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log('\n========================================================================');
  console.log(`PalaScout Collection Summary (${elapsedSec}s)`);
  console.log(`Stores: ${okCount} OK | ${cachedCount} 72h-Backup | ${failedCount} Failed (of ${enabledStores.length} enabled)`);
  console.log(`Catalog: ${catalog.stats.totalProducts} padel racket & shoe models | ${catalog.stats.comparedProducts} truly compared (2+ independent merchants) | ${catalog.stats.totalOffers} total offers`);
  console.log('------------------------------------------------------------------------');
  console.log('Golden Rule #4 - Multi-Store Overlap per Store:');
  console.log('Store ID             | Cur | InStock | Compared (2+) | Unique Pair | Best Price');
  console.log('---------------------+-----+---------+---------------+-------------+-----------');
  for (const row of overlapReport.stores) {
    const idCol = row.storeId.padEnd(20).slice(0, 20);
    const curCol = row.currency.padEnd(3);
    const stockCol = String(row.inStockGear).padStart(7);
    const compCol = String(row.participatesInComparisons).padStart(13);
    const uniqCol = String(row.uniqueComparisonsEnabled).padStart(11);
    const bestCol = String(row.bestPriceCount).padStart(10);
    console.log(`${idCol} | ${curCol} | ${stockCol} | ${compCol} | ${uniqCol} | ${bestCol}`);
  }
  console.log('========================================================================\n');
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main().catch((err) => {
    console.error('[PalaScout] Fatal error in fetch-prices:', err);
    process.exit(1);
  });
}

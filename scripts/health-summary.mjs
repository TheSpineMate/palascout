import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonUtf8 } from './lib/fs-utf8.mjs';
import { getTodayUtcDateStr } from './lib/history.mjs';
import { extractSetCookieHeaders, extractCartCurrencyFromCookies } from './lib/download.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

const TARGET_SAMPLE_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF'];

function appendStepSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    fs.appendFileSync(summaryPath, markdown + '\n', 'utf8');
  }
}

function writeGithubOutput(key, val) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (outPath) {
    fs.appendFileSync(outPath, `${key}=${String(val ?? '')}\n`, 'utf8');
  }
}

function sleep(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getArgValue(args, flag, fallback = null) {
  const idx = args.indexOf(flag);
  return idx >= 0 && idx + 1 < args.length && !args[idx + 1].startsWith('--') ? args[idx + 1] : fallback;
}

/**
 * Selects up to `maxSamples` (6) in-stock offers across distinct `"status": "ok"` (`!usingBackup`) stores,
 * maximizing currency diversity (`USD, EUR, GBP, CAD, AUD, CHF`) and preferring `?variant=ID` deep-links.
 */
export function selectLiveSampleOffers({ catalog, statusData, stores, maxSamples = 6 }) {
  const enabledStoreIds = new Set((stores || []).filter((s) => s.enabled !== false).map((s) => s.id));
  const okStoreIds = new Set();
  for (const [storeId, st] of Object.entries(statusData?.stores || {})) {
    const itemCount = st?.gearProductCount ?? st?.inStockGearCount ?? 0;
    if (enabledStoreIds.has(storeId) && st && st.status === 'ok' && !st.usingBackup && itemCount > 0) {
      okStoreIds.add(storeId);
    }
  }

  const candidateByStore = new Map();
  for (const p of catalog?.products || []) {
    for (const o of p.offers || []) {
      if (!o.inStock || !okStoreIds.has(o.storeId) || !o.url) continue;
      const hasVariant = o.url.includes('?variant=');
      const prev = candidateByStore.get(o.storeId);
      if (!prev || (hasVariant && !prev.hasVariant)) {
        candidateByStore.set(o.storeId, { product: p, offer: o, hasVariant });
      }
    }
  }

  const selected = [];
  const usedStores = new Set();

  for (const cur of TARGET_SAMPLE_CURRENCIES) {
    if (selected.length >= maxSamples) break;
    const hit = Array.from(candidateByStore.values()).find(
      (c) => !usedStores.has(c.offer.storeId) && String(c.offer.currency).toUpperCase() === cur
    );
    if (hit) {
      selected.push(hit);
      usedStores.add(hit.offer.storeId);
    }
  }

  for (const cand of candidateByStore.values()) {
    if (selected.length >= maxSamples) break;
    if (!usedStores.has(cand.offer.storeId)) {
      selected.push(cand);
      usedStores.add(cand.offer.storeId);
    }
  }

  return selected;
}

/**
 * Verifies up to 6 live Shopify single-product `.json` endpoints across currencies:
 * checks `Set-Cookie: cart_currency`, target `?variant=ID` availability, and native price match.
 */
export async function runLiveOfferSampleCheck({
  catalog,
  statusData,
  stores,
  fetchImpl = globalThis.fetch,
  sampleDelayMs = 500,
  timeoutMs = 10000,
  maxSamples = 6
}) {
  const sample = selectLiveSampleOffers({ catalog, statusData, stores, maxSamples });
  const rows = [];
  let currencyMismatches = 0;
  let priceOrStockMismatches = 0;

  for (let i = 0; i < sample.length; i++) {
    if (i > 0 && sampleDelayMs > 0) {
      await sleep(sampleDelayMs);
    }
    const { product, offer } = sample[i];
    const expectedCur = String(offer.currency).toUpperCase();
    let variantId = null;
    let cleanProductUrl = '';

    try {
      const parsed = new URL(offer.url);
      variantId = parsed.searchParams.get('variant');
      cleanProductUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
    } catch {
      priceOrStockMismatches++;
      rows.push({
        storeId: offer.storeId,
        currency: expectedCur,
        title: product.title,
        variantId: '-',
        expectedPrice: offer.minPriceNative,
        livePrice: null,
        ok: false,
        verdict: 'Invalid URL'
      });
      continue;
    }

    const jsonUrl = `${cleanProductUrl}.json?currency=${encodeURIComponent(expectedCur)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);

    try {
      const res = await fetchImpl(jsonUrl, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'PalaScout-HealthCheck/1.0 (+https://palascout.com)',
          Accept: 'application/json',
          Cookie: `cart_currency=${expectedCur}`
        }
      });

      const cookieCur = extractCartCurrencyFromCookies(extractSetCookieHeaders(res.headers));
      if (cookieCur && cookieCur !== expectedCur) {
        currencyMismatches++;
        rows.push({
          storeId: offer.storeId,
          currency: expectedCur,
          title: product.title,
          variantId: variantId || 'default',
          expectedPrice: offer.minPriceNative,
          livePrice: null,
          ok: false,
          verdict: `Currency mismatch (cart_currency=${cookieCur})`
        });
        continue;
      }

      if (!res.ok) {
        priceOrStockMismatches++;
        rows.push({
          storeId: offer.storeId,
          currency: expectedCur,
          title: product.title,
          variantId: variantId || 'default',
          expectedPrice: offer.minPriceNative,
          livePrice: null,
          ok: false,
          verdict: `HTTP ${res.status}`
        });
        continue;
      }

      const body = await res.json();
      const variants = Array.isArray(body?.product?.variants) ? body.product.variants : [];
      if (variants.length === 0) {
        priceOrStockMismatches++;
        rows.push({
          storeId: offer.storeId,
          currency: expectedCur,
          title: product.title,
          variantId: variantId || 'default',
          expectedPrice: offer.minPriceNative,
          livePrice: null,
          ok: false,
          verdict: 'Missing variants array'
        });
        continue;
      }

      let targetVar = null;
      if (variantId) {
        targetVar = variants.find((v) => String(v.id) === String(variantId)) || null;
      } else {
        const availPool = variants.filter((v) => v.available !== false);
        const pool = availPool.length > 0 ? availPool : variants;
        targetVar = [...pool].sort((a, b) => Number(a.price) - Number(b.price))[0] || null;
      }

      if (!targetVar) {
        priceOrStockMismatches++;
        rows.push({
          storeId: offer.storeId,
          currency: expectedCur,
          title: product.title,
          variantId: variantId || 'default',
          expectedPrice: offer.minPriceNative,
          livePrice: null,
          ok: false,
          verdict: `Variant ${variantId} missing`
        });
        continue;
      }

      if (typeof targetVar.available === 'boolean' && targetVar.available === false) {
        priceOrStockMismatches++;
        rows.push({
          storeId: offer.storeId,
          currency: expectedCur,
          title: product.title,
          variantId: String(targetVar.id || variantId || 'default'),
          expectedPrice: offer.minPriceNative,
          livePrice: Number(targetVar.price),
          ok: false,
          verdict: 'Variant sold out live'
        });
        continue;
      }

      const livePrice = Number(targetVar.price);
      const tol = Math.max(0.02, offer.minPriceNative * 0.01);
      if (!Number.isFinite(livePrice) || Math.abs(livePrice - offer.minPriceNative) > tol) {
        priceOrStockMismatches++;
        rows.push({
          storeId: offer.storeId,
          currency: expectedCur,
          title: product.title,
          variantId: String(targetVar.id || variantId || 'default'),
          expectedPrice: offer.minPriceNative,
          livePrice: Number.isFinite(livePrice) ? livePrice : null,
          ok: false,
          verdict: `Price drift (expected ${offer.minPriceNative}, got ${targetVar.price})`
        });
        continue;
      }

      rows.push({
        storeId: offer.storeId,
        currency: expectedCur,
        title: product.title,
        variantId: String(targetVar.id || variantId || 'default'),
        expectedPrice: offer.minPriceNative,
        livePrice,
        ok: true,
        verdict: 'OK'
      });
    } catch (err) {
      priceOrStockMismatches++;
      rows.push({
        storeId: offer.storeId,
        currency: expectedCur,
        title: product.title,
        variantId: variantId || 'default',
        expectedPrice: offer.minPriceNative,
        livePrice: null,
        ok: false,
        verdict: `Fetch error: ${err?.name === 'AbortError' ? 'Timeout' : (err?.message || err)}`
      });
    } finally {
      clearTimeout(timer);
    }
  }

  const mdLines = [
    '#### 6-Store Multi-Currency Live Variant Spot-Check',
    '| Store | Cur | Model | Variant ID | Catalog | Live | Verdict |',
    '|---|---|---|---|---:|---:|---|',
    ...rows.map((r) => `| \`${r.storeId}\` | ${r.currency} | ${r.title.slice(0, 38)} | \`${r.variantId}\` | ${r.expectedPrice} | ${r.livePrice ?? '-'} | ${r.ok ? 'OK' : r.verdict} |`)
  ];

  return {
    checkedCount: rows.length,
    currencyMismatches,
    priceOrStockMismatches,
    rows,
    markdown: mdLines.join('\n')
  };
}

async function runCli() {
  const args = process.argv.slice(2);
  const isCheckMode = args.includes('--check');
  const checkMode = getArgValue(args, '--mode', 'build');
  const argExpectedDate = getArgValue(args, '--expected-date', null);
  const liveUrl = getArgValue(args, '--verify-live', null);

  const config = readJsonUtf8(path.join(ROOT_DIR, 'site.config.json'));
  const stores = readJsonUtf8(path.join(DATA_DIR, 'stores.json'), []);
  const statusData = readJsonUtf8(path.join(DATA_DIR, 'store-status.json'), { stores: {} });
  const catalog = readJsonUtf8(path.join(DATA_DIR, 'catalog.json'), { generatedAt: null, stats: {}, products: [] });
  const ratesData = readJsonUtf8(path.join(DATA_DIR, 'rates.json'), { date: null });

  const enabledStores = stores.filter((s) => s.enabled !== false);
  const statusList = enabledStores.map((s) => statusData?.stores?.[s.id] || {
    id: s.id,
    name: s.name,
    status: 'pending',
    gearProductCount: 0,
    usingBackup: false
  });

  const getGearCnt = (s) => s.gearProductCount ?? s.inStockGearCount ?? 0;
  const okStores = statusList.filter((s) => s.status === 'ok' && getGearCnt(s) > 0);
  const backupStores = statusList.filter((s) => s.usingBackup || s.status === 'cached');
  const failedStores = statusList.filter((s) => s.status === 'failed' || s.status === 'pending');
  const zeroProductNoBackup = statusList.filter((s) => !s.usingBackup && getGearCnt(s) === 0);
  const degradedStores = statusList.filter((s) => s.status !== 'ok' || s.usingBackup || getGearCnt(s) === 0);

  const todayUtc = getTodayUtcDateStr();
  const statusDateFallback = statusData?.updatedAt ? String(statusData.updatedAt).slice(0, 10) : todayUtc;
  const catalogDate = catalog?.generatedAt ? String(catalog.generatedAt).slice(0, 10) : statusDateFallback;
  const totalProducts = catalog?.stats?.totalProducts ?? catalog?.products?.length ?? 0;
  const comparedProducts = catalog?.stats?.comparedProducts ?? 0;

  const ratesAgeDays = ratesData?.date
    ? (Date.parse(`${todayUtc}T00:00:00Z`) - Date.parse(`${ratesData.date}T00:00:00Z`)) / 86400000
    : Infinity;

  writeGithubOutput('problems', degradedStores.length);
  writeGithubOutput('zero_without_copy', zeroProductNoBackup.map((s) => s.id).join(','));
  writeGithubOutput('rates_date', ratesData?.date || '');
  writeGithubOutput('date', catalogDate);
  writeGithubOutput('products', totalProducts);

  if (!isCheckMode) {
    const md = [
      `### PalaScout Collection Summary (${catalogDate})`,
      `- **Stores**: ${okStores.length} of ${enabledStores.length} OK · ${backupStores.length} on 72h backup · ${failedStores.length} failed`,
      `- **Catalog**: ${totalProducts} padel racket & shoe models · **${comparedProducts} truly compared (2+ independent merchants)**`,
      `- **ECB Rates**: \`${ratesData?.date || 'missing'}\` (${Number.isFinite(ratesAgeDays) ? `${ratesAgeDays.toFixed(0)}d old` : 'unknown'})`
    ].join('\n');
    console.log(md);
    console.log(`::notice::PalaScout summary (${catalogDate}): ${okStores.length}/${enabledStores.length} stores OK, ${totalProducts} models (${comparedProducts} compared), FX ${ratesData?.date || 'missing'}`);
    if (backupStores.length > 0) {
      console.log(`::warning::72h backup cache active for: ${backupStores.map((s) => s.id).join(', ')}`);
    }
    if (zeroProductNoBackup.length > 0) {
      console.log(`::warning::Stores with 0 padel rackets/shoes and no backup: ${zeroProductNoBackup.map((s) => s.id).join(', ')}`);
    }
    appendStepSummary(md);
    return;
  }

  // Post-deploy check mode (never blocks deploy, alerts via exit code 1 if degraded)
  const alerts = [];
  const expectedDate = argExpectedDate || catalogDate || todayUtc;

  if (degradedStores.length >= 4) {
    alerts.push(`${degradedStores.length} stores are failed, on 72h backup, or at 0 padel rackets/shoes (threshold: 4): ${degradedStores.map((s) => s.id).join(', ')}`);
  }

  if (zeroProductNoBackup.length >= 1) {
    alerts.push(`${zeroProductNoBackup.length} store(s) have 0 padel rackets/shoes without a 72h backup: ${zeroProductNoBackup.map((s) => s.id).join(', ')}`);
  }

  if (!Number.isFinite(ratesAgeDays) || ratesAgeDays > 4) {
    alerts.push(`ECB exchange rates in data/rates.json are stale (${ratesData?.date || 'missing'}, > 4 days old).`);
  }

  if (liveUrl) {
    const initialWaitMs = Number(process.env.PS_VERIFY_INITIAL_MS ?? 30000);
    const retryWaitMs = Number(process.env.PS_VERIFY_RETRY_MS ?? 30000);
    await sleep(initialWaitMs);

    let liveVerified = false;
    let lastLiveDiagnostic = '';
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const sep = liveUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${liveUrl}${sep}_cb=${Date.now()}`, {
          headers: { 'User-Agent': 'PalaScout-HealthCheck/1.0', 'Cache-Control': 'no-cache' }
        });
        if (!res.ok) {
          lastLiveDiagnostic = `Live URL ${liveUrl} returned HTTP ${res.status}.`;
        } else {
          const html = await res.text();
          const match = html.match(/data-build-date="(\d{4}-\d{2}-\d{2})"/);
          const liveDate = match ? match[1] : null;
          if (liveDate === expectedDate) {
            liveVerified = true;
            break;
          }
          lastLiveDiagnostic = `Live site build date (${liveDate || 'missing'}) does not match expected catalog date (${expectedDate}).`;
        }
      } catch (err) {
        lastLiveDiagnostic = `Could not reach live URL ${liveUrl}: ${err?.message || err}`;
      }
      if (attempt < 4) {
        await sleep(retryWaitMs);
      }
    }
    if (!liveVerified) {
      alerts.push(lastLiveDiagnostic);
    }
  }

  let sampleReportMd = '';
  if (checkMode === 'fetch' && Array.isArray(catalog?.products) && catalog.products.length > 0) {
    const sampleRes = await runLiveOfferSampleCheck({
      catalog,
      statusData,
      stores,
      sampleDelayMs: 500,
      timeoutMs: 10000,
      maxSamples: 6
    });
    sampleReportMd = sampleRes.markdown;
    console.log('\n' + sampleReportMd);

    if (sampleRes.currencyMismatches >= 1) {
      alerts.push(`${sampleRes.currencyMismatches} live currency mismatch(es) detected in 6-store cart_currency spot-check.`);
    }
    if (sampleRes.priceOrStockMismatches >= 2) {
      alerts.push(`${sampleRes.priceOrStockMismatches} of ${sampleRes.checkedCount} sampled offers differed in live price or variant stock (threshold: 2).`);
    } else if (sampleRes.priceOrStockMismatches === 1) {
      const warnRow = sampleRes.rows.find((r) => !r.ok);
      console.log(`::warning::1 minor live variant drift (${warnRow?.storeId}: ${warnRow?.verdict}) - within single-item tolerance.`);
    }
  }

  if (alerts.length === 0) {
    const msg = [
      `### Daily check (${checkMode}): All good`,
      `- Stores OK: ${okStores.length}/${enabledStores.length} · Compared models: ${comparedProducts} · Catalog date: \`${expectedDate}\` · Rates date: \`${ratesData?.date}\``,
      ...(sampleReportMd ? ['', sampleReportMd] : [])
    ].join('\n');
    console.log(msg);
    console.log(`::notice::Daily check (${checkMode}) passed: ${okStores.length}/${enabledStores.length} stores OK, build date ${expectedDate}, FX ${ratesData?.date}.`);
    appendStepSummary(msg);
    process.exit(0);
  } else {
    for (const a of alerts) {
      console.error(`::error::${a}`);
    }
    const msg = [
      `### Daily check (${checkMode}): ACTION NEEDED (${alerts.length} alert${alerts.length === 1 ? '' : 's'})`,
      ...alerts.map((a) => `- ALERT: ${a}`),
      `- Stores summary: ${okStores.length}/${enabledStores.length} OK · ${backupStores.length} backup · ${failedStores.length} failed · ${config.siteName}`,
      ...(sampleReportMd ? ['', sampleReportMd] : [])
    ].join('\n');
    console.error(msg);
    appendStepSummary(msg);
    process.exit(1);
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  runCli().catch((err) => {
    console.error('[HealthCheck] Unexpected error:', err);
    process.exit(1);
  });
}

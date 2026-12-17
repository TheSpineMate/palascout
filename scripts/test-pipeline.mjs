import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readJsonUtf8, writeJsonUtf8 } from './lib/fs-utf8.mjs';
import { parseEcbXml, convertCurrency } from './lib/rates.mjs';
import {
  encodeHandleSafe,
  buildStoreVariantUrl,
  applyAffiliateTemplate
} from './lib/affiliates.mjs';
import { downloadStoreCatalog, compileSkipMatcher, MAX_PAGES_PER_STORE } from './lib/download.mjs';
import {
  normalizeCatalog,
  checkPadelExclusion,
  detectBrand,
  detectCategory,
  reconcileHandleAndTitle
} from './lib/normalize.mjs';
import { buildCollections } from './lib/collections.mjs';
import { updatePriceHistory, getProductHistoryMetrics } from './lib/history.mjs';
import { renderLogoRgba, renderOpaqueAvatarRgba } from './lib/icon.mjs';
import { shouldRecordPriceHistory } from './fetch-prices.mjs';
import { runLiveOfferSampleCheck } from './health-summary.mjs';
import { buildSite } from './build.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function walkFiles(dir, ignoreDirs = new Set(['dist', '.cache', 'node_modules', '.git'])) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, ignoreDirs));
    } else {
      results.push(full);
    }
  }
  return results;
}

function extractPngIdatData(pngBuf) {
  const chunks = [];
  let offset = 8;
  while (offset + 8 <= pngBuf.length) {
    const len = pngBuf.readUInt32BE(offset);
    const type = pngBuf.toString('ascii', offset + 4, offset + 8);
    if (type === 'IDAT') {
      chunks.push(pngBuf.subarray(offset + 8, offset + 8 + len));
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }
  return zlib.inflateSync(Buffer.concat(chunks));
}

async function runTests() {
  console.log('=== PalaScout Automated Offline Verification Suite ===\n');

  // 1. Zero dependencies, UTF-8 without BOM, zero em-dashes, zero emojis & zero monospace
  const pkg = readJsonUtf8(path.join(ROOT_DIR, 'package.json'));
  assert.equal(pkg.name, 'palascout');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.dependencies, undefined, 'package.json must have zero dependencies');
  assert.equal(pkg.devDependencies, undefined, 'package.json must have zero devDependencies');

  const sourceFiles = walkFiles(ROOT_DIR);
  for (const file of sourceFiles) {
    const buf = fs.readFileSync(file);
    const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
    assert.equal(hasBom, false, `UTF-8 BOM forbidden in ${file}`);
  }

  for (const relTextFile of [
    'site.config.json',
    'data/stores.json',
    'data/affiliates.json',
    'scripts/lib/collections.mjs',
    'scripts/lib/guides.mjs',
    'scripts/lib/normalize.mjs',
    'scripts/build.mjs',
    'scripts/fetch-prices.mjs',
    'scripts/health-summary.mjs',
    'src/app.js',
    'src/style.css',
    'README.md'
  ]) {
    const txt = fs.readFileSync(path.join(ROOT_DIR, relTextFile), 'utf8');
    assert.ok(!txt.includes('\u2014'), `Source file ${relTextFile} must contain ZERO literal em-dashes`);
  }

  const cssRaw = fs.readFileSync(path.join(ROOT_DIR, 'src', 'style.css'), 'utf8');
  const jsRaw = fs.readFileSync(path.join(ROOT_DIR, 'src', 'app.js'), 'utf8');
  const buildRaw = fs.readFileSync(path.join(ROOT_DIR, 'scripts', 'build.mjs'), 'utf8');
  assert.ok(!/monospace|courier|consolas|jetbrains|fira\s*code/i.test(cssRaw), 'style.css must contain ZERO monospace fonts');
  assert.ok(cssRaw.includes('--brand:#ea580c') && cssRaw.includes('--brand-hover:#c2410c') && cssRaw.includes('--brand-soft:#ffedd5'), 'style.css must use Solar Clay Terracotta (#ea580c) brand palette');
  assert.ok(cssRaw.includes('Archivo') && cssRaw.includes('Figtree') && cssRaw.includes('-0.03em') && cssRaw.includes('tabular-nums'), 'style.css must enforce Archivo + Figtree minimalist typography with -0.03em and tabular-nums');
  assert.ok(!/\p{Extended_Pictographic}/u.test(cssRaw) && !/\p{Extended_Pictographic}/u.test(jsRaw) && !/\p{Extended_Pictographic}/u.test(buildRaw), 'UI source files must contain ZERO emojis (custom 2px vector SVGs only)');
  console.log(`[PASS] 1. Zero dependencies, UTF-8 without BOM, zero em-dashes, zero emojis, #ea580c palette & Archivo/Figtree typography verified across ${sourceFiles.length} files.`);

  // 2. 54 Stores, Config, Workflow, Zones, Sister-Store Groups & Affiliate Templates
  assert.equal(MAX_PAGES_PER_STORE, 100, 'MAX_PAGES_PER_STORE must be 100');
  const siteCfg = readJsonUtf8(path.join(ROOT_DIR, 'site.config.json'));
  assert.equal(siteCfg.siteName, 'PalaScout');
  assert.equal(siteCfg.siteUrl, 'https://palascout.com');
  assert.equal(siteCfg.historyFloorDate, '2026-12-17', 'historyFloorDate must be set to 2026-12-17');
  assert.deepEqual(siteCfg.visitorCurrencies, ['USD', 'EUR', 'GBP', 'CAD', 'AUD']);
  assert.equal(siteCfg.categories.length, 5);
  assert.deepEqual(
    siteCfg.categories.map((c) => c.id),
    ['power-rackets', 'hybrid-rackets', 'control-rackets', 'light-rackets', 'padel-shoes']
  );

  const priceHistDisk = readJsonUtf8(path.join(ROOT_DIR, 'data', 'price-history.json'));
  assert.equal(priceHistDisk.floorDate, '2026-12-17', 'data/price-history.json floorDate must be 2026-12-17');
  assert.equal(typeof priceHistDisk.products, 'object', 'data/price-history.json products must be an object');

  const workflowYml = fs.readFileSync(path.join(ROOT_DIR, '.github', 'workflows', 'daily-update.yml'), 'utf8');
  assert.ok(workflowYml.includes("'29 4 * * *'") && workflowYml.includes("'29 16 * * *'"), 'Workflow must configure 04:29 & 16:29 UTC crons');
  assert.ok(workflowYml.includes('group: palascout-pages'), 'Workflow concurrency group must be palascout-pages');
  assert.ok(workflowYml.includes('catalog-v2-') && !workflowYml.includes('catalog-v1-'), 'Workflow must use catalog-v2- cache key');
  assert.ok(workflowYml.includes('>=800') && workflowYml.includes('>= 800'), 'Workflow must require >= 800 products before caching catalog');
  assert.ok(workflowYml.includes('PalaScout Bot') && workflowYml.includes('--verify-live "https://palascout.com"'));

  const stores = readJsonUtf8(path.join(ROOT_DIR, 'data', 'stores.json'));
  const affiliates = readJsonUtf8(path.join(ROOT_DIR, 'data', 'affiliates.json'));
  assert.equal(stores.length, 54, 'stores.json must preserve all 54 verified Padel Shopify stores');
  assert.equal(affiliates.length, 54, 'affiliates.json must preserve all 54 store entries');
  assert.ok(stores.every((s) => ['us', 'ca', 'uk', 'eu', 'au'].includes(s.zone)), 'Every store must define zone in [us, ca, uk, eu, au]');
  assert.equal(stores.find((s) => s.id === 'padelmarket-us')?.merchantGroup, 'padelmarket-group');
  assert.equal(stores.find((s) => s.id === 'padelmarket-eu')?.merchantGroup, 'padelmarket-group');
  assert.equal(stores.find((s) => s.id === 'justpadel-eu')?.merchantGroup, 'justpadel-group');
  assert.equal(stores.find((s) => s.id === 'justpadel-au')?.merchantGroup, 'justpadel-group');
  assert.equal(stores.find((s) => s.id === 'everythingpadel-uk')?.merchantGroup, 'everythingpadel-group');
  assert.equal(stores.find((s) => s.id === 'everythingpadel-au')?.merchantGroup, 'everythingpadel-group');
  assert.equal(stores.find((s) => s.id === 'nox-us')?.merchantGroup, 'nox-official');
  assert.equal(stores.find((s) => s.id === 'nox-eu')?.merchantGroup, 'nox-official');

  assert.equal(encodeHandleSafe('nox-at10™-genius-18k'), 'nox-at10%E2%84%A2-genius-18k', 'Non-ASCII ™ must be percent-encoded');
  assert.equal(encodeHandleSafe('nox-at10%E2%84%A2-genius-18k'), 'nox-at10%E2%84%A2-genius-18k', 'Existing %XX must NEVER double-encode');
  assert.equal(
    buildStoreVariantUrl({ domain: 'padelusa.com' }, 'nox-at10-genius-18k-2026', 44556677),
    'https://padelusa.com/products/nox-at10-genius-18k-2026?variant=44556677'
  );

  const sampleVarUrl = 'https://padelproshop.com/products/bullpadel-vertex-04-2025?variant=998877';
  const upPromoteWrapped = applyAffiliateTemplate(sampleVarUrl, '{url}?sca_ref=84210.PALASCOUT');
  assert.equal(upPromoteWrapped, 'https://padelproshop.com/products/bullpadel-vertex-04-2025?variant=998877&sca_ref=84210.PALASCOUT');
  assert.equal((upPromoteWrapped.match(/\?/g) || []).length, 1, 'UpPromote template must never produce double ?');

  const awinWrapped = applyAffiliateTemplate(
    sampleVarUrl,
    'https://www.awin1.com/cread.php?awinmid=29501&awinaffid=3177231&ued={url_encoded}'
  );
  assert.equal(
    awinWrapped,
    'https://www.awin1.com/cread.php?awinmid=29501&awinaffid=3177231&ued=https%3A%2F%2Fpadelproshop.com%2Fproducts%2Fbullpadel-vertex-04-2025%3Fvariant%3D998877'
  );
  assert.equal((awinWrapped.match(/\?/g) || []).length, 1);

  const testSkip = compileSkipMatcher(['exact-skip', '^copy-of-', '-used$', 're:test-\\d+']);
  assert.equal(testSkip('copy-of-vertex-04'), true);
  assert.equal(testSkip('nox-at10-used'), true);
  assert.equal(testSkip('nox-at10-genius-18k'), false);
  console.log('[PASS] 2. 54 stores, config, workflow, shipping zones, sister-store merchantGroups & affiliate templates verified.');

  // 3. ECB XML & Multi-Currency Conversion (EUR, USD, GBP, CAD, AUD, CHF, SEK, DKK, NOK, PLN, NZD)
  const sampleXml = `
    <gesmes:Envelope>
      <Cube>
        <Cube time="2026-12-11">
          <Cube currency="USD" rate="1.0800"/>
          <Cube currency="GBP" rate="0.8350"/>
          <Cube currency="CAD" rate="1.5500"/>
          <Cube currency="AUD" rate="1.6500"/>
          <Cube currency="CHF" rate="0.9300"/>
          <Cube currency="SEK" rate="11.270"/>
          <Cube currency="DKK" rate="7.4750"/>
          <Cube currency="NOK" rate="10.720"/>
          <Cube currency="PLN" rate="4.4600"/>
          <Cube currency="NZD" rate="2.0050"/>
        </Cube>
      </Cube>
    </gesmes:Envelope>`;
  const parsedRates = parseEcbXml(sampleXml);
  assert.equal(parsedRates.date, '2026-12-11');
  const chfToUsd = convertCurrency(186, 'CHF', 'USD', parsedRates);
  assert.ok(Math.abs(chfToUsd - 216) < 0.05, '186 CHF should convert cleanly to 216 USD');
  const plnToEur = convertCurrency(446, 'PLN', 'EUR', parsedRates);
  assert.ok(Math.abs(plnToEur - 100) < 0.05, '446 PLN should convert cleanly to 100 EUR');
  console.log('[PASS] 3. ECB XML parsing & EUR/USD/GBP/CAD/AUD/CHF/SEK/DKK/NOK/PLN/NZD conversions verified.');

  // 4. Download Polite Pagination (until empty page), Strict cart_currency Guard & 72h Backup Cache
  const tempRoot = path.join(ROOT_DIR, '.cache', 'test-run');
  fs.rmSync(tempRoot, { recursive: true, force: true });
  const tempCacheStores = path.join(tempRoot, 'cache-stores');

  const requestedPages = [];
  const mockGoodFetch = async (url, opts) => {
    assert.ok(url.includes('currency=EUR'), 'URL must include &currency=EUR');
    assert.equal(opts.headers.Cookie, 'cart_currency=EUR');
    const pageNum = Number(new URL(url).searchParams.get('page'));
    requestedPages.push(pageNum);
    const products = pageNum === 1
      ? [{ id: 101, title: 'NOX<br>AT10 Genius 18K Alum 2026', handle: 'nox-at10-18k-2026', variants: [{ id: 11, price: '249.95', available: true }] }]
      : pageNum === 2
        ? [
            { id: 102, title: 'Bullpadel Vertex 04 2025', handle: 'bullpadel-vertex-04-2025', variants: [{ id: 12, price: '219.95', available: true }] },
            { id: 103, title: 'Draft Pala', handle: 'copy-of-vertex-04', variants: [{ id: 13, price: '99.99', available: true }] }
          ]
        : [];
    return new Response(JSON.stringify({ products }), {
      status: 200,
      headers: { 'set-cookie': 'cart_currency=EUR; path=/' }
    });
  };

  const goodRes = await downloadStoreCatalog(
    { id: 'padelproshop', domain: 'padelproshop.com', currency: 'EUR', skipHandles: ['^copy-of-'] },
    { cacheDir: tempCacheStores, fetchImpl: mockGoodFetch, pageDelayMs: 1 }
  );
  assert.equal(goodRes.ok, true);
  assert.deepEqual(requestedPages, [1, 2, 3], 'Pagination must continue past <250 page 1 and stop ONLY on empty page 3');
  assert.equal(goodRes.products.length, 2, 'copy-of- handle must be skipped during download');
  assert.equal(goodRes.products[0].title, 'NOX AT10 Genius 18K Alum 2026', 'Inline <br> must be stripped from title');

  const mockChfHijackFetch = async () => new Response(JSON.stringify({ products: [] }), {
    status: 200,
    headers: { 'set-cookie': 'cart_currency=CHF; path=/' }
  });
  const hijackRes = await downloadStoreCatalog(
    { id: 'padelproshop', domain: 'padelproshop.com', currency: 'EUR', skipHandles: [] },
    { cacheDir: tempCacheStores, fetchImpl: mockChfHijackFetch, pageDelayMs: 1 }
  );
  assert.equal(hijackRes.usingBackup, true, 'CHF hijack after prior clean EUR cache must fall back to verified 72h EUR backup');

  const freshHijackRes = await downloadStoreCatalog(
    { id: 'padelusa', domain: 'padelusa.com', currency: 'USD', skipHandles: [] },
    { cacheDir: tempCacheStores, fetchImpl: mockChfHijackFetch, pageDelayMs: 1 }
  );
  assert.equal(freshHijackRes.ok, false, 'Set-Cookie cart_currency=CHF on USD store without backup must fail!');
  assert.match(freshHijackRes.error, /Currency mismatch/);
  console.log('[PASS] 4. Polite pagination (until empty page), <br> title cleanup, strict cart_currency guard & 72h backup verified.');

  // 5. Normalization: Multilingual (EN/ES/FR/NL), Exclusions, Free-Bonus Cleanup, Strict Spec Separation, Sister Stores & 100% ?variant=ID
  const ratesData = readJsonUtf8(path.join(ROOT_DIR, 'data', 'rates.json'));
  const syntheticPayloads = [
    {
      storeId: 'padelusa', // US · USD
      products: [
        // --- SURGICAL EXCLUSIONS (0 pollution!) ---
        { id: 1, title: 'Like New NOX AT10 Genius 18K 2025 Padel Racket', handle: 'like-new-nox-at10-18k', vendor: 'NOX', product_type: 'Padel Rackets', variants: [{ id: 101, price: '169.00', available: true }] },
        { id: 2, title: 'Used Bullpadel Vertex 04 2025 Racket', handle: 'bullpadel-vertex-04-preowned', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 102, price: '149.00', available: true }] },
        { id: 3, title: 'Pala de Test Babolat Technical Viper 2025', handle: 'pala-test-babolat-viper', vendor: 'Babolat', product_type: 'Palas', variants: [{ id: 103, price: '139.00', available: true }] },
        { id: 4, title: 'StarVie Metheora Dual Segunda Mano Tara Estetica', handle: 'starvie-metheora-tara', vendor: 'StarVie', product_type: 'Palas', variants: [{ id: 104, price: '129.00', available: true }] },
        { id: 5, title: 'HEAD Padel Pro S+ Balls Box 24x3 Cans', handle: 'head-padel-pro-s-box-24x3', vendor: 'HEAD', product_type: 'Padel Balls', variants: [{ id: 105, price: '169.99', available: true }] },
        { id: 6, title: 'Cajon Pelotas Bullpadel Next Pro 24 Botes', handle: 'cajon-pelotas-bullpadel', vendor: 'Bullpadel', product_type: 'Pelotas', variants: [{ id: 106, price: '145.00', available: true }] },
        { id: 7, title: 'Pascal Box 3B Padel Ball Pressurizer', handle: 'pascal-box-3b', vendor: 'Pascal Box', product_type: 'Accessories', variants: [{ id: 107, price: '59.99', available: true }] },
        { id: 8, title: 'Bullpadel Vertex BPP-25001 Paletero Padel Bag', handle: 'bullpadel-vertex-paletero', vendor: 'Bullpadel', product_type: 'Bags', variants: [{ id: 108, price: '129.99', available: true }] },
        { id: 9, title: 'NOX Pro Series Backpack Mochila Black', handle: 'nox-pro-mochila', vendor: 'NOX', product_type: 'Mochilas', variants: [{ id: 109, price: '89.99', available: true }] },
        { id: 10, title: 'Wilson Tour Padel Overgrip Drum of 60', handle: 'wilson-overgrip-60', vendor: 'Wilson', product_type: 'Overgrips', variants: [{ id: 110, price: '99.99', available: true }] },
        { id: 11, title: 'Bullpadel Hesacore Tour Grip', handle: 'bullpadel-hesacore', vendor: 'Bullpadel', product_type: 'Grips', variants: [{ id: 111, price: '24.99', available: true }] },
        { id: 12, title: 'ShockOut Dual Pro Grip & Dampeners', handle: 'shockout-dampeners', vendor: 'ShockOut', product_type: 'Accessories', variants: [{ id: 112, price: '54.99', available: true }] },
        { id: 13, title: 'Bullpadel World Padel Tour Technical T-Shirt', handle: 'bullpadel-tshirt', vendor: 'Bullpadel', product_type: 'Apparel', variants: [{ id: 113, price: '54.99', available: true }] },
        { id: 14, title: 'Adidas Club Padel Skort Falda Women', handle: 'adidas-padel-skort', vendor: 'Adidas', product_type: 'Skirts', variants: [{ id: 114, price: '59.99', available: true }] },
        { id: 15, title: 'Padel USA Digital Gift Card', handle: 'padel-usa-gift-card', vendor: 'Padel USA', product_type: 'Gift Cards', variants: [{ id: 115, price: '100.00', available: true }] },
        { id: 16, title: 'Pack Bullpadel Vertex 04 + Paletero Vertex + Overgrips', handle: 'pack-vertex-04-paletero', vendor: 'Bullpadel', product_type: 'Packs', variants: [{ id: 116, price: '329.99', available: true }] },
        { id: 17, title: 'Joola Ben Johns Perseus CFS 16mm Pickleball Paddle', handle: 'joola-perseus-pickleball', vendor: 'Joola', product_type: 'Paddles', variants: [{ id: 117, price: '249.99', available: true }] },
        { id: 18, title: 'NOX ML10 Beach Tennis Racket 2025', handle: 'nox-ml10-beach-tennis', vendor: 'NOX', product_type: 'Beach Tennis', variants: [{ id: 118, price: '219.99', available: true }] },
        { id: 19, title: 'Babolat Pure Aero 98 16x19 Unstrung Tennis Racquet', handle: 'babolat-pure-aero-98', vendor: 'Babolat', product_type: 'Racquets', variants: [{ id: 119, price: '259.00', available: true }] },
        { id: 20, title: 'Siux Trilogy Pre-Order Placeholder Racket', handle: 'siux-trilogy-placeholder', vendor: 'Siux', product_type: 'Padel Rackets', variants: [{ id: 120, price: '999.99', available: true }] },
        { id: 21, title: 'Bullpadel Free Promo Item Zero Price', handle: 'bullpadel-zero-price', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 121, price: '0.00', available: true }] },

        // --- VALID MODELS: NOX STRICT VERSION SEPARATION (12K vs 18K vs Attack vs 2025 vs JR) ---
        {
          id: 201,
          title: 'NOX AT10 Genius 12K 2026 by Agustín Tapia Padel Racket',
          handle: 'nox-at10-genius-12k-2026-by-agustin-tapia',
          vendor: 'Padel USA', // retailer vendor -> must resolve to NOX!
          product_type: 'Padel Rackets',
          images: [{ id: 901, src: 'https://cdn.shopify.com/s/files/1/at10-12k-2026.jpg' }],
          options: [{ name: 'Weight', position: 1 }],
          variants: [
            { id: 20101, title: '360-365g', option1: '360-365g', price: '289.99', compare_at_price: '329.99', available: true },
            { id: 20102, title: '366-370g', option1: '366-370g', price: '289.99', available: true }
          ],
          body_text: 'Teardrop 12K carbon face with MLD Black EVA core engineered with Agustin Tapia for the 2026 tour.'
        },
        {
          id: 202,
          title: 'NOX AT10 Genius 18K Alum 2026 by Agustin Tapia + Free Overgrip',
          handle: 'nox-at10-genius-18k-alum-2026-plus-free-overgrip',
          vendor: 'NOX',
          product_type: 'Padel Rackets',
          variants: [{ id: 20201, title: 'Default Title', price: '299.99', compare_at_price: '349.99', available: true }]
        },
        {
          id: 203,
          title: 'NOX AT10 Genius Attack 18K Alum 2026 Padel Racket',
          handle: 'nox-at10-genius-attack-18k-alum-2026',
          vendor: 'NOX',
          product_type: 'Padel Rackets',
          variants: [{ id: 20301, title: 'Default Title', price: '309.99', available: true }]
        },
        {
          id: 204,
          title: 'NOX AT10 Genius 18K Alum 2025 Padel Racket',
          handle: 'nox-at10-genius-18k-alum-2025',
          vendor: 'NOX',
          product_type: 'Padel Rackets',
          variants: [{ id: 20401, title: 'Default Title', price: '219.99', compare_at_price: '319.99', available: true }]
        },
        {
          id: 205,
          title: 'NOX AT10 Genius JR 2026 Junior Padel Racket',
          handle: 'nox-at10-genius-jr-2026',
          vendor: 'NOX',
          product_type: 'Junior Rackets',
          variants: [{ id: 20501, title: 'Default Title', price: '89.99', available: true }]
        },
        {
          id: 206,
          title: 'NOX ML10 Pro Cup Luxury 3K 2025 Padel Racket',
          handle: 'nox-ml10-pro-cup-luxury-3k-2025',
          vendor: 'NOX',
          product_type: 'Padel Rackets',
          variants: [{ id: 20601, title: 'Default Title', price: '209.99', available: true }]
        },

        // --- BULLPADEL STRICT VERSION SEPARATION (Vertex 04 vs Hybrid vs Comfort/CMF vs Woman/W vs JR) ---
        { id: 211, title: 'Bullpadel Vertex 04 2025 Padel Racket', handle: 'bullpadel-vertex-04-2025', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 21101, price: '259.99', compare_at_price: '329.99', available: true }] },
        { id: 212, title: 'Bullpadel Vertex 04 Hybrid 2025 Padel Racket', handle: 'bullpadel-vertex-04-hybrid-2025', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 21201, price: '249.99', available: true }] },
        { id: 213, title: 'Bullpadel Vertex 04 Comfort 2025 Padel Racket', handle: 'bullpadel-vertex-04-comfort-2025', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 21301, price: '219.99', available: true }] },
        { id: 214, title: 'Bullpadel Vertex 04 Woman 2025 Padel Racket', handle: 'bullpadel-vertex-04-woman-2025', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 21401, price: '229.99', available: true }] },
        { id: 215, title: 'Bullpadel Vertex 04 JR 2025 Padel Racket', handle: 'bullpadel-vertex-04-jr-2025', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 21501, price: '84.99', available: true }] },
        { id: 216, title: 'Bullpadel Hack 04 2025 Padel Racket', handle: 'bullpadel-hack-04-2025', vendor: 'Bullpadel', product_type: 'Padel Rackets', variants: [{ id: 21601, price: '259.99', available: true }] },

        // --- ADIDAS STRICT VERSION SEPARATION (Metalbone 3.4 vs HRD+ 3.4 vs Ctrl 3.4 vs 3.3) ---
        { id: 221, title: 'Adidas Metalbone 3.4 Padel Racket', handle: 'adidas-metalbone-3-4', vendor: 'Adidas', product_type: 'Padel Rackets', variants: [{ id: 22101, price: '319.99', available: true }] },
        { id: 222, title: 'Adidas Metalbone HRD+ 3.4 Padel Racket', handle: 'adidas-metalbone-hrd-plus-3-4', vendor: 'Adidas', product_type: 'Padel Rackets', variants: [{ id: 22201, price: '329.99', available: true }] },
        { id: 223, title: 'Adidas Metalbone Ctrl 3.4 Padel Racket', handle: 'adidas-metalbone-ctrl-3-4', vendor: 'Adidas', product_type: 'Padel Rackets', variants: [{ id: 22301, price: '309.99', available: true }] },
        { id: 224, title: 'Adidas Metalbone 3.3 2024 Padel Racket', handle: 'adidas-metalbone-3-3-2024', vendor: 'Adidas', product_type: 'Padel Rackets', variants: [{ id: 22401, price: '199.99', available: true }] },

        // --- OTHER POWER / HYBRID MODELS FOR COLLECTION INDEXATION THRESHOLDS (>=6 total, >=3 compared) ---
        { id: 231, title: 'Babolat Technical Viper 2025 Padel Racket', handle: 'babolat-technical-viper-2025', vendor: 'Babolat', product_type: 'Padel Rackets', variants: [{ id: 23101, price: '269.99', available: true }] },
        { id: 232, title: 'HEAD Coello Pro 2025 Padel Racket', handle: 'head-coello-pro-2025', vendor: 'HEAD', product_type: 'Padel Rackets', variants: [{ id: 23201, price: '279.99', available: true }] },
        { id: 233, title: 'Siux Electra ST4 Pro 2025 Padel Racket', handle: 'siux-electra-st4-pro-2025', vendor: 'Siux', product_type: 'Padel Rackets', variants: [{ id: 23301, price: '269.99', available: true }] },
        { id: 234, title: 'HEAD Speed Pro 2025 Padel Racket', handle: 'head-speed-pro-2025', vendor: 'HEAD', product_type: 'Padel Rackets', variants: [{ id: 23401, price: '249.99', available: true }] },
        { id: 235, title: 'Babolat Air Viper 2025 Padel Racket', handle: 'babolat-air-viper-2025', vendor: 'Babolat', product_type: 'Padel Rackets', variants: [{ id: 23501, price: '259.99', available: true }] },

        // --- PADEL SHOES (Men's vs Women's separated + US & EU sizes) ---
        {
          id: 241,
          title: "Babolat Jet Premura 2 Men's Padel Shoes White/Orange",
          handle: 'babolat-jet-premura-2-mens-white-orange',
          vendor: 'Babolat',
          product_type: 'Padel Shoes',
          options: [{ name: 'Size', position: 1 }, { name: 'Color', position: 2 }],
          variants: [
            { id: 24101, title: 'US 9.5 / White Orange', option1: '9.5', option2: 'White / Orange', price: '159.00', available: true },
            { id: 24102, title: 'US 10.5 / White Orange', option1: '10.5', option2: 'White / Orange', price: '159.00', available: true }
          ]
        },
        {
          id: 242,
          title: "Babolat Jet Premura 2 Women's Padel Shoes Mint",
          handle: 'babolat-jet-premura-2-womens-mint',
          vendor: 'Babolat',
          product_type: 'Padel Shoes',
          options: [{ name: 'Size', position: 1 }],
          variants: [{ id: 24201, title: 'US 7.5', option1: '7.5', price: '154.00', available: true }]
        }
      ]
    },
    {
      storeId: 'cork-us', // US · USD (Official Cork Brand + "+ FREE Backpack" promo gift suffix cleanup!)
      products: [
        {
          id: 290,
          title: 'Cork Supreme Control III + FREE Backpack | Pre-Sale - Fulfilment from Jan 10',
          handle: 'cork-supreme-control-iii-plus-free-backpack',
          vendor: 'Cork Padel USA',
          product_type: 'Padel Rackets',
          variants: [{ id: 29001, title: 'Default Title', price: '389.00', available: true }]
        }
      ]
    },
    {
      storeId: 'padelproshop', // ES · EUR (Spanish titles + short "25" season codes + EU shoe sizes + ASICS single-category brand!)
      products: [
        {
          id: 301,
          title: 'Pala de pádel Nox AT10 Genius 12K 2026',
          handle: 'pala-nox-at10-genius-12k-2026',
          vendor: 'Nox',
          product_type: 'Palas de Padel',
          variants: [{ id: 30101, title: 'Default Title', price: '219.95', compare_at_price: '289.95', available: true }]
        },
        {
          id: 302,
          title: 'Pala Nox AT10 Genius 18K Aluminized 2026',
          handle: 'pala-nox-at10-genius-18k-alum-2026',
          vendor: 'Nox',
          product_type: 'Palas',
          variants: [{ id: 30201, title: 'Default Title', price: '229.95', available: true }]
        },
        // Short season codes "25" + "CMF" + "W 25" -> MUST merge with 2025 Comfort and 2025 Woman!
        { id: 311, title: 'Bullpadel Vertex 04 25', handle: 'bullpadel-vertex-04-25', vendor: 'Bullpadel', product_type: 'Palas', variants: [{ id: 31101, price: '194.95', available: true }] },
        { id: 313, title: 'Bullpadel Vertex 04 CMF 25', handle: 'bullpadel-vertex-04-cmf-25', vendor: 'Bullpadel', product_type: 'Palas', variants: [{ id: 31301, price: '159.95', available: true }] },
        { id: 314, title: 'Bullpadel Vertex 04 W 25', handle: 'bullpadel-vertex-04-w-25', vendor: 'Bullpadel', product_type: 'Palas', variants: [{ id: 31401, price: '169.95', available: true }] },
        { id: 316, title: 'Bullpadel Hack 04 25', handle: 'bullpadel-hack-04-25', vendor: 'Bullpadel', product_type: 'Palas', variants: [{ id: 31601, price: '199.95', available: true }] },
        { id: 321, title: 'Pala Adidas Metalbone 3.4 2025 Ale Galan', handle: 'pala-adidas-metalbone-3-4-2025', vendor: 'Adidas', product_type: 'Palas', variants: [{ id: 32101, price: '249.95', available: true }] },
        { id: 331, title: 'Babolat Technical Viper 2025', handle: 'babolat-technical-viper-2025-es', vendor: 'Babolat', product_type: 'Palas', variants: [{ id: 33101, price: '209.95', available: true }] },
        { id: 332, title: 'HEAD Arturo Coello Pro 2025', handle: 'head-arturo-coello-pro-2025', vendor: 'HEAD', product_type: 'Palas', variants: [{ id: 33201, price: '214.95', available: true }] },
        { id: 333, title: 'Siux Electra ST4 Pro 2025 Franco Stupaczuk', handle: 'siux-electra-st4-pro-2025', vendor: 'Siux', product_type: 'Palas', variants: [{ id: 33301, price: '204.95', available: true }] },
        { id: 390, title: 'Cork Supreme Control III', handle: 'cork-supreme-control-iii', vendor: 'Cork', product_type: 'Palas', variants: [{ id: 39001, price: '315.00', available: true }] },
        {
          id: 341,
          // Rare EU 39 single-size clearance at €79.95 while EU 42/43 are €124.95 (tests oneSizeDeal disclosure!)
          title: 'Zapatillas Babolat Jet Premura 2 Hombre Negro Azul',
          handle: 'zapatillas-babolat-jet-premura-2-hombre',
          vendor: 'Babolat',
          product_type: 'Zapatillas de Padel',
          options: [{ name: 'Talla', position: 1 }],
          variants: [
            { id: 34101, title: '39', option1: '39', price: '79.95', compare_at_price: '160.00', available: true },
            { id: 34102, title: '42', option1: '42', price: '124.95', available: true },
            { id: 34103, title: '43', option1: '43', price: '124.95', available: true }
          ]
        },
        // 6 ASICS Padel Shoes (100% in padel-shoes) to test >= 80% Brand x Category anti-cannibalization!
        { id: 351, title: 'Zapatillas ASICS Gel-Resolution X Padel Hombre', handle: 'asics-gel-resolution-x-padel-men', vendor: 'Asics', product_type: 'Zapatillas Padel', variants: [{ id: 35101, title: '42', price: '129.95', available: true }] },
        { id: 352, title: 'Zapatillas ASICS Solution Speed FF 3 Padel Hombre', handle: 'asics-solution-speed-ff-3-padel-men', vendor: 'Asics', product_type: 'Zapatillas Padel', variants: [{ id: 35201, title: '42.5', price: '124.95', available: true }] },
        { id: 353, title: 'Zapatillas ASICS Sonicsmash FF Padel Hombre', handle: 'asics-sonicsmash-ff-padel-men', vendor: 'Asics', product_type: 'Zapatillas Padel', variants: [{ id: 35301, title: '43', price: '119.95', available: true }] },
        { id: 354, title: 'Zapatillas ASICS Gel-Challenger 14 Padel Hombre', handle: 'asics-gel-challenger-14-padel-men', vendor: 'Asics', product_type: 'Zapatillas Padel', variants: [{ id: 35401, title: '42', price: '89.95', available: true }] },
        { id: 355, title: 'Zapatillas ASICS Gel-Dedicate 8 Padel Hombre', handle: 'asics-gel-dedicate-8-padel-men', vendor: 'Asics', product_type: 'Zapatillas Padel', variants: [{ id: 35501, title: '43', price: '64.95', available: true }] },
        { id: 356, title: 'Zapatillas ASICS Game FF Padel Hombre', handle: 'asics-game-ff-padel-men', vendor: 'Asics', product_type: 'Zapatillas Padel', variants: [{ id: 35601, title: '44', price: '74.95', available: true }] }
      ]
    },
    {
      storeId: 'espritpadelshop', // FR · EUR (French titles merging!)
      products: [
        {
          id: 401,
          title: 'Raquette de padel Nox AT10 Genius 12K 2026',
          handle: 'raquette-de-padel-nox-at10-genius-12k-2026',
          vendor: 'Pro Padel Toulouse', // retailer vendor string -> must detect NOX!
          product_type: 'Raquettes de Padel',
          variants: [{ id: 40101, title: 'Default Title', price: '224.90', available: true }]
        },
        // OOS row on Bullpadel Vertex 04 2025 to verify OOS row renders ZERO .size-tag elements
        {
          id: 411,
          title: 'Raquette Bullpadel Vertex 04 2025',
          handle: 'raquette-bullpadel-vertex-04-2025',
          vendor: 'Bullpadel',
          product_type: 'Raquettes',
          variants: [{ id: 41101, title: '365g', price: '219.90', available: false }]
        },
        { id: 451, title: 'Chaussures ASICS Gel-Resolution X Padel Homme', handle: 'chaussures-asics-gel-resolution-x-padel-homme', vendor: 'ASICS', product_type: 'Chaussures Padel', variants: [{ id: 45101, title: '42', price: '134.90', available: true }] },
        { id: 452, title: 'Chaussures ASICS Solution Speed FF 3 Padel Homme', handle: 'chaussures-asics-solution-speed-ff-3-padel-homme', vendor: 'ASICS', product_type: 'Chaussures Padel', variants: [{ id: 45201, title: '42.5', price: '129.90', available: true }] },
        { id: 453, title: 'Chaussures ASICS Sonicsmash FF Padel Homme', handle: 'chaussures-asics-sonicsmash-ff-padel-homme', vendor: 'ASICS', product_type: 'Chaussures Padel', variants: [{ id: 45301, title: '43', price: '124.90', available: true }] }
      ]
    },
    {
      storeId: 'padelwebshop', // NL · EUR (Dutch titles merging!)
      products: [
        {
          id: 501,
          title: 'Nox AT10 Genius 12K 2026 Padelracket',
          handle: 'nox-at10-genius-12k-2026-padelracket',
          vendor: 'Nox',
          product_type: 'Padelrackets',
          variants: [{ id: 50101, title: 'Default Title', price: '229.95', available: true }]
        }
      ]
    },
    {
      storeId: 'racquetguys-ca', // CA · CAD (Multi-sport store: non-padel tennis/squash shoes MUST be rejected, signature padel shoes accepted!)
      products: [
        { id: 601, title: "ASICS Gel-Resolution 9 Clay Men's Tennis Shoes", handle: 'asics-gel-res-9-clay-tennis', vendor: 'ASICS', product_type: 'Tennis Shoes', variants: [{ id: 60101, title: '10', price: '189.95', available: true }] },
        { id: 602, title: "Salming Recoil Kobra Men's Squash Indoor Shoes", handle: 'salming-kobra-squash', vendor: 'Salming', product_type: 'Indoor Shoes', variants: [{ id: 60201, title: '10', price: '179.95', available: true }] },
        { id: 603, title: "Babolat Jet Premura 2 Men's Shoes", handle: 'babolat-jet-premura-2-men-ca', vendor: 'Babolat', product_type: 'Court Footwear', variants: [{ id: 60301, title: '10', price: '199.95', available: true }] }
      ]
    },
    {
      storeId: 'ninepadel', // GB · GBP (UK store with UK shoe sizes + placeholder 999.99 £ variant rejected)
      products: [
        {
          id: 701,
          title: "Babolat Jet Premura 2 Men's Padel Shoes",
          handle: 'babolat-jet-premura-2-mens-uk',
          vendor: 'Babolat',
          product_type: 'Padel Shoes',
          options: [{ name: 'Size', position: 1 }],
          variants: [
            { id: 70101, title: '9', option1: '9', price: '124.99', available: true },
            { id: 70102, title: '10 (Preorder Placeholder)', option1: '10', price: '999.99', available: true }
          ]
        }
      ]
    },
    {
      storeId: 'padelgear-ch', // CH · CHF (Swiss Francs store)
      products: [
        { id: 751, title: 'NOX AT10 Genius 18K Alum 2026', handle: 'nox-at10-genius-18k-alum-2026-ch', vendor: 'NOX', product_type: 'Padel Rackets', variants: [{ id: 75101, price: '239.00', available: true }] }
      ]
    },
    {
      storeId: 'padelcode-au', // AU · AUD (Australian store)
      products: [
        { id: 781, title: 'Bullpadel Vertex 04 2025 Padel Racket', handle: 'bullpadel-vertex-04-2025-au', vendor: 'Padel Racket Australia', product_type: 'Padel Rackets', variants: [{ id: 78101, price: '389.00', available: true }] }
      ]
    },
    // --- ANTI-SISTER-STORE GROUP #1: `padelmarket-group` (`padelmarket-us` + `padelmarket-eu`) ---
    {
      storeId: 'padelmarket-us',
      products: [
        { id: 801, title: 'StarVie Triton Pro 2025 Padel Racket', handle: 'starvie-triton-pro-2025-us', vendor: 'StarVie', product_type: 'Padel Rackets', variants: [{ id: 80101, price: '279.99', available: true }] }
      ]
    },
    {
      storeId: 'padelmarket-eu',
      products: [
        { id: 802, title: 'Pala StarVie Triton Pro 2025', handle: 'pala-starvie-triton-pro-2025-eu', vendor: 'StarVie', product_type: 'Palas', variants: [{ id: 80201, price: '229.95', available: true }] }
      ]
    },
    // --- ANTI-SISTER-STORE GROUP #2: `osaka-official` (`osaka-us` + `osaka-eu`) + field-hockey exclusion ---
    {
      storeId: 'osaka-us',
      products: [
        { id: 810, title: 'Osaka Pro Tour Low Bow Field Hockey Stick', handle: 'osaka-field-hockey-low-bow', vendor: 'Osaka World USA', product_type: 'Hockey Sticks', variants: [{ id: 81001, price: '299.00', available: true }] },
        { id: 811, title: 'Osaka Vision Pro Power Padel Racket 2025', handle: 'osaka-vision-pro-power-2025-us', vendor: 'USA B2C OSAKA WORLD', product_type: 'Padel Rackets', variants: [{ id: 81101, price: '219.00', available: true }] }
      ]
    },
    {
      storeId: 'osaka-eu',
      products: [
        { id: 812, title: 'Osaka Vision Pro Power Padel Racket 2025', handle: 'osaka-vision-pro-power-2025-eu', vendor: 'Osaka World', product_type: 'Padel Rackets', variants: [{ id: 81201, price: '189.00', available: true }] }
      ]
    }
  ];

  const { catalog } = normalizeCatalog({
    storePayloads: syntheticPayloads,
    stores,
    ratesData
  });

  // 5a. Verify ZERO excluded items leaked into catalog
  for (const p of catalog.products) {
    assert.ok(
      !/like new|used|test|tara|24x3|pelotas|botes|pascal|paletero|mochila|backpack|overgrip|hesacore|shockout|t-shirt|skort|falda|gift card|perseus|pickleball|beach tennis|pure aero|placeholder|zero price|gel-resolution 9|kobra|low bow/i.test(p.title),
      `Excluded item leaked into catalog: ${p.title}`
    );
  }

  // 5b. Verify EN + ES + FR + NL multilingual merge & proPlayer extraction on NOX AT10 Genius 12K 2026
  const at10_12k_2026 = catalog.products.find((p) => p.brandSlug === 'nox' && p.slug.includes('12k') && p.slug.includes('2026'));
  assert.ok(at10_12k_2026, 'NOX AT10 Genius 12K 2026 must exist');
  assert.equal(at10_12k_2026.category, 'hybrid-rackets');
  assert.equal(at10_12k_2026.inStockStoreCount, 4, 'EN (US) + ES + FR + NL listings must merge into 4 in-stock stores');
  assert.equal(at10_12k_2026.isCompared, true);
  assert.equal(at10_12k_2026.proPlayer, 'Agustin Tapia');
  assert.equal(at10_12k_2026.carbonFace, '12k');
  assert.equal(at10_12k_2026.seasonYear, '2026');

  // 5c. Verify STRICT SEPARATION of 18K vs 12K vs Attack vs 2025 vs JR on NOX AT10
  const at10_18k_2026 = catalog.products.find((p) => p.brandSlug === 'nox' && p.slug.includes('18k') && p.slug.includes('2026') && !p.slug.includes('attack'));
  const at10_atk_18k_2026 = catalog.products.find((p) => p.brandSlug === 'nox' && p.slug.includes('attack'));
  const at10_18k_2025 = catalog.products.find((p) => p.brandSlug === 'nox' && p.slug.includes('18k') && p.slug.includes('2025'));
  const at10_jr_2026 = catalog.products.find((p) => p.brandSlug === 'nox' && p.isJunior);

  assert.ok(at10_18k_2026 && at10_atk_18k_2026 && at10_18k_2025 && at10_jr_2026, 'All 5 NOX AT10 versions must exist as separate products');
  const noxSlugs = new Set([at10_12k_2026.slug, at10_18k_2026.slug, at10_atk_18k_2026.slug, at10_18k_2025.slug, at10_jr_2026.slug]);
  assert.equal(noxSlugs.size, 5, '12K, 18K, Attack 18K, 2025, and JR must NEVER merge together');
  assert.equal(at10_18k_2026.inStockStoreCount, 3, 'AT10 18K Alum 2026 (+ Free Overgrip US, Aluminized ES, CHF CH) must merge cleanly across 3 stores');
  assert.equal(at10_atk_18k_2026.category, 'power-rackets');
  assert.equal(at10_jr_2026.category, 'light-rackets');

  // 5d. Verify STRICT SEPARATION & short-code harmonization on Bullpadel Vertex 04 (Standard vs Hybrid vs Comfort/CMF vs Woman/W vs JR)
  const v04Std = catalog.products.find((p) => p.brandSlug === 'bullpadel' && p.category === 'power-rackets' && p.slug.includes('vertex-04') && !p.slug.includes('comfort'));
  const v04Hyb = catalog.products.find((p) => p.brandSlug === 'bullpadel' && p.category === 'hybrid-rackets' && p.slug.includes('vertex-04'));
  const v04Cmf = catalog.products.find((p) => p.brandSlug === 'bullpadel' && p.slug.includes('comfort'));
  const v04Wom = catalog.products.find((p) => p.brandSlug === 'bullpadel' && p.category === 'light-rackets' && !p.isJunior);
  const v04Jr = catalog.products.find((p) => p.brandSlug === 'bullpadel' && p.isJunior);

  assert.ok(v04Std && v04Hyb && v04Cmf && v04Wom && v04Jr, 'All 5 Bullpadel Vertex 04 variants must remain separate');
  assert.equal(v04Std.inStockStoreCount, 3, '"Vertex 04 2025" (US + AU) and "Vertex 04 25" (ES) must merge cleanly while FR OOS stays OOS');
  assert.equal(v04Cmf.inStockStoreCount, 2, '"Vertex 04 Comfort 2025" and "Vertex 04 CMF 25" must merge cleanly');
  assert.equal(v04Wom.inStockStoreCount, 2, '"Vertex 04 Woman 2025" and "Vertex 04 W 25" must merge cleanly');

  // 5e. Verify "+ FREE Backpack | Pre-Sale..." merged Cork Supreme Control III across US & ES!
  const corkCtrl = catalog.products.find((p) => p.brandSlug === 'cork');
  assert.ok(corkCtrl && corkCtrl.inStockStoreCount === 2 && corkCtrl.isCompared, 'Cork Supreme Control III + FREE Backpack must strip gift suffix and merge with standard model');

  // 5f. Verify Adidas Metalbone 3.4 vs HRD+ 3.4 vs Ctrl 3.4 vs 3.3 separation
  const adidasModels = catalog.products.filter((p) => p.brandSlug === 'adidas');
  assert.equal(adidasModels.length, 4, 'Metalbone 3.4, HRD+ 3.4, Ctrl 3.4, and 3.3 (2024) must stay 4 distinct products');
  const mb34 = adidasModels.find((p) => p.category === 'power-rackets' && p.seasonYear === '2025' && !p.slug.includes('hrd'));
  assert.equal(mb34.inStockStoreCount, 2, '"Adidas Metalbone 3.4" and "Pala Adidas Metalbone 3.4 2025 Ale Galan" must merge');

  // 5g. Verify Padel Shoes (Men's vs Women's separated, US/EU/UK sizes normalized, 999.99 £ placeholder dropped, oneSizeDeal flagged)
  const premuraMen = catalog.products.find((p) => p.category === 'padel-shoes' && p.brandSlug === 'babolat' && p.shoeGender === 'mens');
  const premuraWomen = catalog.products.find((p) => p.category === 'padel-shoes' && p.brandSlug === 'babolat' && p.shoeGender === 'womens');
  assert.ok(premuraMen && premuraWomen && premuraMen.slug !== premuraWomen.slug);
  assert.equal(premuraMen.inStockStoreCount, 4, 'US + ES + CA + UK Men Jet Premura 2 must merge across 4 stores');
  assert.ok(premuraMen.inStockSizes.includes('EU 42') && premuraMen.inStockSizes.includes('US 9.5') && premuraMen.inStockSizes.includes('UK 9'));
  assert.ok(!premuraMen.inStockSizes.includes('UK 10'), '999.99 GBP placeholder variant must be rejected');
  assert.equal(premuraMen.oneSizeDeal, true, 'Single-size EU 39 clearance at €79.95 must trigger oneSizeDeal');

  // 5h. Verify Anti-Sister-Store Rule (`padelmarket-group` and `osaka-official`)
  const tritonPro = catalog.products.find((p) => p.brandSlug === 'starvie');
  const osakaVision = catalog.products.find((p) => p.brandSlug === 'osaka');
  for (const sisterProd of [tritonPro, osakaVision]) {
    assert.ok(sisterProd, 'Sister-store product must exist');
    assert.equal(sisterProd.inStockStoreCount, 2, 'Sister-store product is in stock at 2 regional domains');
    assert.equal(sisterProd.inStockMerchantGroupCount, 1, 'Sister stores share 1 merchantGroup');
    assert.equal(sisterProd.isCompared, false, 'Sister-store product MUST NOT count as compared/indexable');
  }

  // 5i. Verify 100% `?variant=ID` deep links on EVERY in-stock offer and variant tuple
  let checkedInStockOffers = 0;
  for (const p of catalog.products) {
    for (const o of p.offers) {
      if (o.inStock) {
        checkedInStockOffers++;
        assert.match(o.url, /^https:\/\/[^/]+\/products\/[^?]+\?variant=\d+$/, `Offer URL missing ?variant=ID: ${o.url}`);
        for (const tup of o.variants) {
          assert.match(tup[6], /^https:\/\/[^/]+\/products\/[^?]+\?variant=\d+$/, `Variant tuple URL missing ?variant=ID: ${tup[6]}`);
        }
      }
    }
  }
  assert.equal(checkedInStockOffers >= 25, true);
  console.log(`[PASS] 5. Multilingual EN/ES/FR/NL merges, exclusions, free-bonus cleanup, strict spec separation, sister-store guard & 100% ?variant=ID verified across ${checkedInStockOffers} in-stock offers.`);

  // 5bis. Zero-Defect Pass: Accented Exclusions, Positive Racket Guard, Handle Reconciliation/Year, Brand Unifications, Joma/Bullpadel Shoes & Golden Rule #4
  const accentedAndLeakItems = [
    { title: 'Débardeur Bullpadel Flow Femme', handle: 'debardeur-bullpadel-flow', vendor: 'Bullpadel', product_type: 'Textile' },
    { title: 'Brassière Adidas Padel Support', handle: 'brassiere-adidas-padel', vendor: 'Adidas', product_type: 'Vêtements' },
    { title: 'Sweat à capuche NOX Pro Gris', handle: 'sweat-a-capuche-nox-pro', vendor: 'NOX', product_type: 'Sweats' },
    { title: 'Gel Énergétique Overstim.s Citron', handle: 'gel-energetique-overstims', vendor: 'Overstims', product_type: 'Nutrition' },
    { title: 'Bullpadel Dames Sportjurk Wit', handle: 'bullpadel-dames-sportjurk', vendor: 'Bullpadel', product_type: 'Padel' },
    { title: 'Jogging Uniseks NOX Team', handle: 'jogging-uniseks-nox', vendor: 'NOX', product_type: 'Padel' },
    { title: 'Crocs Classic Clog White', handle: 'crocs-classic-clog', vendor: 'Crocs Europe', product_type: 'Shoes' },
    { title: 'Birkenstock Arizona EVA Slide', handle: 'birkenstock-arizona-slide', vendor: 'Birkenstock', product_type: 'Shoes' },
    { title: 'Bullpadel Running Move Pro Shoes', handle: 'bullpadel-running-move-pro', vendor: 'Bullpadel', product_type: 'Zapatillas' },
    { title: 'NOX Lifestyle Casual Sneakers', handle: 'nox-lifestyle-sneakers', vendor: 'NOX', product_type: 'Shoes' },
    { title: 'ON Cloud 5 Waterproof Shoes', handle: 'on-cloud-5-shoes', vendor: 'ON', product_type: 'Shoes' },
    { title: 'Lunettes de Padel Red Bull Spect Eyewear', handle: 'lunettes-red-bull-spect', vendor: 'Red Bull Spect', product_type: 'Padel' },
    { title: 'Bollé Sport Sunglasses', handle: 'bolle-sport-sunglasses', vendor: 'Bollé', product_type: 'Padel' },
    { title: 'Filet de Padel Officiel Maison du Filet', handle: 'filet-de-padel-officiel', vendor: 'Maison du Filet', product_type: 'Padel' },
    { title: 'Padel Netz inkl. Netzpfosten', handle: 'padel-netz-netzpfosten', vendor: 'Tegra', product_type: 'Padel' },
    { title: 'Voon Padel Reboteador Smart Rebounder', handle: 'voon-padel-reboteador', vendor: 'Voon', product_type: 'Padel' },
    { title: 'PadelPlay Smart Racket Sensor', handle: 'padelplay-smart-sensor', vendor: 'PadelPlay', product_type: 'Padel' },
    { title: 'TotalSpin Sablage Spin Enhancement Spray', handle: 'totalspin-sablage-spray', vendor: 'TotalSpin', product_type: 'Padel' },
    { title: 'Floky No Strain Biomechanical Arm Sleeve', handle: 'floky-no-strain', vendor: 'Floky', product_type: 'Padel' },
    { title: 'Yonex Super Grap 12-P White', handle: 'yonex-super-grap-12-p', vendor: 'Yonex', product_type: 'Padel' },
    { title: 'ProtecPro Frame Protection Tape', handle: 'protecpro-frame-protection-tape', vendor: 'ProtecPro', product_type: 'Padel' },
    { title: 'Bullpadel Back Pack Vertex Black', handle: 'bullpadel-back-pack-vertex', vendor: 'Bullpadel', product_type: 'Padel' },
    { title: 'Padma Set Complete Padel Kit', handle: 'padma-set-padel-kit', vendor: 'Padma', product_type: 'Padel' }
  ];
  for (const leakItem of accentedAndLeakItems) {
    const ex = checkPadelExclusion(leakItem);
    assert.equal(ex.excluded, true, `Out-of-scope item MUST be excluded: "${leakItem.title}"`);
  }

  // Positive racket guard: Nike, Quiet Please, Endless (without racket noun), and ASICS (shoe-only) must NEVER enter rackets
  for (const nonRacket of [
    { title: 'Nike Court Dri-FIT Victory', handle: 'nike-court-victory', vendor: 'Nike', product_type: 'Padel', variants: [{ id: 1, option1: 'M', price: '65.00', available: true }] },
    { title: 'Quiet Please Club Master', handle: 'quiet-please-club-master', vendor: 'Quiet Please', product_type: 'Padel', variants: [{ id: 2, option1: 'L', price: '75.00', available: true }] },
    { title: 'Endless Minimal HW Royal', handle: 'endless-minimal-hw-royal', vendor: 'Endless', product_type: 'Padel', variants: [{ id: 3, option1: 'S', price: '69.00', available: true }] },
    { title: 'ASICS Pro Padel Edition', handle: 'asics-pro-padel-edition', vendor: 'ASICS', product_type: 'Padel', variants: [{ id: 4, title: 'Default Title', price: '110.00', available: true }] }
  ]) {
    const ex = checkPadelExclusion(nonRacket);
    if (!ex.excluded) {
      const b = detectBrand(nonRacket, stores[0]);
      const c = detectCategory(nonRacket, b, stores[0]);
      assert.equal(c, null, `Positive racket guard must block non-racket "${nonRacket.title}" (got ${c})`);
    }
  }

  // Handle reconciliation (`head-coello-vibe-2025` mis-titled `"Head Coello Motion 2025"` + `-2027` handle vs `2026` title conflict)
  assert.equal(
    reconcileHandleAndTitle('Head Coello Motion 2025', 'head-coello-vibe-2025'),
    'Head Coello Vibe 2025',
    'Handle head-coello-vibe-2025 must fix merchant title typo Motion -> Vibe'
  );
  assert.equal(
    reconcileHandleAndTitle('Raquette Nox AT10 Genius 18K Alum 2026', 'raquette-de-padel-nox-at10-genius-18k-alum-2027'),
    'Raquette Nox AT10 Genius 18K Alum 2027',
    'Handle ending in -2027 must resolve year conflict against 2026 title to 2027'
  );

  // 100% Tennis shoe exclusion: shoe with "tennis shoes" in description and zero "padel" anywhere must be rejected
  const yonexTennisOnly = {
    title: "Yonex Eclipsion 5 Men's Ruby Red",
    handle: 'yonex-eclipsion-5-ruby-red',
    vendor: 'Yonex',
    product_type: 'Shoes',
    body_text: 'Tour-level all-court tennis shoes engineered for aggressive hard-court baselines.',
    variants: [{ id: 88, option1: '43', price: '139.00', available: true }]
  };
  assert.equal(
    detectCategory(yonexTennisOnly, detectBrand(yonexTennisOnly, stores[0]), stores[0]),
    null,
    '100% Tennis shoe without "padel" in title, tags, or description must be rejected from padel-shoes'
  );

  const zeroDefectPayloads = [
    {
      storeId: 'padelusa',
      products: [
        { id: 9001, title: "Wilson Courtglide Padel Men's Shoes White/Navy Blazer/Quarry", handle: 'wilson-courtglide-padel-white-navy-blazer-quarry', vendor: 'Wilson', product_type: 'Padel Shoes', options: [{ name: 'Size', position: 1 }], variants: [{ id: 90011, option1: '10', price: '99.00', available: true }] },
        { id: 9002, title: 'HEAD Speed Pro Padel Racket', handle: 'head-speed-pro-2025-padel-racket', vendor: 'HEAD', product_type: 'Padel Rackets', variants: [{ id: 90021, price: '249.99', available: true }] },
        { id: 9003, title: 'Babolat x Lamborghini BL.002 Bronce Padel Racket', handle: 'babolat-x-lamborghini-bl-002-bronce', vendor: 'Babolat', product_type: 'Padel Rackets', variants: [{ id: 90031, price: '599.00', available: true }] },
        { id: 9004, title: 'PALLAP Evoforce Dark Star 2026 Padel Racket', handle: 'pallap-evoforce-dark-star-2026', vendor: 'PALLAP Padel', product_type: 'Padel Rackets', variants: [{ id: 90041, price: '209.00', available: true }] },
        { id: 9005, title: 'Harlem Huracan 12K 2026 Padel Racket', handle: 'harlem-huracan-12k-2026', vendor: 'Harlem Padel', product_type: 'Padel Rackets', variants: [{ id: 90051, price: '199.00', available: true }] },
        { id: 9006, title: 'Kanso EQ Fly 2 SC Padel Shoes White', handle: 'kanso-eq-fly-2-sc-padel-shoes', vendor: 'Kanso Sports NA', product_type: 'Padel Shoes', options: [{ name: 'Size', position: 1 }], variants: [{ id: 90061, option1: '10', price: '155.00', available: true }] },
        { id: 9007, title: "Heroe's Predator 2026 Padel Racket", handle: 'heroes-predator-2026', vendor: "Heroe's Brand Sport", product_type: 'Padel Rackets', variants: [{ id: 90071, price: '210.00', available: true }] },
        { id: 9008, title: 'Ocean Air Bullet Pro 2025 Padel Racket', handle: 'ocean-air-bullet-pro-2025', vendor: 'Ocean Air Performance', product_type: 'Padel Rackets', variants: [{ id: 90081, price: '220.00', available: true }] },
        { id: 9009, title: "Bullpadel Ionic W 26V Women's Padel Shoes White", handle: 'bullpadel-ionic-w-26v-white', vendor: 'Bullpadel', product_type: 'Padel Shoes', options: [{ name: 'Size', position: 1 }], variants: [{ id: 90091, option1: '8', price: '129.00', available: true }] }
      ]
    },
    {
      storeId: 'padelproshop',
      products: [
        { id: 9101, title: 'Zapatillas Wilson Courtglide Padel Blanco', handle: 'zapatillas-wilson-courtglide-padel-blanco', vendor: 'Wilson', product_type: 'Zapatillas Padel', options: [{ name: 'Talla', position: 1 }], variants: [{ id: 91011, option1: '43', price: '74.95', available: true }] },
        { id: 9102, title: 'Head Speed Pro', handle: '1900-head-speed-pro', vendor: 'HEAD', product_type: 'Palas', variants: [{ id: 91021, price: '99.95', available: true }] },
        { id: 9103, title: 'Pala SET Platinum Wolf Control 2025 Sanyo Gutiérrez', handle: 'pala-set-platinum-wolf-control-sanyo-gutierrez', vendor: 'Set', product_type: 'Palas', variants: [{ id: 91031, price: '164.46', available: true }] },
        { id: 9104, title: 'Zapatillas Joma Set 2501 Negro TSETW2501C', handle: 'zapatillas-joma-set-2501-negro', vendor: 'Joma', product_type: 'Zapatillas Padel', options: [{ name: 'Talla', position: 1 }], variants: [{ id: 91041, option1: '43', price: '54.95', available: true }] },
        { id: 9105, title: 'Babolat Lamborghini BL002 Bronze Padel Racket', handle: 'babolat-lamborghini-bl002-bronze', vendor: 'Babolat', product_type: 'Palas', variants: [{ id: 91051, price: '549.00', available: true }] },
        { id: 9106, title: 'Pallap Evoforce Dark Star 2026', handle: 'pallap-evoforce-dark-star-26', vendor: 'Pro Padel', product_type: 'Palas', variants: [{ id: 91061, price: '179.95', available: true }] },
        { id: 9109, title: 'Zapatillas Bullpadel Ionic W 26I Turquesa', handle: 'zapatillas-bullpadel-ionic-w-26i-turquesa', vendor: 'Bullpadel', product_type: 'Zapatillas Padel', options: [{ name: 'Talla', position: 1 }], variants: [{ id: 91091, option1: '39', price: '89.95', available: true }] }
      ]
    },
    {
      storeId: 'padelgear-ch',
      products: [
        { id: 9201, title: 'Head Coello Motion 2025', handle: 'head-coello-vibe-2025', vendor: 'HEAD', product_type: 'Padel Rackets', variants: [{ id: 92011, price: '129.00', available: true }] },
        { id: 9202, title: 'Head Coello Motion 2025', handle: 'head-coello-motion-2025', vendor: 'HEAD', product_type: 'Padel Rackets', variants: [{ id: 92021, price: '219.00', available: true }] },
        { id: 9204, title: 'Joma Set Padel Shoes 2308 Black', handle: 'joma-set-padel-shoes-2308', vendor: 'Joma', product_type: 'Padel Shoes', options: [{ name: 'Size', position: 1 }], variants: [{ id: 92041, option1: '42', price: '59.00', available: true }] }
      ]
    },
    {
      storeId: 'ongoal',
      products: [
        { id: 9301, title: 'Adidas Metalbone Ale Galán 2026', handle: 'adidas-13', vendor: 'Adidas', product_type: 'Padelracket', variants: [{ id: 93011, price: '249.00', available: true }] }
      ]
    }
  ];

  const { catalog: zdCat } = normalizeCatalog({ storePayloads: zeroDefectPayloads, stores, ratesData });

  const courtglide = zdCat.products.find((p) => p.brandSlug === 'wilson' && p.slug.includes('courtglide'));
  assert.ok(courtglide && courtglide.inStockStoreCount === 2, 'Wilson Courtglide White/Navy Blazer/Quarry must NOT be excluded and must merge cleanly with Spanish Blanco');
  assert.ok(courtglide.inStockColors.some((c) => c.includes('Navy Blazer')), 'Navy Blazer colorway must be preserved in offer color metadata');

  const setWolf = zdCat.products.find((p) => p.brand === 'SET');
  assert.ok(setWolf && setWolf.category === 'control-rackets', 'SET Platinum Wolf Control 2025 must resolve to brand SET in control-rackets');

  const jomaSet = zdCat.products.find((p) => p.brand === 'Joma' && p.slug.includes('joma-set'));
  assert.ok(jomaSet && jomaSet.inStockStoreCount === 2, 'Joma Set 2501 TSETW2501C and Joma Set 2308 must stay brand Joma and merge into 1 shoe model');

  const speedPro2025 = zdCat.products.find((p) => p.slug.includes('head-speed-pro-2025'));
  const speedProYearless = zdCat.products.find((p) => p.slug === 'head-speed-pro-padel-racket');
  assert.ok(speedPro2025 && speedProYearless && speedPro2025.slug !== speedProYearless.slug, 'Handle year 2025 must NEVER merge with yearless 1900-head-speed-pro');

  const coelloVibe = zdCat.products.find((p) => p.slug.includes('coello-vibe-2025'));
  const coelloMotion = zdCat.products.find((p) => p.slug.includes('coello-motion-2025'));
  assert.ok(coelloVibe && coelloMotion && coelloVibe.slug !== coelloMotion.slug, 'head-coello-vibe-2025 and head-coello-motion-2025 must NEVER merge');

  const bl002 = zdCat.products.find((p) => p.slug.includes('bl002'));
  assert.ok(bl002 && bl002.inStockStoreCount === 2, 'Babolat x Lamborghini BL.002 Bronce and Babolat Lamborghini BL002 Bronze must merge');

  const pallap = zdCat.products.find((p) => p.brand === 'Pallap');
  assert.ok(pallap && pallap.inStockStoreCount === 2, 'PALLAP Padel and Pallap (with retailer vendor) must unify to Pallap and merge');
  assert.ok(zdCat.products.some((p) => p.brand === 'Harlem'), 'Harlem Padel must unify to Harlem');
  assert.ok(zdCat.products.some((p) => p.brand === 'Kanso'), 'Kanso Sports NA must unify to Kanso');
  assert.ok(zdCat.products.some((p) => p.brand === 'Ocean Air'), 'Ocean Air Performance must unify to Ocean Air');
  const heroesProd = zdCat.products.find((p) => p.brand === "Heroe's");
  assert.ok(heroesProd && !/heroe's\s+heroe's/i.test(heroesProd.title), "Heroe's Brand Sport must unify to Heroe's without doubling prefix");

  const ionicW26 = zdCat.products.find((p) => p.brand === 'Bullpadel' && p.category === 'padel-shoes');
  assert.ok(ionicW26 && ionicW26.seasonYear === '2026' && ionicW26.shoeGender === 'womens' && ionicW26.inStockStoreCount === 2, 'Bullpadel Ionic W 26V and 26I Turquesa must merge into 2026 womens');

  const ongoalMb26 = zdCat.products.find((p) => p.brand === 'Adidas' && p.slug.includes('metalbone-2026'));
  assert.ok(ongoalMb26 && ongoalMb26.seasonYear === '2026', 'ongoal generic handle adidas-13 must map cleanly to Adidas Metalbone 2026');

  // Pass 3: Cross-category itemKind majority-vote merge (0 `-2` duplicate `<h1>`), 1-cent offer sort precision & compound brand 2nd-word dedup
  const pass3Payloads = [
    {
      storeId: 'padelusa', // USD
      products: [
        { id: 9401, title: 'HEAD Extreme One 2025 Padel Racket', handle: 'head-extreme-one-2025-us', vendor: 'HEAD', product_type: 'Padel Rackets', body_text: 'Diamond power frame.', variants: [{ id: 94011, price: '240.55', available: true }] },
        { id: 9402, title: 'StarVie Vie Eternal 2027 Padel Racket', handle: 'starvie-eternal-2027', vendor: 'StarVie', product_type: 'Padel Rackets', variants: [{ id: 94021, price: '219.00', available: true }] },
        { id: 9403, title: 'Drop Shot Shot Canyon Pro 2026 Padel Racket', handle: 'drop-shot-canyon-pro-2026', vendor: 'Drop Shot', product_type: 'Padel Rackets', variants: [{ id: 94031, price: '229.00', available: true }] },
        { id: 9404, title: 'Black Crown Crown Hurricane Pro 4.0 Padel Racket', handle: 'black-crown-hurricane-pro-4-0', vendor: 'Black Crown', product_type: 'Padel Rackets', variants: [{ id: 94041, price: '199.00', available: true }] },
        { id: 9405, title: 'Royal Padel Padel M27 Light 2026 Padel Racket', handle: 'royal-padel-m27-light-2026', vendor: 'Royal Padel', product_type: 'Padel Rackets', variants: [{ id: 94051, price: '259.00', available: true }] }
      ]
    },
    {
      storeId: 'casaspadel', // USD (1 cent cheaper: $240.54 vs $240.55, even though "Casas Padel" < "Padel USA" or vice versa - test both!)
      products: [
        { id: 9411, title: 'HEAD Extreme One 2025 Padel Racket', handle: 'head-extreme-one-2025-cp', vendor: 'HEAD', product_type: 'Padel Rackets', body_text: 'Diamond power frame.', variants: [{ id: 94111, price: '240.56', available: true }] }
      ]
    },
    {
      storeId: 'padelpadel-us', // USD ($240.54 must sort BEFORE Padel USA $240.55 and Casas Padel $240.56!)
      products: [
        { id: 9421, title: 'HEAD Extreme One 2025 Padel Racket', handle: 'head-extreme-one-2025-pp', vendor: 'HEAD', product_type: 'Padel Rackets', body_text: 'Ultralight 345g frame for fast swings.', variants: [{ id: 94211, price: '240.54', available: true }] }
      ]
    }
  ];
  const { catalog: p3Cat } = normalizeCatalog({ storePayloads: pass3Payloads, stores, ratesData });
  const extremeOneList = p3Cat.products.filter((p) => p.slug.includes('extreme-one-2025'));
  assert.equal(extremeOneList.length, 1, 'Cross-category racket listings (2 power-rackets vs 1 light-rackets) must merge into 1 single product without -2 duplicate');
  assert.equal(extremeOneList[0].category, 'power-rackets', 'Majority vote (2 vs 1) must assign power-rackets');
  assert.deepEqual(
    extremeOneList[0].offers.map((o) => o.minPriceUsd),
    [240.54, 240.55, 240.56],
    'Offers separated by 1 cent ($240.54, $240.55, $240.56) must sort strictly in ascending cent order'
  );
  for (const prod of p3Cat.products) {
    assert.ok(
      !/\b(StarVie\s+Vie|Drop\s+Shot\s+Shot|Black\s+Crown\s+Crown|Royal\s+Padel\s+Padel|Padel\s+Padel\s+Racket)\b/i.test(prod.title),
      `Compound brand 2nd word must not duplicate in title: "${prod.title}"`
    );
  }

  // Verify Golden Rule #4 & Zero-Leak invariants on live disk catalog (`data/catalog.json` + `data/store-overlap-report.json`)
  const diskCatalogPath = path.join(ROOT_DIR, 'data', 'catalog.json');
  const diskOverlapPath = path.join(ROOT_DIR, 'data', 'store-overlap-report.json');
  const enabledStores = stores.filter((s) => s.enabled !== false);
  assert.equal(stores.find((s) => s.id === 'tacticalpadel')?.enabled, false, '0-comparison store tacticalpadel must have enabled: false');
  assert.equal(stores.find((s) => s.id === 'slazengerpadel')?.enabled, false, '0-comparison store slazengerpadel must have enabled: false');
  if (fs.existsSync(diskCatalogPath) && fs.existsSync(diskOverlapPath)) {
    const diskCat = readJsonUtf8(diskCatalogPath);
    const diskOverlap = readJsonUtf8(diskOverlapPath);
    if (diskCat.products.length >= 1000) {
      assert.equal(diskOverlap.stores.length, enabledStores.length, 'Overlap report must cover 100% of enabled stores');
      for (const st of diskOverlap.stores) {
        assert.ok(st.participatesInComparisons >= 1, `Golden Rule #4 violated: enabled store ${st.storeId} has participatesInComparisons=${st.participatesInComparisons}`);
      }
      assert.equal(diskCat.products.filter((p) => p.brand === 'Other').length, 0, 'Live catalog must have 0 "Other" brand products');
      const liveLeakHit = diskCat.products.find((p) =>
        /\b(crocs|birkenstock|debardeur|brassiere|sportjurk|lunettes|sunglasses|reboteador|overstim|floky|protecpro|paletero|mochila|pelotas|24x3|eclipsion)\b/i.test(`${p.title} ${p.slug}`) ||
        /\b(StarVie\s+Vie|Drop\s+Shot\s+Shot|Black\s+Crown\s+Crown|Royal\s+Padel\s+Padel|Padel\s+Padel\s+Racket)\b/i.test(p.title)
      );
      assert.equal(liveLeakHit, undefined, `Live catalog leak or doubled title word detected: ${liveLeakHit?.slug} (${liveLeakHit?.title})`);
      for (const p of diskCat.products) {
        for (let i = 1; i < p.offers.length; i++) {
          const prev = p.offers[i - 1];
          const curr = p.offers[i];
          assert.ok(!(curr.inStock && !prev.inStock), `In-stock offer sorted after OOS on ${p.slug}`);
          if (prev.inStock === curr.inStock) {
            assert.ok(prev.minPriceUsd <= curr.minPriceUsd, `Cent-level sort inversion on ${p.slug}: $${prev.minPriceUsd} before $${curr.minPriceUsd}`);
          }
        }
      }
    }
  }
  console.log(`[PASS] 5bis. Zero-Defect accented exclusions, positive racket guard, Navy Blazer/SET/Joma Set preservation, handle year/vibe reconciliation, brand unifications & Golden Rule #4 (${enabledStores.length}/${enabledStores.length} active stores >= 1 comparison) verified.`);

  // 6. Collections (in-stock only, Brand x Category >= 80% anti-cannibalization) & History Protection
  const evalCols = buildCollections(catalog.products, siteCfg);
  const power2025Col = evalCols.find((c) => c.path === '/power-rackets/2025/');
  assert.ok(power2025Col && power2025Col.isIndexable, '/power-rackets/2025/ must meet indexation threshold');

  const asicsShoesCol = evalCols.find((c) => c.path === '/padel-shoes/asics/');
  assert.ok(asicsShoesCol, '/padel-shoes/asics/ collection should be generated');
  assert.equal(asicsShoesCol.isIndexable, false, '100% single-category brand ASICS must set /padel-shoes/asics/ to noindex (>= 80% anti-cannibalization)');

  assert.equal(shouldRecordPriceHistory({ fromCacheOnly: false, env: {}, argv: ['node', 'fetch-prices.mjs'] }), false);
  assert.equal(shouldRecordPriceHistory({ fromCacheOnly: true, env: { GITHUB_ACTIONS: 'true' }, argv: [] }), false);
  assert.equal(shouldRecordPriceHistory({ fromCacheOnly: false, env: { GITHUB_ACTIONS: 'true' }, argv: [] }), true);
  assert.equal(shouldRecordPriceHistory({ fromCacheOnly: false, env: {}, argv: ['node', 'fetch-prices.mjs', '--record-history'] }), true);

  let hist = { floorDate: '2026-12-17', products: {} };
  hist = updatePriceHistory({ historyData: hist, catalogProducts: catalog.products, floorDate: '2026-12-17', todayDateStr: '2026-12-16' });
  assert.equal(Object.keys(hist.products).length, 0, 'Date 2026-12-16 before floorDate 2026-12-17 must record 0 points');

  for (const d of ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']) {
    hist = updatePriceHistory({ historyData: hist, catalogProducts: catalog.products, floorDate: '2026-12-17', todayDateStr: d });
  }
  const m7 = getProductHistoryMetrics(hist, at10_12k_2026.slug, { floorDate: '2026-12-17', minDaysFor30dLow: 7, todayDateStr: '2026-12-23' });
  assert.equal(m7.hasEnoughFor30dLow, true);
  console.log('[PASS] 6. In-stock collections, >=80% Brand/Category anti-cannibalization & price-history floorDate/CI guards verified.');

  // 7. Full Static Site Build, 4 Counters, Morning Pill, Dynamic Affiliates, SEO Gates, Icons & <15 KB Gzip Budget
  const tempData = path.join(tempRoot, 'data');
  const tempDist = path.join(tempRoot, 'dist');
  fs.mkdirSync(tempData, { recursive: true });

  const tempAffiliates = affiliates.map((a) => {
    if (a.storeId === 'padelproshop') {
      return { ...a, status: 'active', program: 'UpPromote', linkTemplate: '{url}?sca_ref=84210.PALASCOUT' };
    }
    if (a.storeId === 'padelusa') {
      return { ...a, status: 'active', program: 'Social Snowball', linkTemplate: '{url}?snowball=PALASCOUT' };
    }
    if (a.storeId === 'espritpadelshop') {
      return { ...a, status: 'active', program: 'Awin', linkTemplate: 'https://www.awin1.com/cread.php?awinmid=29501&awinaffid=3177231&ued={url_encoded}' };
    }
    return a;
  });

  const stampedCatalog = {
    ...catalog,
    generatedAt: '2026-12-23T04:29:00Z',
    products: catalog.products.map((p) => (
      p.slug === v04Std.slug
        ? { ...p, descriptionSnippet: 'La pala Bullpadel Vertex 04 ofrece máxima potencia y equilibrio para jugadores avanzados.' }
        : p
    ))
  };
  writeJsonUtf8(path.join(tempData, 'stores.json'), stores);
  writeJsonUtf8(path.join(tempData, 'affiliates.json'), tempAffiliates);
  writeJsonUtf8(path.join(tempData, 'rates.json'), ratesData);
  writeJsonUtf8(path.join(tempData, 'catalog.json'), stampedCatalog);
  writeJsonUtf8(path.join(tempData, 'price-history.json'), hist);
  writeJsonUtf8(path.join(tempData, 'store-status.json'), { updatedAt: '2026-12-23T04:29:00Z', stores: {} });
  writeJsonUtf8(path.join(tempData, 'lastmod.json'), {});

  buildSite({
    rootDir: ROOT_DIR,
    dataDir: tempData,
    outDir: tempDist,
    cacheDir: path.join(tempRoot, 'cache')
  });

  const sitemapXml = fs.readFileSync(path.join(tempDist, 'sitemap.xml'), 'utf8');
  const homeHtml = fs.readFileSync(path.join(tempDist, 'index.html'), 'utf8');
  const llmsTxt = fs.readFileSync(path.join(tempDist, 'llms.txt'), 'utf8');

  assert.ok(homeHtml.includes('data-build-date="2026-12-23"'));
  assert.ok(llmsTxt.includes('- Last update: 2026-12-23'));
  assert.ok(!/variant=ID/i.test(llmsTxt), 'llms.txt must not expose variant=ID jargon');
  assert.ok(homeHtml.includes('Find the best price on your <span>pala or padel shoes.</span>'));
  assert.ok(homeHtml.includes('class="hero-eyebrow-pill"') && homeHtml.includes('Prices checked morning &amp; evening'), 'Homepage must display morning & evening eyebrow pill');
  assert.ok(
    homeHtml.includes('class="hero-stats-strip"') &&
    homeHtml.includes('<span>products</span>') &&
    homeHtml.includes('<span>prices checked</span>') &&
    homeHtml.includes('<span>stores</span>') &&
    homeHtml.includes('<span>brands</span>'),
    'Homepage hero must display 4 live counters: products, prices checked, stores & brands'
  );
  assert.ok(homeHtml.includes('<link rel="preload" as="image" href="/assets/hero-padel.jpg" fetchpriority="high">'), 'Homepage must preload /assets/hero-padel.jpg');
  const heroPadelBuf = fs.readFileSync(path.join(tempDist, 'assets', 'hero-padel.jpg'));
  assert.ok(heroPadelBuf[0] === 0xff && heroPadelBuf[1] === 0xd8 && heroPadelBuf[2] === 0xff, 'dist/assets/hero-padel.jpg must be a valid JPEG');
  assert.ok(heroPadelBuf.length > 10000 && heroPadelBuf.length < 180 * 1024, `dist/assets/hero-padel.jpg must be < 180 KB, got ${heroPadelBuf.length}`);
  assert.equal((homeHtml.match(/class="zone-tile"/g) || []).length, 6, 'Homepage must render 6 Preply-style zone tiles (3x2 grid)');

  // Verify all 3 required buying guides exist
  for (const gSlug of ['how-to-choose-a-padel-racket', 'padel-racket-weight-and-elbow-guide', 'padel-shoes-sole-guide']) {
    assert.ok(fs.existsSync(path.join(tempDist, 'guides', gSlug, 'index.html')), `Guide /guides/${gSlug}/ must be built`);
    assert.ok(sitemapXml.includes(`/guides/${gSlug}/`), `Guide /guides/${gSlug}/ must be in sitemap.xml`);
  }

  const at10Html = fs.readFileSync(path.join(tempDist, 'p', at10_12k_2026.slug, 'index.html'), 'utf8');
  assert.ok(!at10Html.includes('hero-padel.jpg'), 'Interior pages must NOT preload hero-padel.jpg');
  assert.ok(at10Html.includes('<meta name="robots" content="index,follow">'));
  assert.ok(!at10Html.includes('noindex'));
  assert.ok(at10Html.includes('"@type":"AggregateOffer"'));
  assert.ok(at10Html.includes('data-zone-select="us">USA<') && at10Html.includes('data-zone-select="ca">Canada<') && at10Html.includes('data-zone-select="au">Australia<'));
  assert.ok(at10Html.includes('https://padelproshop.com/products/pala-nox-at10-genius-12k-2026?variant=30101&amp;sca_ref=84210.PALASCOUT'));
  assert.ok(at10Html.includes('https://padelusa.com/products/nox-at10-genius-12k-2026-by-agustin-tapia?variant=20101&amp;snowball=PALASCOUT'));
  assert.ok(at10Html.includes('awinaffid=3177231&amp;ued=https%3A%2F%2Fesprit-padel-shop.com%2Fproducts%2Fraquette-de-padel-nox-at10-genius-12k-2026%3Fvariant%3D40101'));

  // Verify rare single-size clearance warning on Jet Premura 2 Men (with translated English colorway Black / Blue)
  const premuraHtml = fs.readFileSync(path.join(tempDist, 'p', premuraMen.slug, 'index.html'), 'utf8');
  assert.ok(premuraHtml.includes('This price: EU 39') && premuraHtml.includes('Black / Blue only'), '#best-price-sub must disclose rare single-size clearance');
  assert.ok(premuraHtml.includes('data-dim1-select="EU 42"') && premuraHtml.includes('data-dim1-select="US 9.5"') && premuraHtml.includes('data-dim1-select="UK 9"'));

  // Verify OOS row on Vertex 04 2025 (`espritpadelshop`) renders ZERO .size-tag badges AND Spanish merchant snippet falls back to 100% English JSON-LD Product.description
  const v04Html = fs.readFileSync(path.join(tempDist, 'p', v04Std.slug, 'index.html'), 'utf8');
  const oosRowMatch = v04Html.match(/<tr class="[^"]*is-oos"[\s\S]*?<\/tr>/);
  assert.ok(oosRowMatch && oosRowMatch[0].includes('Sold out') && !oosRowMatch[0].includes('class="size-tag"'));
  assert.ok(!v04Html.includes('máxima potencia') && v04Html.includes('Compare live prices and in-stock availability for'), 'Spanish descriptionSnippet must fall back to factual English metaDesc in Product JSON-LD');

  // Verify sister-store & single-store products emit `noindex,follow` WITHOUT canonical and are ABSENT from sitemap.xml
  for (const nonComp of [tritonPro, osakaVision, at10_atk_18k_2026, premuraWomen]) {
    const html = fs.readFileSync(path.join(tempDist, 'p', nonComp.slug, 'index.html'), 'utf8');
    assert.ok(html.includes('<meta name="robots" content="noindex,follow">'), `${nonComp.slug} must be noindex`);
    assert.ok(!html.includes('rel="canonical"'), `${nonComp.slug} must NOT emit canonical`);
    assert.ok(!sitemapXml.includes(`/p/${nonComp.slug}/`), `${nonComp.slug} must NEVER appear in sitemap.xml`);
  }

  // Verify 1-to-1 sitemap.xml <-> index,follow correspondence & zero BOM / em-dash / emoji / variant=ID jargon across ALL built HTML
  const sitemapLocs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(sitemapLocs.length >= 16);
  for (const loc of sitemapLocs) {
    const rel = new URL(loc).pathname.replace(/^\/+|\/+$/g, '');
    const htmlFile = rel ? path.join(tempDist, rel, 'index.html') : path.join(tempDist, 'index.html');
    assert.ok(fs.existsSync(htmlFile), `Sitemap URL missing built HTML file: ${loc}`);
    const pageHtml = fs.readFileSync(htmlFile, 'utf8');
    assert.ok(!/<meta[^>]+noindex/i.test(pageHtml), `Sitemap URL ${loc} MUST NOT contain a noindex robots meta tag!`);
  }

  const collectHtml = (dir, acc = []) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, ent.name);
      if (ent.isDirectory()) collectHtml(fp, acc);
      else if (ent.name.endsWith('.html')) acc.push(fp);
    }
    return acc;
  };
  const assertZeroIndexedH1AndTitleDuplicates = (targetDistDir, label) => {
    const seenH1 = new Map();
    const seenTitle = new Map();
    for (const htmlFile of collectHtml(targetDistDir)) {
      const hContent = fs.readFileSync(htmlFile, 'utf8');
      if (!/<meta\s+name="robots"\s+content="index,follow"/i.test(hContent)) continue;
      const rel = path.relative(targetDistDir, htmlFile).replace(/\\/g, '/');
      const tMatch = hContent.match(/<title>([\s\S]*?)<\/title>/i);
      const hMatch = hContent.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      const pageTitle = tMatch ? tMatch[1].replace(/<[^>]+>/g, '').trim() : '';
      const pageH1 = hMatch ? hMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
      assert.ok(!seenTitle.has(pageTitle), `[${label}] Duplicate <title> "${pageTitle}" on index,follow pages ${seenTitle.get(pageTitle)} and ${rel}`);
      assert.ok(!seenH1.has(pageH1), `[${label}] Duplicate <h1> "${pageH1}" on index,follow pages ${seenH1.get(pageH1)} and ${rel}`);
      seenTitle.set(pageTitle, rel);
      seenH1.set(pageH1, rel);
    }
  };

  for (const htmlFile of collectHtml(tempDist)) {
    const rawBuf = fs.readFileSync(htmlFile);
    assert.equal(rawBuf[0] === 0xef && rawBuf[1] === 0xbb && rawBuf[2] === 0xbf, false, `BOM forbidden in ${htmlFile}`);
    const hContent = rawBuf.toString('utf8');
    assert.ok(!hContent.includes('\u2014'), `Generated HTML ${path.relative(tempDist, htmlFile)} must contain ZERO em-dashes`);
    assert.ok(!/\p{Emoji_Presentation}/u.test(hContent), `Generated HTML ${path.relative(tempDist, htmlFile)} must contain ZERO emojis`);
    assert.ok(!/variant=ID/i.test(hContent), `Generated HTML ${path.relative(tempDist, htmlFile)} must NOT show technical ?variant=ID jargon`);
  }
  assertZeroIndexedH1AndTitleDuplicates(tempDist, 'tempDist');
  const liveDistDir = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(path.join(liveDistDir, 'index.html'))) {
    assertZeroIndexedH1AndTitleDuplicates(liveDistDir, 'dist');
  }

  // Bundle weight < 15.0 KB gzipped on BOTH src/ AND dist/assets/ + JS syntax validation
  const srcCssBuf = fs.readFileSync(path.join(ROOT_DIR, 'src', 'style.css'));
  const srcJsBuf = fs.readFileSync(path.join(ROOT_DIR, 'src', 'app.js'));
  const cssBuf = fs.readFileSync(path.join(tempDist, 'assets', 'style.css'));
  const jsBuf = fs.readFileSync(path.join(tempDist, 'assets', 'app.js'));
  assert.doesNotThrow(() => new vm.Script(jsBuf.toString('utf8')), 'Compacted dist/assets/app.js must parse with 0 JS syntax errors (vm.Script)');
  assert.doesNotThrow(() => new Function(jsBuf.toString('utf8')), 'Compacted dist/assets/app.js must parse with 0 JS syntax errors (new Function)');
  const srcGzipTotal = zlib.gzipSync(srcCssBuf).length + zlib.gzipSync(srcJsBuf).length;
  const rawTotal = cssBuf.length + jsBuf.length;
  const gzipTotal = zlib.gzipSync(cssBuf).length + zlib.gzipSync(jsBuf).length;
  console.log(`       Bundle weight: src gzip = ${(srcGzipTotal / 1024).toFixed(2)} KB | dist raw = ${(rawTotal / 1024).toFixed(1)} KB | dist gzip = ${(gzipTotal / 1024).toFixed(2)} KB`);
  assert.ok(srcGzipTotal < 15 * 1024, `src/style.css + src/app.js must be < 15.0 KB gzipped, got ${srcGzipTotal}`);
  assert.ok(gzipTotal < 15 * 1024, `dist/assets/style.css + app.js must be < 15.0 KB gzipped, got ${gzipTotal}`);

  // Verify logo.png 512x512 (100% opaque alpha=255 edge-to-edge), avatar-512.png & favicon.ico 32x32
  const logoBuf = fs.readFileSync(path.join(tempDist, 'logo.png'));
  assert.equal(logoBuf.toString('ascii', 1, 4), 'PNG');
  assert.equal(logoBuf.readUInt32BE(16), 512);
  assert.equal(logoBuf.readUInt32BE(20), 512);
  const rawLogoRgba = renderLogoRgba(512);
  for (let i = 3; i < rawLogoRgba.length; i += 4) {
    assert.equal(rawLogoRgba[i], 255, 'logo.png must be 100% opaque (alpha=255) on every pixel including corners');
  }
  const logoScanlines = extractPngIdatData(logoBuf);
  assert.equal(logoScanlines.length, (512 * 4 + 1) * 512);
  for (let y = 0; y < 512; y++) {
    assert.equal(logoScanlines[y * (512 * 4 + 1) + 4], 255, 'logo.png left-edge pixel must have alpha = 255');
    assert.equal(logoScanlines[y * (512 * 4 + 1) + 512 * 4], 255, 'logo.png right-edge pixel must have alpha = 255');
  }

  const avatarBuf = fs.readFileSync(path.join(tempDist, 'avatar-512.png'));
  assert.equal(avatarBuf.readUInt32BE(16), 512);
  assert.equal(avatarBuf.readUInt32BE(20), 512);
  const rawAvatarRgba = renderOpaqueAvatarRgba(512);
  for (let i = 3; i < rawAvatarRgba.length; i += 4) {
    assert.equal(rawAvatarRgba[i], 255);
  }

  const icoBuf = fs.readFileSync(path.join(tempDist, 'favicon.ico'));
  assert.equal(icoBuf.readUInt16LE(2), 1, 'favicon.ico must have ICO type = 1');
  assert.equal(icoBuf[6], 32, 'favicon.ico width must be 32');
  assert.equal(icoBuf[7], 32, 'favicon.ico height must be 32');

  // Verify lastmod.json insensitivity to daily ECB FX rate shifts!
  const shiftedRates = {
    ...ratesData,
    date: '2026-12-15',
    rates: { ...ratesData.rates, USD: 1.112, CAD: 1.589, GBP: 0.851 }
  };
  writeJsonUtf8(path.join(tempData, 'rates.json'), shiftedRates);
  const buildStats2 = buildSite({
    rootDir: ROOT_DIR,
    dataDir: tempData,
    outDir: tempDist,
    cacheDir: path.join(tempRoot, 'cache'),
    todayDateStr: '2026-12-24',
    configOverrides: {
      impactVerification: 'IMPACT-PALA-777'
    }
  });
  assert.equal(buildStats2.changedUrlCount, 0, 'Daily ECB FX rate changes + Impact meta must NOT cause sitemap lastmod churn!');

  const buildStats3 = buildSite({
    rootDir: ROOT_DIR,
    dataDir: tempData,
    outDir: tempDist,
    cacheDir: path.join(tempRoot, 'cache'),
    todayDateStr: '2026-12-25',
    configOverrides: {
      cfAnalyticsToken: siteCfg.cfAnalyticsToken ? '' : 'abcdef0123456789abcdef0123456789'
    }
  });
  assert.equal(buildStats3.changedUrlCount, 1, 'Toggling cfAnalyticsToken must update ONLY /privacy/ in lastmod.json');

  // 8. Verify 6-Store Multi-Currency Live Variant Spot-Check (`health-summary.mjs`)
  const mockStatusData = {
    stores: Object.fromEntries(stores.filter((s) => s.enabled !== false).map((s) => [
      s.id,
      { id: s.id, status: 'ok', usingBackup: false, gearProductCount: 20 }
    ]))
  };
  const spotCalls = [];
  const mockSpotFetchOk = async (url, opts) => {
    spotCalls.push({ url, cookie: opts.headers.Cookie });
    const cur = new URL(url).searchParams.get('currency');
    const cleanBase = url.split('.json')[0];
    const mockVariants = [];
    for (const p of catalog.products) {
      for (const o of p.offers) {
        if (o.url.startsWith(cleanBase)) {
          const vid = Number(new URL(o.url).searchParams.get('variant'));
          mockVariants.push({ id: vid, price: String(o.minPriceNative), available: true });
        }
      }
    }
    return new Response(JSON.stringify({
      product: { variants: mockVariants }
    }), { status: 200, headers: { 'set-cookie': `cart_currency=${cur}; path=/` } });
  };

  const sampleOk = await runLiveOfferSampleCheck({
    catalog,
    statusData: mockStatusData,
    stores,
    fetchImpl: mockSpotFetchOk,
    sampleDelayMs: 0
  });
  assert.ok(sampleOk.checkedCount >= 5 && sampleOk.checkedCount <= 6);
  assert.equal(sampleOk.currencyMismatches, 0);
  assert.equal(sampleOk.priceOrStockMismatches, 0);
  assert.ok(spotCalls.every((c) => c.url.includes('.json?currency=') && !c.url.includes('?variant=')));

  fs.rmSync(tempRoot, { recursive: true, force: true });
  console.log('[PASS] 7. Full build, 4 counters, morning pill, dynamic affiliates, 0 noindex in sitemap, FX-insensitive lastmod, icons & 6-store spot-check verified.\n');
  console.log('ALL PALASCOUT PIPELINE TESTS PASSED (100% PASS).');
}

runTests().catch((err) => {
  console.error('\n[TEST FAILURE]', err);
  process.exit(1);
});

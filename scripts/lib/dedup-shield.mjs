import fs from 'node:fs';
import path from 'node:path';

const PURE_COLORS = new Set([
  'white', 'black', 'blue', 'red', 'yellow', 'green', 'purple', 'pink', 'orange',
  'teal', 'navy', 'grey', 'gray', 'cosmic', 'scales', 'cyan', 'magenta', 'lime',
  'turquoise', 'burgundy', 'maroon', 'olive', 'charcoal', 'ivory', 'cream'
]);

const PROTECTED_COLOR_PHRASES = [
  ['black', 'diamond'], ['black', 'ace'], ['black', 'mamba'], ['black', 'crown'],
  ['black', 'knight'], ['black', 'widow'], ['black', 'ops'], ['black', 'label'],
  ['blue', 'magic'], ['red', 'bull'], ['green', 'hill'], ['white', 'out'], ['black', 'out']
];

const BAT_SKU_RE = /^(?:wbw|wbl|wbd|wbg|rbb|rut|rus|rfp|ebb|eus|eut|efp|cbb|mcb|msb|mjbb|mfp|vcb|vsb|vjbb|ssbb|bb2\d|sl2\d|ysb2\d|fp2\d)[a-z0-9-]{2,}$/i;
const GLOVE_PATTERN_RE = /\b(?:pror?[a-z0-9-]{3,}|rpro[a-z0-9-]{3,}|prot[a-z0-9-]{3,}|gmvp[a-z0-9-]{3,}|gxf[a-z0-9-]{3,}|gg[e]?[a-z0-9-]{3,}|wtl[a-z0-9-]{4,}|a2000\s+[a-z0-9]{2,6}|a2k\s+[a-z0-9]{2,6})\b/gi;

const CAT_STOPWORDS = new Set([
  'padel', 'racket', 'rackets', 'pala', 'palas', 'shoes', 'shoe',
  'pickleball', 'paddle', 'paddles', 'court',
  'ice', 'hockey', 'stick', 'sticks', 'skates', 'skate', 'goalie',
  'baseball', 'softball', 'fastpitch', 'bat', 'bats', 'fielding', 'glove', 'gloves', 'mitt', 'mitts',
  'boxing', 'muay', 'thai', 'mma', 'sparring', 'bag', 'fight',
  'bjj', 'gi', 'gis', 'kimono', 'rash', 'guard', 'guards', 'rashguard', 'shorts', 'spats', 'leggings', 'belt', 'belts',
  'the', 'and', 'for', 'with'
]);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripProtectedPhrases(tokens) {
  const keepIndices = new Set();
  for (let i = 0; i < tokens.length - 1; i++) {
    for (const [w1, w2] of PROTECTED_COLOR_PHRASES) {
      if (tokens[i] === w1 && tokens[i + 1] === w2) {
        keepIndices.add(i);
        keepIndices.add(i + 1);
      }
    }
  }
  return keepIndices;
}

function inferDingerYearOrGen(text) {
  const yr = text.match(/\b(202[0-8])\b/);
  if (yr) return yr[1];
  const mpn1 = text.match(/\b(?:ebb|eus|eut|efp|rbb|rut|rus|rfp|cbb)([3-8])[a-z0-9]{2,}\b/);
  if (mpn1) return `202${mpn1[1]}`;
  const mpn2 = text.match(/\b(?:bb|sl|ysb|fp|ssbb)(2[0-8])[a-z0-9]{2,}\b/);
  if (mpn2) return `20${mpn2[1]}`;
  const marucciGen = text.match(/\b(?:mcb|msb|mjbb)[a-z0-9]+?(\d)\b/);
  if (marucciGen) return `gen${marucciGen[1]}`;
  return '';
}

export function buildCanonicalDedupKey(p, siteKind) {
  const brandSlug = String(p.brandSlug || p.brand || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const brandParts = new Set(brandSlug.split('-').filter((w) => w.length >= 2));
  const rawTitle = String(p.title || '').toLowerCase();
  const slugWords = String(p.slug || '')
    .toLowerCase()
    .replace(/-[a-z0-9]{4}$/, (m) => (siteKind === 'dinger' ? '' : m))
    .replace(/-/g, ' ');
  const combinedRef = `${rawTitle} ${slugWords}`;

  const hardLocks = [brandSlug, p.category || p.cat || ''];

  if (siteKind === 'striking') {
    const aud = p.audience || (/\b(kids?|junior|youth|child)\b/.test(combinedRef) ? 'kids' : (/\b(women'?s?|ladies|female)\b/.test(combinedRef) ? 'women' : 'unisex'));
    hardLocks.push(p.closure || '', p.material || '', aud);
  } else if (siteKind === 'twig') {
    const bootOnly = p.bootOnly || /\bboot[\s-]*only\b/.test(combinedRef) ? 'bootonly' : 'complete';
    const womens = /\bwomen'?s?\b/.test(combinedRef) ? 'womens' : 'std';
    const limited = /\b(le|limited|glacier|se)\b/.test(combinedRef) ? 'le' : 'std';
    const year = (combinedRef.match(/\b(202[0-8])\b/) || [])[1] || '';
    hardLocks.push(p.ageGroup || '', bootOnly, womens, limited, year);
  } else if (siteKind === 'pala') {
    const year = String(p.seasonYear || (combinedRef.match(/\b(202[1-8])\b/) || [])[1] || '');
    const isJr = p.isJunior ? 'jr' : 'adult';
    hardLocks.push(p.racketShape || '', p.carbonFace || '', p.coreFeel || '', year, p.shoeGender || '', p.soleType || '', isJr);
  } else if (siteKind === 'dink') {
    const mm = String(p.coreThickness || (combinedRef.match(/\b(1[1-9](?:\.\d)?mm|20mm)\b/) || [])[1] || '').toLowerCase();
    const div = p.shoeGender || ((p.category || '').includes('shoes') ? (/\bwomen'?s?\b/.test(combinedRef) ? 'womens' : 'mens') : '');
    const isJr = p.isJunior ? 'jr' : 'adult';
    hardLocks.push(mm, p.paddleShape || '', p.faceMaterial || '', p.construction || '', div, isJr);
  } else if (siteKind === 'dinger') {
    let glovePat = '';
    if (p.category === 'fielding-gloves') {
      const pats = (combinedRef.match(GLOVE_PATTERN_RE) || []).map((x) => x.replace(/\s+/g, '')).sort();
      glovePat = pats.join('+');
    }
    const batYr = p.category !== 'fielding-gloves' ? inferDingerYearOrGen(combinedRef) : '';
    hardLocks.push(p.ageGroup || '', p.drop || '', p.isWoodBat ? 'wood' : '', p.gloveSize || '', p.glovePosition || '', glovePat, batYr);
  } else if (siteKind === 'grapple') {
    hardLocks.push(p.audience || '', p.attrs?.sleeve || '', p.attrs?.style || '', p.attrs?.light ? 'light' : '', p.attrs?.weave || '');
  }

  const tokenSource = siteKind === 'striking' ? `${rawTitle} ${String(p.slug || '').replace(/-/g, ' ')}` : rawTitle;
  const cleaned = tokenSource
    .replace(/\(\s*-(?:3|5|8|9|10|11|12)\s*\)/g, ' ')
    .replace(/\b-(?:3|5|8|9|10|11|12)(?:oz)?\b/g, ' ')
    .replace(/\bmicrofibre\b/g, 'microfiber')
    .replace(/\bcatcher'?s\b/g, 'catchers')
    .replace(/[^a-z0-9.+/-]+/g, ' ')
    .trim();

  const rawTokens = cleaned.split(/\s+/).map((t) => t.replace(/^[./-]+|[./-]+$/g, '')).filter(Boolean);
  const protectedIdx = stripProtectedPhrases(rawTokens);

  const tokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const t = rawTokens[i];
    if (protectedIdx.has(i)) {
      tokens.push(t);
      continue;
    }
    if (brandParts.has(t)) continue;
    if (CAT_STOPWORDS.has(t)) continue;
    if (siteKind === 'dinger' && p.category !== 'fielding-gloves') {
      if (BAT_SKU_RE.test(t)) continue;
      if (/^(?:bbcor|usssa|usa|bpf|drop|\d+oz|202[0-8])$/.test(t)) continue;
    }
    if (siteKind === 'striking' && t === 'microfiber' && p.material === 'microfiber') continue;
    if (siteKind === 'striking' && /^(?:velcro|lace|up|lace-up)$/.test(t)) continue;
    if (siteKind === 'twig' && /^(?:senior|intermediate|junior|youth|202[0-8])$/.test(t)) continue;
    if (siteKind === 'pala' && /^202[1-8]$/.test(t)) continue;
    if (siteKind === 'dink' && /^1[1-9](?:\.\d)?mm$|^20mm$/.test(t)) continue;
    tokens.push(t);
  }

  const isShoe = String(p.category || '').includes('shoe');
  let finalTokens = tokens;
  if (!isShoe) {
    const withoutColors = tokens.filter((t) => !PURE_COLORS.has(t));
    if (withoutColors.length >= 1) finalTokens = withoutColors;
  }

  const uniqSorted = Array.from(new Set(finalTokens)).sort();
  if (uniqSorted.length === 0) return `${hardLocks.join('|')}::${p.slug}`;
  return `${hardLocks.join('|')}::${uniqSorted.join(' ')}`;
}

function slugHasColorNoise(slug) {
  return String(slug || '').split('-').some((w) => PURE_COLORS.has(w));
}

function mergeGrappleGroup(group) {
  const sorted = [...group].sort((a, b) =>
    (b.stores.length - a.stores.length) ||
    (Number(slugHasColorNoise(a.slug)) - Number(slugHasColorNoise(b.slug))) ||
    (a.slug.length - b.slug.length) ||
    a.slug.localeCompare(b.slug)
  );
  const winner = { ...sorted[0] };
  const byKey = new Map();
  for (const p of sorted) {
    for (const l of p.listings || []) {
      const k = `${l.store}::${String(l.url || '').split('?')[0]}::${l.colorLabel || ''}`;
      const prev = byKey.get(k);
      if (!prev || (l.inStock && !prev.inStock) || (l.inStock === prev.inStock && l.usd < prev.usd)) {
        byKey.set(k, l);
      }
    }
  }
  const listings = Array.from(byKey.values()).sort((a, b) => (Number(b.inStock) - Number(a.inStock)) || (a.usd - b.usd));
  const live = listings.filter((l) => l.inStock);
  if (live.length > 0) {
    const best = live[0];
    winner.listings = listings;
    winner.stores = Array.from(new Set(live.map((l) => l.store)));
    winner.minUsd = best.usd;
    winner.maxUsd = live.reduce((m, l) => Math.max(m, l.usd), 0);
    winner.bestStore = best.store;
    winner.bestPrice = best.price;
    winner.bestCurrency = best.currency;
    winner.bestCompare = best.compare;
    winner.discount = best.compare > 0 ? Math.round((1 - best.price / best.compare) * 100) : 0;
    winner.colors = Array.from(new Set(sorted.flatMap((x) => x.colors || [])));
    winner.sizes = Array.from(new Set(sorted.flatMap((x) => x.sizes || [])));
    winner.buckets = Array.from(new Set(sorted.flatMap((x) => x.buckets || [])));
  }
  return { winner, losers: sorted.slice(1).map((x) => x.slug) };
}

function mergeSpecOffersFromOffers(inStockOffers, siteKind, category) {
  const buckets = new Map();
  const push = (key, o, nat, usd) => {
    if (!key) return;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ storeId: o.storeId, mg: o.merchantGroup || o.storeId, cur: o.currency, nat, usd });
  };

  for (const o of inStockOffers) {
    for (const v of o.variants || []) {
      const [d1, d2, d3, nat, usd] = v;
      if (siteKind === 'twig') {
        if (category === 'hockey-sticks') {
          if (d1) push(`hand:${d1}`, o, nat, usd);
          if (d2) push(`flex:${d2}`, o, nat, usd);
          if (d3) push(`curve:${d3}`, o, nat, usd);
        } else if (category === 'goalie-sticks') {
          if (d1) push(`hand:${d1}`, o, nat, usd);
          if (d2) push(`paddle:${d2}`, o, nat, usd);
          if (d3) push(`curve:${d3}`, o, nat, usd);
        } else {
          if (d1) push(`size:${d1}`, o, nat, usd);
          if (d2) push(`fit:${d2}`, o, nat, usd);
        }
      } else if (siteKind === 'pala') {
        if (category === 'padel-shoes') {
          if (d1) push(`size:${d1}`, o, nat, usd);
          if (d2) push(`color:${d2}`, o, nat, usd);
        } else {
          if (d1) push(`weight:${d1}`, o, nat, usd);
          if (d2) push(`color:${d2}`, o, nat, usd);
        }
      } else if (siteKind === 'dink') {
        if (String(category || '').includes('shoes')) {
          if (d1) push(`size:${d1}`, o, nat, usd);
          if (d2) push(`width:${d2}`, o, nat, usd);
          if (d3) push(`color:${d3}`, o, nat, usd);
        } else {
          if (d1) push(`spec:${d1}`, o, nat, usd);
          if (d3) push(`color:${d3}`, o, nat, usd);
        }
      } else if (siteKind === 'dinger') {
        if (category === 'fielding-gloves') {
          if (d1) push(`hand:${d1}`, o, nat, usd);
          if (d2) push(`gsize:${d2}`, o, nat, usd);
          if (d3) push(`pos:${d3}`, o, nat, usd);
        } else {
          if (d1) push(`len:${d1}`, o, nat, usd);
          if (d2) push(`drop:${d2}`, o, nat, usd);
        }
      }
    }
  }

  const out = {};
  for (const [k, list] of buckets.entries()) {
    list.sort((a, b) => a.usd - b.usd);
    const st = new Set(list.map((x) => x.storeId)).size;
    const mg = new Set(list.map((x) => x.mg)).size;
    out[k] = {
      minPriceUsd: list[0].usd,
      minPriceNative: list[0].nat,
      currency: list[0].cur,
      inStockStoreCount: st,
      inStockMerchantGroupCount: mg
    };
  }
  return out;
}

function mergeSizeOffersStriking(inStockOffers) {
  const buckets = new Map();
  for (const o of inStockOffers) {
    for (const so of o.sizeOffers || []) {
      if (!so.size) continue;
      if (!buckets.has(so.size)) buckets.set(so.size, []);
      buckets.get(so.size).push({
        storeId: o.storeId,
        mg: o.merchantGroup || o.storeId,
        cur: o.currency,
        nat: so.minPriceNative,
        usd: so.minPriceUsd
      });
    }
  }
  const out = {};
  for (const [sz, list] of buckets.entries()) {
    list.sort((a, b) => a.usd - b.usd);
    out[sz] = {
      minPriceUsd: list[0].usd,
      minPriceNative: list[0].nat,
      currency: list[0].cur,
      inStockStoreCount: new Set(list.map((x) => x.storeId)).size,
      inStockMerchantGroupCount: new Set(list.map((x) => x.mg)).size
    };
  }
  return out;
}

function unionArrays(items, key) {
  const set = new Set();
  for (const it of items) {
    for (const v of it[key] || []) {
      if (v) set.add(v);
    }
  }
  return Array.from(set);
}

function mergeGeminiGroup(group, siteKind) {
  const sorted = [...group].sort((a, b) =>
    (Number(Boolean(b.inStock)) - Number(Boolean(a.inStock))) ||
    ((b.inStockStoreCount || 0) - (a.inStockStoreCount || 0)) ||
    (Number(slugHasColorNoise(a.slug)) - Number(slugHasColorNoise(b.slug))) ||
    (a.slug.length - b.slug.length) ||
    a.slug.localeCompare(b.slug)
  );

  const winner = { ...sorted[0] };
  const byStoreHandle = new Map();
  for (const p of sorted) {
    for (const o of p.offers || []) {
      const k = `${o.storeId}::${o.handle || o.url}`;
      const prev = byStoreHandle.get(k);
      if (!prev || (o.inStock && !prev.inStock) || (o.inStock === prev.inStock && o.minPriceUsd < prev.minPriceUsd)) {
        byStoreHandle.set(k, o);
      }
    }
  }

  const offers = Array.from(byStoreHandle.values()).sort(
    (a, b) => (Number(Boolean(b.inStock)) - Number(Boolean(a.inStock))) || (a.minPriceUsd - b.minPriceUsd)
  );
  const inStockOffers = offers.filter((o) => o.inStock);
  const inStock = inStockOffers.length > 0;
  const inStockStoreCount = new Set(inStockOffers.map((o) => o.storeId)).size;
  const inStockMerchantGroupCount = new Set(inStockOffers.map((o) => o.merchantGroup || o.storeId)).size;
  const totalStoreCount = new Set(offers.map((o) => o.storeId)).size;
  const isCompared = inStockMerchantGroupCount >= 2;
  const pool = inStock ? inStockOffers : offers;

  winner.offers = offers;
  winner.inStock = inStock;
  winner.inStockStoreCount = inStockStoreCount;
  winner.inStockMerchantGroupCount = inStockMerchantGroupCount;
  if ('totalStoreCount' in winner) winner.totalStoreCount = totalStoreCount;
  winner.isCompared = isCompared;

  if (pool.length > 0) {
    const bo = pool[0];
    winner.minPriceUsd = Math.round(Math.min(...pool.map((o) => o.minPriceUsd)) * 100) / 100;
    winner.maxPriceUsd = Math.round(Math.max(...pool.map((o) => o.minPriceUsd)) * 100) / 100;
    winner.bestOffer = {
      ...(winner.bestOffer || {}),
      storeId: bo.storeId,
      storeName: bo.storeName,
      currency: bo.currency,
      priceNative: bo.minPriceNative,
      maxPriceNative: bo.maxPriceNative ?? bo.minPriceNative,
      priceUsd: bo.minPriceUsd,
      url: bo.url,
      ...(bo.handle ? { handle: bo.handle } : {}),
      ...(bo.zone ? { zone: bo.zone } : {}),
      ...(bo.country ? { country: bo.country } : {})
    };
  }

  if ('inStockZones' in winner) {
    winner.inStockZones = Array.from(new Set(inStockOffers.map((o) => o.zone).filter(Boolean)));
  }

  for (const arrKey of [
    'inStockSizes', 'allSizes', 'filterColors',
    'inStockHands', 'inStockFlexes', 'inStockCurves', 'inStockPaddles', 'inStockSkateSizes', 'inStockFits',
    'inStockColors', 'inStockWeights', 'inStockWidths', 'inStockSpecs',
    'inStockLengths', 'inStockDrops', 'inStockGloveSizes', 'inStockPositions'
  ]) {
    if (arrKey in winner) winner[arrKey] = unionArrays(sorted, arrKey);
  }

  if (siteKind === 'striking') {
    const colorByKey = new Map();
    for (const p of sorted) {
      for (const c of p.colors || []) {
        if (c?.key && !colorByKey.has(c.key)) colorByKey.set(c.key, c);
      }
    }
    winner.colors = Array.from(colorByKey.values());
    winner.sizeOffers = mergeSizeOffersStriking(inStockOffers);
  } else {
    winner.specOffers = mergeSpecOffersFromOffers(inStockOffers, siteKind, winner.category);
  }

  winner.maxRetailSalePct = Math.max(...sorted.map((x) => x.maxRetailSalePct || 0));
  if ('maxSameSpecSavingPct' in winner) {
    const spreadPct = isCompared && winner.maxPriceUsd > winner.minPriceUsd + 1
      ? Math.round(((winner.maxPriceUsd - winner.minPriceUsd) / winner.maxPriceUsd) * 100)
      : 0;
    winner.maxSameSpecSavingPct = Math.max(...sorted.map((x) => x.maxSameSpecSavingPct || 0), Math.min(spreadPct, 65));
  }
  if (!winner.image) {
    winner.image = sorted.find((x) => x.image)?.image || null;
  }

  return { winner, losers: sorted.slice(1).map((x) => x.slug) };
}

export function dedupAndMergeCatalogProducts(products, siteKind) {
  if (!Array.isArray(products) || products.length <= 1) {
    return { products: products || [], newRedirects: {}, mergedGroupsCount: 0, absorbedProductsCount: 0 };
  }

  const groups = new Map();
  for (const p of products) {
    const key = buildCanonicalDedupKey(p, siteKind);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }

  const mergedProducts = [];
  const newRedirects = {};
  let mergedGroupsCount = 0;
  let absorbedProductsCount = 0;

  for (const group of groups.values()) {
    if (group.length === 1) {
      mergedProducts.push(group[0]);
      continue;
    }
    const { winner, losers } = siteKind === 'grapple'
      ? mergeGrappleGroup(group)
      : mergeGeminiGroup(group, siteKind);
    mergedProducts.push(winner);
    if (losers.length > 0) {
      mergedGroupsCount++;
      absorbedProductsCount += losers.length;
      for (const oldSlug of losers) {
        if (oldSlug && oldSlug !== winner.slug) {
          newRedirects[oldSlug] = winner.slug;
        }
      }
    }
  }

  return { products: mergedProducts, newRedirects, mergedGroupsCount, absorbedProductsCount };
}

export function syncRedirectsFile(redirectsPath, newRedirects, activeSlugsSet) {
  let existing = {};
  try {
    if (fs.existsSync(redirectsPath)) {
      existing = JSON.parse(fs.readFileSync(redirectsPath, 'utf8')) || {};
    }
  } catch {
    existing = {};
  }

  const combined = { ...existing, ...(newRedirects || {}) };
  const resolved = {};

  for (const oldSlug of Object.keys(combined)) {
    if (!oldSlug || activeSlugsSet.has(oldSlug)) continue;
    let target = combined[oldSlug];
    const visited = new Set([oldSlug]);
    while (target && combined[target] && !visited.has(target)) {
      visited.add(target);
      target = combined[target];
    }
    if (target && target !== oldSlug) {
      resolved[oldSlug] = target;
    }
  }

  const sortedObj = Object.fromEntries(Object.keys(resolved).sort().map((k) => [k, resolved[k]]));
  const serialized = `${JSON.stringify(sortedObj, null, 2)}\n`;
  let prevSerialized = '';
  try {
    if (fs.existsSync(redirectsPath)) prevSerialized = fs.readFileSync(redirectsPath, 'utf8');
  } catch { /* ignore */ }

  if (serialized !== prevSerialized) {
    fs.mkdirSync(path.dirname(redirectsPath), { recursive: true });
    fs.writeFileSync(redirectsPath, serialized, 'utf8');
  }
  return sortedObj;
}

export function writeRedirectStubs({ outDir, siteUrl, siteName, redirects, activeSlugsSet }) {
  const cleanBase = String(siteUrl || '').replace(/\/+$/, '');
  let count = 0;
  for (const [oldSlug, targetSlug] of Object.entries(redirects || {})) {
    if (!oldSlug || !targetSlug || oldSlug === targetSlug) continue;
    if (activeSlugsSet.has(oldSlug) || !activeSlugsSet.has(targetSlug)) continue;
    const destPath = `/p/${targetSlug}/`;
    const canonical = `${cleanBase}${destPath}`;
    const html = [
      '<!doctype html>',
      '<html lang="en"><head>',
      '<meta charset="utf-8">',
      '<meta name="robots" content="noindex,follow">',
      `<link rel="canonical" href="${escapeHtml(canonical)}">`,
      `<meta http-equiv="refresh" content="0; url=${escapeHtml(destPath)}">`,
      `<title>Moved | ${escapeHtml(siteName)}</title>`,
      `<script>location.replace(${JSON.stringify(destPath)});</script>`,
      `</head><body><p>This product page has moved to <a href="${escapeHtml(destPath)}">${escapeHtml(canonical)}</a>.</p></body></html>\n`
    ].join('');
    const targetFile = path.join(outDir, 'p', oldSlug, 'index.html');
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, html, 'utf8');
    count++;
  }
  return count;
}

export function enforceUniqueIndexedTitles({ sitemapEntries, outDir }) {
  const seenTitles = new Map();
  const cleanEntries = [];
  let demotedCount = 0;

  for (const entry of sitemapEntries) {
    const relPath = entry.path === '/'
      ? 'index.html'
      : path.join(entry.path.replace(/^\/+|\/+$/g, ''), 'index.html');
    const htmlFile = path.join(outDir, relPath);
    if (!fs.existsSync(htmlFile)) {
      cleanEntries.push(entry);
      continue;
    }
    const html = fs.readFileSync(htmlFile, 'utf8');
    const m = html.match(/<title>([^<]+)<\/title>/i);
    const normTitle = m ? m[1].trim().toLowerCase() : '';
    if (!normTitle || !seenTitles.has(normTitle)) {
      if (normTitle) seenTitles.set(normTitle, entry.path);
      cleanEntries.push(entry);
    } else {
      const updated = html
        .replace('<meta name="robots" content="index,follow">', '<meta name="robots" content="noindex,follow">')
        .replace(/\n?\s*<link rel="canonical" href="[^"]+">/, '');
      fs.writeFileSync(htmlFile, updated, 'utf8');
      demotedCount++;
    }
  }

  return { cleanEntries, demotedCount };
}

/**
 * Long-tail search collections for PalaScout (Power, Hybrid, Control, Light & Junior Rackets + Padel Shoes).
 * - Strictly evaluated on IN-STOCK products (`p.inStock`).
 * - Indexation threshold: `totalCount >= collectionMinTotal (6) && comparedCount >= collectionMinCompared (3) && merchantGroups.size >= 2`.
 * - Brand x Category anti-cannibalization: if >= 80% of a brand's catalog sits in one single category, `isIndexable = false`.
 */

const SHAPE_NOTES = {
  diamond: 'High sweet spot toward the tip of the head for maximum smash leverage on overhead viboras and x3 winners.',
  teardrop: 'Balanced mid-head sweet spot blending punchy volleys at the net with forgiving defense off the back glass.',
  round: 'Centered, extra-wide sweet spot with low handle-weighted balance for effortless lobs, blocks, and chiquitas.'
};

const CARBON_NOTES = {
  '18k': 'Dense 18,000-filament interwoven carbon face offering crisp ball feedback, high durability, and explosive rebound on fast swings.',
  '12k': 'Tour-proven 12,000-filament carbon weave delivering a slightly firmer, direct strike feel favored by aggressive net players.',
  '3k': 'Classic 3,000-filament carbon weave with slightly more face flex and dwell time on medium-speed rally shots.',
  fiberglass: 'Elastic fiberglass or hybrid glass-carbon surface providing easy ball output at slower swing speeds and minimal arm vibration.'
};

const CORE_NOTES = {
  hard: 'High-density Pro EVA / HRD cores that resist bottoming out on full-power smashes and warm outdoor summer courts.',
  soft: 'Low-density Comfort / Soft EVA cores built to absorb off-center shock, protect sensitive elbows, and launch defensive balls effortlessly.'
};

const SOLE_NOTES = {
  vibram: 'High-abrasion Vibram rubber compounds engineered for lateral slide control, pivot stability, and extended outsole lifespan on sandy or curly turf.',
  clay: 'Full-length deep herringbone (espiga) tread gripping sand-dressed padel courts and preventing uncontrolled slips on split-steps.',
  'mondo-turf': 'Modern WPT / Premier Padel low-sand curly-turf outsole combining micro-herringbone lugs with forefoot pivot discs for knee-friendly rotation.'
};

function getOfferCheapestCombo(offer, d1, d2, d3) {
  if (!offer?.inStock || !Array.isArray(offer.variants)) return null;
  const hits = offer.variants.filter((v) => (
    (!d1 || v[0] === d1) &&
    (!d2 || v[1] === d2) &&
    (!d3 || v[2] === d3)
  ));
  if (hits.length === 0) return null;
  return hits.reduce((best, cur) => (cur[4] < best[4] ? cur : best), hits[0]);
}

export function buildCollections(catalogProducts, config) {
  const categories = config.categories || [];
  const minTotal = config.collectionMinTotal ?? 6;
  const minCompared = config.collectionMinCompared ?? 3;
  const brandMinTotal = config.brandMinTotal ?? 6;

  const specs = [];

  for (const cat of categories) {
    const cid = cat.id;
    const cname = cat.name;
    const isShoeCat = cid === 'padel-shoes';

    if (!isShoeCat) {
      // 1. Head Shape Collections (`diamond`, `teardrop`, `round`)
      for (const [shSlug, shVal, shLabel] of [
        ['diamond', 'diamond', 'Diamond Shape'],
        ['teardrop', 'teardrop', 'Teardrop Shape'],
        ['round', 'round', 'Round Shape']
      ]) {
        specs.push({
          category: cid,
          slug: shSlug,
          path: `/${cid}/${shSlug}/`,
          shortLabel: shLabel,
          h1Base: `${shLabel} ${cname}`,
          contextNote: SHAPE_NOTES[shVal],
          predicate: (p) => p.category === cid && p.inStock && p.racketShape === shVal
        });
      }

      // 2. Carbon / Face Material Collections (`18k-carbon`, `12k-carbon`, `3k-carbon`, `fiberglass`)
      for (const [cbSlug, cbVal, cbLabel] of [
        ['18k-carbon', '18k', '18K Carbon'],
        ['12k-carbon', '12k', '12K Carbon'],
        ['3k-carbon', '3k', '3K Carbon'],
        ['fiberglass', 'fiberglass', 'Fiberglass']
      ]) {
        specs.push({
          category: cid,
          slug: cbSlug,
          path: `/${cid}/${cbSlug}/`,
          shortLabel: cbLabel,
          h1Base: `${cbLabel} ${cname}`,
          contextNote: CARBON_NOTES[cbVal],
          predicate: (p) => p.category === cid && p.inStock && p.carbonFace === cbVal
        });
      }

      // 3. Core Hardness Collections (`hard-eva`, `soft-comfort`)
      for (const [crSlug, crVal, crLabel] of [
        ['hard-eva', 'hard', 'Hard EVA'],
        ['soft-comfort', 'soft', 'Soft & Comfort']
      ]) {
        specs.push({
          category: cid,
          slug: crSlug,
          path: `/${cid}/${crSlug}/`,
          shortLabel: crLabel,
          h1Base: `${crLabel} ${cname}`,
          contextNote: CORE_NOTES[crVal],
          predicate: (p) => p.category === cid && p.inStock && p.coreFeel === crVal
        });
      }

      // 4. Audience split inside `light-rackets` (`womens`, `junior`)
      if (cid === 'light-rackets') {
        specs.push({
          category: cid,
          slug: 'womens',
          path: `/${cid}/womens/`,
          shortLabel: "Women's & Light Adult",
          h1Base: "Women's & Sub-355g Adult Padel Rackets",
          contextNote: 'Full-length 38mm adult padel frames weighing 335g to 355g for fast net reactions and reduced elbow strain.',
          predicate: (p) => p.category === cid && p.inStock && !p.isJunior
        });
        specs.push({
          category: cid,
          slug: 'junior',
          path: `/${cid}/junior/`,
          shortLabel: 'Junior & Kids',
          h1Base: 'Junior & Kids Padel Rackets',
          contextNote: 'Scaled-down grips and ultra-light 280g to 335g frames built so junior players develop clean padel swings safely.',
          predicate: (p) => p.category === cid && p.inStock && p.isJunior
        });
      }
    } else {
      // 5. Padel Shoes Outsole & Gender Collections (`vibram`, `clay-sole`, `mondo-turf`, `mens`, `womens`)
      for (const [slSlug, slVal, slLabel] of [
        ['vibram', 'vibram', 'Vibram Sole'],
        ['clay-sole', 'clay', 'Clay Herringbone'],
        ['mondo-turf', 'mondo-turf', 'Mondo Turf Sole']
      ]) {
        specs.push({
          category: cid,
          slug: slSlug,
          path: `/${cid}/${slSlug}/`,
          shortLabel: slLabel,
          h1Base: `${slLabel} ${cname}`,
          contextNote: SOLE_NOTES[slVal],
          predicate: (p) => p.category === cid && p.inStock && p.soleType === slVal
        });
      }

      specs.push({
        category: cid,
        slug: 'mens',
        path: `/${cid}/mens/`,
        shortLabel: "Men's Shoes",
        h1Base: "Men's Padel Shoes",
        contextNote: "In-stock men's and unisex court padel shoes tracked by exact EU, US, and UK shoe size.",
        predicate: (p) => p.category === cid && p.inStock && (p.shoeGender === 'mens' || p.shoeGender === 'unisex')
      });

      specs.push({
        category: cid,
        slug: 'womens',
        path: `/${cid}/womens/`,
        shortLabel: "Women's Shoes",
        h1Base: "Women's Padel Shoes",
        contextNote: "Lightweight, lateral-support women's padel shoes tracked live by exact in-stock size.",
        predicate: (p) => p.category === cid && p.inStock && p.shoeGender === 'womens'
      });
    }

    // 6. Season Year Collections (`2027`, `2026`, `2025`)
    for (const yr of ['2027', '2026', '2025']) {
      specs.push({
        category: cid,
        slug: yr,
        path: `/${cid}/${yr}/`,
        shortLabel: `${yr} Models`,
        h1Base: `${yr} ${cname}`,
        contextNote: `Compare live shop prices and stock across the ${yr} ${cname.toLowerCase()} lineup.`,
        predicate: (p) => p.category === cid && p.inStock && p.seasonYear === yr
      });
    }

    // 7. Price Tier Collections in USD (`under-100`, `under-150`, `under-200`, `under-250`)
    const priceTiers = [
      { slug: 'under-100', max: 100, label: 'Under $100', note: `Entry-level and clearance ${cname.toLowerCase()} in stock right now for under $100 USD.` },
      { slug: 'under-150', max: 150, label: 'Under $150', note: `Club-ready and previous-season ${cname.toLowerCase()} priced under $150 USD.` },
      { slug: 'under-200', max: 200, label: 'Under $200', note: `Carbon performance and marked-down pro ${cname.toLowerCase()} available under $200 USD.` },
      { slug: 'under-250', max: 250, label: 'Under $250', note: `Pro-level ${cname.toLowerCase()} and verified shop markdowns under $250 USD.` }
    ];

    for (const tier of priceTiers) {
      specs.push({
        category: cid,
        slug: tier.slug,
        path: `/${cid}/${tier.slug}/`,
        shortLabel: tier.label,
        h1Base: `${cname} ${tier.label}`,
        contextNote: tier.note,
        predicate: (p) => p.category === cid && p.inStock && p.minPriceUsd <= tier.max
      });
    }
  }

  // 8. Dynamic Brand x Category Collections (`/<category>/<brandSlug>/`)
  const brandAllTotals = new Map();
  const brandInStockTotals = new Map();
  const brandCatPairs = new Map();

  for (const p of catalogProducts) {
    if (!p.brandSlug || p.brandSlug === 'other') continue;
    brandAllTotals.set(p.brandSlug, (brandAllTotals.get(p.brandSlug) || 0) + 1);
    if (p.inStock) {
      brandInStockTotals.set(p.brandSlug, (brandInStockTotals.get(p.brandSlug) || 0) + 1);
    }
    const key = `${p.category}|${p.brandSlug}`;
    if (!brandCatPairs.has(key)) {
      brandCatPairs.set(key, { category: p.category, brand: p.brand, brandSlug: p.brandSlug, allCount: 0, inStockCount: 0 });
    }
    const entry = brandCatPairs.get(key);
    entry.allCount++;
    if (p.inStock) entry.inStockCount++;
  }

  const catNameById = new Map(categories.map((c) => [c.id, c.name]));
  const usedPaths = new Set(specs.map((s) => s.path));

  for (const pair of brandCatPairs.values()) {
    if (pair.inStockCount < 2) continue;
    const colPath = `/${pair.category}/${pair.brandSlug}/`;
    if (usedPaths.has(colPath)) continue;
    usedPaths.add(colPath);
    const cname = catNameById.get(pair.category) || 'Padel Gear';
    const cleanCname = /\bpadel$/i.test(pair.brand) && /^padel\s+/i.test(cname)
      ? cname.replace(/^padel\s+/i, '')
      : cname;
    specs.push({
      category: pair.category,
      slug: pair.brandSlug,
      path: colPath,
      shortLabel: pair.brand,
      h1Base: `${pair.brand} ${cleanCname}`,
      contextNote: `Compare live prices and in-stock specs on ${pair.brand} ${cleanCname.toLowerCase()} across verified padel shops.`,
      isBrandCat: true,
      brandSlug: pair.brandSlug,
      pairAllCount: pair.allCount,
      predicate: (p) => p.category === pair.category && p.brandSlug === pair.brandSlug && p.inStock
    });
  }

  // Evaluate every collection against live catalogProducts
  const evaluated = [];

  for (const spec of specs) {
    let matching = catalogProducts.filter((p) => spec.predicate(p));
    if (matching.length === 0) continue;

    const storeIds = new Set();
    const merchantGroups = new Set();
    let comparedCount = 0;
    let minPriceUsd = Infinity;

    if (spec.comboFilter) {
      const [d1, d2, d3] = spec.comboFilter;
      const enriched = [];
      for (const p of matching) {
        const pGroups = new Set();
        let pMinUsd = Infinity;
        for (const o of p.offers || []) {
          const hit = getOfferCheapestCombo(o, d1, d2, d3);
          if (!hit) continue;
          storeIds.add(o.storeId);
          const mg = o.merchantGroup || o.storeId;
          merchantGroups.add(mg);
          pGroups.add(mg);
          if (hit[4] < pMinUsd) pMinUsd = hit[4];
        }
        if (Number.isFinite(pMinUsd)) {
          if (pGroups.size >= 2) comparedCount++;
          if (pMinUsd < minPriceUsd) minPriceUsd = pMinUsd;
          enriched.push({ p, comp: pGroups.size >= 2 ? 1 : 0, groups: pGroups.size, usd: pMinUsd });
        }
      }
      if (enriched.length === 0) continue;
      enriched.sort((a, b) => b.comp - a.comp || b.groups - a.groups || a.usd - b.usd || a.p.title.localeCompare(b.p.title));
      matching = enriched.map((e) => e.p);
    } else {
      for (const p of matching) {
        if (p.isCompared) comparedCount++;
        if (p.minPriceUsd < minPriceUsd) minPriceUsd = p.minPriceUsd;
        for (const o of p.offers || []) {
          if (o.inStock) {
            storeIds.add(o.storeId);
            merchantGroups.add(o.merchantGroup || o.storeId);
          }
        }
      }
    }

    if (!Number.isFinite(minPriceUsd)) continue;

    const totalCount = matching.length;
    let isIndexable = totalCount >= minTotal && comparedCount >= minCompared && merchantGroups.size >= 2;

    // Anti-cannibalization: if >= 80% of a brand's catalog is in this single category, keep `/brands/<brand>/` as the sole indexed hub
    if (isIndexable && spec.isBrandCat) {
      const bAll = brandAllTotals.get(spec.brandSlug) || 0;
      const bInSt = brandInStockTotals.get(spec.brandSlug) || 0;
      const ratioAll = bAll > 0 ? (spec.pairAllCount || totalCount) / bAll : 0;
      const ratioInSt = bInSt > 0 ? totalCount / bInSt : 0;
      if ((bAll >= brandMinTotal || bInSt >= brandMinTotal) && (ratioAll >= 0.8 || ratioInSt >= 0.8)) {
        isIndexable = false;
      }
    }

    evaluated.push({
      category: spec.category,
      slug: spec.slug,
      path: spec.path,
      shortLabel: spec.shortLabel,
      h1Base: spec.h1Base,
      contextNote: spec.contextNote,
      targetSpecKey: spec.targetSpecKey || null,
      comboFilter: spec.comboFilter || null,
      products: matching,
      totalCount,
      comparedCount,
      storeCount: storeIds.size,
      merchantGroupCount: merchantGroups.size,
      minPriceUsd,
      isIndexable
    });
  }

  const jaccard = (a, b) => {
    let inter = 0;
    for (const x of a) if (b.has(x)) inter++;
    const union = a.size + b.size - inter;
    return union === 0 ? 0 : inter / union;
  };
  const catInStockSets = new Map();
  for (const cat of categories) {
    catInStockSets.set(cat.id, new Set(catalogProducts.filter((p) => p.category === cat.id && p.inStock).map((p) => p.slug)));
  }
  const acceptedByCat = new Map();
  for (const col of evaluated) {
    if (!col.isIndexable) continue;
    const colSet = new Set(col.products.map((p) => p.slug));
    const catSet = catInStockSets.get(col.category) || new Set();
    const sibs = acceptedByCat.get(col.category) || [];
    if ((catSet.size >= 12 && jaccard(colSet, catSet) >= 0.9) || sibs.some((s) => jaccard(colSet, s) >= 0.9)) {
      col.isIndexable = false;
    } else {
      sibs.push(colSet);
      acceptedByCat.set(col.category, sibs);
    }
  }

  return evaluated;
}

/**
 * Daily USD lowest-price history manager.
 * - 1 point per product per UTC day (latest fetch of the day overwrites that day).
 * - Strictly refuses/purges any point before `historyFloorDate` ("2026-12-14").
 * - Purges products with no point in the last `maxInactiveDays` (120 days).
 * - Only exposes `low30dUsd` once >= `minDaysFor30dLow` (7) daily points exist in the last 30 days.
 */

function parseUtcDayMs(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return NaN;
  return Date.parse(`${dateStr}T00:00:00Z`);
}

export function getTodayUtcDateStr(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

export function updatePriceHistory({
  historyData,
  catalogProducts,
  floorDate = '2026-12-14',
  maxInactiveDays = 120,
  todayDateStr = getTodayUtcDateStr()
}) {
  const existingProducts = historyData?.products && typeof historyData.products === 'object'
    ? historyData.products
    : {};

  const cleanedProducts = {};
  const todayMs = parseUtcDayMs(todayDateStr);
  const maxAgeMs = maxInactiveDays * 86400 * 1000;

  // 1. Clean existing points (enforce floorDate & sort deduplicated daily points)
  for (const [slug, rawPoints] of Object.entries(existingProducts)) {
    if (!Array.isArray(rawPoints)) continue;
    const byDate = new Map();
    for (const pt of rawPoints) {
      const d = String(pt?.d || '');
      const p = Number(pt?.p);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      if (d < floorDate) continue;
      if (!Number.isFinite(p) || p <= 0) continue;
      byDate.set(d, Math.round(p * 100) / 100);
    }
    const sorted = Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([d, p]) => ({ d, p }));

    if (sorted.length > 0) {
      cleanedProducts[slug] = sorted;
    }
  }

  // 2. Record today's lowest in-stock USD price ONLY if todayDateStr >= floorDate
  if (todayDateStr >= floorDate) {
    for (const prod of catalogProducts || []) {
      if (!prod.inStock || !Number.isFinite(prod.minPriceUsd) || prod.minPriceUsd <= 0) continue;
      const list = cleanedProducts[prod.slug] || [];
      const priceVal = Math.round(prod.minPriceUsd * 100) / 100;
      const lastIdx = list.findIndex((pt) => pt.d === todayDateStr);
      if (lastIdx >= 0) {
        list[lastIdx] = { d: todayDateStr, p: priceVal };
      } else {
        list.push({ d: todayDateStr, p: priceVal });
        list.sort((a, b) => a.d.localeCompare(b.d));
      }
      cleanedProducts[prod.slug] = list.slice(-180);
    }
  }

  // 3. Purge stale products inactive for > maxInactiveDays
  if (Number.isFinite(todayMs)) {
    for (const [slug, list] of Object.entries(cleanedProducts)) {
      if (!list.length) {
        delete cleanedProducts[slug];
        continue;
      }
      const lastDateMs = parseUtcDayMs(list[list.length - 1].d);
      if (Number.isFinite(lastDateMs) && todayMs - lastDateMs > maxAgeMs) {
        delete cleanedProducts[slug];
      }
    }
  }

  return {
    floorDate,
    updatedAt: new Date().toISOString(),
    products: cleanedProducts
  };
}

export function getProductHistoryMetrics(
  historyData,
  slug,
  { floorDate = '2026-12-14', minDaysFor30dLow = 7, todayDateStr = getTodayUtcDateStr() } = {}
) {
  const rawList = historyData?.products?.[slug];
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return {
      points: [],
      validDaysCount: 0,
      hasEnoughFor30dLow: false,
      low30dUsd: null,
      high30dUsd: null
    };
  }

  const validPoints = rawList.filter((pt) => pt && pt.d >= floorDate && Number.isFinite(pt.p) && pt.p > 0);
  const todayMs = parseUtcDayMs(todayDateStr);
  const window30dMs = 30 * 86400 * 1000;

  const recent30d = validPoints.filter((pt) => {
    const ms = parseUtcDayMs(pt.d);
    return Number.isFinite(ms) && Number.isFinite(todayMs) && todayMs - ms <= window30dMs && todayMs - ms >= -86400000;
  });

  const hasEnough = recent30d.length >= minDaysFor30dLow;
  const low30dUsd = hasEnough ? Math.min(...recent30d.map((pt) => pt.p)) : null;
  const high30dUsd = hasEnough ? Math.max(...recent30d.map((pt) => pt.p)) : null;

  return {
    points: validPoints.slice(-60),
    validDaysCount: recent30d.length,
    hasEnoughFor30dLow: hasEnough,
    low30dUsd,
    high30dUsd
  };
}

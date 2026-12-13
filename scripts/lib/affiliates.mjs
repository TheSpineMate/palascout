/**
 * Builds outbound store & variant URLs and dynamically applies affiliate templates at build time.
 *
 * Rules:
 * - Supports `{url}` and `{url_encoded}` placeholders.
 * - Smartly flips `?` to `&` if `{url}` already contains `?` (e.g. `?variant=ID`) and template appends `?param=...`
 *   (and flips `&` to `?` if template wrote `{url}&param=...` when `{url}` has no `?`).
 * - Encodes non-ASCII characters (e.g. `®`, `™`) in handles via `encodeURI` without double-encoding existing `%` sequences.
 * - Strictly isolated by `storeId` so one store's code never leaks to another store.
 */
export function encodeHandleSafe(handle) {
  const clean = String(handle || '').replace(/^\/+/, '').trim();
  if (!clean) return '';
  if (/%[0-9A-Fa-f]{2}/.test(clean)) {
    return clean.replace(/[^\x21-\x7E]/g, (ch) => encodeURIComponent(ch));
  }
  return encodeURI(clean);
}

export function applyAffiliateTemplate(rawUrl, template) {
  const cleanUrl = String(rawUrl || '').trim();
  const tpl = String(template || '').trim();
  if (!tpl) return cleanUrl;

  let result = tpl;
  if (result.includes('{url_encoded}')) {
    result = result.replaceAll('{url_encoded}', encodeURIComponent(cleanUrl));
  }

  if (result.includes('{url}')) {
    const hasQuery = cleanUrl.includes('?');
    if (hasQuery && result.includes('{url}?')) {
      result = result.replaceAll('{url}?', `${cleanUrl}&`);
    } else if (!hasQuery && result.includes('{url}&')) {
      result = result.replaceAll('{url}&', `${cleanUrl}?`);
    } else {
      result = result.replaceAll('{url}', cleanUrl);
    }
  }

  return result;
}

/**
 * Indexes `data/affiliates.json` by `storeId`.
 */
export function indexAffiliates(affiliatesList) {
  const map = new Map();
  if (Array.isArray(affiliatesList)) {
    for (const entry of affiliatesList) {
      if (entry && entry.storeId) {
        map.set(entry.storeId, entry);
      }
    }
  }
  return map;
}

/**
 * Builds the clean merchant URL (`https://DOMAIN/products/SAFE_HANDLE` + optional `?variant=ID`),
 * WITHOUT applying affiliate tracking (stored cleanly in `catalog.json`).
 */
export function buildStoreVariantUrl(store, handle, variantId = null) {
  const cleanDomain = String(store?.domain || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const safeHandle = encodeHandleSafe(handle);
  const hasVar = variantId != null && String(variantId).trim() !== '';
  const query = hasVar ? `?variant=${encodeURIComponent(String(variantId).trim())}` : '';
  return `https://${cleanDomain}/products/${safeHandle}${query}`;
}

/**
 * Dynamically wraps a clean merchant URL with the store's active affiliate template (if any).
 */
export function applyStoreAffiliate(rawUrl, storeId, affiliatesMap) {
  const cleanUrl = String(rawUrl || '').trim();
  if (!cleanUrl) return '';
  const aff = affiliatesMap instanceof Map ? affiliatesMap.get(storeId) : null;
  if (aff && aff.status === 'active' && aff.linkTemplate) {
    return applyAffiliateTemplate(cleanUrl, aff.linkTemplate);
  }
  return cleanUrl;
}

/**
 * Builds the final store product/variant link (`https://DOMAIN/products/HANDLE[?variant=ID]` + affiliate tracking if active).
 */
export function buildStoreProductUrl(store, handle, affiliatesMap, variantId = null) {
  const rawUrl = buildStoreVariantUrl(store, handle, variantId);
  return applyStoreAffiliate(rawUrl, store?.id, affiliatesMap);
}

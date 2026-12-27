function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Maps each product slug to the strictly INDEXABLE Tier 1 commercial collections
 * containing it, sorted by multi-store comparison count (highest equity priority first).
 */
export function buildProductCollectionIndex(collections) {
  const bySlug = new Map();
  const indexed = (collections || [])
    .filter((c) => c && (c.isIndexable || c.indexable) && c.path)
    .sort((a, b) => (b.comparedCount || b.multi || 0) - (a.comparedCount || a.multi || 0));

  for (const col of indexed) {
    const items = col.products || col.items || [];
    const label = col.h1Base || col.h1 || col.shortLabel || col.slug;
    for (const p of items) {
      if (!p?.slug) continue;
      if (!bySlug.has(p.slug)) bySlug.set(p.slug, []);
      const list = bySlug.get(p.slug);
      if (list.length < 8 && !list.some((x) => x.path === col.path)) {
        list.push({ path: col.path, label });
      }
    }
  }
  return bySlug;
}

/**
 * Tier 3 (Product Page) -> Tier 1 (Commercial Collections & Category) + Tier 2 (Brand Hub & 3D Guide).
 * Uses existing site pill/chip classes for zero CSS bloat.
 */
export function renderPdpTieredLinks({
  parentCat,
  brandName,
  brandSlug,
  brandIsIndexable = false,
  productCollections = [],
  guidePath = '',
  guideLabel = ''
}) {
  const links = [];
  const seen = new Set();
  const pushLink = (href, label) => {
    if (!href || !label || seen.has(href)) return;
    seen.add(href);
    links.push({ href, label });
  };

  if (parentCat?.id && parentCat?.name) {
    pushLink(`/${parentCat.id}/`, `All ${parentCat.name}`);
  }
  if (brandIsIndexable && brandSlug && brandName) {
    pushLink(`/brands/${brandSlug}/`, `All ${brandName} Prices`);
  }
  for (const col of productCollections.slice(0, 8)) {
    pushLink(col.path, col.label);
  }
  if (guidePath && guideLabel) {
    pushLink(guidePath, guideLabel);
  }
  if (links.length < 2) return '';

  return `
        <section class="section" aria-label="Related price comparisons and buying guides">
          <div class="section-header">
            <h2>Explore Related Comparisons</h2>
            <a href="/guides/" class="section-link">Interactive 3D Guides -></a>
          </div>
          <div class="pill-row">
            ${links.map((l) => `<a class="pill-link" href="${esc(l.href)}">${esc(l.label)}</a>`).join('')}
          </div>
        </section>`;
}

/**
 * Tier 2 (Interactive 3D Buying Guide Magnet) -> Tier 1 (Top Money Collections & Categories)
 * + Tier 2 <-> Tier 2 (Sibling 3D Guides & Top Indexable Brands).
 */
export function renderGuideTierHub({
  currentSlug,
  allGuides = [],
  categories = [],
  collections = [],
  topBrands = [],
  basePrefix = '',
  chipStyle = 'pill'
}) {
  const wrapCls = chipStyle === 'chip' ? 'chips' : 'pill-row';
  const itemCls = chipStyle === 'chip' ? 'chip' : 'pill-link';
  const pref = String(basePrefix || '').replace(/\/+$/, '');
  const href = (p) => `${pref}${p}`;

  const tier1Links = [];
  const seen = new Set();
  for (const cat of categories) {
    const p = cat.path || `/${cat.id || cat.slug}/`;
    const lbl = cat.name || cat.plural;
    if (p && lbl && !seen.has(p)) {
      seen.add(p);
      tier1Links.push({ path: p, label: `Compare ${lbl}` });
    }
  }
  const topCols = (collections || [])
    .filter((c) => c && (c.isIndexable || c.indexable) && c.path && !String(c.slug || '').startsWith('under-'))
    .sort((a, b) => (b.comparedCount || b.multi || 0) - (a.comparedCount || a.multi || 0))
    .slice(0, 8);
  for (const c of topCols) {
    if (!seen.has(c.path)) {
      seen.add(c.path);
      tier1Links.push({ path: c.path, label: c.h1Base || c.h1 || c.shortLabel });
    }
  }
  if (!seen.has('/deals/')) {
    seen.add('/deals/');
    tier1Links.push({ path: '/deals/', label: 'Live Verified Price Drops' });
  }

  const brandLinks = (topBrands || [])
    .filter((b) => b && (b.isIndexable || b.indexable) && b.slug && b.name)
    .slice(0, 8)
    .map((b) => ({ path: `/brands/${b.slug}/`, label: b.name }));

  const siblingGuides = (allGuides || [])
    .filter((g) => g && g.slug !== currentSlug)
    .map((g) => ({ path: g.path || `/guides/${g.slug}/`, label: g.title || g.h1 }));

  return `
    <section class="gl-faq-wrap" aria-label="Compare live prices and related guides">
      <h2>Compare Live Prices From This Guide</h2>
      <div class="${wrapCls}">
        ${tier1Links.map((l) => `<a class="${itemCls}" href="${esc(href(l.path))}">${esc(l.label)}</a>`).join('')}
      </div>
      ${brandLinks.length > 0 ? `
      <h3 style="margin:1.15rem 0 0.55rem;font-size:0.96rem">Top Compared Brands</h3>
      <div class="${wrapCls}">
        ${brandLinks.map((b) => `<a class="${itemCls}" href="${esc(href(b.path))}">${esc(b.label)}</a>`).join('')}
      </div>` : ''}
      ${siblingGuides.length > 0 ? `
      <h3 style="margin:1.15rem 0 0.55rem;font-size:0.96rem">More Interactive 3D Buying Guides</h3>
      <div class="${wrapCls}">
        ${siblingGuides.map((g) => `<a class="${itemCls}" href="${esc(href(g.path))}">${esc(g.label)}</a>`).join('')}
      </div>` : ''}
    </section>`;
}

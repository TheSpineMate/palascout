import fs from 'node:fs';
import path from 'node:path';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SVG_STAR_EMPTY = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>';
const SVG_STAR_FULL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>';
const SVG_BOLT = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>';
const SVG_MAIL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>';
const SVG_BELL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
const SVG_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
const SVG_CUBE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>';

export function loadReviewsData(dataDir) {
  const filePath = path.join(dataDir, 'reviews.json');
  if (!fs.existsSync(filePath)) return { updatedAt: null, products: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.products && typeof parsed.products === 'object') {
      return parsed;
    }
  } catch {
    // Keep clean fallback when reviews.json is absent or unreadable
  }
  return { updatedAt: null, products: {} };
}

/**
 * Pure objective Scout Market Value Score computed solely from verified live pricing,
 * multi-store stock depth, and 30-day history. Never presented or marked up as fake human reviews.
 */
export function computeScoutValueVerdict({
  minUsd = 0,
  maxUsd = 0,
  savingPct = 0,
  retailSalePct = 0,
  storeCount = 1,
  low30dUsd = null,
  has30dLow = false
}) {
  const bestSaving = Math.max(Number(savingPct) || 0, Number(retailSalePct) || 0);
  const spreadUsd = Math.max(0, (Number(maxUsd) || 0) - (Number(minUsd) || 0));
  let score = 6.8;
  if (bestSaving >= 30) score += 2.2;
  else if (bestSaving >= 20) score += 1.7;
  else if (bestSaving >= 10) score += 1.1;
  else if (bestSaving >= 5) score += 0.6;

  if (storeCount >= 5) score += 0.8;
  else if (storeCount >= 3) score += 0.5;
  else if (storeCount >= 2) score += 0.3;

  let trendLabel = 'Tracking daily';
  if (has30dLow && Number.isFinite(low30dUsd) && low30dUsd > 0 && minUsd > 0) {
    if (minUsd <= low30dUsd * 1.01) {
      score += 0.5;
      trendLabel = 'At 30-day low';
    } else if (minUsd <= low30dUsd * 1.06) {
      trendLabel = 'Near 30-day low';
    } else {
      trendLabel = 'Above 30-day low';
    }
  }

  score = Math.min(9.9, Math.max(6.0, Math.round(score * 10) / 10));
  const label = score >= 9.0
    ? 'Standout Price Drop'
    : score >= 8.2
      ? 'Strong Market Value'
      : score >= 7.4
        ? 'Competitive Price'
        : 'Standard Retail Price';

  const gapText = bestSaving >= 5
    ? `Up to ${Math.round(bestSaving)}% below high/RRP`
    : spreadUsd >= 5
      ? `$${Math.round(spreadUsd)} store spread`
      : 'Tight retail pricing';

  return {
    score: score.toFixed(1),
    label,
    gapText,
    coverageText: storeCount >= 2 ? `${storeCount} shops in stock` : storeCount === 1 ? '1 shop in stock' : 'Currently sold out',
    trendLabel
  };
}

/**
 * Google Search Central compliant Product AggregateRating / Review JSON-LD.
 * Emits ONLY when >= 1 real verified user rating exists in data/reviews.json.
 */
export function buildProductReviewSchema(productReviews) {
  if (!productReviews || !Number.isFinite(productReviews.ratingCount) || productReviews.ratingCount < 1) {
    return {};
  }
  const avg = Number(productReviews.avgRating);
  if (!Number.isFinite(avg) || avg < 1 || avg > 5) return {};
  const out = {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: Math.round(avg * 10) / 10,
      reviewCount: productReviews.ratingCount,
      ratingCount: productReviews.ratingCount,
      bestRating: 5,
      worstRating: 1
    }
  };
  const validReviews = (productReviews.reviews || [])
    .filter((r) => r && r.comment && String(r.comment).trim().length >= 6 && Number(r.rating) >= 1 && Number(r.rating) <= 5)
    .slice(0, 6);
  if (validReviews.length > 0) {
    out.review = validReviews.map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: String(r.author || 'Player').slice(0, 40) },
      datePublished: String(r.createdAt || '').slice(0, 10) || undefined,
      reviewBody: String(r.comment).trim().slice(0, 420),
      reviewRating: {
        '@type': 'Rating',
        ratingValue: Number(r.rating),
        bestRating: 5,
        worstRating: 1
      }
    }));
  }
  return out;
}

export function renderCommunitySection({
  siteId,
  siteName,
  slug,
  verdict,
  productReviews = null,
  apiUrl = '',
  useDataUi = false
}) {
  const avg = Number(productReviews?.avgRating || 0);
  const count = Number(productReviews?.ratingCount || 0);
  const votes = Number(productReviews?.dealVotes || 0);
  const reviews = Array.isArray(productReviews?.reviews) ? productReviews.reviews : [];
  const uiAttr = useDataUi && count === 0 ? ' data-ui' : '';

  const starsButtons = [1, 2, 3, 4, 5].map((n) => (
    `<button type="button" class="cm-star-btn" data-star-val="${n}" aria-label="Rate ${n} out of 5 stars">${SVG_STAR_EMPTY}</button>`
  )).join('');

  const staticReviewsHtml = reviews.map((r) => {
    const rid = esc(r.id || `${r.author}_${r.createdAt}`);
    const stars = [1, 2, 3, 4, 5].map((i) => (i <= Number(r.rating || 5) ? SVG_STAR_FULL : SVG_STAR_EMPTY)).join('');
    return `
      <article class="cm-review-item" data-static-review data-review-id="${rid}">
        <div class="cm-review-meta">
          <span><span class="cm-review-author">${esc(r.author || 'Player')}</span> ${r.level ? `<span class="cm-review-level">${esc(r.level)}</span>` : ''}</span>
          <span><span class="cm-stars-inline">${stars}</span> · ${esc(String(r.createdAt || '').slice(0, 10))}</span>
        </div>
        <p class="cm-review-text">${esc(r.comment)}</p>
      </article>`;
  }).join('');

  const ratingSummaryHtml = count > 0
    ? `<strong>${avg.toFixed(1)} / 5</strong> (${count} ${count === 1 ? 'player rating' : 'player ratings'})`
    : 'Be the first player to rate this gear (1 click, no account).';

  return `
    <section class="cm-section" data-community-widget data-site-id="${esc(siteId)}" data-slug="${esc(slug)}" data-api-url="${esc(apiUrl)}" data-init-avg="${avg}" data-init-count="${count}" data-init-votes="${votes}"${uiAttr}>
      <div class="cm-grid">
        <div class="cm-verdict-box">
          <div class="cm-verdict-head">
            <div>
              <h3 class="cm-verdict-title">${esc(siteName)} Market Verdict</h3>
              <p class="cm-verdict-sub">${esc(verdict.label)}</p>
            </div>
            <span class="cm-score-ring">${esc(verdict.score)}<small>/10</small></span>
          </div>
          <ul class="cm-factors">
            <li><span>Price Advantage</span><strong>${esc(verdict.gapText)}</strong></li>
            <li><span>Live Availability</span><strong>${esc(verdict.coverageText)}</strong></li>
            <li><span>30-Day Trend</span><strong>${esc(verdict.trendLabel)}</strong></li>
          </ul>
          <p class="cm-data-note">Automated market value score calculated strictly from live store prices and stock depth, independent of user reviews.</p>
        </div>

        <div>
          <div class="cm-community-head">
            <h2>Player Ratings &amp; Deal Check</h2>
            <button type="button" class="cm-deal-vote-btn" data-deal-vote aria-label="Upvote this deal">
              ${SVG_BOLT}
              <span>Good Deal</span>
              <strong data-vote-count>${votes}</strong>
            </button>
          </div>
          <div class="cm-star-bar">
            <div class="cm-stars" role="group" aria-label="Rate this product from 1 to 5 stars">${starsButtons}</div>
            <div class="cm-rating-summary" data-rating-summary>${ratingSummaryHtml}</div>
          </div>
          <div class="nl-status" data-review-status aria-live="polite"></div>

          <form class="cm-review-form" data-review-form hidden>
            <input type="hidden" name="rating" value="5">
            <input type="text" name="website" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
            <div class="cm-form-row">
              <input type="text" name="author" placeholder="First name or handle (optional)" maxlength="40" aria-label="Your name">
              <select name="level" aria-label="Player level">
                <option value="">Player level (optional)</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced / Competitor">Advanced / Competitor</option>
              </select>
            </div>
            <textarea name="comment" placeholder="Quick 1-2 sentence tip on sizing, feel, or durability..." maxlength="420" aria-label="Your short gear review"></textarea>
            <div class="cm-form-foot">
              <span style="font-size:0.75rem;color:var(--cm-muted)">Zero account needed · Checked for spam</span>
              <button type="submit" class="nl-btn" style="height:38px;padding:0 15px;font-size:0.82rem">Post Player Tip</button>
            </div>
          </form>

          <div class="cm-reviews-list" data-reviews-list>${staticReviewsHtml}</div>
        </div>
      </div>
    </section>`;
}

/**
 * Computes strictly verified live deal statistics from in-stock catalog products
 * to power factual, number-backed newsletter CTAs (zero invented numbers).
 */
export function computeNewsletterDealStats(products = []) {
  const list = Array.isArray(products) ? products : [];
  let maxSavePct = 0;
  let maxSaveUsd = 0;
  let dropCount = 0;
  const brandScores = new Map();

  for (const p of list) {
    if (!p) continue;
    const inStock = p.inStock !== undefined ? Boolean(p.inStock) : (Number(p.inStockStoreCount || p.storeCount || 0) > 0 || (Array.isArray(p.listings) && p.listings.some((l) => l && l.inStock)));
    if (!inStock || p.oneSizeDeal || p.isJunior) continue;
    const stores = Number(p.inStockStoreCount ?? p.storeCount ?? (Array.isArray(p.listings) ? p.listings.filter((l) => l && l.inStock).length : 0));
    const isCompared = Boolean(p.isCompared) || stores >= 2;
    if (!isCompared) continue;

    const minUsd = Number(p.minPriceUsd ?? p.minUsd ?? 0);
    const maxUsd = Number(p.maxPriceUsd ?? p.maxUsd ?? p.compareUsd ?? 0);
    let pct = Math.max(
      Number(p.maxSameSpecSavingPct || 0),
      Number(p.maxRetailSalePct || 0),
      Number(p.savingPct || 0),
      Number(p.retailSalePct || 0),
      Number(p.discountPct || 0),
      Number(p.discount || 0)
    );
    if (pct <= 0 && minUsd > 0 && maxUsd > minUsd) {
      pct = Math.round(((maxUsd - minUsd) / maxUsd) * 100);
    }
    const diffUsd = (minUsd > 0 && maxUsd > minUsd) ? Math.round(maxUsd - minUsd) : 0;

    if (pct >= 10 && pct <= 88) {
      if (pct > maxSavePct) maxSavePct = Math.round(pct);
      if (diffUsd > maxSaveUsd && diffUsd <= 1200) maxSaveUsd = diffUsd;
      if (pct >= 15) {
        dropCount += 1;
        const brand = String(p.brand || '').trim();
        if (brand && brand.length >= 2 && brand.length <= 24) {
          brandScores.set(brand, Math.max(brandScores.get(brand) || 0, pct));
        }
      }
    }
  }

  const topBrands = [...brandScores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([b]) => b);

  return { maxSavePct, maxSaveUsd, dropCount, topBrands };
}

export function renderNewsletterBand({
  siteId,
  siteName,
  sportLabel,
  apiUrl = '',
  hasZones = true,
  inline = false,
  variant = 'footer',
  containerClass = 'container',
  dealStats = null
}) {
  const pct = Number(dealStats?.maxSavePct || 0);
  const usd = Number(dealStats?.maxSaveUsd || 0);
  const brands = Array.isArray(dealStats?.topBrands) ? dealStats.topBrands.filter(Boolean).slice(0, 3) : [];
  const hasLivePct = pct >= 10;
  const brandsPhrase = brands.length >= 2
    ? `${brands.slice(0, -1).join(', ')} & ${brands[brands.length - 1]}`
    : (brands[0] || '');
  const usdClause = usd >= 15 ? ` (up to $${usd} cheaper across shops)` : '';

  const zoneSelectHtml = hasZones
    ? `<select class="nl-select" name="zone" aria-label="Preferred shipping zone">
        <option value="">All Zones</option>
        <option value="us">USA</option>
        <option value="eu">Europe</option>
        <option value="uk">UK</option>
        <option value="ca">Canada</option>
        <option value="au">Australia</option>
      </select>`
    : '';

  // 1. Compact high-intent alert strip for the top of /deals/
  if (variant === 'deals') {
    const dealsTitle = hasLivePct
      ? `Stop overpaying: up to ${pct}% off verified this week`
      : `Never miss a verified ${sportLabel} drop`;
    const dealsSub = brandsPhrase
      ? `Top 5 in-stock markdowns on ${brandsPhrase} and more${usdClause}, sent once every Friday.`
      : `Top 5 in-stock markdowns, real photos, and multi-shop price gaps sent once every Friday.`;
    return `
    <section class="nl-band is-deals" aria-label="Weekly price drop alerts">
      <div class="nl-card nl-card-deals" data-newsletter-box data-site-id="${esc(siteId)}" data-api-url="${esc(apiUrl)}">
        <div class="nl-deals-copy">
          <div class="nl-kicker">${SVG_BELL} Friday Price Drop Alerts <span class="nl-pill-tag">Free</span></div>
          <h2>${esc(dealsTitle)}</h2>
          <p>${esc(dealsSub)}</p>
        </div>
        <div class="nl-form-wrap">
          <form class="nl-form" novalidate>
            <input type="text" name="website" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
            <input class="nl-input" type="email" name="email" placeholder="you@example.com" required autocomplete="email" aria-label="Email address for weekly price drop alerts">
            ${zoneSelectHtml}
            <button type="submit" class="nl-btn">Get Friday Drops</button>
          </form>
          <div class="nl-status" data-nl-status aria-live="polite"></div>
          <div class="nl-micro">1 email/week · 1-click unsubscribe · <a href="/privacy/">Privacy</a></div>
        </div>
      </div>
    </section>`;
  }

  // 2. Contextual post-3D-lab card inside /guides/*
  if (variant === 'guide') {
    const guideTitle = hasLivePct
      ? `Dialed in your spec? Catch up to ${pct}% drops.`
      : `Dialed in your spec? Catch the next price drop.`;
    return `
    <aside class="nl-band is-guide" aria-label="Track weekly deals for your gear spec">
      <div class="nl-card nl-card-guide" data-newsletter-box data-site-id="${esc(siteId)}" data-api-url="${esc(apiUrl)}">
        <div>
          <div class="nl-kicker">${SVG_CUBE} 3D Lab Follow-Up · Friday Digest</div>
          <h3>${esc(guideTitle)}</h3>
          <p>We scan specialist shops twice a day and send one clean Friday alert with verified ${esc(sportLabel)} drops plus new 2026-2027 models.</p>
        </div>
        <div class="nl-form-wrap">
          <form class="nl-form" novalidate>
            <input type="text" name="website" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
            <input class="nl-input" type="email" name="email" placeholder="you@example.com" required autocomplete="email" aria-label="Email address for weekly spec drop alerts">
            ${zoneSelectHtml}
            <button type="submit" class="nl-btn">Track Weekly Drops</button>
          </form>
          <div class="nl-status" data-nl-status aria-live="polite"></div>
          <div class="nl-micro">1 email/week · Zero spam · <a href="/privacy/">Privacy</a></div>
        </div>
      </div>
    </aside>`;
  }

  // 3. High-contrast homepage spotlight band placed right after Biggest Price Drops
  if (variant === 'home') {
    const homeTitle = hasLivePct
      ? `Up to ${pct}% Off This Week: Get the 5 Biggest Drops`
      : `Get the 5 Biggest Verified Drops in Your Inbox`;
    const homeSub = brandsPhrase
      ? `Live markdowns on ${brandsPhrase}${usdClause}. Skip manual store checks with one clean Friday digest of verified in-stock ${sportLabel} deals.`
      : `Skip manual store checks. Every Friday our price bot sends the sharpest verified ${sportLabel} markdowns in stock plus new releases.`;
    return `
    <section class="nl-band is-home" aria-label="Weekly newsletter signup">
      <div class="${esc(containerClass)}">
        <div class="nl-card nl-card-home" data-newsletter-box data-site-id="${esc(siteId)}" data-api-url="${esc(apiUrl)}">
          <div>
            <div class="nl-kicker nl-kicker-light">${SVG_MAIL} ${esc(siteName)} Friday Digest <span class="nl-pill-live">Every Friday</span></div>
            <h2>${esc(homeTitle)}</h2>
            <p>${esc(homeSub)}</p>
            <ul class="nl-perks nl-perks-dark">
              <li>${SVG_CHECK} Verified in-stock lows</li>
              <li>${SVG_CHECK} New 2026-2027 releases</li>
              <li>${SVG_CHECK} 1 email/week · 1-click opt-out</li>
            </ul>
          </div>
          <div class="nl-form-wrap">
            <form class="nl-form" novalidate>
              <input type="text" name="website" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
              <input class="nl-input" type="email" name="email" placeholder="Enter your email..." required autocomplete="email" aria-label="Email address for weekly digest">
              ${zoneSelectHtml}
              <button type="submit" class="nl-btn">Get Friday Drops</button>
            </form>
            <div class="nl-status" data-nl-status aria-live="polite"></div>
            <div class="nl-micro nl-micro-dark">Double opt-in · Zero spam · <a href="/privacy/">Privacy policy</a></div>
          </div>
        </div>
      </div>
    </section>`;
  }

  // 4. Default modernized editorial footer band
  const footerTitle = hasLivePct
    ? `Up to ${pct}% off verified: get ${siteName}'s Friday top 5`
    : `Get ${siteName}'s Top Verified Drops`;
  const footerSub = brandsPhrase
    ? `One clean Friday email: the 5 sharpest in-stock ${sportLabel} drops (${brandsPhrase}${usdClause}) plus new models.`
    : `One clean Friday email: the 5 biggest in-stock ${sportLabel} price drops across tracked shops plus newly spotted models.`;
  const cardInner = `
    <div class="nl-card" data-newsletter-box data-site-id="${esc(siteId)}" data-api-url="${esc(apiUrl)}">
      <div>
        <div class="nl-kicker">${SVG_MAIL} Weekly Price Drop Digest <span class="nl-pill-tag">Every Friday</span></div>
        <h2>${esc(footerTitle)}</h2>
        <p>${esc(footerSub)}</p>
      </div>
      <div class="nl-form-wrap">
        <form class="nl-form" novalidate>
          <input type="text" name="website" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
          <input class="nl-input" type="email" name="email" placeholder="you@example.com" required autocomplete="email" aria-label="Email address for weekly newsletter">
          ${zoneSelectHtml}
          <button type="submit" class="nl-btn">Get Friday Drops</button>
        </form>
        <div class="nl-status" data-nl-status aria-live="polite"></div>
        <div class="nl-micro">Double opt-in · 1 email/week · 1-click unsubscribe · <a href="/privacy/">Privacy</a></div>
      </div>
    </div>`;

  if (inline) {
    return `<section class="nl-band is-inline" aria-label="Weekly newsletter signup">${cardInner}</section>`;
  }
  return `<section class="nl-band" aria-label="Weekly newsletter signup"><div class="${esc(containerClass)}">${cardInner}</div></section>`;
}

/**
 * Inserts a contextual newsletter card directly after the interactive 3D guide lab
 * (and its immediate live-stat callout paragraph if present), or appends it safely.
 */
export function injectGuideNewsletter(bodyHtml, nlHtml) {
  const src = String(bodyHtml || '');
  if (!nlHtml) return src;
  const reLabWithStat = /(<div\s+data-guide-lab="[^"]*"[^>]*><\/div>(?:\s*<p class="guide-stat-callout">[\s\S]*?<\/p>)?)/i;
  if (reLabWithStat.test(src)) {
    return src.replace(reLabWithStat, `$1\n${nlHtml}`);
  }
  return `${src}\n${nlHtml}`;
}

export function renderPrivacyCommunitySection(siteName) {
  return `
    <h2>Optional Weekly Newsletter</h2>
    <p>If you choose to sign up for our weekly price-drop and new-gear digest, we store your email address (and optional preferred shipping zone) in our Cloudflare database solely to send one weekly newsletter via Brevo after you confirm your address by double opt-in. We never sell or share subscriber emails, and every email includes an instant one-click unsubscribe link that deletes your subscription.</p>
    <h2>Optional Player Ratings, Votes &amp; Reviews</h2>
    <p>Browsing ${esc(siteName)} never requires an account. If you voluntarily upvote a deal, submit a 1-to-5 star rating, or post a short gear tip, we store the rating, optional display name, player level, and review text to show on that product page. To block automated spam without cookies or personal profiles, our edge endpoint generates a short anonymous daily rate-limit hash and never stores your raw IP address.</p>`;
}

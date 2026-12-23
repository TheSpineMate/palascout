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

export function renderNewsletterBand({
  siteId,
  siteName,
  sportLabel,
  apiUrl = '',
  hasZones = true,
  inline = false,
  containerClass = 'container'
}) {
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

  const cardInner = `
    <div class="nl-card" data-newsletter-box data-site-id="${esc(siteId)}" data-api-url="${esc(apiUrl)}">
      <div>
        <div class="nl-kicker">${SVG_MAIL} Weekly Gear &amp; Price Drop Digest</div>
        <h2>Get ${esc(siteName)}'s Top Weekly Drops</h2>
        <p>One clean email every week: the biggest verified ${esc(sportLabel)} price drops in stock plus newly released models spotted across tracked shops.</p>
      </div>
      <div>
        <form class="nl-form" novalidate>
          <input type="text" name="website" class="nl-hp" tabindex="-1" autocomplete="off" aria-hidden="true">
          <input class="nl-input" type="email" name="email" placeholder="you@example.com" required autocomplete="email" aria-label="Email address for weekly newsletter">
          ${zoneSelectHtml}
          <button type="submit" class="nl-btn">Join Weekly Drops</button>
        </form>
        <div class="nl-status" data-nl-status aria-live="polite"></div>
      </div>
      <div class="nl-meta">
        <span>Double opt-in · 1 email/week max · Unsubscribe in 1 click.</span>
        <span>Zero spam · <a href="/privacy/" style="text-decoration:underline">Privacy policy</a></span>
      </div>
    </div>`;

  if (inline) {
    return `<section class="nl-band is-inline" aria-label="Weekly newsletter signup">${cardInner}</section>`;
  }
  return `<section class="nl-band" aria-label="Weekly newsletter signup"><div class="${esc(containerClass)}">${cardInner}</div></section>`;
}

export function renderPrivacyCommunitySection(siteName) {
  return `
    <h2>Optional Weekly Newsletter</h2>
    <p>If you choose to sign up for our weekly price-drop and new-gear digest, we store your email address (and optional preferred shipping zone) in our Cloudflare database solely to send one weekly newsletter via Brevo after you confirm your address by double opt-in. We never sell or share subscriber emails, and every email includes an instant one-click unsubscribe link that deletes your subscription.</p>
    <h2>Optional Player Ratings, Votes &amp; Reviews</h2>
    <p>Browsing ${esc(siteName)} never requires an account. If you voluntarily upvote a deal, submit a 1-to-5 star rating, or post a short gear tip, we store the rating, optional display name, player level, and review text to show on that product page. To block automated spam without cookies or personal profiles, our edge endpoint generates a short anonymous daily rate-limit hash and never stores your raw IP address.</p>`;
}

/* Community Star Ratings, 1-Click Deal Votes & Weekly Newsletter Client */
(function () {
  'use strict';

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function starSvg(filled) {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="' + (filled ? 'currentColor' : 'none') +
      '" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">' +
      '<polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>';
  }

  function readStore(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStore(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  function showToast(msg) {
    var box = document.createElement('div');
    box.className = 'cm-toast-banner';
    box.setAttribute('role', 'status');
    box.innerHTML = '<span>' + esc(msg) + '</span><button type="button">OK</button>';
    box.querySelector('button').addEventListener('click', function () { box.remove(); });
    document.body.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.remove(); }, 7000);
  }

  function checkUrlNotice() {
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('subscribed') === '1') {
        showToast('Subscription confirmed. Your first weekly deals & new gear digest arrives next Friday.');
      } else if (params.get('unsubscribed') === '1') {
        showToast('You have been unsubscribed from the weekly digest. Zero further emails will be sent.');
      }
    } catch (_) {}
  }

  function detectPreferredZone() {
    try {
      var globalZone = document.querySelector('[data-global-region], [data-global-zone], #zone-select');
      if (globalZone && globalZone.value && /^(us|eu|uk|ca|au)$/.test(globalZone.value)) {
        return globalZone.value;
      }
    } catch (_) {}
    return '';
  }

  function initNewsletters() {
    var prefZone = detectPreferredZone();
    document.querySelectorAll('[data-newsletter-box]').forEach(function (box) {
      var form = box.querySelector('form');
      if (!form) return;
      var siteId = box.getAttribute('data-site-id') || '';
      var apiUrl = (box.getAttribute('data-api-url') || '').replace(/\/+$/, '');
      var statusEl = box.querySelector('[data-nl-status]');
      var btn = form.querySelector('button[type="submit"]');
      var zoneSel = form.querySelector('select[name="zone"]');
      if (zoneSel && prefZone && !zoneSel.value) {
        zoneSel.value = prefZone;
      }

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var emailInp = form.querySelector('input[name="email"]');
        var hpInp = form.querySelector('input[name="website"]');
        var email = (emailInp ? emailInp.value : '').trim();
        var zone = zoneSel ? zoneSel.value : '';
        var hp = hpInp ? hpInp.value : '';

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
          statusEl.className = 'nl-status is-err';
          statusEl.textContent = 'Please enter a valid email address.';
          return;
        }
        if (hp) return;

        if (!apiUrl) {
          var saved = readStore('scout_nl_pending', {});
          saved[siteId] = { email: email, zone: zone, at: new Date().toISOString() };
          writeStore('scout_nl_pending', saved);
          statusEl.className = 'nl-status is-ok';
          statusEl.textContent = 'Weekly alert preference noted. Weekly digests are activating shortly.';
          if (emailInp) emailInp.value = '';
          return;
        }

        if (btn) btn.disabled = true;
        statusEl.className = 'nl-status';
        statusEl.textContent = 'Sending confirmation email...';

        fetch(apiUrl + '/api/newsletter/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ site: siteId, email: email, zone: zone, website: hp })
        })
          .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
          .then(function (res) {
            if (res.ok && res.d && res.d.ok) {
              statusEl.className = 'nl-status is-ok';
              statusEl.textContent = res.d.message || 'Check your inbox to confirm your weekly deal alert (1-click opt-in).';
              if (emailInp) emailInp.value = '';
            } else {
              statusEl.className = 'nl-status is-err';
              statusEl.textContent = (res.d && res.d.error) || 'Could not subscribe right now. Please try again.';
            }
          })
          .catch(function () {
            statusEl.className = 'nl-status is-err';
            statusEl.textContent = 'Network issue. Please try again in a moment.';
          })
          .finally(function () {
            if (btn) btn.disabled = false;
          });
      });
    });
  }

  function initCommunityWidgets() {
    document.querySelectorAll('[data-community-widget]').forEach(function (root) {
      var siteId = root.getAttribute('data-site-id') || '';
      var slug = root.getAttribute('data-slug') || '';
      var apiUrl = (root.getAttribute('data-api-url') || '').replace(/\/+$/, '');
      var voteBtn = root.querySelector('[data-deal-vote]');
      var voteCountEl = root.querySelector('[data-vote-count]');
      var starBtns = Array.prototype.slice.call(root.querySelectorAll('[data-star-val]'));
      var summaryEl = root.querySelector('[data-rating-summary]');
      var formEl = root.querySelector('[data-review-form]');
      var formStatus = root.querySelector('[data-review-status]');
      var listEl = root.querySelector('[data-reviews-list]');

      var localKey = 'scout_cm_' + siteId + '_' + slug;
      var local = readStore(localKey, { voted: false, rating: 0, reviews: [] });
      var state = {
        avgRating: Number(root.getAttribute('data-init-avg') || 0),
        ratingCount: Number(root.getAttribute('data-init-count') || 0),
        dealVotes: Number(root.getAttribute('data-init-votes') || 0),
        reviews: []
      };

      function paintStars(val, isHover) {
        starBtns.forEach(function (b) {
          var v = Number(b.getAttribute('data-star-val'));
          b.classList.toggle(isHover ? 'is-hover' : 'is-on', v <= val);
          if (!isHover) b.innerHTML = starSvg(v <= val);
        });
      }

      function paintSummary() {
        var totalVotes = state.dealVotes + (local.voted && !apiUrl ? 1 : 0);
        if (voteCountEl) voteCountEl.textContent = String(totalVotes);
        if (voteBtn) voteBtn.classList.toggle('is-voted', Boolean(local.voted));

        var effCount = state.ratingCount + (local.rating && !apiUrl ? 1 : 0);
        var effAvg = state.avgRating;
        if (local.rating && !apiUrl) {
          effAvg = state.ratingCount > 0
            ? ((state.avgRating * state.ratingCount) + local.rating) / effCount
            : local.rating;
        }
        if (summaryEl) {
          if (effCount > 0) {
            summaryEl.innerHTML = '<strong>' + effAvg.toFixed(1) + ' / 5</strong> (' + effCount + (effCount === 1 ? ' player rating' : ' player ratings') + ')';
          } else {
            summaryEl.innerHTML = 'Be the first player to rate this gear (1 click, no account).';
          }
        }
        paintStars(local.rating || Math.round(effAvg), false);
      }

      function renderReviews(extraReviews) {
        if (!listEl) return;
        var existing = Array.prototype.slice.call(listEl.querySelectorAll('[data-static-review]')).map(function (n) {
          return n.getAttribute('data-review-id');
        });
        var merged = (extraReviews || []).concat(!apiUrl ? (local.reviews || []) : []);
        merged.forEach(function (rv) {
          var rid = String(rv.id || (rv.author + '_' + rv.createdAt));
          if (existing.indexOf(rid) >= 0) return;
          existing.push(rid);
          var stars = '';
          for (var i = 1; i <= 5; i++) stars += starSvg(i <= Number(rv.rating || 5));
          var item = document.createElement('article');
          item.className = 'cm-review-item';
          item.setAttribute('data-review-id', rid);
          item.innerHTML =
            '<div class="cm-review-meta">' +
              '<span><span class="cm-review-author">' + esc(rv.author || 'Player') + '</span> ' +
              (rv.level ? '<span class="cm-review-level">' + esc(rv.level) + '</span>' : '') + '</span>' +
              '<span><span class="cm-stars-inline">' + stars + '</span> · ' + esc((rv.createdAt || '').slice(0, 10)) + '</span>' +
            '</div>' +
            '<p class="cm-review-text">' + esc(rv.comment) + '</p>';
          listEl.prepend(item);
        });
      }

      if (apiUrl) {
        fetch(apiUrl + '/api/product?site=' + encodeURIComponent(siteId) + '&slug=' + encodeURIComponent(slug))
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (!d || !d.ok) return;
            if (typeof d.avgRating === 'number') state.avgRating = d.avgRating;
            if (typeof d.ratingCount === 'number') state.ratingCount = d.ratingCount;
            if (typeof d.dealVotes === 'number') state.dealVotes = d.dealVotes;
            paintSummary();
            if (Array.isArray(d.reviews) && d.reviews.length) renderReviews(d.reviews);
          })
          .catch(function () {});
      }

      if (voteBtn) {
        voteBtn.addEventListener('click', function () {
          if (local.voted) return;
          local.voted = true;
          writeStore(localKey, local);
          if (apiUrl) {
            state.dealVotes += 1;
            paintSummary();
            fetch(apiUrl + '/api/votes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ site: siteId, slug: slug })
            })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (d) {
                if (d && typeof d.dealVotes === 'number') {
                  state.dealVotes = d.dealVotes;
                  paintSummary();
                }
              })
              .catch(function () {});
          } else {
            paintSummary();
          }
        });
      }

      starBtns.forEach(function (btn) {
        var val = Number(btn.getAttribute('data-star-val'));
        btn.addEventListener('mouseenter', function () { paintStars(val, true); });
        btn.addEventListener('mouseleave', function () { paintStars(0, true); });
        btn.addEventListener('click', function () {
          local.rating = val;
          writeStore(localKey, local);
          if (formEl) {
            formEl.hidden = false;
            var rInput = formEl.querySelector('input[name="rating"]');
            if (rInput) rInput.value = String(val);
          }
          if (formStatus) {
            formStatus.className = 'nl-status is-ok';
            formStatus.textContent = 'Rated ' + val + '/5. Add a quick 1-sentence sizing or feel tip below (optional).';
          }
          paintSummary();
          if (apiUrl) {
            fetch(apiUrl + '/api/reviews', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ site: siteId, slug: slug, rating: val, quick: true })
            })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (d) {
                if (d && d.ok && typeof d.avgRating === 'number') {
                  state.avgRating = d.avgRating;
                  state.ratingCount = d.ratingCount;
                  paintSummary();
                }
              })
              .catch(function () {});
          }
        });
      });

      if (formEl) {
        formEl.addEventListener('submit', function (e) {
          e.preventDefault();
          var rating = Number((formEl.querySelector('input[name="rating"]') || {}).value || local.rating || 5);
          var author = ((formEl.querySelector('input[name="author"]') || {}).value || '').trim().slice(0, 40) || 'Player';
          var level = ((formEl.querySelector('select[name="level"]') || {}).value || '').trim();
          var comment = ((formEl.querySelector('textarea[name="comment"]') || {}).value || '').trim().slice(0, 420);
          var hp = ((formEl.querySelector('input[name="website"]') || {}).value || '').trim();
          if (hp) return;
          if (comment.length < 6) {
            if (formStatus) {
              formStatus.className = 'nl-status is-err';
              formStatus.textContent = 'Write at least a short sentence (6+ characters) about fit, feel, or durability.';
            }
            return;
          }
          var newReview = {
            id: 'loc_' + Date.now(),
            author: author,
            level: level,
            rating: rating,
            comment: comment,
            createdAt: new Date().toISOString().slice(0, 10)
          };
          if (!apiUrl) {
            local.reviews = [newReview].concat(local.reviews || []).slice(0, 3);
            writeStore(localKey, local);
            renderReviews([newReview]);
            formEl.reset();
            formEl.hidden = true;
            if (formStatus) {
              formStatus.className = 'nl-status is-ok';
              formStatus.textContent = 'Thanks for your feedback.';
            }
            return;
          }
          var submitBtn = formEl.querySelector('button[type="submit"]');
          if (submitBtn) submitBtn.disabled = true;
          fetch(apiUrl + '/api/reviews', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ site: siteId, slug: slug, rating: rating, author: author, level: level, comment: comment, website: hp })
          })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
            .then(function (res) {
              if (res.ok && res.d && res.d.ok) {
                if (typeof res.d.avgRating === 'number') {
                  state.avgRating = res.d.avgRating;
                  state.ratingCount = res.d.ratingCount;
                  paintSummary();
                }
                if (res.d.status === 'approved') renderReviews([newReview]);
                formEl.reset();
                formEl.hidden = true;
                if (formStatus) {
                  formStatus.className = 'nl-status is-ok';
                  formStatus.textContent = res.d.status === 'approved'
                    ? 'Review published. Thank you for helping other players.'
                    : 'Review submitted for quick anti-spam check.';
                }
              } else if (formStatus) {
                formStatus.className = 'nl-status is-err';
                formStatus.textContent = (res.d && res.d.error) || 'Could not save review right now.';
              }
            })
            .catch(function () {
              if (formStatus) {
                formStatus.className = 'nl-status is-err';
                formStatus.textContent = 'Network issue. Please try again.';
              }
            })
            .finally(function () {
              if (submitBtn) submitBtn.disabled = false;
            });
        });
      }

      paintSummary();
      renderReviews([]);
    });
  }

  function initOutboundClickTracker() {
    var hostMap = {
      'grapplescout.com': 'grapplescout',
      'www.grapplescout.com': 'grapplescout',
      'strikingscout.com': 'strikingscout',
      'www.strikingscout.com': 'strikingscout',
      'twigscout.com': 'twigscout',
      'www.twigscout.com': 'twigscout',
      'palascout.com': 'palascout',
      'www.palascout.com': 'palascout',
      'dinkproscout.com': 'dinkproscout',
      'www.dinkproscout.com': 'dinkproscout',
      'dingerscout.com': 'dingerscout',
      'www.dingerscout.com': 'dingerscout'
    };
    var siteId = hostMap[window.location.hostname.toLowerCase()];
    if (!siteId) return;

    var apiEl = document.querySelector('[data-api-url]');
    var apiUrl = ((apiEl && apiEl.getAttribute('data-api-url')) || 'https://scout-community.sunspineia.workers.dev').replace(/\/+$/, '');
    if (!apiUrl) return;

    var skipHosts = {
      'github.com': 1,
      'cloudflare.com': 1,
      'www.cloudflare.com': 1,
      'x.com': 1,
      'twitter.com': 1,
      'instagram.com': 1,
      'reddit.com': 1,
      'www.reddit.com': 1
    };

    function extractPageSlug() {
      var p = (window.location.pathname || '/').replace(/^\/+|\/+$/g, '');
      if (!p) return 'home';
      if (p.indexOf('p/') === 0) return p.slice(2).slice(0, 120);
      return p.slice(0, 120);
    }

    function unwrapStoreHost(urlObj) {
      var h = (urlObj.hostname || '').toLowerCase().replace(/^www\./, '');
      if (h === 'awin1.com' || h.indexOf('avantlink.com') !== -1 || h.indexOf('adtraction.com') !== -1 || h.indexOf('sjv.io') !== -1) {
        var inner = urlObj.searchParams.get('ued') || urlObj.searchParams.get('url') || urlObj.searchParams.get('u') || '';
        if (inner) {
          try {
            return new URL(inner).hostname.toLowerCase().replace(/^www\./, '');
          } catch (_) {}
        }
      }
      return h;
    }

    function onLinkClick(ev) {
      if (ev.type === 'auxclick' && ev.button !== 1) return;
      var el = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!el) return;
      var rawHref = el.getAttribute('href') || '';
      if (!rawHref || rawHref.indexOf('http') !== 0) return;

      var parsed;
      try { parsed = new URL(rawHref); } catch (_) { return; }
      var rawHost = (parsed.hostname || '').toLowerCase();
      if (!rawHost || hostMap[rawHost] || skipHosts[rawHost]) return;

      var storeHost = unwrapStoreHost(parsed);
      if (!storeHost || hostMap[storeHost] || skipHosts[storeHost]) return;

      var rel = (el.getAttribute('rel') || '').toLowerCase();
      var isAff = (rel.indexOf('sponsored') !== -1 || /(awin1\.com|sca_ref=|bg_ref=|snowball=|avantlink|adtraction|goaffpro|[?&](ref|aff|aff_id|irclickid)=)/i.test(rawHref)) ? 1 : 0;
      var payload = JSON.stringify({
        site: siteId,
        store: storeHost,
        slug: extractPageSlug(),
        aff: isAff
      });

      try {
        if (navigator.sendBeacon) {
          navigator.sendBeacon(apiUrl + '/api/click', payload);
        } else {
          fetch(apiUrl + '/api/click', { method: 'POST', body: payload, keepalive: true }).catch(function () {});
        }
      } catch (_) {}
    }

    document.addEventListener('click', onLinkClick, { passive: true });
    document.addEventListener('auxclick', onLinkClick, { passive: true });
  }

  function initEmptyFilterState() {
    var bar = document.querySelector('.filter-bar');
    var grid = document.querySelector('.product-grid');
    if (!bar || !grid) return;

    var emptyEl = null;
    function syncEmpty() {
      var cards = grid.querySelectorAll('.product-card');
      if (!cards.length) return;
      var visible = 0;
      for (var i = 0; i < cards.length; i++) {
        if (!cards[i].hidden && cards[i].style.display !== 'none') visible++;
      }
      if (visible === 0) {
        if (!emptyEl) {
          emptyEl = document.createElement('div');
          emptyEl.className = 'cm-empty-state';
          emptyEl.setAttribute('role', 'status');
          emptyEl.innerHTML = '<h3>No matching models found</h3><p>Try widening your price cap, brand, or size filter.</p><button type="button" class="cm-empty-reset">Reset filters</button>';
          emptyEl.querySelector('.cm-empty-reset').addEventListener('click', function () {
            bar.querySelectorAll('input[type="search"], input[type="text"]').forEach(function (inp) {
              inp.value = '';
              inp.dispatchEvent(new Event('input', { bubbles: true }));
            });
            bar.querySelectorAll('select').forEach(function (sel) {
              sel.selectedIndex = 0;
              sel.dispatchEvent(new Event('change', { bubbles: true }));
            });
            bar.querySelectorAll('input[type="checkbox"]').forEach(function (chk) {
              if (chk.checked) {
                chk.checked = false;
                chk.dispatchEvent(new Event('change', { bubbles: true }));
              }
            });
            setTimeout(syncEmpty, 20);
          });
          grid.appendChild(emptyEl);
        }
        emptyEl.hidden = false;
      } else if (emptyEl) {
        emptyEl.hidden = true;
      }
    }

    bar.addEventListener('input', function () { setTimeout(syncEmpty, 15); });
    bar.addEventListener('change', function () { setTimeout(syncEmpty, 15); });
    setTimeout(syncEmpty, 60);
  }

  function boot() {
    checkUrlNotice();
    initNewsletters();
    initCommunityWidgets();
    initOutboundClickTracker();
    initEmptyFilterState();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

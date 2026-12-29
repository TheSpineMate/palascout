import { formatMoney } from './rates.mjs';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeStatsForSubset(products) {
  const inStock = products.filter((p) => p.inStock && Number.isFinite(p.minPriceUsd));
  if (inStock.length === 0) {
    return { count: products.length, compared: 0, minUsd: null, medianUsd: null };
  }
  const sortedPrices = inStock.map((p) => p.minPriceUsd).sort((a, b) => a - b);
  const mid = Math.floor(sortedPrices.length / 2);
  const medianUsd = sortedPrices.length % 2 === 0
    ? (sortedPrices[mid - 1] + sortedPrices[mid]) / 2
    : sortedPrices[mid];

  return {
    count: inStock.length,
    compared: inStock.filter((p) => p.isCompared).length,
    minUsd: sortedPrices[0],
    medianUsd: Math.round(medianUsd)
  };
}

function renderTopComparedLinks(products, heading, limit = 4) {
  const compared = products.filter((p) => p.isCompared && !p.oneSizeDeal && !p.isJunior).slice(0, limit);
  const pool = compared.length >= 2 ? compared : products.filter((p) => p.isCompared).slice(0, limit);
  if (pool.length === 0) return '';
  const items = pool.map((p) => (
    `<li><a href="/p/${escapeHtml(p.slug)}/"><strong>${escapeHtml(p.title)}</strong></a> · from <span data-price-amount="${p.minPriceUsd}" data-price-currency="USD">${formatMoney(p.minPriceUsd, 'USD')}</span> (${p.inStockStoreCount} shops in stock)</li>`
  )).join('');
  return `<div class="guide-live-box"><h4>${escapeHtml(heading)}</h4><ul>${items}</ul></div>`;
}

/**
 * Returns 3 hand-written padel pro-shop buying guides backed by live PalaScout catalog numbers.
 * Strictly zero AI filler, zero emojis, and zero em-dashes.
 */
export function buildGuides(catalog, config) {
  const products = catalog?.products || [];
  const totalModels = catalog?.stats?.totalProducts || 0;
  const totalCompared = catalog?.stats?.comparedProducts || 0;
  const storeCount = catalog?.stats?.totalStores || 54;

  const powerRackets = products.filter((p) => p.category === 'power-rackets');
  const hybridRackets = products.filter((p) => p.category === 'hybrid-rackets');
  const controlRackets = products.filter((p) => p.category === 'control-rackets');
  const lightRackets = products.filter((p) => p.category === 'light-rackets' && !p.isJunior);
  const padelShoes = products.filter((p) => p.category === 'padel-shoes');

  const statsPower = computeStatsForSubset(powerRackets);
  const statsHybrid = computeStatsForSubset(hybridRackets);
  const statsControl = computeStatsForSubset(controlRackets);
  const statsLight = computeStatsForSubset(lightRackets);
  const statsShoes = computeStatsForSubset(padelShoes);

  const fmtStat = (s, fallback = 'checked 2x daily') => (
    s.minUsd != null
      ? `from ${formatMoney(s.minUsd, 'USD')} (median ~${formatMoney(s.medianUsd, 'USD', { wholeIfClean: true })}, ${s.count} in-stock models)`
      : fallback
  );

  return [
    {
      slug: 'how-to-choose-a-padel-racket',
      path: '/guides/how-to-choose-a-padel-racket/',
      title: 'How to Choose a Padel Racket: Diamond vs. Teardrop vs. Round & Carbon Grades',
      metaTitle: `How to Choose a Padel Racket (Shape, Balance & 18K vs 12K Carbon) | ${config.siteName}`,
      metaDescription: `Compare Diamond, Teardrop, and Round padel rackets, understand 18K vs. 12K vs. 3K carbon faces, and see live prices across ${storeCount} padel shops.`,
      readingMinutes: 5,
      shortSummary: 'Shapes, balance & 18K vs 12K vs 3K carbon',
      summary: 'Why buying a pro head-heavy diamond pala too early costs you points off the glass, and what 18K vs. 12K carbon really changes on court.',
      faqs: [
        ['Is a Round, Teardrop, or Diamond padel racket best for intermediates?', 'Most intermediate club players perform best with a Teardrop (Hybrid) racket (~26.2 cm balance), combining crisp volleys with a forgiving sweet spot off the back glass.'],
        ['Is 18K carbon harder than 12K carbon in padel rackets?', 'Not always! For example, on NOX AT10 frames, the 12K face actually plays slightly stiffer and drier than the aluminized 18K Alum cloth. Always check both the carbon cloth and the EVA core density.'],
        ['When should I choose a Diamond power pala?', 'Switch to a head-heavy Diamond frame (26.8+ cm balance) once you consistently hit clean overhead bandejas and viboras and have zero elbow soreness.']
      ],
      bodyHtml: `
        <p class="guide-lead">
          Nine out of ten club players lose more points rushing a defensive lob off the back glass than failing to smash a ball out by 3 meters. Rotate our interactive 3D pala below to compare Round, Teardrop, and Diamond sweet spots alongside carbon weaves and EVA cores.
        </p>
        <div data-guide-lab="padel-racket-3d"></div>
        ${totalModels > 0 ? `<p class="guide-stat-callout">Live catalog check: we currently track <strong>${totalModels} padel racket &amp; shoe models</strong> (${totalCompared} compared across 2+ independent merchants) across <strong>${storeCount} shops</strong>.</p>` : ''}

        <h2>1. Head Shape &amp; Sweet Spot: Round vs. Teardrop vs. Diamond</h2>
        <div class="table-wrap">
          <table class="guide-table">
            <thead>
              <tr>
                <th>Shape &amp; Category</th>
                <th>Balance &amp; Sweet Spot</th>
                <th>Who It Fits Best</th>
                <th>Live Catalog Prices</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong><a href="/control-rackets/">Round (Control)</a></strong></td>
                <td>Low (~25.5 cm) · Wide centered sweet spot</td>
                <td>Beginners, right-side builders, and tactical defenders who win with deep lobs and chiquitas.</td>
                <td>${escapeHtml(fmtStat(statsControl))}</td>
              </tr>
              <tr>
                <td><strong><a href="/hybrid-rackets/">Teardrop (Hybrid)</a></strong></td>
                <td>Medium (~26.2 cm) · Upper-center sweet spot</td>
                <td>All-court intermediate and advanced players wanting crisp volleys without losing glass defense.</td>
                <td>${escapeHtml(fmtStat(statsHybrid))}</td>
              </tr>
              <tr>
                <td><strong><a href="/power-rackets/">Diamond (Power)</a></strong></td>
                <td>High (26.8+ cm) · Compact top sweet spot</td>
                <td>Left-side finishers with clean overhead timing who generate high racket-head speed on viboras and x3 smashes.</td>
                <td>${escapeHtml(fmtStat(statsPower))}</td>
              </tr>
              <tr>
                <td><strong><a href="/light-rackets/">Light (&lt; 355g)</a></strong></td>
                <td>Low to Medium · Sub-355g fast handling</td>
                <td>Players prioritizing wrist speed in rapid net exchanges, women, transitioning juniors, and sensitive elbows.</td>
                <td>${escapeHtml(fmtStat(statsLight))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="guide-caption">Live catalog check: prices and availability verified twice daily across ${storeCount} specialist shops on ${config.siteName}.</p>

        <h2>2. Face Fibers Decoded: Fiberglass vs. 3K vs. 12K vs. 18K Carbon</h2>
        <p>
          A common misconception is that a higher "K" number automatically means a rock-hard racket. The "K" rating simply counts how many carbon filaments sit inside each woven tow thread (3,000 vs. 12,000 vs. 18,000), and its real court feel depends on the resin and EVA foam underneath:
        </p>
        <ul>
          <li><strong>Fiberglass:</strong> Most elastic face. Gives you effortless "trampoline" ball output on slow defensive blocks and costs less, though it absorbs slightly more energy when you swing full-speed on smashes.</li>
          <li><strong>3K Carbon (e.g. Nox ML10 Luxury, Babolat Veron CarbonFlex):</strong> Tighter weave with lively medium-stiff feedback that bridges easy defensive output and crisp net volleys.</li>
          <li><strong>12K vs. 18K Carbon (watch brand tuning!):</strong> On <strong>NOX</strong> frames, the <a href="/hybrid-rackets/12k-carbon/">AT10 Genius 12K</a> actually plays slightly <em>stiffer and drier</em> than the <a href="/hybrid-rackets/18k-carbon/">AT10 Genius 18K Alum</a>, whose aluminized 18K cloth offers a touch more comfort and temperature stability. Always check whether a model pairs its carbon with a <strong>Soft/Comfort</strong> core or a <strong>Hard/HRD</strong> core.</li>
        </ul>

        <h2>3. Why We Never Merge Model Variants</h2>
        <p>
          A standard <strong>Vertex 04</strong>, a <strong>Vertex 04 Hybrid</strong>, a <strong>Vertex 04 Comfort (CMF)</strong>, and a <strong>Vertex 04 Woman (W)</strong> look nearly identical from three meters away yet play completely differently and often differ by $60 to $90 at checkout. On ${escapeHtml(config.siteName)}, every carbon grade, core hardness, play variant, and release year stays on its own comparison page.
        </p>
        ${renderTopComparedLinks(hybridRackets, 'Popular All-Round Teardrop Palas Compared Right Now')}
      `
    },
    {
      slug: 'padel-racket-weight-and-elbow-guide',
      path: '/guides/padel-racket-weight-and-elbow-guide/',
      title: 'Padel Racket Weight & Tennis Elbow Guide (340g to 375g + Core Hardness)',
      metaTitle: `Padel Racket Weight Chart & Elbow Protection Guide (340g-375g) | ${config.siteName}`,
      metaDescription: `Pick the right padel racket weight in grams, learn how overgrips and protectors shift balance by 12g, and avoid lateral epicondylitis (padel elbow).`,
      readingMinutes: 5,
      shortSummary: 'Weight chart, overgrip math & elbow safety',
      summary: 'How a 365g bare factory weight quietly turns into 383g in your bag, and which foam cores protect sore elbows and shoulders.',
      faqs: [
        ['How much weight do overgrips and a head protector add to a padel racket?', 'One overgrip adds roughly 5 to 6 grams in the handle, and an adhesive top head protector adds 7 to 9 grams at the tip, pushing a 365g bare pala above 380g on court.'],
        ['What padel racket weight is safest for tennis elbow?', 'Aim for a 345g to 360g bare frame with a low-to-medium balance (under 26.2 cm) and a Soft or Multi-EVA core, avoiding heavy top bumper tape.'],
        ['Does cold winter weather make my padel racket feel harder?', 'Yes. Below 14 C, hard EVA foam stiffens noticeably and transmits more impact vibration into your forearm.']
      ],
      bodyHtml: `
        <p class="guide-lead">
          Unlike strung tennis rackets with tighter tolerances, molded padel palas leave the factory with a <strong>10 to 15 gram manufacturing window</strong>. Simulate your true match-ready weight, shifted balance, and elbow load below.
        </p>
        <div data-guide-lab="padel-weight-elbow"></div>

        <h2>1. The Hidden +15g Math: Bare Pala vs. Match-Ready Weight</h2>
        <p>
          Every accessory you wrap or stick onto a fresh racket adds static mass and shifts the balance point:
        </p>
        <ul>
          <li><strong>1 Standard Overgrip:</strong> Adds <strong>+5g to +6g</strong> in the handle (slightly lowering head balance by ~2 mm).</li>
          <li><strong>Hesacore / Undergrip Replacement:</strong> Swapping the factory grip for a honeycomb grip plus one overgrip typically adds <strong>+8g to +11g</strong> toward the handle.</li>
          <li><strong>Adhesive Head Frame Protector:</strong> Adds <strong>+7g to +9g directly at the top of the frame</strong>, making the pala noticeably more head-heavy on your forearm.</li>
        </ul>
        <p>
          <strong>Rule of thumb:</strong> A bare 368g <a href="/power-rackets/">diamond racket</a> fitted with a top bumper protector and two overgrips steps onto the court at <strong>386g+</strong>. If your wrist lags on fast body volleys in the third set, drop 10 to 15 grams on bare frame weight and skip heavy adhesive head bumpers.
        </p>

        <h2>2. Practical Bare-Weight Chart by Player Profile</h2>
        <div class="table-wrap">
          <table class="guide-table">
            <thead>
              <tr>
                <th>Bare Factory Weight</th>
                <th>Best Match</th>
                <th>Category to Browse</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>280g - 330g</strong></td>
                <td>Junior players aged 7 to 12 transitioning toward full 38mm frames.</td>
                <td><a href="/light-rackets/junior/">Junior Padel Rackets</a></td>
              </tr>
              <tr>
                <td><strong>340g - 355g</strong></td>
                <td>Women, lighter adults, fast wrist-flick defenders, and anyone recovering from elbow tendonitis.</td>
                <td><a href="/light-rackets/">Light Adult Rackets</a> (${escapeHtml(fmtStat(statsLight))})</td>
              </tr>
              <tr>
                <td><strong>356g - 366g</strong></td>
                <td>Sweet-spot range for 75% of adult club men and tournament women wanting stability without third-set fatigue.</td>
                <td><a href="/hybrid-rackets/">Hybrid</a> &amp; <a href="/control-rackets/">Control Rackets</a></td>
              </tr>
              <tr>
                <td><strong>367g - 375g</strong></td>
                <td>Strong advanced players with compact swings who play outdoors or want maximum plow-through against heavy smashes.</td>
                <td><a href="/power-rackets/">Power Padel Rackets</a> (${escapeHtml(fmtStat(statsPower))})</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="guide-caption">Live catalog check: prices and availability verified twice daily across ${storeCount} specialist shops on ${config.siteName}.</p>

        <h2>3. Three Rules That Stop Padel Elbow Cold</h2>
        <ol>
          <li><strong>Keep balance under 26.2 cm while healing:</strong> Torque on your forearm tendon equals mass multiplied by balance distance. A 362g <a href="/control-rackets/">round control frame</a> puts far less strain on your elbow than a 355g head-heavy diamond frame.</li>
          <li><strong>Avoid rock-hard EVA in winter (&lt; 15 C):</strong> EVA foam stiffens significantly in cold weather. A summer pro HRD core turns wooden on a chilly 10 C indoor court and sends shock straight up your arm. Look for <strong>MultiEVA, HR3, Comfort (CMF), or Soft EVA</strong> cores year-round.</li>
          <li><strong>Size your grip properly:</strong> If your fingertips dig into your palm when holding the handle, you squeeze twice as hard on off-center volleys. Add one fresh overgrip so an index-finger width fits cleanly between your fingertips and palm base.</li>
        </ol>
        ${renderTopComparedLinks(controlRackets, 'Elbow-Friendly Round & Control Palas in Stock')}
      `
    },
    {
      slug: 'padel-shoes-sole-guide',
      path: '/guides/padel-shoes-sole-guide/',
      title: 'Padel Shoes Outsole Guide: Clay Herringbone vs. Mondo Turf vs. Vibram',
      metaTitle: `Padel Shoes Sole Guide (Clay Herringbone vs Mondo Turf vs Vibram) | ${config.siteName}`,
      metaDescription: `Choose the right padel shoe outsole for sandy courts vs. curly WPT Mondo turf, avoid running-shoe ankle rolls, and compare live sizes across ${storeCount} shops.`,
      readingMinutes: 4,
      shortSummary: 'Clay espiga vs. Mondo curly turf & Vibram',
      summary: 'Why running sneakers roll ankles on glass rebounds, and how to match your outsole to sandy club turf versus modern low-sand Mondo courts.',
      faqs: [
        ['Should I buy Clay Herringbone or Mondo padel shoes?', 'Choose Clay Herringbone (Espiga) if your club courts have visible loose sand; choose Mondo / WPT hybrid soles with a forefoot pivot disc for modern low-sand indoor curly turf.'],
        ['Can I wear running shoes to play padel?', 'No. Tall, narrow running foam rolls easily during sudden lateral stops and 180-degree glass turns, causing ankle sprains.'],
        ['How should padel shoes fit at the toes?', 'Leave 4 to 5 mm (roughly half a size) ahead of your longest toe so hard braking toward the net does not bruise your toenails.']
      ],
      bodyHtml: `
        <p class="guide-lead">
          Wearing running sneakers on a padel court is the fastest route to a rolled ankle. Compare Clay Herringbone, Mondo WPT, and Vibram outsoles in our 3D tread viewer and convert your EU / US / UK size below.
        </p>
        <div data-guide-lab="padel-sole-3d"></div>

        <h2>1. Match Your Outsole to Your Local Club's Turf</h2>
        <p>
          Padel carpets fall into two generations, and using the wrong tread can either leave you skating on sand or locking your knee during a rotation:
        </p>
        <div class="table-wrap">
          <table class="guide-table">
            <thead>
              <tr>
                <th>Outsole Type</th>
                <th>Tread Pattern</th>
                <th>Best Court Surface</th>
                <th>Popular Examples</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong><a href="/padel-shoes/clay-sole/">Clay Herringbone (Espiga)</a></strong></td>
                <td>Deep continuous zig-zag chevrons channeling sand outward</td>
                <td>Traditional straight-fiber turf with visible loose silica sand on top</td>
                <td>ASICS Gel-Resolution Clay, Joma T.Slam Clay, Mizuno Wave Exceed Clay</td>
              </tr>
              <tr>
                <td><strong><a href="/padel-shoes/mondo-turf/">Mondo / WPT Padel Sole</a></strong></td>
                <td>Shallower multi-directional micro-lugs + forefoot rotation pivot disc</td>
                <td>Modern curled-monofilament "sandless" indoor courts (Premier Padel / WPT style)</td>
                <td>Babolat Jet Premura 2, ASICS Solution Speed Padel, HEAD Motion Pro Padel, NOX AT10 Lux</td>
              </tr>
              <tr>
                <td><strong><a href="/padel-shoes/vibram/">Hybrid Vibram</a></strong></td>
                <td>High-density Vibram rubber with dual-height herringbone + stud zones</td>
                <td>Players alternating weekly between sandy outdoor courts and grippy indoor Mondo courts</td>
                <td>Bullpadel Hack Vibram, Bullpadel Vertex Vibram, Next Pro</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="guide-caption">Live catalog check: prices and availability verified twice daily across ${storeCount} specialist shops on ${config.siteName}.</p>

        <h2>2. Why Pure Clay Soles Can Feel Too Sticky on New Indoor Courts</h2>
        <p>
          Deep clay chevrons were invented to bite through loose sand. On a brand-new indoor Mondo Supercourt where all the sand sits hidden at the root of curly fibers, a deep clay sole can grip <em>too</em> aggressively when you plant and pivot after a lob. Modern padel-specific soles (co-developed by Michelin on Babolat, Mondo on HEAD, and ASICS Institute of Sport Science) add a smooth 360-degree pivot circle under the ball of your big toe so your knee rotates smoothly without losing push-off bite.
        </p>

        <h2>3. Sizing Tip: Leave 4 to 5 mm Ahead of Your Longest Toe</h2>
        <p>
          Every recovery sprint toward the net ends in an abrupt forefoot brake inches from the mesh or glass. If your toes touch the front bumper standing still, you will bruise a toenail inside two matches. Measure your foot in the evening wearing padded crew socks, leave roughly half a US/EU size (4 to 5 mm) of toe clearance, and use the size pills on ${escapeHtml(config.siteName)} to jump straight to shops holding your exact EU, US, or UK size in stock.
        </p>
        ${renderTopComparedLinks(padelShoes, 'Top Padel Shoes Compared by Size Across 2+ Shops')}
      `
    }
  ];
}

# PalaScout (`https://palascout.com`)

Independent, zero-dependency static price comparison engine for **Padel Rackets** (*Power*, *Hybrid*, *Control*, and *Light & Junior*) and **Padel Shoes** (*Clay*, *Mondo Turf*, and *Vibram*).

## Architecture & Core Rules

- **Pure Node.js (`>= 20.0.0`), Zero Dependencies**: No `node_modules`, no bundler, no external packages. Generates static HTML, compact CSS/JS (`< 15.0 KB` gzipped), PNG/ICO brand icons, `sitemap.xml`, `llms.txt`, and `search-index.json` directly into `dist/`.
- **UTF-8 Without BOM & Minimalist Editorial Portal**: All source and generated text files are written strictly without UTF-8 BOM, using `Archivo` + `Figtree` (`-0.03em` display tracking), zero monospace fonts, zero emojis, and zero em-dashes.
- **Polite Shopify Collection**:
  - Max `4` stores in parallel with a `900 ms` delay between pages.
  - Paginates `/products.json?limit=250&page=N&currency=CUR` strictly until an empty `products: []` array is returned.
  - Verifies `Set-Cookie: cart_currency` on every response and rejects currency mismatches immediately.
  - Retains a `72-hour` currency-verified backup per store in `.cache/stores/`.
- **Exact `?variant=ID` Deep-Linking & Strict Spec Separation**:
  - **Model Versions Never Merge**: Carbon grades (`18K` vs `12K` vs `3K` vs `Alum`), core hardness (`HRD` vs `Comfort/CMF` vs `Soft`), play profiles (`Attack` vs `Control/Ctrl` vs `Hybrid` vs `Air` vs `Counter`), audiences (`Light` vs `Woman/W` vs `Junior/JR` vs `Team` vs `Pro`), series numbers (`03` vs `04`, `3.3` vs `3.4`), and release years (`2024` vs `2025` vs `2026` vs `2027`) always remain separate.
  - **1 Offer Row per `(storeId, handle)`**: Every in-stock offer links directly to `?variant=ID` for the cheapest in-stock variant (preferring mainstream shoe sizes and weights on ties) and embeds all in-stock `[dim1, dim2, dim3, priceNative, priceUsd, variantId, url]` tuples for instant browser filtering across **USA**, **Canada**, **UK**, **Europe**, and **Australia**.
  - **Independent Merchant SEO Threshold**: A product page is indexed (`isCompared = true`) only when `inStockMerchantGroupCount >= 2` (preventing regional sister stores like `padelmarket-group`, `justpadel-group`, `everythingpadel-group`, `nox-official`, `siux-official`, or `osaka-official` from counting as multi-merchant comparisons).

## Commands

```bash
npm test          # Run full offline verification suite (scripts/test-pipeline.mjs)
npm run fetch     # Fetch live store feeds & ECB FX rates (history only written on GitHub Actions or --record-history)
npm run rebuild   # Rebuild data/catalog.json offline from .cache/stores/
npm run build     # Build complete static site into dist/
npm run update    # Fetch + build
npm run serve     # Preview dist/ locally at http://localhost:4321
npm run health    # Print collection summary
npm run check     # Run post-deploy health & currency freshness check
```

## Adding a Store (Golden Rule #4)

1. Confirm `https://DOMAIN/products.json?limit=5` returns public JSON and check the store's native checkout currency (`cart_currency`), `country`, `zone` (`us`, `ca`, `uk`, `eu`, `au`), and `merchantGroup` (if part of a multi-domain group).
2. Add the store to `data/stores.json` and a matching `pending` entry to `data/affiliates.json`.
3. Run a collection pass and inspect `data/store-overlap-report.json`: only keep stores that contribute real multi-merchant comparisons (`participatesInComparisons > 0`).

## Affiliate Tracking (`data/affiliates.json`)

- `catalog.json` always stores clean merchant `?variant=ID` URLs.
- `scripts/build.mjs` dynamically wraps outbound URLs (and every variant tuple URL) when an entry in `data/affiliates.json` has `"status": "active"` and a non-empty `"linkTemplate"` (`{url}` or `{url_encoded}`), automatically flipping `?` to `&` when `?variant=ID` is already present.
- Rank affiliate applications strictly by `bestPriceCount` in `data/store-overlap-report.json`.

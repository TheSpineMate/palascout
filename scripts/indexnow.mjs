import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJsonUtf8, readUtf8 } from './lib/fs-utf8.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function extractLocUrlsFromSitemap(sitemapPath) {
  try {
    const xml = readUtf8(sitemapPath);
    const urls = [];
    const re = /<loc>([^<]+)<\/loc>/gi;
    let m;
    while ((m = re.exec(xml)) !== null) {
      const u = m[1].trim();
      if (u) urls.push(u);
    }
    return urls;
  } catch {
    return [];
  }
}

async function main() {
  const submitAll = process.argv.includes('--all');
  const config = readJsonUtf8(path.join(ROOT_DIR, 'site.config.json'));

  let urls;
  if (submitAll) {
    urls = extractLocUrlsFromSitemap(path.join(ROOT_DIR, 'dist', 'sitemap.xml'));
  } else {
    const changedPayload = readJsonUtf8(path.join(ROOT_DIR, '.cache', 'indexnow-changed.json'), { changedUrls: [] });
    urls = Array.isArray(changedPayload.changedUrls) ? changedPayload.changedUrls : [];
  }

  if (!config.indexNowKey) {
    console.log('[IndexNow] No indexNowKey configured - skipping.');
    return;
  }
  if (urls.length === 0) {
    console.log(`[IndexNow] 0 ${submitAll ? 'sitemap' : 'changed'} indexable URLs found - nothing to submit.`);
    return;
  }

  const parsedSite = new URL(config.siteUrl);
  const body = {
    host: parsedSite.host,
    key: config.indexNowKey,
    keyLocation: `${config.siteUrl.replace(/\/+$/, '')}/${config.indexNowKey}.txt`,
    urlList: urls.slice(0, 10000)
  };

  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body)
    });
    console.log(`[IndexNow] Submitted ${body.urlList.length} ${submitAll ? 'full sitemap' : 'changed'} URL(s) -> HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[IndexNow] Submission skipped/failed (non-blocking): ${err?.message || err}`);
  }
}

main();

import fs from 'node:fs';
import path from 'node:path';

/**
 * Ensures parent directories exist and writes UTF-8 text strictly WITHOUT BOM.
 */
export function writeUtf8(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const str = String(content).replace(/^\uFEFF/, '');
  fs.writeFileSync(filePath, Buffer.from(str, 'utf8'));
}

/**
 * Writes formatted JSON strictly as UTF-8 without BOM.
 */
export function writeJsonUtf8(filePath, data, indent = 2) {
  writeUtf8(filePath, JSON.stringify(data, null, indent) + '\n');
}

/**
 * Reads a UTF-8 text file, stripping any accidental BOM.
 */
export function readUtf8(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return raw.replace(/^\uFEFF/, '');
}

/**
 * Reads and parses a JSON file, returning fallback if missing.
 */
export function readJsonUtf8(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) return fallback;
  const text = readUtf8(filePath).trim();
  if (!text) return fallback;
  return JSON.parse(text);
}

/**
 * Writes raw Buffer (for PNG / ICO binary assets).
 */
export function writeBinary(filePath, buffer) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

/**
 * Normalizes URL path segments so double slashes (e.g. //p/...) can never occur.
 */
export function normalizeUrlPath(urlPath) {
  return ('/' + String(urlPath || '').trim()).replace(/\/+/g, '/');
}

/**
 * Builds a full canonical URL from base siteUrl and path.
 */
export function buildCanonicalUrl(siteUrl, urlPath) {
  const base = String(siteUrl).replace(/\/+$/, '');
  const rel = normalizeUrlPath(urlPath);
  return base + rel;
}

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { writeBinary } from './fs-utf8.mjs';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smin(a, b, k) {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

function sdRoundedBox(px, py, hx, hy, r) {
  const qx = Math.abs(px) - hx + r;
  const qy = Math.abs(py) - hy + r;
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

function sdCapsule(px, py, ax, ay, bx, by, radius) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return Math.hypot(pax - bax * h, pay - bay * h) - radius;
}

// Symmetric perforated padel hole pattern in rotated pala head space (px, py)
const PALA_HOLES = [
  [-0.135, -0.35], [0, -0.37], [0.135, -0.35],
  [-0.155, -0.22], [0, -0.22], [0.155, -0.22],
  [-0.135, -0.09], [0, -0.08], [0.135, -0.09]
];

/**
 * Evaluates normalized pixel color (u, v in [-1, 1]) for PalaScout emblem:
 * - 100% opaque #0F111A edge-to-edge canvas
 * - Warm obsidian squircle with #EA580C terracotta rim
 * - Crisp geometric perforated Padel Pala (teardrop/round terracotta head + symmetric holes + open throat bridge + white grip)
 * - Emerald padel ball (#10B981) resting beside the head
 */
function sampleLogoPixel(u, v, aaWidth) {
  const bgR = 15;
  const bgG = 17;
  const bgB = 26;

  const dShield = sdRoundedBox(u, v, 0.88, 0.88, 0.22);
  const shieldAlpha = 1 - smoothstep(-aaWidth, aaWidth, dShield);
  if (shieldAlpha <= 0.001) return [bgR, bgG, bgB, 255];

  // Warm obsidian radial gradient (#0F111A -> #1E2133)
  const rad = clamp(Math.hypot(u + 0.24, v + 0.26) / 1.45, 0, 1);
  let r = Math.round(30 - rad * 15);
  let g = Math.round(33 - rad * 16);
  let b = Math.round(51 - rad * 25);

  // Crisp terracotta inner rim border (#EA580C)
  const dBorder = Math.abs(dShield + 0.055) - 0.013;
  const borderMix = (1 - smoothstep(-aaWidth, aaWidth, dBorder)) * 0.42;
  r = Math.round(r * (1 - borderMix) + 234 * borderMix);
  g = Math.round(g * (1 - borderMix) + 88 * borderMix);
  b = Math.round(b * (1 - borderMix) + 12 * borderMix);

  // Rotate pala slightly (-20 deg) around (-0.06, 0.02) for dynamic padel silhouette
  const cosA = 0.9396926;
  const sinA = 0.3420201;
  const du = u + 0.06;
  const dv = v - 0.02;
  const px = du * cosA - dv * sinA;
  const py = du * sinA + dv * cosA;

  // 1. Single C-infinity monolithic Teardrop Padel Pala silhouette (from top py=-0.58 to throat collar py=+0.34)
  const cy = -0.12;
  const ry = 0.46;
  const ty = (py - cy) / ry;
  const tPos = clamp(ty, 0, 1.15);
  const rx = 0.365 * (1 - 0.54 * tPos * tPos);
  const dPalaFrame = (Math.hypot(px / rx, ty) - 1.0) * Math.min(rx, ry) * 0.85;

  // 2. Cut out clean triangular heart window in the throat + 9 symmetric perforated face holes
  const heartY = py - 0.205;
  const heartT = clamp((heartY + 0.085) / 0.17, 0, 1);
  const heartRx = 0.082 * (1 - 0.52 * heartT) + 0.012;
  const dHeartHole = (Math.hypot(px / heartRx, heartY / 0.086) - 1.0) * 0.065;
  let dHoles = dHeartHole;
  for (let i = 0; i < PALA_HOLES.length; i++) {
    const dh = Math.hypot(px - PALA_HOLES[i][0], py - PALA_HOLES[i][1]) - 0.038;
    if (dh < dHoles) dHoles = dh;
  }

  const dPerforatedPala = Math.max(dPalaFrame, -dHoles);
  const palaMix = 1 - smoothstep(-aaWidth, aaWidth, dPerforatedPala);
  if (palaMix > 0) {
    // Crisp warm-ivory outer carbon frame + Solar Terracotta Clay (#FB923C -> #EA580C -> #C2410C) striking face
    const dFaceBed = (Math.hypot(px / 0.305, (py + 0.215) / 0.325) - 1.0) * 0.305;
    const faceBedMix = 1 - smoothstep(-aaWidth, aaWidth, dFaceBed);

    const grad = clamp((py + 0.56) / 0.92, 0, 1);
    const faceR = Math.round(251 + (214 - 251) * grad);
    const faceG = Math.round(138 + (68 - 138) * grad);
    const faceB = Math.round(48 + (12 - 48) * grad);

    // Frame goes from warm chalk-ivory at head crown to rich terracotta at throat
    const frameGrad = smoothstep(-0.15, 0.28, py);
    const frmR = Math.round(255 + (234 - 255) * frameGrad);
    const frmG = Math.round(245 + (102 - 245) * frameGrad);
    const frmB = Math.round(235 + (28 - 235) * frameGrad);

    const pr = Math.round(frmR * (1 - faceBedMix) + faceR * faceBedMix);
    const pg = Math.round(frmG * (1 - faceBedMix) + faceG * faceBedMix);
    const pb = Math.round(frmB * (1 - faceBedMix) + faceB * faceBedMix);

    r = Math.round(r * (1 - palaMix) + pr * palaMix);
    g = Math.round(g * (1 - palaMix) + pg * palaMix);
    b = Math.round(b * (1 - palaMix) + pb * palaMix);
  }

  // 3. Clean white padel grip handle + butt cap at bottom
  const dGrip = Math.min(
    sdRoundedBox(px, py - 0.455, 0.065, 0.145, 0.028),
    sdRoundedBox(px, py - 0.585, 0.078, 0.026, 0.014)
  );
  const gripMix = 1 - smoothstep(-aaWidth, aaWidth, dGrip);
  if (gripMix > 0) {
    const gShade = clamp((px + 0.07) / 0.14, 0, 1);
    const gr = Math.round(248 - gShade * 22);
    const gg = Math.round(250 - gShade * 24);
    const gb = Math.round(252 - gShade * 20);
    r = Math.round(r * (1 - gripMix) + gr * gripMix);
    g = Math.round(g * (1 - gripMix) + gg * gripMix);
    b = Math.round(b * (1 - gripMix) + gb * gripMix);
  }

  // 4. Emerald-green padel ball (#10B981) with subtle curved seam in lower-right pocket
  const bx = u - 0.34;
  const by = v - 0.24;
  const dBall = Math.hypot(bx, by) - 0.125;
  const ballMix = 1 - smoothstep(-aaWidth, aaWidth, dBall);
  if (ballMix > 0) {
    const bLight = clamp(1 - Math.hypot(bx + 0.04, by + 0.04) / 0.22, 0, 1);
    let br = Math.round(5 + bLight * 24);
    let bgc = Math.round(150 + bLight * 52);
    let bb = Math.round(105 + bLight * 36);

    // Pressurized ball seam arc
    const dSeam = Math.abs(Math.hypot(bx - 0.09, by + 0.02) - 0.115) - 0.011;
    const seamMix = (1 - smoothstep(-aaWidth, aaWidth, dSeam)) * 0.65;
    br = Math.round(br * (1 - seamMix) + 209 * seamMix);
    bgc = Math.round(bgc * (1 - seamMix) + 250 * seamMix);
    bb = Math.round(bb * (1 - seamMix) + 229 * seamMix);

    r = Math.round(r * (1 - ballMix) + br * ballMix);
    g = Math.round(g * (1 - ballMix) + bgc * ballMix);
    b = Math.round(b * (1 - ballMix) + bb * ballMix);
  }

  const outR = Math.round(bgR * (1 - shieldAlpha) + r * shieldAlpha);
  const outG = Math.round(bgG * (1 - shieldAlpha) + g * shieldAlpha);
  const outB = Math.round(bgB * (1 - shieldAlpha) + b * shieldAlpha);
  return [outR, outG, outB, 255];
}

export function renderLogoRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aaWidth = 2.2 / size;
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const [r, g, b, a] = sampleLogoPixel(u, v, aaWidth);
      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = a;
    }
  }
  return rgba;
}

/**
 * Renders a 100% opaque (`alpha = 255` everywhere) square avatar composited over `#0F111A`
 * for affiliate network profiles (Impact, Awin, Rakuten, Shopify Collabs).
 */
export function renderOpaqueAvatarRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const aaWidth = 2.2 / size;
  const bgR = 15;
  const bgG = 17;
  const bgB = 26;
  for (let y = 0; y < size; y++) {
    const v = ((y + 0.5) / size) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const [r, g, b, a] = sampleLogoPixel(u, v, aaWidth);
      const mix = a / 255;
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(bgR * (1 - mix) + r * mix);
      rgba[idx + 1] = Math.round(bgG * (1 - mix) + g * mix);
      rgba[idx + 2] = Math.round(bgB * (1 - mix) + b * mix);
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

export function encodePngRgba(width, height, rgbaBuf) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const rawScanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    rawScanlines[rowStart] = 0;
    rgbaBuf.copy(rawScanlines, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0))
  ]);
}

export function encodeFaviconIco32(rgba32) {
  const width = 32;
  const height = 32;
  const xorSize = width * height * 4;
  const andRowBytes = 4;
  const andSize = andRowBytes * height;
  const bmpHeaderSize = 40;
  const imageByteSize = bmpHeaderSize + xorSize + andSize;

  const icoHeader = Buffer.alloc(6);
  icoHeader.writeUInt16LE(0, 0);
  icoHeader.writeUInt16LE(1, 2);
  icoHeader.writeUInt16LE(1, 4);

  const dirEntry = Buffer.alloc(16);
  dirEntry[0] = width;
  dirEntry[1] = height;
  dirEntry[2] = 0;
  dirEntry[3] = 0;
  dirEntry.writeUInt16LE(1, 4);
  dirEntry.writeUInt16LE(32, 6);
  dirEntry.writeUInt32LE(imageByteSize, 8);
  dirEntry.writeUInt32LE(6 + 16, 12);

  const dibHeader = Buffer.alloc(bmpHeaderSize);
  dibHeader.writeUInt32LE(bmpHeaderSize, 0);
  dibHeader.writeInt32LE(width, 4);
  dibHeader.writeInt32LE(height * 2, 8);
  dibHeader.writeUInt16LE(1, 12);
  dibHeader.writeUInt16LE(32, 14);
  dibHeader.writeUInt32LE(0, 16);
  dibHeader.writeUInt32LE(xorSize + andSize, 20);

  const xorMask = Buffer.alloc(xorSize);
  const andMask = Buffer.alloc(andSize, 0);
  for (let y = 0; y < height; y++) {
    const srcY = height - 1 - y;
    for (let x = 0; x < width; x++) {
      const sIdx = (srcY * width + x) * 4;
      const dIdx = (y * width + x) * 4;
      xorMask[dIdx] = rgba32[sIdx + 2];
      xorMask[dIdx + 1] = rgba32[sIdx + 1];
      xorMask[dIdx + 2] = rgba32[sIdx];
      xorMask[dIdx + 3] = rgba32[sIdx + 3];
    }
  }

  return Buffer.concat([icoHeader, dirEntry, dibHeader, xorMask, andMask]);
}

/**
 * Generates `logo.png` (512x512), `avatar-512.png` / `PalaScout-avatar.png` (512x512 opaque),
 * `Padel/palascout-avatar-512.png`, and `favicon.ico` (32x32).
 */
export function generateBrandIcons(outDir) {
  const rgba512 = renderLogoRgba(512);
  const logoPng = encodePngRgba(512, 512, rgba512);
  writeBinary(path.join(outDir, 'logo.png'), logoPng);

  const avatarRgba512 = renderOpaqueAvatarRgba(512);
  const avatarPng = encodePngRgba(512, 512, avatarRgba512);
  writeBinary(path.join(outDir, 'avatar-512.png'), avatarPng);
  writeBinary(path.join(outDir, 'PalaScout-avatar.png'), avatarPng);

  const siteRootCandidate = path.resolve(outDir, '..');
  const parentProjectDir = path.resolve(siteRootCandidate, '..');
  if (fs.existsSync(path.join(siteRootCandidate, 'site.config.json')) && fs.existsSync(parentProjectDir)) {
    writeBinary(path.join(parentProjectDir, 'PalaScout-avatar.png'), avatarPng);
    writeBinary(path.join(parentProjectDir, 'palascout-avatar-512.png'), avatarPng);
  }

  const rgba32 = renderLogoRgba(32);
  const faviconIco = encodeFaviconIco32(rgba32);
  writeBinary(path.join(outDir, 'favicon.ico'), faviconIco);
}

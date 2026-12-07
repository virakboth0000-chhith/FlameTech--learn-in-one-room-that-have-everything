import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { flatQrPixels } from '../src/scene/qrRaster.mjs';
import { AUTO_QR_COLOR, QR_COLORS, validateQrColor } from '../src/scene/qrColors.mjs';

const QUIET_FLAT = 6;
const MODULE_PIXELS = 16;
const samples = [
  'https://example.com/',
  'https://flametech.dev/qr?from=tree&season=summer',
  'https://en.wikipedia.org/wiki/QR_code',
  'https://example.com/search?q=magic+tree&lang=en',
  'https://flametech.example/path/to/a/longer/page?campaign=autumn-2026&source=magic-tree-qr&mode=scan',
];

function flatPixels(text, color, mirrored = false) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const matrix = { size: qr.modules.size, dark: Array.from(qr.modules.data, (value) => value === 1) };
  const raster = flatQrPixels(matrix, (matrix.size + QUIET_FLAT * 2) * MODULE_PIXELS, QUIET_FLAT, color);
  if (!mirrored) return raster;
  const data = new Uint8ClampedArray(raster.data.length);
  for (let y = 0; y < raster.height; y += 1) for (let x = 0; x < raster.width; x += 1) {
    const src = (y * raster.width + x) * 4;
    data.set(raster.data.subarray(src, src + 4), (y * raster.width + raster.width - x - 1) * 4);
  }
  return { ...raster, data };
}

function resize(source, scale) {
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const sx = Math.min(source.width - 1, Math.floor(x / scale));
    const sy = Math.min(source.height - 1, Math.floor(y / scale));
    data.set(source.data.subarray((sy * source.width + sx) * 4, (sy * source.width + sx) * 4 + 4), (y * width + x) * 4);
  }
  return { data, width, height };
}

function blur3(source) {
  const data = new Uint8ClampedArray(source.data.length);
  for (let y = 0; y < source.height; y += 1) for (let x = 0; x < source.width; x += 1) {
    const at = (y * source.width + x) * 4;
    for (let channel = 0; channel < 3; channel += 1) {
      let sum = 0, count = 0;
      for (let oy = -1; oy <= 1; oy += 1) for (let ox = -1; ox <= 1; ox += 1) {
        const sx = x + ox, sy = y + oy;
        if (sx < 0 || sx >= source.width || sy < 0 || sy >= source.height) continue;
        sum += source.data[(sy * source.width + sx) * 4 + channel]; count += 1;
      }
      data[at + channel] = Math.round(sum / count);
    }
    data[at + 3] = 255;
  }
  return { data, width: source.width, height: source.height };
}

function decode(image) {
  return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data;
}

function decodeUprightOnly(image, text, color = '#000000') {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const modules = qr.modules.size;
  const scale = MODULE_PIXELS;
  for (let y = 0; y < modules; y += 1) for (let x = 0; x < modules; x += 1) {
    const px = (x + QUIET_FLAT) * scale + Math.floor(scale / 2);
    const py = (y + QUIET_FLAT) * scale + Math.floor(scale / 2);
    const at = (py * image.width + px) * 4;
    const moduleDark = qr.modules.get(y, x) === 1;
    const expected = moduleDark ? [1, 3, 5].map((offset) => Number.parseInt(color.slice(offset, offset + 2), 16)) : [255, 255, 255];
    if (image.data[at] !== expected[0] || image.data[at + 1] !== expected[1] || image.data[at + 2] !== expected[2]) return undefined;
  }
  return decode(image);
}

for (const { hex } of Object.values(QR_COLORS)) {
  assert.equal(validateQrColor(hex), true, `${hex} must pass QR color safety`);
}
assert.equal(validateQrColor('#888888'), false, 'light gray must fail safety');
assert.equal(validateQrColor('#14532d80'), false, 'alpha colors must fail safety');
for (const [season, color] of Object.entries(AUTO_QR_COLOR)) assert.ok(QR_COLORS[color], `${season} Auto color exists`);

let passed = 0;
for (const text of samples) {
  for (const { hex } of Object.values(QR_COLORS)) {
    const image = flatPixels(text, hex);
    assert.equal(decodeUprightOnly(image, text, hex), text, `100% ${hex} raster should decode: ${text}`);
    assert.equal(decode(resize(image, 0.5)), text, `50% ${hex} raster should decode: ${text}`);
    assert.equal(decode(blur3(image)), text, `3x3 blur ${hex} raster should decode: ${text}`);
    passed += 1;
  }
  const mirrored = flatPixels(text, '#000000', true);
  const upright = flatPixels(text, '#000000');
  assert.notDeepEqual(mirrored.data, upright.data, `mirror must change the raster: ${text}`);
  assert.equal(decodeUprightOnly(mirrored, text), undefined, `orientation guard rejects mirrored input: ${text}`);
}
console.log(`${passed}/25 passed`);

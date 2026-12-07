import jsQR from 'jsqr';
import { MagicTreeScene } from './scene';
import { buildQr } from './scene/qr';
import { BLOSSOM_SWATCHES, SEASONS, type BlossomId, type Palette, type SeasonId } from './scene/palette';
import { SPECIES, SPECIES_ORDER, type SpeciesId } from './scene/species';
import { flatQrPixels } from './scene/qrRaster.mjs';
import { AUTO_QR_COLOR, QR_COLORS, validateQrColor, type QrColorId } from './scene/qrColors.mjs';

const DEFAULT_URL = 'https://example.com/';
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const input = document.querySelector<HTMLInputElement>('#urlInput')!;
const form = document.querySelector<HTMLFormElement>('#generateForm')!;
const generateButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const warning = document.querySelector<HTMLElement>('#sizeHint')!;
const message = document.querySelector<HTMLElement>('#message')!;
const status = document.querySelector<HTMLElement>('#scanStatus')!;
const scanHelp = document.createElement('p');
scanHelp.className = 'fine';
scanHelp.textContent = 'Try a shorter link, a higher error correction, or a darker color.';
scanHelp.hidden = true;
status.insertAdjacentElement('afterend', scanHelp);
const modeButton = document.querySelector<HTMLButtonElement>('#toggleView')!;
const shuffleButton = document.querySelector<HTMLButtonElement>('#shuffleTree')!;
const sizeSelect = document.querySelector<HTMLSelectElement>('#pngSize')!;
const downloadButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-download]')];
const swatchHost = document.querySelector<HTMLElement>('#blossomSwatches')!;
const qrColorHost = document.querySelector<HTMLElement>('#qrColors')!;
const downloadBlack = document.querySelector<HTMLInputElement>('#downloadBlack')!;
// Error correction is kept in memory; content and correction settings are not persisted.
const errorControl = document.createElement('div');
errorControl.className = 'field';
errorControl.innerHTML = '<label for="errorCorrection">Error correction</label><select id="errorCorrection"><option value="L">L (7%)</option><option value="M" selected>M (15%)</option><option value="Q">Q (25%)</option><option value="H">H (30%)</option></select><p class="fine">Higher = still scans if the tree or grass covers part of it, but the code gets denser.</p><p class="fine" id="qrDimensions" aria-live="polite"></p>';
const controlPanel = document.querySelector<HTMLElement>('.controls');
controlPanel?.insertBefore(errorControl, controlPanel.querySelector('#toggleView'));
const errorSelect = errorControl.querySelector<HTMLSelectElement>('select')!;
// DEV ONLY, remove before release. Identifies the module-grass visibility fix.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('grassdebug')) {
  console.info('[grass] bundle version=module-grass-visibility-2026-11-05');
}

let scene: MagicTreeScene | undefined;
const themeQuery = new URLSearchParams(window.location.search).get('theme');
const runThemeChecks = new URLSearchParams(window.location.search).has('themecheck') || themeQuery === 'light' || themeQuery === 'dark' || !!document.body.dataset.mtForcedTheme;
// DEV ONLY, remove before release: query-string theme forcing is limited to DEV builds.
const forcedThemeValue = document.body.dataset.mtForcedTheme || themeQuery;
const forcedTheme: 'light' | 'dark' | undefined = import.meta.env.DEV && (forcedThemeValue === 'light' || forcedThemeValue === 'dark') ? forcedThemeValue : undefined;
let lastAppliedTheme: boolean | undefined;
let parentThemeObserver: MutationObserver | undefined;
// DEV ONLY, remove before release: report real canvas corner, card CSS, and hint contrast.
function reportThemeCheck(isLight: boolean) {
  if (!import.meta.env.DEV || !runThemeChecks || !scene) return;
  requestAnimationFrame(() => {
    if (!scene) return;
    const gl = canvas.getContext('webgl2');
    if (!gl) { console.info(`[Magic Tree theme] ${isLight ? 'light' : 'dark'} pixel FAIL (WebGL2 unavailable)`); return; }
    const pixel = new Uint8Array(4);
    gl.readPixels(1, Math.max(0, gl.drawingBufferHeight - 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const expected = isLight ? [230, 240, 234] : [11, 18, 32];
    const pixelPass = expected.every((channel, i) => Math.abs(pixel[i]! - channel) <= 4);
    const card = document.querySelector<HTMLElement>('.view');
    const cardColor = getComputedStyle(card!).backgroundColor.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
    const cssPass = expected.every((channel, i) => Math.abs((cardColor[i] ?? Infinity) - channel) <= 4);
    const hint = document.querySelector<HTMLElement>('#hint')!;
    const rgb = (value: string) => value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [0,0,0];
    const luminance = (value: number[]) => value.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126,0.7152,0.0722][i]!, 0);
    const hintStyle = getComputedStyle(hint);
    const contrast = (() => { const a=luminance(rgb(hintStyle.color)), b=luminance(rgb(hintStyle.backgroundColor)); return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05); })();
    console.info(`[Magic Tree theme] ${isLight ? 'light' : 'dark'}: corner pixel ${pixelPass?'PASS':'FAIL'} (${[...pixel].slice(0,3).join(',')}), card CSS ${cssPass?'PASS':'FAIL'}, hint contrast ${contrast.toFixed(2)}:1 ${contrast>=4.5?'PASS':'FAIL'}`);
  });
}
const syncSceneTheme = () => {
  const light = forcedTheme ? forcedTheme === 'light' : document.body.classList.contains('light-mode');
  if (light === lastAppliedTheme) { reportThemeCheck(light); return; }
  lastAppliedTheme = light;
  scene?.applyTheme(light);
  reportThemeCheck(light);
};
const onThemeStorage = (event: StorageEvent) => {
  if (event.key !== 'flametech-theme' || forcedTheme) return;
  document.body.classList.toggle('light-mode', event.newValue === 'light');
  syncSceneTheme();
};
const themeObserver = new MutationObserver(syncSceneTheme);
themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
window.addEventListener('storage', onThemeStorage);
window.addEventListener('themechange', syncSceneTheme);
try {
  if (window.parent !== window && window.parent.document.body) {
    const parentThemeTarget = window.parent.document.querySelector('.app-root') || window.parent.document.body;
    const parentIsLight = () => parentThemeTarget.classList.contains('light-mode-shell') || parentThemeTarget.classList.contains('light-mode');
    parentThemeObserver = new MutationObserver(() => {
      if (!forcedTheme) document.body.classList.toggle('light-mode', parentIsLight());
      syncSceneTheme();
    });
    parentThemeObserver.observe(parentThemeTarget, { attributes: true, attributeFilter: ['class'] });
    if (!forcedTheme) document.body.classList.toggle('light-mode', parentIsLight());
  }
} catch { /* Cross-origin shell: the storage event remains the supported sync path. */ }
function cleanupThemeListeners() {
  themeObserver.disconnect();
  parentThemeObserver?.disconnect();
  window.removeEventListener('storage', onThemeStorage);
  window.removeEventListener('themechange', syncSceneTheme);
}
window.addEventListener('pagehide', cleanupThemeListeners, { once: true });
let resizeObserver: ResizeObserver | undefined;
let qrText = '';
let sceneText = '';
let selectedErrorCorrection: 'L' | 'M' | 'Q' | 'H' = 'M';
let generation = 0;
let debounceTimer = 0;
const storedPreferences = localStorage.getItem('flametech-magictree');
let parsedPreferences: { season?: string; species?: string; qrColor?: string; grass?: string } = {};
try {
  const parsed: unknown = JSON.parse(storedPreferences ?? 'null');
  if (parsed && typeof parsed === 'object') parsedPreferences = parsed as { season?: string; species?: string; qrColor?: string; grass?: string };
} catch { /* Migrate the previous season-only string format below. */ }
const legacySeason = storedPreferences && storedPreferences in SEASONS ? storedPreferences : undefined;
let selectedSeason: SeasonId = parsedPreferences.season && parsedPreferences.season in SEASONS
  ? parsedPreferences.season as SeasonId
  : legacySeason ? legacySeason as SeasonId : 'summer';
let selectedSpecies: SpeciesId = parsedPreferences.species && parsedPreferences.species in SPECIES
  ? parsedPreferences.species as SpeciesId
  : 'birch';
let selectedBlossom: BlossomId = 'blush';
type QrColorChoice = 'auto' | QrColorId;
const QR_COLOR_CHOICES: QrColorChoice[] = ['auto', 'forest', 'rust', 'berry', 'navy', 'black'];
let selectedQrColor: QrColorChoice = QR_COLOR_CHOICES.includes(parsedPreferences.qrColor as QrColorChoice) ? parsedPreferences.qrColor as QrColorChoice : 'auto';
type GrassDetail = 'low' | 'medium' | 'high';
const grassHost = document.querySelector<HTMLElement>('#grassDetail')!;
const initialGrass: GrassDetail = (['low','medium','high'].includes(parsedPreferences.grass ?? '') ? parsedPreferences.grass : undefined) as GrassDetail
  ?? ((navigator.hardwareConcurrency || 8) <= 4 && 'ontouchstart' in window ? 'low' : ('ontouchstart' in window ? 'medium' : 'high'));
let selectedGrass: GrassDetail = initialGrass;
let colorFallbackNotice = false;
let statusState: 'idle' | 'building' | 'ready' | 'error' = 'idle';
let lastSceneVerify = false;
let sceneVerifyPending = false;
const QUIET_FLAT = 6;
const MODULE_PIXELS = 16;
let cleanFlatCanvas: HTMLCanvasElement | undefined;
let fallbackVisible = false;
let scanDevRunning = false;

function savePreferences() {
  localStorage.setItem('flametech-magictree', JSON.stringify({ season: selectedSeason, species: selectedSpecies, qrColor: selectedQrColor, grass: selectedGrass }));
}

function activeQrColor(choice = selectedQrColor, season = selectedSeason) {
  const id = choice === 'auto' ? AUTO_QR_COLOR[season] : choice;
  const candidate = QR_COLORS[id];
  if (!candidate || !validateQrColor(candidate.hex)) return { id: 'black' as const, ...QR_COLORS.black };
  return { id, ...candidate };
}

function syncQrColorUi() {
  const autoButton = qrColorHost.querySelector<HTMLButtonElement>('[data-qr-color="auto"]');
  if (autoButton) autoButton.querySelector<HTMLElement>('.qr-color-name')!.textContent = `Auto · ${activeQrColor('auto').name}`;
  qrColorHost.querySelectorAll<HTMLButtonElement>('[data-qr-color]').forEach((button) => {
    const choice = button.dataset.qrColor as QrColorChoice;
    const color = activeQrColor(choice);
    const rawId = choice === 'auto' ? AUTO_QR_COLOR[selectedSeason] : choice;
    const rawHex = QR_COLORS[rawId].hex;
    button.setAttribute('aria-pressed', String(choice === selectedQrColor));
    button.style.setProperty('--qr-swatch', color.hex);
    const valid = validateQrColor(rawHex);
    button.disabled = !valid;
    button.title = valid ? '' : 'Too light to scan';
    button.setAttribute('aria-label', `${choice === 'auto' ? 'Auto' : color.name}${valid ? '' : ', disabled: too light to scan'}`);
  });
}

function redrawFlatTexture(checkScan = true) {
  if (!qrText) return;
  const matrix = buildQr(qrText, selectedErrorCorrection);
  errorControl.querySelector<HTMLElement>('#qrDimensions')!.textContent = `Version ${matrix.version} · ${matrix.size} x ${matrix.size} modules`;
  const color = activeQrColor();
  cleanFlatCanvas = flatQrCanvas(qrText, (matrix.size + QUIET_FLAT * 2) * MODULE_PIXELS, color.hex);
  cleanFlatCanvas.setAttribute('role', 'img');
  cleanFlatCanvas.setAttribute('aria-label', `${color.name} QR code for ${qrText}`);
  scene?.setFlatQrCanvas(cleanFlatCanvas);
  if (fallbackVisible) document.querySelector<HTMLElement>('#fallback')!.replaceChildren(cleanFlatCanvas);
  lastSceneVerify = false;
  if (checkScan && scene?.mode === 'code') {
    setStatus('ready', `Checking flat canvas (${color.name}) · Full code visible: pending`);
    void waitForRenderedFrame().then(verifySceneCanvas);
  } else if (statusState === 'ready') {
    setStatus('ready', colorFallbackNotice ? 'Color did not scan well, using black' : `QR color: ${color.name}`);
  }
}

function selectQrColor(choice: QrColorChoice) {
  const id = choice === 'auto' ? AUTO_QR_COLOR[selectedSeason] : choice;
  if (!validateQrColor(QR_COLORS[id].hex)) return;
  selectedQrColor = choice;
  colorFallbackNotice = false;
  savePreferences();
  syncQrColorUi();
  redrawFlatTexture();
}

function buildQrColorButtons() {
  for (const choice of QR_COLOR_CHOICES) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'qr-color';
    button.dataset.qrColor = choice;
    const dot = document.createElement('span');
    dot.className = 'qr-color-dot';
    dot.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.className = 'qr-color-name';
    name.textContent = choice === 'auto' ? `Auto · ${activeQrColor('auto').name}` : QR_COLORS[choice].name;
    button.append(dot, name);
    button.addEventListener('click', () => selectQrColor(choice));
    qrColorHost.append(button);
  }
  syncQrColorUi();
}

const setStatus = (state: typeof statusState, text: string) => {
  statusState = state;
  status.textContent = text;
  status.dataset.state = state;
  scanHelp.hidden = state !== 'error';
  downloadButtons.forEach((button) => { button.disabled = state !== 'ready'; });
};

function normalizeUrl(raw: string): string {
  const value = raw.trim();
  if (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:\/\//i.test(value)) {
    throw new Error('Use an http or https link, such as https://example.com');
  }
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Use an http or https link.');
  return parsed.toString();
}

function selectedPalette(): Palette {
  const base = SEASONS[selectedSeason];
  const blossom = BLOSSOM_SWATCHES.find((item) => item.id === selectedBlossom)!;
  // Keep all QR-specific light/dark values fixed across seasons. Spring blossom
  // swatches only replace canopy and QR-leaf colours, each contrast tested below.
  if (selectedSeason !== 'spring') return { ...base, ground: '#111c2d' };
  return { ...base, leaf: [...blossom.leaf], qrLeaf: [...blossom.qr], ground: '#111c2d' };
}

function flatQrCanvas(text: string, px: number, color = activeQrColor().hex): HTMLCanvasElement {
  const matrix = buildQr(text, selectedErrorCorrection);
  const output = document.createElement('canvas');
  output.width = output.height = px;
  const ctx = output.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('This browser cannot create an export canvas.');
  ctx.imageSmoothingEnabled = false;
  const raster = flatQrPixels(matrix, px, QUIET_FLAT, color);
  const image = ctx.createImageData(px, px);
  image.data.set(raster.data);
  ctx.putImageData(image, 0, 0);
  return output;
}

function verifyScan(text: string, color = activeQrColor().hex): boolean {
  for (const size of [512, 256]) {
    const offscreen = flatQrCanvas(text, size, color);
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;
    const image = ctx.getImageData(0, 0, offscreen.width, offscreen.height);
    if (jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data === text) return true;
  }
  return false;
}

function devicePixelsPerModule(text: string) {
  const matrix = buildQr(text, selectedErrorCorrection);
  const modules = matrix.size + QUIET_FLAT * 2;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  return Math.max(1, Math.floor(Math.min(canvas.clientWidth, canvas.clientHeight) * ratio * 0.94 / modules));
}

function inspectOnscreen(text: string, source: HTMLCanvasElement = canvas) {
  const probe = document.createElement('canvas');
  probe.width = source.width;
  probe.height = source.height;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { pass: false, failed: '100%', colorsPass: false, fullVisible: false, decoded100: false, decoded50: false, decoded33: false, decodedBlur: false, modulePixels: 0 };
  ctx.drawImage(source, 0, 0);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const flatFit = scene?.checkFlatContent(source.width / ratio, source.height / ratio);
  const fullVisible = flatFit?.visible ?? false;
  if (!fullVisible) return { pass: false, failed: 'full code visibility', colorsPass: false, fullVisible, decoded100: false, decoded50: false, decoded33: false, decodedBlur: false, modulePixels: flatFit?.modulePixels ?? 0 };
  let failed: string | undefined;
  let decoded100 = false, decoded50 = false, decoded33 = false, decodedBlur = false;
  const variants = [
    { label: '100%', scale: 1 }, { label: '50%', scale: 0.5 }, { label: '33%', scale: 1 / 3 }, { label: 'blur', scale: 1, blur: true },
  ];
  for (const variant of variants) {
    const sample = document.createElement('canvas');
    sample.width = Math.max(1, Math.round(probe.width * variant.scale));
    sample.height = Math.max(1, Math.round(probe.height * variant.scale));
    const sampleCtx = sample.getContext('2d', { willReadFrequently: true });
    if (!sampleCtx) { failed ??= variant.label; continue; }
    sampleCtx.imageSmoothingEnabled = true;
    if ('blur' in variant) sampleCtx.filter = 'blur(1px)';
    sampleCtx.drawImage(probe, 0, 0, sample.width, sample.height);
    sampleCtx.filter = 'none';
    const pixels = sampleCtx.getImageData(0, 0, sample.width, sample.height);
    const decoded = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' })?.data === text;
    if (variant.label === '100%') decoded100 = decoded;
    if (variant.label === '50%') decoded50 = decoded;
    if (variant.label === '33%') decoded33 = decoded;
    if (variant.label === 'blur') decodedBlur = decoded;
    if (!decoded) failed ??= variant.label;
  }

  const matrix = buildQr(text, selectedErrorCorrection);
  const quiet = QUIET_FLAT;
  const plateSide = matrix.size + quiet * 2;
  const pixelsPerModule = flatFit?.modulePixels ?? Math.min(source.width, source.height) / plateSide;
  const platePixels = plateSide * pixelsPerModule;
  const left = (probe.width - platePixels) / 2;
  const top = (probe.height - platePixels) / 2;
  const pixels = ctx.getImageData(0, 0, probe.width, probe.height);
  for (let y = 0; y < matrix.size; y += 1) for (let x = 0; x < matrix.size; x += 1) {
    const px = Math.floor(left + (x + quiet + 0.5) * pixelsPerModule);
    const py = Math.floor(top + (y + quiet + 0.5) * pixelsPerModule);
    const at = (py * probe.width + px) * 4;
    const expectedDark = matrix.dark[y * matrix.size + x];
    const rgb = [pixels.data[at]!, pixels.data[at + 1]!, pixels.data[at + 2]!];
    const gray = 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]!;
    if (expectedDark ? gray > 90 : gray < 224) {
      console.error('[Magic Tree QR] Module color/orientation failed', { module: { x, y }, color: rgb, gray, expected: expectedDark ? activeQrColor().hex : '#ffffff' });
      return { pass: false, failed: 'module orientation/color check', colorsPass: false, fullVisible, decoded100, decoded50, decoded33, decodedBlur, modulePixels: pixelsPerModule };
    }
  }
  for (let i = 0; i < 40; i += 1) {
    const dark = i < 20;
    let x = 0, y = 0;
    for (let tries = 0; tries < 1000; tries += 1) {
      x = Math.floor(Math.random() * matrix.size);
      y = Math.floor(Math.random() * matrix.size);
      if (matrix.dark[y * matrix.size + x] === dark) break;
    }
    const px = Math.min(probe.width - 1, Math.floor(left + (x + quiet + 0.5) * pixelsPerModule));
    const py = Math.min(probe.height - 1, Math.floor(top + (y + quiet + 0.5) * pixelsPerModule));
    const at = (py * probe.width + px) * 4;
    const rgb = [pixels.data[at]!, pixels.data[at + 1]!, pixels.data[at + 2]!];
    const gray = 0.299 * rgb[0]! + 0.587 * rgb[1]! + 0.114 * rgb[2]!;
    if (dark ? gray > 90 : gray < 224) {
      console.error('[Magic Tree QR] Color sample failed', { module: { x, y }, color: rgb, gray, expected: dark ? activeQrColor().hex : '#ffffff' });
      return { pass: false, failed: 'color check', colorsPass: false, fullVisible, decoded100, decoded50, decoded33, decodedBlur, modulePixels: pixelsPerModule };
    }
  }
  return { pass: !failed, failed, colorsPass: true, fullVisible, decoded100, decoded50, decoded33, decodedBlur, modulePixels: pixelsPerModule };
}

function makeSvg(text: string, px: number, color = activeQrColor().hex): string {
  const matrix = buildQr(text, selectedErrorCorrection);
  const path: string[] = [];
  for (let y = 0; y < matrix.size; y += 1) {
    let x = 0;
    while (x < matrix.size) {
      if (!matrix.dark[y * matrix.size + x]) { x += 1; continue; }
      let end = x + 1;
      while (end < matrix.size && matrix.dark[y * matrix.size + end]) end += 1;
      path.push(`M${x + QUIET_FLAT} ${y + QUIET_FLAT}h${end - x}v1h-${end - x}z`);
      x = end;
    }
  }
  const plot = matrix.size + QUIET_FLAT * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${plot} ${plot}" shape-rendering="crispEdges"><rect width="${plot}" height="${plot}" fill="#ffffff"/><path d="${path.join('')}" fill="${color}"/></svg>`;
}

function downloadUrl(url: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
}

function downloadBlob(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  downloadUrl(objectUrl, filename);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function updateModeUi(morph = scene?.mode === 'code' ? 1 : 0) {
  const inCodeMode = morph >= 0.5;
  modeButton.textContent = inCodeMode ? 'Show Tree' : 'Show QR';
  canvas.setAttribute('aria-label', inCodeMode
    ? `Flat QR code for ${qrText}`
    : `Isometric ${selectedSpecies} tree growing from a QR garden for ${qrText}`);
  document.querySelector<HTMLElement>('#hint')!.textContent = inCodeMode ? 'Tap to see the tree' : 'Tap the tree to reveal your QR';
  document.querySelector<HTMLElement>('#hint')!.hidden = inCodeMode;
  canvas.hidden = fallbackVisible && inCodeMode;
  document.querySelector<HTMLElement>('#fallback')!.hidden = !(fallbackVisible && inCodeMode);
}

function verifySceneCanvas() {
  if (scanDevRunning || !scene || !qrText || sceneVerifyPending || scene.flatAmount < 0.999) return;
  const expectedText = qrText;
  const expectedScene = scene;
  sceneVerifyPending = true;
  // Copy the preserved WebGL drawing buffer into 2D canvases inside this same tick.
  let onscreen = inspectOnscreen(expectedText);
  if (!onscreen.pass) {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    expectedScene.refitFlatForScan(canvas.width / ratio, canvas.height / ratio);
    onscreen = inspectOnscreen(expectedText);
  }
  if (scene !== expectedScene || qrText !== expectedText) { sceneVerifyPending = false; return; }
  lastSceneVerify = onscreen.pass;
  if (!lastSceneVerify && activeQrColor().id !== 'black') {
    switchToClassicBlack();
    sceneVerifyPending = false;
    setStatus('ready', 'Color did not scan well, using black');
    void waitForRenderedFrame().then(verifySceneCanvas);
    return;
  }
  if (!lastSceneVerify) {
    fallbackVisible = true;
    cleanFlatCanvas = flatQrCanvas(expectedText, (buildQr(expectedText, selectedErrorCorrection).size + QUIET_FLAT * 2) * MODULE_PIXELS, activeQrColor().hex);
    cleanFlatCanvas.setAttribute('role', 'img');
    cleanFlatCanvas.setAttribute('aria-label', `Clean QR code for ${expectedText}`);
    document.querySelector<HTMLElement>('#fallback')!.replaceChildren(cleanFlatCanvas);
    expectedScene.useFlatFallback(true);
    updateModeUi(1);
    if (statusState === 'ready') setStatus('ready', `${colorFallbackNotice ? 'Color did not scan well, using black · ' : ''}Showing the clean QR for scanning (${activeQrColor().name}) · Full code visible: yes`);
  } else if (statusState === 'ready') setStatus('ready', `${colorFallbackNotice ? 'Color did not scan well, using black · ' : ''}Scan check passed (${activeQrColor().name}) · Full code visible: yes`);
  sceneVerifyPending = false;
}

function setVerifiedStatus(verified: boolean) {
  if (!verified) { setStatus('error', '✕ Not scannable'); return; }
  if (scene?.mode === 'code') {
    lastSceneVerify = false;
    setStatus('ready', `Checking flat canvas (${activeQrColor().name}) · Full code visible: pending`);
    requestAnimationFrame(verifySceneCanvas);
  } else setStatus('ready', '✓ Scannable');
}

function switchToClassicBlack() {
  selectedQrColor = 'black';
  colorFallbackNotice = true;
  savePreferences();
  syncQrColorUi();
  redrawFlatTexture(false);
}

function attachSceneCallbacks(instance: MagicTreeScene) {
  instance.setDockHeight(0);
  instance.onMorphChange = (morph) => {
    updateModeUi(morph);
    if (morph >= 0.999 && instance.mode === 'code' && !lastSceneVerify) requestAnimationFrame(verifySceneCanvas);
  };
}

function waitForRenderedFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

async function build(raw: string, immediate = false) {
  const ticket = ++generation;
  colorFallbackNotice = false;
  message.textContent = '';
  warning.textContent = '';
  setStatus('building', 'Preparing QRâ€¦');
  generateButton.textContent = 'Generatingâ€¦';
  try {
    const normalized = normalizeUrl(raw);
    if (normalized.length > 200) throw new Error('Too long, use a shorter link (maximum 200 characters).');
    const hints: string[] = [];
    if (normalized.length > 80) hints.push('Long links make denser codes. A shorter link makes scanning easier.');
    if (devicePixelsPerModule(normalized) < 6) hints.push('Use a shorter link for an easier scan.');
    if (hints.length) {
      warning.textContent = hints.join(' ');
    }
    if (normalized.length > 80) {
      setStatus('building', 'Preparing QRâ€¦ Â· long link warning');
    }
    const matrix = buildQr(normalized, selectedErrorCorrection);
    errorControl.querySelector<HTMLElement>('#qrDimensions')!.textContent = `Version ${matrix.version} · ${matrix.size} x ${matrix.size} modules`;
    cleanFlatCanvas = flatQrCanvas(normalized, (matrix.size + QUIET_FLAT * 2) * MODULE_PIXELS);
    cleanFlatCanvas.setAttribute('role', 'img');
    cleanFlatCanvas.setAttribute('aria-label', `Clean QR code for ${normalized}`);
    qrText = normalized;
    input.value = normalized;
    lastSceneVerify = false;
    sceneVerifyPending = false;

    if (!scene) {
      scene = new MagicTreeScene(canvas, normalized, selectedPalette(), SPECIES[selectedSpecies], { grassDetail: selectedGrass, errorCorrectionLevel: selectedErrorCorrection });
      lastAppliedTheme = document.body.classList.contains('light-mode');
      reportThemeCheck(lastAppliedTheme);
      sceneText = normalized;
      attachSceneCallbacks(scene);
      resizeObserver = new ResizeObserver(() => {
        scene?.resize();
        scene?.setDockHeight(0);
        if (scene?.mode === 'code') { lastSceneVerify = false; requestAnimationFrame(verifySceneCanvas); }
      });
      resizeObserver.observe(canvas.parentElement!);
      window.addEventListener('beforeunload', disposeScene);
      window.addEventListener('pagehide', disposeScene, { once: true });
    } else if (sceneText !== normalized) {
      scene.setText(normalized, selectedErrorCorrection);
      sceneText = normalized;
    }
    scene.setFlatQrCanvas(cleanFlatCanvas);
    if (immediate) scene.setDockHeight(0);
    await waitForRenderedFrame();
    if (ticket !== generation) return;

    let exportScans = verifyScan(normalized, activeQrColor().hex);
    if (!exportScans && activeQrColor().id !== 'black') {
      switchToClassicBlack();
      exportScans = verifyScan(normalized, activeQrColor().hex);
    }
    if (!exportScans) throw new Error('Scan check failed, try a shorter link.');
    if (fallbackVisible) {
      document.querySelector<HTMLElement>('#fallback')!.replaceChildren(cleanFlatCanvas);
      scene.useFlatFallback(false);
      fallbackVisible = false;
    }
    updateModeUi();
    setVerifiedStatus(true);
  } catch (cause) {
    if (ticket !== generation) return;
    const text = cause instanceof Error ? cause.message : 'QR generation failed.';
    message.textContent = text;
    setStatus('error', text.includes('Scan check failed') ? 'Scan check failed, try a shorter link' : 'QR generation failed');
  } finally {
    if (ticket === generation) {
      generateButton.disabled = false;
      generateButton.textContent = 'Generate';
    }
  }
}

function disposeScene() {
  resizeObserver?.disconnect();
  resizeObserver = undefined;
  scene?.dispose();
  scene = undefined;
  sceneText = '';
}

function toggleMode() {
  if (!scene) return;
  lastSceneVerify = false;
  scene.toggleMode();
  if (scene.mode === 'tree') { fallbackVisible = false; scene.useFlatFallback(false); }
  updateModeUi();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  window.clearTimeout(debounceTimer);
  generateButton.disabled = true;
  void build(input.value, true);
});

input.addEventListener('input', () => {
  window.clearTimeout(debounceTimer);
  generation += 1;
  generateButton.disabled = false;
  generateButton.textContent = 'Generate';
  setStatus('building', 'Preparing QRâ€¦');
  downloadButtons.forEach((button) => { button.disabled = true; });
  debounceTimer = window.setTimeout(() => {
    generateButton.disabled = true;
    void build(input.value);
  }, 500);
});

errorSelect.addEventListener('change', () => {
  selectedErrorCorrection = errorSelect.value as typeof selectedErrorCorrection;
  if (!qrText) return;
  const next = buildQr(qrText, selectedErrorCorrection);
  errorControl.querySelector<HTMLElement>('#qrDimensions')!.textContent = `Version ${next.version} · ${next.size} x ${next.size} modules`;
  scene?.setText(qrText, selectedErrorCorrection);
  sceneText = qrText;
  redrawFlatTexture(false);
  setStatus('building', 'Checking QR…');
  window.setTimeout(() => setVerifiedStatus(verifyScan(qrText, activeQrColor().hex)), 0);
});

modeButton.addEventListener('click', toggleMode);
canvas.addEventListener('click', toggleMode);
canvas.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleMode(); }
});
window.addEventListener('resize', () => {
  scene?.setDockHeight(0); // The controls are outside the canvas on every breakpoint.
  scene?.resize();
  if (scene?.mode === 'code') { lastSceneVerify = false; requestAnimationFrame(verifySceneCanvas); }
});

document.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((button) => {
  button.addEventListener('click', () => {
    selectedSeason = button.dataset.season as SeasonId;
    savePreferences();
    syncQrColorUi();
    if (selectedQrColor === 'auto') redrawFlatTexture();
    document.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    swatchHost.hidden = selectedSeason !== 'spring';
    if (!scene) return;
    setStatus('building', 'Applying seasonâ€¦');
    scene.setPalette(selectedPalette());
    lastSceneVerify = false;
    void waitForRenderedFrame().then(() => {
      const verified = verifyScan(qrText);
      setVerifiedStatus(verified);
    });
  });
});

grassHost.querySelectorAll<HTMLButtonElement>('[data-grass]').forEach((button) => {
  button.setAttribute('aria-pressed', String(button.dataset.grass === selectedGrass));
  button.addEventListener('click', () => {
    selectedGrass = button.dataset.grass as GrassDetail;
    grassHost.querySelectorAll<HTMLButtonElement>('[data-grass]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    savePreferences(); scene?.setGrassDetail(selectedGrass);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-species]').forEach((button) => {
  button.addEventListener('click', () => {
    selectedSpecies = button.dataset.species as SpeciesId;
    savePreferences();
    document.querySelectorAll<HTMLButtonElement>('[data-species]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    if (!scene) return;
    setStatus('building', 'Growing new speciesâ€¦');
    scene.setSpecies(SPECIES[selectedSpecies]);
    lastSceneVerify = false;
    void waitForRenderedFrame().then(() => {
      updateModeUi();
      const verified = verifyScan(qrText);
      setVerifiedStatus(verified);
    });
  });
});

BLOSSOM_SWATCHES.forEach((swatch) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'swatch';
  button.dataset.blossom = swatch.id;
  button.setAttribute('aria-label', swatch.label);
  button.setAttribute('aria-pressed', String(swatch.id === selectedBlossom));
  button.style.setProperty('--swatch', swatch.leaf[0]);
  button.addEventListener('click', () => {
    selectedBlossom = swatch.id;
    swatchHost.querySelectorAll<HTMLButtonElement>('.swatch').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    if (!scene) return;
    setStatus('building', 'Applying blossom colourâ€¦');
    scene.setPalette(selectedPalette());
    lastSceneVerify = false;
    void waitForRenderedFrame().then(() => {
      const verified = verifyScan(qrText);
      setVerifiedStatus(verified);
    });
  });
  swatchHost.append(button);
});

document.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.season === selectedSeason)));
document.querySelectorAll<HTMLButtonElement>('[data-species]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.species === selectedSpecies)));
swatchHost.hidden = selectedSeason !== 'spring';
buildQrColorButtons();

shuffleButton.addEventListener('click', () => {
  if (!scene) return;
  const seed = new Uint32Array(1);
  crypto.getRandomValues(seed);
  setStatus('building', 'Shuffling treeâ€¦');
  scene.shuffleTree(seed[0]!);
  lastSceneVerify = false;
  void waitForRenderedFrame().then(() => {
    const verified = verifyScan(qrText);
    setVerifiedStatus(verified);
  });
});

window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.id === 'urlInput') return;
  const index = Number(event.key) - 1;
  if (index < 0 || index >= SPECIES_ORDER.length || !/^[1-4]$/.test(event.key)) return;
  const species = SPECIES_ORDER[index]!;
  document.querySelector<HTMLButtonElement>(`[data-species="${species}"]`)?.click();
});

document.querySelector<HTMLButtonElement>('#downloadPng')!.addEventListener('click', () => {
  if (statusState !== 'ready') return;
  const color = downloadBlack.checked ? QR_COLORS.black.hex : activeQrColor().hex;
  downloadUrl(flatQrCanvas(qrText, Number(sizeSelect.value), color).toDataURL('image/png'), 'magic-tree-qr.png');
});
document.querySelector<HTMLButtonElement>('#downloadSvg')!.addEventListener('click', () => {
  if (statusState !== 'ready') return;
  const color = downloadBlack.checked ? QR_COLORS.black.hex : activeQrColor().hex;
  downloadBlob(new Blob([makeSvg(qrText, Number(sizeSelect.value), color)], { type: 'image/svg+xml' }), 'magic-tree-qr.svg');
});
document.querySelector<HTMLButtonElement>('#downloadScene')!.addEventListener('click', () => {
  if (statusState !== 'ready' || !scene) return;
  downloadUrl(scene.snapshot(Number(sizeSelect.value), Number(sizeSelect.value)), 'magic-tree-scene.png');
});

Object.assign(window, { __magicTreeVerifyScene: verifySceneCanvas });
// DEV ONLY, remove before release.
async function runScanDevCheck() {
  const links = [
    'https://example.com/',
    'https://flametech.dev/qr?from=tree&season=summer',
    'https://en.wikipedia.org/wiki/QR_code',
    'https://example.com/search?q=magic+tree&lang=en',
    'https://flametech.example/path/to/a/longer/page?campaign=autumn-2026&source=magic-tree-qr&mode=scan',
  ];
  const sizes = [[952, 690], [1280, 720], [800, 800], [390, 600], [360, 740], [1920, 1080]] as const;
  const colors: QrColorId[] = ['forest', 'rust', 'berry', 'navy', 'black'];
  const rows: Array<{ color: string; link: string; canvas: string; modulePx: number; full: string; decode100: string; decode50: string; decode33: string; blur: string; gray: string }> = [];
  const original = { qrText, input: input.value, season: selectedSeason, species: selectedSpecies, color: selectedQrColor };
  scanDevRunning = true;
  try {
    for (const color of colors) for (const link of links) {
      selectedQrColor = color;
      syncQrColorUi();
      input.value = link;
      await build(link, true);
      if (!scene) { rows.push({ color, link, canvas: 'current', modulePx: 0, full: 'FAIL', decode100: 'FAIL', decode50: 'FAIL', decode33: 'FAIL', blur: 'FAIL', gray: 'FAIL' }); continue; }
      scene.useFlatFallback(false);
      fallbackVisible = false;
      scene.setMode('code');
      while (scene.flatAmount < 0.999) await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await waitForRenderedFrame();
      for (const [width, height] of sizes) {
        scene.renderFlatAtSize(width, height);
        const result = inspectOnscreen(normalizeUrl(link));
        rows.push({ color: QR_COLORS[color].name, link, canvas: `${width}x${height}`, modulePx: Math.round(result.modulePixels * 100) / 100, full: result.fullVisible ? 'PASS' : 'FAIL', decode100: result.decoded100 ? 'PASS' : 'FAIL', decode50: result.decoded50 ? 'PASS' : 'FAIL', decode33: result.decoded33 ? 'PASS' : 'FAIL', blur: result.decodedBlur ? 'PASS' : 'FAIL', gray: result.colorsPass ? 'PASS' : 'FAIL' });
      }
      scene.restoreCanvasSize();
    }

    if (scene) {
      input.value = links[0]!;
      await build(links[0]!, true);
      scene.setMode('code');
      await waitForRenderedFrame();
      scene.renderFlatAtSize(952, 690);
      const pixelCanvas = document.createElement('canvas');
      pixelCanvas.width = canvas.width;
      pixelCanvas.height = canvas.height;
      const pixelContext = pixelCanvas.getContext('2d', { willReadFrequently: true })!;
      const variants: Array<{ case: string; color: string; scan: string; gray: string; identicalWithinSeason: string }> = [];
      for (const season of Object.keys(SEASONS) as SeasonId[]) {
        selectedSeason = season;
        selectedQrColor = 'auto';
        const seasonReference = new Map<string, Uint8ClampedArray>();
        for (const species of SPECIES_ORDER) {
          selectedSpecies = species;
          scene.setPalette(selectedPalette());
          scene.setSpecies(SPECIES[species]);
          syncQrColorUi();
          redrawFlatTexture(false);
          await waitForRenderedFrame();
          const result = inspectOnscreen(links[0]!);
          pixelContext.clearRect(0, 0, pixelCanvas.width, pixelCanvas.height);
          pixelContext.drawImage(canvas, 0, 0);
          const pixels = pixelContext.getImageData(0, 0, pixelCanvas.width, pixelCanvas.height).data;
          const reference = seasonReference.get(season);
          const identical = !reference || pixels.every((value, index) => value === reference[index]);
          if (!reference) seasonReference.set(season, new Uint8ClampedArray(pixels));
          variants.push({ case: `${season} / ${species}`, color: activeQrColor().name, scan: result.pass ? 'PASS' : `FAIL: ${result.failed}`, gray: result.colorsPass ? 'PASS' : 'FAIL', identicalWithinSeason: identical ? 'PASS' : 'FAIL' });
        }
      }
      console.group('[Magic Tree QR scantest] Auto by season, identical across species');
      console.table(variants);
      console.groupEnd();
      scene.restoreCanvasSize();
    }
  } finally {
    scanDevRunning = false;
    selectedSeason = original.season;
    selectedSpecies = original.species;
    selectedQrColor = original.color;
    syncQrColorUi();
    if (original.qrText) {
      input.value = original.qrText;
      await build(original.qrText, true);
    } else input.value = original.input;
    scene?.setPalette(selectedPalette());
    scene?.setSpecies(SPECIES[selectedSpecies]);
    scene?.restoreCanvasSize();
  }
  console.table(rows);
  const passed = rows.filter((row) => row.full === 'PASS' && row.decode100 === 'PASS' && row.decode50 === 'PASS' && row.decode33 === 'PASS' && row.blur === 'PASS' && row.gray === 'PASS').length;
  console.log(`[Magic Tree QR scantest] ${passed}/${rows.length} color/link/size cases passed`);
  console.log('[Magic Tree QR scantest] Current dimensions:', scene?.getCanvasMetrics());
}

if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('scantest') === '1') {
  void runScanDevCheck();
} else if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('trees') === '1') {
  void import('./scene/treePreview').then(({ showTreePreview }) => showTreePreview());
} else {
  void build(DEFAULT_URL);
}

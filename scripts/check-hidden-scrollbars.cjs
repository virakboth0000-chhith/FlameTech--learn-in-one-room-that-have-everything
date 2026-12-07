/* DEV ONLY, remove before release: cross-page hidden-scrollbar browser audit. */
const fs = require('node:fs');
const path = require('node:path');
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('Browser audit not run: Playwright is not installed (no new dependency was added).');
  console.log('RESULT 0 scenarios executed; 0 PASS; 0 FAIL; BLOCKED before launch.');
  process.exit(2);
}

const baseURL = process.env.FLAMETECH_URL || 'http://127.0.0.1:5173';
const viewports = [
  { width: 1920, height: 1080, name: 'desktop' },
  { width: 390, height: 844, name: 'mobile' },
];
const themes = ['dark', 'light'];
const fixedPages = [
  { name: 'Room', path: '/home' },
  { name: 'FlameTech landing', path: '/' },
  { name: 'AI', path: '/ai' },
  { name: 'CodeJourney', path: '/codejourney' },
  { name: 'Playlist', path: '/playlist' },
  { name: 'TT', path: '/typing-practice' },
  { name: 'Reference', path: '/cheatsheet' },
  { name: 'Playground', path: '/playground' },
  { name: 'Skills roadmap', path: '/skills' },
  { name: 'Magic Tree QR', path: '/qr-code' },
];

function pickFiveCheatSheets() {
  const files = fs.readdirSync(path.join(__dirname, '..', 'referencelink'))
    .filter((file) => file.endsWith('.html')).sort();
  // Seeded shuffle makes the five-sheet sample random-looking and repeatable.
  let seed = (Date.now() ^ 0x5f3759df) >>> 0;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
  for (let i = files.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [files[i], files[j]] = [files[j], files[i]];
  }
  return files.slice(0, 5).map((file) => ({
    name: `Cheat sheet ${file}`,
    path: `/referencelink/${file}`,
    standalone: true,
  }));
}

async function measureDocument(frame) {
  return frame.evaluate(() => {
    const root = document.documentElement;
    const scroller = document.scrollingElement || root;
    return {
      scrollbarWidth: window.innerWidth - root.clientWidth,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
      scrollable: scroller.scrollHeight > scroller.clientHeight + 1,
      horizontalOverflow: root.scrollWidth > root.clientWidth,
      initialY: window.scrollY,
    };
  });
}

async function exerciseScrolling(frame) {
  return frame.evaluate(async () => {
    const root = document.documentElement;
    const docScroller = document.scrollingElement || root;
    const candidates = [
      docScroller,
      ...document.querySelectorAll('.mu-scroll, .mu-rail-pl, .sidebar, .toc-sidebar, #tree, #results, #editor, #console, #palList'),
    ];
    const scroller = candidates.find((node) => node && node.scrollHeight > node.clientHeight + 1);
    if (!scroller) return { scrollable: false, windowChanged: false, endKeyChanged: false, target: 'none' };

    const isDocument = scroller === docScroller || scroller === root || scroller === document.body;
    const position = () => isDocument ? window.scrollY : scroller.scrollTop;
    const scrollToBottom = () => isDocument
      ? window.scrollTo(0, docScroller.scrollHeight)
      : scroller.scrollTo(0, scroller.scrollHeight);
    const scrollToTop = () => isDocument ? window.scrollTo(0, 0) : scroller.scrollTo(0, 0);
    scrollToTop();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const before = position();
    scrollToBottom();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const afterScroll = position();
    const windowChanged = afterScroll > before;

    document.body.setAttribute('tabindex', '-1');
    document.body.focus({ preventScroll: true });
    scrollToTop();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const beforeEnd = position();
    scroller.setAttribute('data-ft-qa-scroll-target', 'true');
    if (!isDocument) scroller.setAttribute('tabindex', '0');
    return {
      scrollable: true,
      windowChanged,
      endKeyStart: beforeEnd,
      isDocument,
      target: isDocument ? 'document' : (scroller.id || scroller.className || scroller.tagName),
    };
  });
}

async function main() {
  if (!chromium) throw new Error('Playwright Chromium is unavailable.');
  const browser = await chromium.launch({ headless: true });
  const pages = [...fixedPages, ...pickFiveCheatSheets()];
  const failures = [];
  let passed = 0;
  let checked = 0;
  const screenshotDir = path.join(__dirname, '..', 'artifacts', 'scrollbar-qa');
  fs.mkdirSync(screenshotDir, { recursive: true });

  for (const viewport of viewports) {
    for (const theme of themes) {
      for (const target of pages) {
        checked += 1;
        const errors = [];
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1, isMobile: viewport.name === 'mobile', hasTouch: viewport.name === 'mobile' });
        await page.addInitScript((mode) => localStorage.setItem('flametech-theme', mode), theme);
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
        const url = `${baseURL}${target.path}${target.path.includes('?') ? '&' : '?'}theme=${theme}`;

        try {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(450);
          const shell = await measureDocument(page.mainFrame());
          let contentFrame = page.mainFrame();
          if (!target.standalone) {
            await page.waitForSelector('iframe.legacy-frame', { timeout: 10000 });
            contentFrame = page.frames().find((frame) => frame !== page.mainFrame()) || page.mainFrame();
          }
          const content = await measureDocument(contentFrame);
          const scrolling = await exerciseScrolling(contentFrame);
          let endKeyChanged = false;
          if (scrolling.scrollable) {
            const target = contentFrame.locator('[data-ft-qa-scroll-target="true"]');
            const before = await contentFrame.evaluate((isDocument) => isDocument
              ? window.scrollY
              : document.querySelector('[data-ft-qa-scroll-target="true"]').scrollTop, scrolling.isDocument);
            await target.press('End');
            await page.waitForTimeout(120);
            const after = await contentFrame.evaluate((isDocument) => isDocument
              ? window.scrollY
              : document.querySelector('[data-ft-qa-scroll-target="true"]').scrollTop, scrolling.isDocument);
            endKeyChanged = after > before;
          }

          const scrollableCheck = scrolling.scrollable || content.scrollable;
          const checks = {
            shellScrollbar: shell.scrollbarWidth === 0,
            contentScrollbar: content.scrollbarWidth === 0,
            contentScrollable: scrollableCheck,
            scrollMoves: scrolling.windowChanged,
            keyboardEnd: endKeyChanged,
            noHorizontalOverflow: !shell.horizontalOverflow && !content.horizontalOverflow,
            noConsoleErrors: errors.length === 0,
          };
          const ok = Object.values(checks).every(Boolean);
          if (ok) passed += 1;
          else failures.push({ page: target.name, viewport: viewport.name, theme, checks, errors: errors.slice(0, 3), content, scrolling });

          console.log(`${ok ? 'PASS' : 'FAIL'} ${target.name} ${viewport.name} ${theme} ${JSON.stringify({ shellWidth: shell.scrollbarWidth, shellScrollHeight: shell.scrollHeight, shellClientHeight: shell.clientHeight, shellScrollable: shell.scrollable, iframeWidth: content.scrollbarWidth, iframeScrollHeight: content.scrollHeight, iframeClientHeight: content.clientHeight, iframeScrollable: content.scrollable, activeScrollTarget: scrolling.target, targetScrollable: scrolling.scrollable, scrollMoves: scrolling.windowChanged, keyboardEnd: endKeyChanged, horizontal: !checks.noHorizontalOverflow, consoleErrors: errors.length })}`);

          if (viewport.name === 'desktop' && theme === 'dark' && ['Room', 'Magic Tree QR', 'Reference'].includes(target.name)) {
            const filename = target.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png';
            await page.screenshot({ path: path.join(screenshotDir, filename), fullPage: true });
          }
        } catch (error) {
          failures.push({ page: target.name, viewport: viewport.name, theme, error: error.message });
          console.log(`FAIL ${target.name} ${viewport.name} ${theme} ${error.message}`);
        } finally {
          await page.close();
        }
      }
    }
  }

  await browser.close();
  console.log(`RESULT ${passed}/${checked} PASS; ${checked - passed}/${checked} FAIL`);
  if (failures.length) {
    console.log(JSON.stringify(failures, null, 2));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

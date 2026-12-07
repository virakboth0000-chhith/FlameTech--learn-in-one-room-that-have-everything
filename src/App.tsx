import { useCallback, useEffect, useMemo, useState, type SyntheticEvent } from 'react';
import { defaultFilename, legacyPages, type LegacyPage } from './legacyPages';
import navigation from './navGroups.json';
import { musicEngine } from './musicEngine';
import MiniPlayer from './MiniPlayer';
import Taskbar, { pinMiniPlayer, pinPage } from './Taskbar';
import BooksLibrary from './BooksLibrary';
import SetTimer from './SetTimer';

const byFilename = new Map(legacyPages.map((page) => [page.filename.toLowerCase(), page]));
const byRoute = new Map(legacyPages.map((page) => [page.route, page]));
const routeByFilename = Object.fromEntries(
  legacyPages.map((page) => [page.filename.toLowerCase(), page.route]),
) as Record<string, string>;
routeByFilename['calendar.html'] = '/calendar';
const navigationRoutes = new Set(navigation.map((item) => item.route));
const navigationByRoute = new Map(navigation.map((item) => [item.route, item]));

const defaultPage = byFilename.get(defaultFilename.toLowerCase()) ?? legacyPages[0];

type NavigationMessage = {
  source?: string;
  type?: string;
  href?: string;
  route?: string;
  title?: string;
  x?: number;
  y?: number;
  spawned?: boolean;
};

const lightModePolish = `
<style id="flametech-light-mode-polish">
  .light-mode {
    --primary: #2563eb !important;
    --secondary: #14b8a6 !important;
    --dark: #ffffff !important;
    --darker: #f8fbff !important;
    --light: #172033 !important;
    --accent: #475569 !important;
    --bg-primary:
      radial-gradient(circle at 10% 0%, rgba(37, 99, 235, 0.1), transparent 32%),
      radial-gradient(circle at 88% 6%, rgba(20, 184, 166, 0.12), transparent 30%),
      linear-gradient(135deg, #ffffff 0%, #f3f8ff 48%, #f5fffc 100%) !important;
    --bg-secondary: rgba(255, 255, 255, 0.84) !important;
    --bg-card: rgba(255, 255, 255, 0.9) !important;
    --bg-card-hover: rgba(255, 255, 255, 0.96) !important;
    --text-primary: #172033 !important;
    --text-secondary: #5b6b7d !important;
    --text-accent: #0f766e !important;
    --border-primary: rgba(37, 99, 235, 0.16) !important;
    --border-secondary: rgba(20, 184, 166, 0.18) !important;
    --shadow-primary: rgba(15, 23, 42, 0.075) !important;
    --shadow-secondary: rgba(37, 99, 235, 0.14) !important;
  }

  body.light-mode {
    background: var(--bg-primary) !important;
    color: var(--text-primary) !important;
  }

  .light-mode body,
  .light-mode .hero::before {
    background: var(--bg-primary) !important;
  }

  .light-mode header {
    top: 0px !important;
    width: 100% !important;
    background: rgba(255, 255, 255, 0.84) !important;
    border: 1px solid rgba(255, 255, 255, 0.9) !important;
    border-bottom: 1px solid rgba(37, 99, 235, 0.12) !important;
    border-radius: 22px !important;
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.08) !important;
  }

  .light-mode .logo {
    color: var(--primary) !important;
    text-shadow: none !important;
  }

  .light-mode .logo i,
  .light-mode .section-title,
  .light-mode .resource-link,
  .light-mode .footer-column h3 {
    color: var(--secondary) !important;
  }

  .light-mode .nav-links a,
  .light-mode p,
  .light-mode li,
  .light-mode label,
  .light-mode .copyright {
    color: var(--text-secondary) !important;
  }

  .light-mode .nav-links a:hover,
  .light-mode .footer-column ul li a:hover {
    color: var(--primary) !important;
  }

  .light-mode .hero h1,
  .light-mode .section-title {
    text-shadow: none !important;
  }

  .light-mode .hero p {
    color: #516277 !important;
  }

  .light-mode .search-box {
    background: rgba(255, 255, 255, 0.82) !important;
    border: 1px solid rgba(37, 99, 235, 0.13) !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 8px 22px rgba(15, 23, 42, 0.045) !important;
  }

  .light-mode input,
  .light-mode textarea,
  .light-mode select {
    background: rgba(255, 255, 255, 0.9) !important;
    border-color: rgba(37, 99, 235, 0.14) !important;
    color: #172033 !important;
  }

  .light-mode input::placeholder,
  .light-mode textarea::placeholder {
    color: #94a3b8 !important;
  }

  .light-mode .ai-card,
  .light-mode .language-card,
  .light-mode .platform-card,
  .light-mode .resource-card,
  .light-mode .shortcut-card,
  .light-mode .add-shortcut-btn,
  .light-mode .contribution-info,
  .light-mode .contribution-form,
  .light-mode .faq-item,
  .light-mode .tool-card,
  .light-mode .feature-card,
  .light-mode .task-card,
  .light-mode .goal-card,
  .light-mode .settings-card,
  .light-mode .modal-content {
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(249, 252, 255, 0.9)) !important;
    border: 1px solid rgba(37, 99, 235, 0.1) !important;
    box-shadow: 0 14px 34px rgba(15, 23, 42, 0.07) !important;
    color: var(--text-primary) !important;
  }

  .light-mode .ai-card:hover,
  .light-mode .language-card:hover,
  .light-mode .platform-card:hover,
  .light-mode .resource-card:hover,
  .light-mode .shortcut-card:hover,
  .light-mode .tool-card:hover,
  .light-mode .feature-card:hover {
    border-color: rgba(20, 184, 166, 0.28) !important;
    box-shadow: 0 20px 46px rgba(37, 99, 235, 0.1) !important;
  }

  .light-mode .ai-info h3,
  .light-mode .language-card h3,
  .light-mode .resource-card h3,
  .light-mode .platform-card h3,
  .light-mode .shortcut-name,
  .light-mode .faq-question,
  .light-mode .highlight {
    color: #1d4ed8 !important;
  }

  .light-mode .ai-info p,
  .light-mode .language-card p,
  .light-mode .resource-card p,
  .light-mode .platform-card p,
  .light-mode .shortcut-url,
  .light-mode .comparison-feature p {
    color: #617185 !important;
  }

  .light-mode .ai-category,
  .light-mode .category-tab {
    background: rgba(20, 184, 166, 0.09) !important;
    border-color: rgba(20, 184, 166, 0.18) !important;
    color: #0f766e !important;
  }

  .light-mode .btn,
  .light-mode .ai-link,
  .light-mode .submit-btn,
  .light-mode .compare-btn,
  .light-mode .modal-btn.btn-save {
    background: linear-gradient(135deg, #2563eb, #14b8a6) !important;
    border-color: transparent !important;
    color: #ffffff !important;
    box-shadow: 0 12px 26px rgba(37, 99, 235, 0.18) !important;
  }

  .light-mode .btn-secondary,
  .light-mode .btn-cancel {
    background: rgba(255, 255, 255, 0.78) !important;
    border-color: rgba(37, 99, 235, 0.2) !important;
    color: #1d4ed8 !important;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.055) !important;
  }

  .light-mode .theme-toggle {
    background: linear-gradient(135deg, #ffffff, #edf7ff) !important;
    border: 1px solid rgba(37, 99, 235, 0.14) !important;
    color: #2563eb !important;
    box-shadow: 0 14px 30px rgba(15, 23, 42, 0.1) !important;
  }

  .light-mode footer {
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.8), #eef7ff) !important;
    border-top: 1px solid rgba(37, 99, 235, 0.12) !important;
  }

  .light-mode .social-links a {
    background: #ffffff !important;
    color: #1d4ed8 !important;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.06) !important;
  }

  .light-mode .social-links a:hover {
    background: var(--primary) !important;
    color: #ffffff !important;
  }

  @media (max-width: 768px) {
    .light-mode header {
      top: 8px !important;
      width: calc(100% - 16px) !important;
      margin: 0 8px !important;
      border-radius: 18px !important;
    }

    .light-mode .nav-links.active {
      background: rgba(255, 255, 255, 0.96) !important;
      box-shadow: 0 18px 42px rgba(15, 23, 42, 0.12) !important;
    }
  }
</style>
<link rel="stylesheet" href="/flametech-light-mode.css" />`;

function resolvePage(pathname: string): LegacyPage {
  const decodedPath = decodeURIComponent(pathname);
  if (decodedPath === '/' || decodedPath === '') {
    return defaultPage;
  }

  const routeMatch = byRoute.get(decodedPath);
  if (routeMatch) {
    return routeMatch;
  }

  const filename = decodedPath.replace(/^\/+/, '').toLowerCase();
  return byFilename.get(filename) ?? defaultPage;
}

function labelForRoute(route: string) {
  return navigationByRoute.get(route)?.label;
}

function toAppHref(rawHref: string): string | null {
  if (!rawHref || rawHref.startsWith('#')) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(rawHref, window.location.origin);
  } catch {
    return null;
  }

  if (url.origin !== window.location.origin) {
    return null;
  }

  if (url.pathname.replace(/\/$/, '') === '/books') {
    return `/books${url.hash}`;
  }

  if (url.pathname.replace(/\/$/, '') === '/set-timer') {
    return `/set-timer${url.hash}`;
  }

  const normalizedPath = url.pathname.replace(/\/$/, '') || '/';
  if (navigationRoutes.has(normalizedPath)) {
    return `${normalizedPath}${url.hash}`;
  }

  const filename = decodeURIComponent(url.pathname.split('/').pop() ?? '').toLowerCase();
  const route = routeByFilename[filename];
  if (!route) {
    return null;
  }

  return `${route}${url.hash}`;
}


const responsivePolish = `
<style id="flametech-responsive-polish">
  html, body {
    width: 100% !important;
    max-width: 100% !important;
    min-width: 0 !important;
    overflow-x: hidden !important;
  }
  body {
    min-height: 100dvh !important;
  }
  img, video, iframe, canvas, svg {
    max-width: 100%;
  }
  .container {
    width: min(92%, 1400px) !important;
    max-width: 1400px !important;
    margin-left: auto !important;
    margin-right: auto !important;
    padding-left: 16px !important;
    padding-right: 16px !important;
    box-sizing: border-box !important;
  }
  header, nav, main, section, footer {
    max-width: 100% !important;
  }
  nav {
    min-width: 0 !important;
  }
  .nav-links {
    min-width: 0 !important;
  }
  input, textarea, select, button {
    max-width: 100%;
  }
  table {
    max-width: 100%;
  }

  @media (min-width: 769px) {
    body {
      font-size: clamp(14px, 0.15vw + 13px, 16px);
    }
    .container {
      width: min(92%, 1400px) !important;
    }
  }

  @media (max-width: 1100px) {
    .container {
      width: min(94%, 1100px) !important;
    }
    .nav-links li {
      margin-left: 14px !important;
    }
    .nav-links a {
      font-size: 14px !important;
    }
  }

  @media (max-width: 768px) {
    .container {
      width: calc(100% - 20px) !important;
      max-width: none !important;
      padding-left: 10px !important;
      padding-right: 10px !important;
    }
    header {
      width: 100% !important;
      max-width: 100% !important;
      border-radius: 16px !important;
    }
    nav {
      width: 100% !important;
      gap: 8px !important;
    }
    .logo {
      font-size: clamp(20px, 6vw, 26px) !important;
      white-space: nowrap !important;
    }
    .nav-links {
      max-width: 100vw !important;
      overflow-x: auto !important;
    }
    .hero {
      padding-top: 64px !important;
    }
    .hero h1 {
      font-size: clamp(2rem, 9vw, 3.2rem) !important;
      white-space: normal !important;
      width: auto !important;
    }
    .hero p {
      font-size: clamp(0.95rem, 3.5vw, 1.15rem) !important;
    }
    .grid, .cards-grid, .shortcuts-container {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)) !important;
    }
    .cta-buttons {
      flex-wrap: wrap !important;
    }
  }

  @media (max-width: 480px) {
    .container {
      width: calc(100% - 12px) !important;
      padding-left: 6px !important;
      padding-right: 6px !important;
    }
    .hero {
      padding-top: 48px !important;
      padding-bottom: 32px !important;
    }
    .hero h1 {
      font-size: clamp(1.75rem, 11vw, 2.5rem) !important;
      letter-spacing: -0.02em !important;
    }
    .btn {
      max-width: 100% !important;
    }
  }
</style>`;

function buildTaskbarBridge(routeMap: Record<string, string>) {
  return `
<script>
(function () {
  var routeMap = ${JSON.stringify(routeMap)};
  var shellOrigin = parent.location.origin;

  function routeFromHref(rawHref) {
    if (!rawHref || rawHref.charAt(0) === '#') return null;
    try {
      var url = new URL(rawHref, shellOrigin);
      if (url.origin !== shellOrigin) return null;
      var normalizedPath = url.pathname.replace(/\\/$/, '') || '/';
      if (normalizedPath === '/books' || normalizedPath === '/set-timer') return normalizedPath;
      var nav = window.FT_NAV_GROUPS || [];
      for (var i = 0; i < nav.length; i++) {
        if (nav[i].route === normalizedPath) return normalizedPath;
      }
      var filename = decodeURIComponent(url.pathname.split('/').pop() || '').toLowerCase();
      return routeMap[filename] || null;
    } catch (_) {
      return null;
    }
  }

  function labelForAnchor(anchor, route) {
    var nav = window.FT_NAV_GROUPS || [];
    for (var i = 0; i < nav.length; i++) {
      if (nav[i].route === route) return nav[i].label;
    }
    var text = (anchor.getAttribute('aria-label') || anchor.innerText || anchor.title || '').trim().replace(/\\s+/g, ' ');
    if (text && text !== 'Learning-Path') return text;
    var known = {
      '/': 'FlameTech',
      '/home': 'Home',
      '/ai': 'Cinder',
      '/calendar': 'Calendar',
      '/codejourney': 'CodeJourney',
      '/development': 'Developer',
      '/typing-practice': 'Typing Practice',
      '/cheatsheet': 'Reference',
      '/login': 'Login',
      '/learning-plan': 'Learning Plan',
      '/ai-tool': 'AI Directory',
      '/qr-code': 'QR Code',
      '/playlist': 'Playlist',
      '/playground': 'Playground',
      '/snippets': 'Snippets',
      '/skills': 'Skills',
      '/progress': 'Progress',
      '/about': 'About',
      '/backup': 'Backup',
      '/settings': 'Settings'
    };
    return known[route] || 'Page';
  }

  document.addEventListener('contextmenu', function (event) {
    var target = event.target;
    var anchor = target && target.closest ? target.closest('a[href]') : null;
    if (!anchor) return;
    var route = routeFromHref(anchor.getAttribute('href'));
    if (!route) return;

    event.preventDefault();
    parent.postMessage({
      source: 'flametech-taskbar',
      type: 'contextmenu',
      route: route,
      title: labelForAnchor(anchor, route),
      x: event.clientX,
      y: event.clientY
    }, shellOrigin);
  });
}());
</script>`;
}

function buildSrcDoc(page: LegacyPage, hash: string): string {
  const routeMap = JSON.stringify(routeByFilename);
  const currentHash = JSON.stringify(hash);
  const navConfig = `<script>window.FT_NAV_GROUPS=${JSON.stringify(navigation)};window.FT_CURRENT_ROUTE=${JSON.stringify(page.route)};</script>`;
  const themePlacement = `
<style id="flametech-global-theme-placement">
  /* Keep the theme control in the same place on every FlameTech page. */
  header > nav,
  header > .container > nav {
    display: flex !important;
    align-items: center !important;
    width: 100% !important;
  }
  header .ft-theme-host {
    display: flex !important;
    align-items: center !important;
    justify-content: flex-end !important;
    gap: 10px !important;
    margin-left: auto !important;
    flex: 0 0 auto !important;
    order: 9999 !important;
  }
  header .ft-theme-host .theme-toggle,
  header > nav > button.theme-toggle,
  header > .container > nav > button.theme-toggle {
    position: static !important;
    inset: auto !important;
    transform: none !important;
    width: 42px !important;
    height: 42px !important;
    min-width: 42px !important;
    min-height: 42px !important;
    margin: 0 !important;
    padding: 0 !important;
    border-radius: 50% !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    flex: 0 0 42px !important;
    cursor: pointer !important;
    z-index: 1100 !important;
  }
  header .ft-theme-host .theme-toggle {
    background: rgba(255,255,255,.05) !important;
    border: 1px solid rgba(255,255,255,.16) !important;
    color: var(--secondary, #05d9e8) !important;
    box-shadow: 0 8px 22px rgba(0,0,0,.12) !important;
  }
  body.light-mode header .ft-theme-host .theme-toggle {
    background: rgba(255,255,255,.72) !important;
    border: 1px solid rgba(95,143,63,.22) !important;
    color: #4f7f32 !important;
    box-shadow: 0 8px 22px rgba(15,23,42,.08) !important;
  }
  header .ft-theme-host .theme-toggle:hover {
    transform: translateY(-1px) !important;
    box-shadow: 0 10px 26px rgba(15,23,42,.14) !important;
  }
  header .ft-theme-host .theme-toggle i {
    font-size: 18px !important;
    line-height: 1 !important;
  }
  @media (max-width: 768px) {
    header .ft-theme-host .theme-toggle {
      width: 38px !important;
      height: 38px !important;
      min-width: 38px !important;
      min-height: 38px !important;
      flex-basis: 38px !important;
    }
    header .ft-theme-host .theme-toggle i { font-size: 16px !important; }
  }

  /* A few legacy pages have no nav element; keep their toggle in the header corner. */
  header.ft-header-no-nav {
    position: relative !important;
  }
  header.ft-header-no-nav .ft-theme-host {
    position: absolute !important;
    top: 50% !important;
    right: 24px !important;
    transform: translateY(-50%) !important;
    margin: 0 !important;
  }
</style>`;

  const themePlacementScript = `
<script>
(function () {
  function placeThemeToggle() {
    var toggle = document.querySelector('button.theme-toggle#themeToggle, button.theme-toggle, .theme-toggle[id="themeToggle"]');
    if (!toggle || toggle.tagName.toLowerCase() !== 'button') return;

    var header = toggle.closest('header') || document.querySelector('header');
    if (!header) return;

    var nav = header.querySelector('nav');
    var host = header.querySelector('.ft-theme-host');
    if (!host) {
      host = document.createElement('div');
      host.className = 'ft-theme-host';
      host.setAttribute('aria-label', 'Theme controls');
    }

    /* If the toggle is already in the correct host, keep it there. */
    if (toggle.parentElement !== host) {
      host.appendChild(toggle);
    }

    if (nav) {
      /* Put the host at the far right, after navigation/search controls. */
      nav.appendChild(host);
    } else {
      header.classList.add('ft-header-no-nav');
      header.appendChild(host);
    }

    

    /* The old mobile hamburger remains visible, but the theme control stays
       in the same right-side header position on every page. */
    toggle.classList.add('ft-global-theme-toggle');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', placeThemeToggle, { once: true });
  } else {
    placeThemeToggle();
  }
}());
</script>`;

  const bridge = `
<script>
(function () {
  var routeMap = ${routeMap};
  var shellOrigin = parent.location.origin;
  function toAppHref(rawHref) {
    if (!rawHref || rawHref.charAt(0) === '#') return null;
    var url;
    try { url = new URL(rawHref, shellOrigin); } catch (error) { return null; }
    if (url.origin !== shellOrigin) return null;
    if (url.pathname.replace(/\\/$/, '') === '/books') return '/books' + url.hash;
    if (url.pathname.replace(/\\/$/, '') === '/set-timer') return '/set-timer' + url.hash;
    var normalizedPath = url.pathname.replace(/\\/$/, '') || '/';
    var nav = window.FT_NAV_GROUPS || [];
    for (var i = 0; i < nav.length; i++) {
      if (nav[i].route === normalizedPath) return normalizedPath + url.hash;
    }
    var parts = url.pathname.split('/');
    var filename = decodeURIComponent(parts[parts.length - 1] || '').toLowerCase();
    var route = routeMap[filename];
    return route ? route + url.hash : null;
  }
  document.addEventListener('click', function (event) {
    parent.postMessage({ source: 'flametech-taskbar', type: 'dismiss' }, shellOrigin);
    var anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    var target = anchor.getAttribute('target');
    if (target && target !== '_self') return;
    var nextHref = toAppHref(anchor.getAttribute('href'));
    if (!nextHref) return;
    event.preventDefault();
    parent.postMessage({ source: 'flametech-react', type: 'navigate', href: nextHref }, shellOrigin);
  });
  var hash = ${currentHash};
  if (hash) {
    requestAnimationFrame(function () {
      var node = document.getElementById(hash.slice(1));
      if (node && node.scrollIntoView) node.scrollIntoView();
    });
  }
}());
</script>`;

  const magicTreeThemePolish = page.filename.toLowerCase() === 'hj.html' ? `
<style id="magic-tree-theme-polish">
  :root{--mt-canvas-bg:#0b1220;--mt-canvas-border:rgba(255,255,255,.06);--mt-frame-line:rgba(255,255,255,.14);--mt-chip-bg:rgba(11,18,32,.85);--mt-chip-text:#e7eef7;--mt-chip-border:rgba(255,255,255,.10);--mt-label-text:#9fb3c8}
  body.light-mode{--mt-canvas-bg:#e6f0ea;--mt-canvas-border:rgba(16,24,40,.10);--mt-frame-line:rgba(16,24,40,.14);--mt-chip-bg:rgba(255,255,255,.92);--mt-chip-text:#1b2a3a;--mt-chip-border:rgba(16,24,40,.12);--mt-label-text:#4a5c6a}
  .view{background:var(--mt-canvas-bg)!important;border-color:var(--mt-canvas-border)!important}
  .canvas-host{outline-color:var(--mt-frame-line)!important}
  .hint{background:var(--mt-chip-bg)!important;color:var(--mt-chip-text)!important;border-color:var(--mt-chip-border)!important}
  .field label,.legend,.fine,.tip{color:var(--mt-label-text)!important}
  .status{background:#1c3a2f;color:#69e5a9;border:1px solid var(--mt-chip-border)}
  body.light-mode .view{box-shadow:0 10px 30px rgba(16,24,40,.10)!important}
  body.light-mode .status{background:#dcefe3;color:#185b3b}
  .status[data-state=error]{background:#48292b;color:#ffc1b5}
  body.light-mode .status[data-state=error]{background:#fde8e7;color:#8b1e1e}
  .fallback{background:var(--mt-canvas-bg)!important}
</style>` : '';
  const withBase = page.html.replace(/<head(.*?)>/i, '<head$1><base href="/">');
  const scrollbarCssHref = new URL('flametech-scrollbar.css', window.location.href).href;
  const scrollbarCssLink = /href=["'][^"']*flametech-scrollbar\.css["']/i.test(page.html)
    ? ''
    : `<link rel="stylesheet" href="${scrollbarCssHref}">`;
  const injectedHead = `${scrollbarCssLink}${responsivePolish}${lightModePolish}${themePlacement}${magicTreeThemePolish}${navConfig}`;
  const withLightModePolish = withBase.includes('</head>')
    ? withBase.replace('</head>', `${injectedHead}</head>`)
    : `${injectedHead}${withBase}`;

  const magicTreeThemeTest = page.filename.toLowerCase() === 'hj.html' ? `
<script>
/* DEV ONLY, remove before release: forward ?theme=light|dark into the Magic Tree iframe. */
(function(){try{var host=window.parent.location.hostname;var dev=/^(localhost|127\\.0\\.0\\.1)$/.test(host)||host.endsWith('.devtunnels.ms');var value=new URLSearchParams(window.parent.location.search).get('theme');if(dev&&(value==='light'||value==='dark')){document.body.dataset.mtForcedTheme=value;document.body.classList.toggle('light-mode',value==='light')}}catch(_){}}());
</script>` : '';
  const finalScripts = `${themePlacementScript}${magicTreeThemeTest}${bridge}${buildTaskbarBridge(routeByFilename)}`;
  return withLightModePolish.includes('</body>')
    ? withLightModePolish.replace('</body>', `${finalScripts}</body>`)
    : `${withLightModePolish}${finalScripts}`;
}

export default function App() {
  const [locationKey, setLocationKey] = useState(() => `${window.location.pathname}${window.location.hash}`);
  const [isLightShell, setIsLightShell] = useState(
    () => (localStorage.getItem('flametech-theme') || 'light') === 'light',
  );

  const [taskbarMenu, setTaskbarMenu] = useState<{ route: string; title: string; x: number; y: number } | null>(null);

  // Shared by popstate, the iframe-click bridge, and the mini-player's
  // "open playlist" button — moves the SPA to a new route without ever
  // doing a real top-level page load (which would kill the music engine).
  const navigate = useCallback((nextHref: string) => {
    if (`${window.location.pathname}${window.location.hash}` !== nextHref) {
      window.history.pushState(null, '', nextHref);
    }
    setLocationKey(`${window.location.pathname}${window.location.hash}`);
  }, []);

  const openTaskbarPage = useCallback((route: string) => {
    navigate(route);
    setTaskbarMenu(null);
  }, [navigate]);

  useEffect(() => {
    // Lets the shared Mini Cinder widget ("open full Cinder") move the SPA.
    const w = window as unknown as { __ftNavigate?: (href: string) => void };
    w.__ftNavigate = navigate;
    return () => { delete w.__ftNavigate; };
  }, [navigate]);

  useEffect(() => {
    // The actual YouTube player lives here, in the persistent shell — never
    // inside the disposable per-page iframe — so it survives navigation.
    musicEngine.init('ft-player-engine-host');
  }, []);

  useEffect(() => {
    const handlePopState = () => setLocationKey(`${window.location.pathname}${window.location.hash}`);
    const handleMessage = (event: MessageEvent<NavigationMessage>) => {
      if (event.origin !== window.location.origin) {
        return;
      }
      if (event.data?.source === 'flametech-react' && event.data.type === 'navigate' && event.data.href) {
        navigate(event.data.href);
        return;
      }
      if (event.data?.source === 'flametech-taskbar' && event.data.type === 'dismiss') {
        setTaskbarMenu(null);
        return;
      }
      if (
        event.data?.source === 'flametech-taskbar' &&
        event.data.type === 'contextmenu' &&
        event.data.route &&
        event.data.title
      ) {
        const maxX = Math.max(8, window.innerWidth - 190);
        const maxY = Math.max(8, window.innerHeight - 92);
        setTaskbarMenu({
          route: event.data.route,
          title: event.data.title,
          x: Math.min(Math.max(8, event.data.x ?? 0), maxX),
          y: Math.min(Math.max(8, event.data.y ?? 0), maxY),
        });
      }
    };
    // Legacy pages set/read 'flametech-theme' on their own document's
    // localStorage. The 'storage' event fires on *other* same-origin
    // documents when that happens, so the persistent shell (and the
    // mini-player riding on top of it) can pick up the theme too.
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'flametech-theme') {
        setIsLightShell((event.newValue || 'light') === 'light');
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
    };
  }, [navigate]);

  useEffect(() => {
    const closeMenu = () => setTaskbarMenu(null);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, []);

  const currentPage = resolvePage(window.location.pathname);
  const srcDoc = useMemo(() => buildSrcDoc(currentPage, window.location.hash), [currentPage, locationKey]);
  const currentRoute = window.location.pathname.replace(/\/$/, '') || '/';
  const pageLabel = labelForRoute(currentRoute);

  useEffect(() => {
    document.title = pageLabel ? `${pageLabel} | FlameTech` : currentPage.title;
  }, [currentPage.title, pageLabel]);

  const handleCalendarFrameLoad = useCallback((event: SyntheticEvent<HTMLIFrameElement>) => {
    const frameDocument = event.currentTarget.contentDocument;
    if (!frameDocument) return;
    frameDocument.addEventListener('click', (clickEvent) => {
      const target = clickEvent.target;
      const anchor = target instanceof Element ? target.closest('a[href]') : null;
      if (!anchor) return;
      const href = toAppHref(anchor.getAttribute('href') || '');
      if (!href) return;
      clickEvent.preventDefault();
      navigate(href);
    }, { capture: true });
  }, [navigate]);

  if (!currentPage) {
    return (
      <>
        <main className="missing-page">
          <div>
            <h1>Page not found</h1>
            <p>FlameTech could not find that page.</p>
          </div>
        </main>
      </>
    );
  }

  return (
    <div className={`app-root${isLightShell ? ' light-mode-shell' : ''}`}>
      <main className="app-shell">
        {currentRoute === '/set-timer' ? (
          <SetTimer onClose={() => navigate('/home')} />
        ) : currentRoute === '/books' ? (
          <BooksLibrary onClose={() => navigate('/home')} />
        ) : currentRoute === '/calendar' ? (
          <iframe
            key={locationKey}
            className="legacy-frame"
            src="/calendar.html"
            title="Calendar"
            onLoad={handleCalendarFrameLoad}
          />
        ) : (
          <iframe key={locationKey} className="legacy-frame" scrolling="yes" srcDoc={srcDoc} title={pageLabel || currentPage.title} />
        )}
      </main>
      {/* Hidden host for the actual YouTube player — kept outside the iframe
          on purpose, so it's never destroyed when the iframe is swapped. */}
      <div id="ft-player-engine-host" style={{ position: 'fixed', width: 0, height: 0, overflow: 'hidden' }} />
      <MiniPlayer
        hidden={currentRoute === '/playlist'}
        onOpenPlaylist={() => navigate('/playlist')}
        onCloseToTaskbar={(title) => pinMiniPlayer(title)}
      />

      {taskbarMenu && (
        <div
          className="ft-taskbar-context"
          style={{ left: taskbarMenu.x, top: taskbarMenu.y }}
          role="menu"
          onMouseDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              pinPage({ type: 'page', route: taskbarMenu.route, title: taskbarMenu.title });
              setTaskbarMenu(null);
            }}
          >
            <i className="fas fa-thumbtack" />
            Pin to taskbar
          </button>
        </div>
      )}

      <Taskbar
        currentRoute={currentRoute}
        onNavigate={openTaskbarPage}
        onOpenMiniPlayer={() => window.dispatchEvent(new CustomEvent('flametech-open-miniplayer'))}
      />
    </div>
  );
}

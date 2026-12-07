import React from 'react';

const entries = {
  HTML: { badge: 'HTML' }, CSS: { badge: 'CSS' }, JavaScript: { badge: 'JS' }, XML: { badge: 'XML' },
  Python: { badge: 'PY' }, Java: { badge: 'JV' }, C: { badge: 'C' }, 'C++': { badge: 'C++' }, 'C#': { badge: 'C#' },
  PHP: { badge: 'PHP' }, R: { badge: 'R' }, Kotlin: { badge: 'KT' }, Go: { badge: 'GO' }, jQuery: { badge: 'JQ' },
  React: { badge: 'RE' }, Angular: { badge: 'NG' }, 'Bootstrap 5': { badge: 'B5' }, 'Bootstrap 4': { badge: 'B4' },
  'Bootstrap 3': { badge: 'B3' }, Sass: { badge: 'SA' }, 'Node.js': { badge: 'NJ' }, Django: { badge: 'DJ' },
  TypeScript: { badge: 'TS' }, SQL: { badge: 'SQL' }, MySQL: { badge: 'MY' }, MongoDB: { badge: 'MG' },
  'Data Science': { badge: 'DS' }, Statistics: { badge: 'ST' }, AI: { badge: 'AI' }, 'Cyber Security': { badge: 'CY' },
  'JavaScript Reference': { badge: 'JS' }, 'CSS Reference': { badge: 'CSS' }, Colors: { badge: 'CO' },
  'Character Sets': { badge: 'CH' }, 'Browser Stats': { badge: 'BR' }, Excel: { badge: 'EX' },
  'Google Sheets': { badge: 'GS' }, Graphics: { badge: 'GR' }, AppML: { badge: 'AM' }, AWS: { badge: 'AWS' },
  ASP: { badge: 'ASP' }, Git: { badge: 'GI' },
};

export const normalizeLangName = (name) => String(name ?? '').trim().toLocaleLowerCase();
export const LANG_ICONS = Object.fromEntries(
  Object.entries(entries).map(([name, icon]) => [normalizeLangName(name), icon]),
);

// Populated as real self-hosted SVGs are added; contrast styles stay centralized here.
export const DARK_LOGOS = new Set();
export const LIGHT_LOGOS = new Set();

function badgeFor(name, size) {
  const icon = LANG_ICONS[normalizeLangName(name)];
  const text = icon?.badge || '</>';
  return React.createElement('span', {
    className: 'lang-icon-fallback',
    style: { width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.27)) },
    'aria-hidden': true,
  }, text);
}

export function renderLangIcon(name, size = 36) {
  const key = normalizeLangName(name);
  const icon = LANG_ICONS[key];
  if (!icon) {
    console.warn(`[CodeJourney] Missing language icon mapping: ${String(name)}`);
    return badgeFor(name, size);
  }
  if (icon.badge) return badgeFor(name, size);

  const fallback = badgeFor(name, size);
  return React.createElement('span', { className: 'lang-icon-wrap', style: { width: size, height: size } },
    React.createElement('img', {
      className: `lang-icon${DARK_LOGOS.has(key) ? ' needs-light-tile' : ''}${LIGHT_LOGOS.has(key) ? ' needs-dark-tile' : ''}`,
      src: `/icons/lang/${icon.src}.svg`,
      width: size,
      height: size,
      alt: '',
      onError: (event) => {
        event.currentTarget.hidden = true;
        const fallbackElement = event.currentTarget.nextElementSibling;
        if (fallbackElement) fallbackElement.hidden = false;
      },
    }),
    React.cloneElement(fallback, { hidden: true }),
  );
}

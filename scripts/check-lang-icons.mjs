import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const page = readFileSync(resolve(root, 'codejourney.html'), 'utf8');
const mapMatch = page.match(/const LANG_ICONS = (\{[\s\S]*?\});\nconst DARK_LOGOS/);
if (!mapMatch) throw new Error('Could not find LANG_ICONS in codejourney.html');
const icons = JSON.parse(mapMatch[1].replace(/([{,]\s*)(badge|src)\s*:/g, '$1"$2":'));
const cards = [...page.matchAll(/<a class="trail-card"[^>]*data-name="([^"]+)"[\s\S]*?<h3 class="trail-name">([^<]+)<\/h3>/g)];
let logos = 0;
let badges = 0;
let exactlyOne = 0;
let failures = 0;

for (const [, cardKey, name] of cards) {
  const key = cardKey.trim().toLowerCase();
  const mapping = icons[key];
  const iconCount = mapping?.src ? 1 : mapping?.badge ? 1 : 0;
  if (iconCount !== 1) {
    console.log(`FAIL: ${name}: ${iconCount} icons`);
    failures++;
  } else {
    exactlyOne++;
  }

  if (mapping?.src) {
    const file = resolve(root, 'public/icons/lang', `${mapping.src}.svg`);
    if (existsSync(file) && statSync(file).size > 0) {
      console.log(`PASS ${name}: ${mapping.src}.svg`);
      logos++;
    } else {
      console.log(`FAIL ${name}: missing or empty ${mapping.src}.svg`);
      failures++;
    }
  } else if (mapping?.badge) {
    console.log(`BADGE ${name}: ${mapping.badge}`);
    badges++;
  } else {
    console.log(`FAIL ${name}: no logo or fallback mapping`);
    failures++;
  }
}

console.log(`${cards.length} cards: ${exactlyOne} with exactly one icon`);
if (failures) process.exitCode = 1;

import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOPIC_META, allTopicIds } from '../src/data/topics.js';
import { LANG_ICONS, normalizeLangName } from '../src/lib/langIcons.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
let logos = 0;
let badges = 0;
let failures = 0;

for (const id of allTopicIds()) {
  const name = TOPIC_META[id].name;
  const mapping = LANG_ICONS[normalizeLangName(name)];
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

console.log(`${allTopicIds().length} cards: ${logos} logos, ${badges} badges, ${failures} failures`);
if (failures) process.exitCode = 1;

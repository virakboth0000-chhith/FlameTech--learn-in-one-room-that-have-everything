// Adds the "+" (add to taskbar) script to every HTML page in the project.
// Safe to run again after you add new pages:   node scripts/add-taskbar-button.cjs
// Then rebuild the bundled pages:              node scripts/generate-legacy-pages.cjs
const fs = require('fs');
const path = require('path');

const root = process.cwd();
const SCRIPT_TAG = '<script src="/ft-taskbar-add.js" defer></script>';
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.agents', 'cinder-chat', 'codejourney', 'cinder-proxy']);

// The Vite shell itself (it owns the taskbar) is not a page you pin.
const SKIP_FILES = new Set([path.join(root, 'index.html')]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (entry.name.toLowerCase().endsWith('.html')) {
      const full = path.join(dir, entry.name);
      if (!SKIP_FILES.has(full)) out.push(full);
    }
  }
  return out;
}

// Cheat-sheet icons: same initials + colour the cards use on reference.html
function loadCheatSheetIcons() {
  const ref = fs.readFileSync(path.join(root, 'reference.html'), 'utf8');
  const posts = JSON.parse(ref.match(/const POSTS = (\[[\s\S]*?\]);/)[1]);
  const start = ref.indexOf('function bgToColor');
  const end = ref.indexOf('let activeCategory');
  const helpers = new Function(`${ref.slice(start, end)}; return { bgToColor, initials };`)();
  const bySlug = new Map();
  for (const p of posts) {
    bySlug.set(p.slug, { title: p.title, badge: helpers.initials(p.title), color: helpers.bgToColor(p.background) });
  }
  return bySlug;
}

const icons = loadCheatSheetIcons();
let scriptAdded = 0;
let metaAdded = 0;
let alreadyDone = 0;

for (const file of walk(root)) {
  let html = fs.readFileSync(file, 'utf8');
  let changed = false;

  if (!html.includes('ft-taskbar-add.js')) {
    const bodyEnd = html.toLowerCase().lastIndexOf('</body>');
    const htmlEnd = html.toLowerCase().lastIndexOf('</html>');
    const at = bodyEnd !== -1 ? bodyEnd : htmlEnd;
    html = at !== -1
      ? `${html.slice(0, at)}${SCRIPT_TAG}\n${html.slice(at)}`
      : `${html}\n${SCRIPT_TAG}\n`;
    scriptAdded += 1;
    changed = true;
  }

  const rel = path.relative(root, file).split(path.sep).join('/');
  if (rel.startsWith('referencelink/') && !html.includes('name="ft-taskbar"')) {
    const info = icons.get(path.basename(file, '.html'));
    if (info) {
      const content = JSON.stringify(info).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      const meta = `<meta name="ft-taskbar" content="${content}">`;
      const headEnd = html.toLowerCase().indexOf('</head>');
      if (headEnd !== -1) {
        html = `${html.slice(0, headEnd)}  ${meta}\n${html.slice(headEnd)}`;
        metaAdded += 1;
        changed = true;
      }
    }
  }

  if (changed) fs.writeFileSync(file, html);
  else alreadyDone += 1;
}

console.log(`+ script added to ${scriptAdded} pages, cheat-sheet icon meta added to ${metaAdded}, already up to date: ${alreadyDone}`);

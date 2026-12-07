const fs = require('fs');
const path = require('path');

const pages = [
  'Flametech.html',
  'h.html',
  'AI.html',
  'dev.html',
  'codejourney.html',
  'reference.html',
  'TT.html',
  'l-r.html',
  'g.html',
  'Tool.html',
  'hj.html',
  'setting.html',
  'playlist.html',
  'playground.html',
  'snippets.html',
  'skills.html',
  'progress.html',
  'about.html',
  'backup.html',
];

const routes = {
  'Flametech.html': '/',
  'h.html': '/home',
  'AI.html': '/ai',
  'dev.html': '/development',
  'codejourney.html': '/codejourney',
  'reference.html':'/cheatsheet',
  'TT.html': '/typing-practice',
  'l-r.html': '/login',
  'g.html': '/learning-plan',
  'Tool.html': '/ai-tool',
  'hj.html': '/qr-code',
  'setting.html': '/settings',
  'playlist.html': '/playlist',
  'playground.html': '/playground',
  'snippets.html': '/snippets',
  'skills.html': '/skills',
  'progress.html': '/progress',
  'about.html': '/about',
  'backup.html': '/backup',
};

const data = pages.map((filename) => {
  const html = fs.readFileSync(path.join(process.cwd(), filename), 'utf8');
  const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]?.trim() || filename;

  return {
    filename,
    route: routes[filename],
    title,
    html,
  };
});

const output = `export type LegacyPage = { filename: string; route: string; title: string; html: string };

export const legacyPages = ${JSON.stringify(data, null, 2)} satisfies LegacyPage[];

export const defaultFilename = "Flametech.html";
`;

fs.writeFileSync(path.join(process.cwd(), 'src', 'legacyPages.ts'), output);

const navigation = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'src', 'navGroups.json'), 'utf8'));
const navigationScript = `window.FT_NAV_GROUPS = ${JSON.stringify(navigation, null, 2)};\n`;
fs.writeFileSync(path.join(process.cwd(), 'public', 'ft-nav.js'), navigationScript);
fs.copyFileSync(
  path.join(process.cwd(), 'ft-taskbar-add.js'),
  path.join(process.cwd(), 'public', 'ft-taskbar-add.js'),
);

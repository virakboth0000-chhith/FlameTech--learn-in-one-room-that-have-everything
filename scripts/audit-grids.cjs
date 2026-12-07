const fs = require('fs');
const path = require('path');

const root = process.cwd();
const files = [
  ...fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => path.join(root, entry.name)),
  ...readDirectory(path.join(root, 'public'), (name) => name.endsWith('.html')),
  ...readDirectory(path.join(root, 'src'), (name) => name.endsWith('.css') || name.endsWith('.tsx')),
];

function readDirectory(directory, include) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && include(entry.name))
    .map((entry) => path.join(directory, entry.name));
}

function declarationsWithFixedWidths(declarations) {
  const widths = [];
  const pattern = /(?:^|;)\s*(?:width|min-width|flex-basis)\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/gi;
  let match;
  while ((match = pattern.exec(declarations))) {
    const value = Number(match[1]);
    if (value >= 320) widths.push(`${value}px`);
  }
  return widths;
}

function columnDetails(value) {
  if (!value) return { count: 0, fixed: false };
  const columns = [];
  let token = '';
  let depth = 0;
  for (const character of value.trim()) {
    if (/\s/.test(character) && depth === 0) {
      if (token) columns.push(token);
      token = '';
      continue;
    }
    if (character === '(') depth++;
    if (character === ')') depth--;
    token += character;
  }
  if (token) columns.push(token);
  const count = columns.reduce((total, column) => {
    const repeat = column.match(/^repeat\(\s*(\d+)\s*,/i);
    if (repeat) return total + Number(repeat[1]);
    return /^repeat\(\s*(?:auto-fit|auto-fill)\s*,/i.test(column) ? total : total + 1;
  }, 0);
  return { count, fixed: /\b\d+(?:\.\d+)?px\b/i.test(value) };
}

function scanCss(source, prefix) {
  const rules = [];
  source = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const blockPattern = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = blockPattern.exec(source))) {
    const selector = match[1].replace(/\s+/g, ' ').trim();
    const declarations = match[2];
    const display = declarations.match(/(?:^|;)\s*display\s*:\s*(inline-grid|grid|inline-flex|flex)\b/i);
    const columnsMatch = declarations.match(/(?:^|;)\s*grid-template-columns\s*:\s*([^;}]*)/i);
    if (!display && !columnsMatch) continue;
    const isGrid = display ? /grid/i.test(display[1]) : true;
    const fixedWidths = declarationsWithFixedWidths(declarations);
    if (!isGrid && fixedWidths.length === 0) continue;
    const columns = isGrid && columnsMatch ? columnsMatch[1].replace(/\s+/g, ' ').trim() : '';
    const details = columnDetails(columns);
    rules.push({
      selector: `${prefix}${selector}`,
      columns: columns || (isGrid ? '(implicit)' : '(flex)'),
      fixedThreePlus: isGrid && details.count >= 3,
      fixedPxColumn: isGrid && details.fixed,
      fixedWidths,
    });
  }
  return rules;
}

function scanInlineStyles(source, prefix) {
  const rules = [];
  const stylePattern = /<([A-Za-z][\w.-]*)\b([^>]*?)\sstyle\s*=\s*(["'])(.*?)\3([^>]*)>/gis;
  let match;
  while ((match = stylePattern.exec(source))) {
    const declarations = match[4];
    const display = declarations.match(/(?:^|;)\s*display\s*:\s*(inline-grid|grid|inline-flex|flex)\b/i);
    if (!display) continue;
    const isGrid = /grid/i.test(display[1]);
    const fixedWidths = declarationsWithFixedWidths(declarations);
    if (!isGrid && fixedWidths.length === 0) continue;
    const columnsMatch = isGrid && declarations.match(/(?:^|;)\s*grid-template-columns\s*:\s*([^;}]*)/i);
    const columns = columnsMatch ? columnsMatch[1].replace(/\s+/g, ' ').trim() : '';
    const details = columnDetails(columns);
    const className = `${match[2]} ${match[5]}`.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
    rules.push({
      selector: `${prefix}<${match[1]}${className ? `.${className[2].trim().split(/\s+/).join('.')}` : ''}>`,
      columns: columns || (isGrid ? '(implicit)' : '(flex)'),
      fixedThreePlus: isGrid && details.count >= 3,
      fixedPxColumn: isGrid && details.fixed,
      fixedWidths,
    });
  }
  return rules;
}

function scanTsx(source, prefix) {
  const rules = [];
  const displayPattern = /display\s*:\s*(['"`])(inline-grid|grid|inline-flex|flex)\1/g;
  let match;
  while ((match = displayPattern.exec(source))) {
    const tagStart = source.lastIndexOf('<', match.index);
    const tagEnd = source.indexOf('>', match.index);
    const objectEnd = source.indexOf('}}', match.index);
    const stop = objectEnd >= 0 && objectEnd - match.index < 1200 ? objectEnd : Math.min(source.length, match.index + 1200);
    const tag = source.slice(tagStart, tagEnd >= 0 ? tagEnd : match.index);
    const style = source.slice(match.index, stop);
    const isGrid = /grid/.test(match[2]);
    const fixedWidths = declarationsWithFixedWidths(style);
    if (!isGrid && fixedWidths.length === 0) continue;
    const columnsMatch = isGrid && style.match(/gridTemplateColumns\s*:\s*(['"`])([\s\S]*?)\1/);
    const columns = columnsMatch ? columnsMatch[2].replace(/\s+/g, ' ').trim() : '';
    const className = tag.match(/\bclassName\s*=\s*(['"`])([^'"`]+)\1/);
    const details = columnDetails(columns);
    rules.push({
      selector: `${prefix}<${(tag.match(/^<([A-Za-z][\w.-]*)/) || [])[1] || 'element'}${className ? `.${className[2].trim().split(/\s+/).join('.')}` : ''}>`,
      columns: columns || (isGrid ? '(implicit)' : '(flex)'),
      fixedThreePlus: isGrid && details.count >= 3,
      fixedPxColumn: isGrid && details.fixed,
      fixedWidths,
    });
  }
  return rules;
}

function auditFile(file) {
  const source = fs.readFileSync(file, 'utf8');
  const extension = path.extname(file).toLowerCase();
  const prefix = path.relative(root, file).replace(/\\/g, '/');
  const hasMedia = /@media\s*\([^)]*max-width/i.test(source);
  let rules = [];

  if (extension === '.css') {
    rules = scanCss(source, '');
  } else if (extension === '.tsx') {
    rules = scanTsx(source, '');
  } else {
    const styleBlocks = [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)];
    styleBlocks.forEach((block) => { rules = rules.concat(scanCss(block[1], 'style ')); });
    rules = rules.concat(scanInlineStyles(source, 'inline '));
  }

  if (!rules.length) return null;
  const fixedWidths = [...new Set(rules.flatMap((rule) => rule.fixedWidths))];
  const high = rules.some((rule) => rule.fixedThreePlus || (!hasMedia && rule.fixedPxColumn)) ||
    (!hasMedia && fixedWidths.length > 0);
  const medium = !high && rules.some((rule) => rule.fixedPxColumn || rule.fixedWidths.length > 0);
  const risk = high ? 'HIGH' : medium ? 'MEDIUM' : 'LOW';
  return {
    file: prefix,
    selectors: [...new Set(rules.map((rule) => rule.selector))].join('; '),
    columns: [...new Set(rules.map((rule) => `${rule.selector}: ${rule.columns}`))].join('; ') +
      (fixedWidths.length ? `; fixed widths: ${fixedWidths.join(', ')}` : ''),
    hasMedia: hasMedia ? 'Yes' : 'No',
    risk,
  };
}

const riskOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const results = files
  .map(auditFile)
  .filter(Boolean)
  .sort((a, b) => riskOrder[a.risk] - riskOrder[b.risk] || a.file.localeCompare(b.file));

console.log('| File | Grid/flex selectors | Columns value | Has media query? | Risk |');
console.log('| --- | --- | --- | --- | --- |');
results.forEach((result) => {
  const cells = [result.file, result.selectors, result.columns, result.hasMedia, result.risk]
    .map((value) => String(value).replace(/\|/g, '\\|'));
  console.log(`| ${cells.join(' | ')} |`);
});

// Metadata for every trail (topic) on the map.
// id must match a file in src/data/lessons/<id>.json

export const REGIONS = [
  {
    id: 'foothills',
    name: 'The Foothills',
    tagline: 'Where every hike begins — the core languages of the web.',
    topics: ['html', 'CSS', 'js', 'xml']
  },
  {
    id: 'summit-languages',
    name: 'Summit Languages',
    tagline: 'General-purpose peaks worth the climb.',
    topics: ['Python', 'Java', 'c', 'cpp', 'cs', 'php', 'r', 'kotlin', 'go']
  },
  {
    id: 'ranger-tools',
    name: 'Ranger Tools',
    tagline: 'Frameworks and libraries that make the climb faster.',
    topics: ['jQuery', 'react', 'angular', 'bootstrap5', 'bootstrap4', 'bootstrap', 'sass', 'nodejs', 'django', 'typescript']
  },
  {
    id: 'basecamp-data',
    name: 'Basecamp Data',
    tagline: 'Where the data lives — databases and analysis.',
    topics: ['sql', 'mysql', 'mongodb', 'datascience', 'statistics', 'ai', 'cybersecurity']
  },
  {
    id: 'field-notes',
    name: 'Field Notes & References',
    tagline: 'Quick lookups for the trail-hardened.',
    topics: ['jsref', 'cssref', 'colors', 'charsets', 'browsers', 'excel', 'googlesheets', 'graphics', 'appml', 'aws', 'asp', 'git']
  }
];

export const TOPIC_META = {
  html:          { name: 'HTML',              short: 'The trailhead. Structure for every page.' },
  CSS:           { name: 'CSS',                short: 'Paint the landscape.' },
  js:            { name: 'JavaScript',         short: 'Bring the trail to life.' },
  xml:           { name: 'XML',                short: 'Old maps, still readable.' },
  Python:        { name: 'Python',             short: 'A gentle, well-marked path.' },
  Java:          { name: 'Java',               short: 'A long, well-built trail.' },
  c:             { name: 'C',                  short: 'Bedrock of the whole range.' },
  cpp:           { name: 'C++',                short: 'The bedrock, extended.' },
  cs:            { name: 'C#',                 short: 'A groomed, modern route.' },
  php:           { name: 'PHP',                short: 'The old server road.' },
  r:             { name: 'R',                  short: 'Statistics switchbacks.' },
  kotlin:        { name: 'Kotlin',             short: 'A newer ridge trail.' },
  go:            { name: 'Go',                 short: 'Short, fast, and direct.' },
  jQuery:        { name: 'jQuery',             short: 'A shortcut everyone used to take.' },
  react:         { name: 'React',              short: 'Modular boardwalks.' },
  angular:       { name: 'Angular',            short: 'A fully engineered route.' },
  bootstrap5:    { name: 'Bootstrap 5',        short: 'Pre-fab trail markers.' },
  bootstrap4:    { name: 'Bootstrap 4',        short: 'An earlier trail system.' },
  bootstrap:     { name: 'Bootstrap 3',        short: 'The original waymarking.' },
  sass:          { name: 'Sass',               short: 'CSS with switchbacks.' },
  nodejs:        { name: 'Node.js',            short: 'JavaScript off the beaten path.' },
  django:        { name: 'Django',             short: 'A well-provisioned basecamp.' },
  typescript:    { name: 'TypeScript',         short: 'A trail with guardrails.' },
  sql:           { name: 'SQL',                short: 'Where the data streams meet.' },
  mysql:         { name: 'MySQL',              short: 'A well-worn database trail.' },
  mongodb:       { name: 'MongoDB',            short: 'Off-trail, document by document.' },
  datascience:   { name: 'Data Science',       short: 'Reading the whole valley at once.' },
  statistics:    { name: 'Statistics',         short: 'Measuring the terrain.' },
  ai:            { name: 'AI',                 short: 'The newest ridge on the map.' },
  cybersecurity: { name: 'Cyber Security',     short: 'Watching the perimeter.' },
  jsref:         { name: 'JavaScript Reference', short: 'Every landmark, indexed.' },
  cssref:        { name: 'CSS Reference',      short: 'Every property, indexed.' },
  colors:        { name: 'Colors',             short: 'The full palette of the range.' },
  charsets:      { name: 'Character Sets',     short: 'Symbols carved along the way.' },
  browsers:      { name: 'Browser Stats',      short: 'Who else is on the trail.' },
  excel:         { name: 'Excel',              short: 'Grids and ledgers.' },
  googlesheets:  { name: 'Google Sheets',      short: 'Grids in the cloud.' },
  graphics:      { name: 'Graphics',           short: 'Canvas, SVG, and drawn trails.' },
  appml:         { name: 'AppML',              short: 'A forgotten spur trail.' },
  aws:           { name: 'AWS',                short: 'The route through the clouds.' },
  asp:           { name: 'ASP',                short: 'An older ranger station.' },
  git:           { name: 'Git',                short: 'Marking every step you take.' },
};

export function allTopicIds() {
  return Object.keys(TOPIC_META);
}


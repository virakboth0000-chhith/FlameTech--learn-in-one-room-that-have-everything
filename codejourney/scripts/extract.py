import os, re, json, sys
from bs4 import BeautifulSoup

ROOT = '../W3Schools-TutorialRef'  # point this at your filtered archive
OUT = '../src/data/lessons'
os.makedirs(OUT, exist_ok=True)

BLOCKLIST_NAMES = {'default.html','index.html','post.html','get.html','react.html'}

def is_lesson_candidate(fname):
    lf = fname.lower()
    if not lf.endswith('.html'):
        return False
    if lf in BLOCKLIST_NAMES:
        return False
    if 'tryit' in lf or 'playdemo' in lf:
        return False
    if lf.startswith('try'):
        return False
    stem = lf[:-5]
    if not re.match(r'^[a-z0-9_.\-]+$', stem):
        return False
    if re.search(r'[0-9a-f]{4,}(-[0-9]+)?$', stem):
        return False
    return True

JUNK_SELECTORS = [
    ('div', {'id': re.compile(r'^adngin')}),
    ('div', {'id': 'mainLeaderboard'}),
    ('div', {'class': re.compile(r'\bbottomad\b')}),
    ('div', {'class': re.compile(r'\bnextprev\b')}),
    ('div', {'class': re.compile(r'\bsharethis\b')}),
    ('div', {'class': re.compile(r'\bsidesection\b')}),
    ('div', {'id': 'stickypos'}),
    ('div', {'id': 'internalCourses'}),
    ('script', {}),
    ('style', {}),
    ('ins', {}),
    ('div', {'class': re.compile(r'\btop10\b')}),
]

def clean_main(main, soup):
    # replace w3-example blocks with a simple EXTRACTED_CODE div holding the code text
    for ex in main.find_all('div', class_=lambda c: c and 'w3-example' in c):
        code_div = ex.find('div', class_=lambda c: c and 'w3-code' in c)
        if code_div:
            code_text = code_div.get_text('\n')
        else:
            code_text = ex.get_text('\n', strip=True)
        new_tag = soup.new_tag('div')
        new_tag['class'] = 'EXTRACTED_CODE'
        new_tag.string = code_text
        ex.replace_with(new_tag)
    # remove standalone code blocks not inside w3-example (rare) -> already handled via w3-code class check below
    for tag, attrs in JUNK_SELECTORS:
        for el in main.find_all(tag, attrs=attrs):
            el.decompose()
    return main

def extract_lesson(path):
    try:
        with open(path, encoding='utf-8', errors='ignore') as f:
            html = f.read()
    except Exception:
        return None
    soup = BeautifulSoup(html, 'lxml')
    main = soup.find('div', id='main')
    if not main:
        return None
    h1 = main.find('h1')
    title = h1.get_text(' ', strip=True) if h1 else None
    if not title:
        return None

    # capture the tutorial Next/Previous chain before stripping it
    next_href = None
    nav = main.find('div', class_=lambda c: c and 'nextprev' in c)
    if nav:
        for a in nav.find_all('a'):
            if 'Next' in a.get_text():
                next_href = a.get('href')

    clean_main(main, soup)

    blocks = []
    seen_code_parents = set()
    for el in main.find_all(['h1','h2','h3','p','li','div','table'], recursive=True):
        if el.name == 'div':
            cls = el.get('class') or []
            if 'EXTRACTED_CODE' in cls:
                code_text = el.get_text('\n').strip()
                if code_text:
                    blocks.append({'type': 'code', 'text': code_text})
            continue
        if el.name == 'table':
            rows = []
            for tr in el.find_all('tr'):
                cells = [c.get_text(' ', strip=True) for c in tr.find_all(['td','th'])]
                if any(cells):
                    rows.append(' | '.join(cells))
            if rows:
                blocks.append({'type': 'table', 'text': '\n'.join(rows)})
            continue
        # skip elements nested inside a table (already handled) or inside EXTRACTED_CODE
        if el.find_parent('table') is not None:
            continue
        if el.find_parent('div', class_=lambda c: c and 'EXTRACTED_CODE' in c):
            continue
        text = el.get_text(' ', strip=True)
        if not text:
            continue
        if el.name == 'h1':
            continue  # already used as title
        if el.name == 'h2':
            blocks.append({'type': 'heading', 'text': text})
        elif el.name == 'h3':
            if text.strip().lower() == 'example':
                continue
            blocks.append({'type': 'subheading', 'text': text})
        elif el.name == 'li':
            if el.find_parent('li') is not None:
                continue
            blocks.append({'type': 'listitem', 'text': text})
        else:
            blocks.append({'type': 'paragraph', 'text': text})

    return {'title': title, 'blocks': blocks, 'next_href': next_href}

def order_lessons(lessons, tdir):
    by_file = {}
    for l in lessons:
        by_file[l['file'].replace(os.sep, '/')] = l
        by_file[os.path.basename(l['file'])] = l

    def resolve(cur_file, href):
        if not href:
            return None
        href = href.split('?')[0].split('#')[0]
        if not href or href.startswith('http'):
            return None
        base_dir = os.path.dirname(cur_file)
        cand = os.path.normpath(os.path.join(base_dir, href)).replace(os.sep, '/')
        if cand in by_file:
            return by_file[cand]
        bn = os.path.basename(cand)
        return by_file.get(bn)

    next_map = {}
    has_incoming = set()
    for l in lessons:
        nxt = resolve(l['file'], l.get('next_href'))
        if nxt and nxt['slug'] != l['slug']:
            next_map[l['slug']] = nxt['slug']
            has_incoming.add(nxt['slug'])

    by_slug = {l['slug']: l for l in lessons}
    starts = [l['slug'] for l in lessons if l['slug'] not in has_incoming and l['slug'] in next_map]
    starts.sort()

    ordered = []
    visited = set()
    for s in starts:
        cur = s
        while cur and cur not in visited:
            visited.add(cur)
            ordered.append(by_slug[cur])
            cur = next_map.get(cur)

    remaining = [l for l in lessons if l['slug'] not in visited]
    remaining.sort(key=lambda l: l['slug'])
    return ordered + remaining

def main():
    topics = sorted([d for d in os.listdir(ROOT) if os.path.isdir(os.path.join(ROOT, d))])
    manifest = {}
    total_ok = 0
    total_fail = 0
    for topic in topics:
        tdir = os.path.join(ROOT, topic)
        lessons = []
        for dirpath, dirnames, filenames in os.walk(tdir):
            for fn in sorted(filenames):
                if not is_lesson_candidate(fn):
                    continue
                full = os.path.join(dirpath, fn)
                rel = os.path.relpath(full, tdir)
                data = extract_lesson(full)
                if data is None or len(data['blocks']) == 0:
                    total_fail += 1
                    continue
                slug = rel[:-5].replace(os.sep, '_').lower()
                lessons.append({'slug': slug, 'file': rel, **data})
                total_ok += 1
        if lessons:
            lessons = order_lessons(lessons, tdir)
            for l in lessons:
                l.pop('next_href', None)
            with open(os.path.join(OUT, f'{topic}.json'), 'w', encoding='utf-8') as f:
                json.dump(lessons, f, ensure_ascii=False)
            manifest[topic] = len(lessons)
    with open(os.path.join(OUT, '_manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2)
    print('OK:', total_ok, 'FAIL:', total_fail)
    print(json.dumps(manifest, indent=2))

if __name__ == '__main__':
    main()

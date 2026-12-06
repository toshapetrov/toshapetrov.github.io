#!/usr/bin/env python3
"""Video SEO generator for static HTML sites. Python 3.8+, stdlib only.

  python3 scripts/video_seo.py scan   # generates/updates videos.json
  python3 scripts/video_seo.py build  # reviews selected items, writes HTML/XML
"""
import argparse
import json
import re
import sys
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ET

from language_redirects import targets as language_targets

BASE = 'https://toshapetrov.ru/'
SITE_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9'
VIDEO_NS = 'http://www.google.com/schemas/sitemap-video/1.1'
BEGIN = '<!-- BEGIN GENERATED VIDEO SEO -->'
END = '<!-- END GENERATED VIDEO SEO -->'
LEGACY_WATCH_PAGES = {
    'videos/katarsis.html', 'videos/osoznanie.html',
    'videos/v-potoke.html', 'videos/vse-patsany-popadayut-v-ray.html',
}
ET.register_namespace('', SITE_NS)
ET.register_namespace('video', VIDEO_NS)

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.videos = []
        self.iframe_sources = []
        self.current = None
        self.title = ''
        self.description = ''
        self.canonical = ''
        self.published = ''
        self.in_title = False
        self.heading = ''
        self.in_h1 = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'video':
            self.current = {'src': a.get('src', '') or a.get('data-src', ''),
                            'poster': a.get('poster', ''), 'label': a.get('aria-label', ''),
                            'autoplay': 'autoplay' in a, 'muted': 'muted' in a,
                            'loop': 'loop' in a}
            self.videos.append(self.current)
        elif tag == 'source' and self.current is not None and not self.current['src']:
            self.current['src'] = a.get('src', '') or a.get('data-src', '')
        elif tag == 'iframe':
            source = a.get('src') or a.get('data-embed-src')
            if source: self.iframe_sources.append(source)
        elif tag == 'title': self.in_title = True
        elif tag == 'h1' and not self.heading: self.in_h1 = True
        elif tag == 'meta':
            k = (a.get('name') or a.get('property') or '').lower()
            if k in ('description', 'og:description') and not self.description: self.description = a.get('content', '')
            if k in ('article:published_time', 'datepublished', 'date', 'publish_date') and not self.published:
                self.published = a.get('content', '')
        elif tag == 'link' and 'canonical' in (a.get('rel') or '').lower().split():
            self.canonical = a.get('href', '')

    def handle_endtag(self, tag):
        if tag == 'video': self.current = None
        elif tag == 'title': self.in_title = False
        elif tag == 'h1': self.in_h1 = False

    def handle_data(self, value):
        if self.in_title: self.title += value
        if self.in_h1: self.heading += value

def pages(root):
    for p in sorted(root.rglob('*.html')):
        if not any(x in ('.git', 'node_modules', '.venv', 'venv') for x in p.relative_to(root).parts):
            yield p

def parse_page(path):
    parser = PageParser()
    parser.feed(path.read_text(encoding='utf-8-sig'))
    return parser

def public_url(path, root):
    rel = path.relative_to(root).as_posix()
    if rel == 'index.html': rel = ''
    elif rel.endswith('/index.html'): rel = rel[:-10]
    return urljoin(BASE, rel)

def resolved(value, page_url):
    return urljoin(page_url, value)

def valid_http(value):
    u = urlparse(value)
    return u.scheme in ('http', 'https') and bool(u.netloc)

def date_ok(value):
    if not isinstance(value, str) or not re.fullmatch(
        r'[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?'
        r'(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])', value
    ):
        return False
    try:
        datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return False
    return True

def publication_date_ok(item):
    value = item.get('uploadDate')
    return date_ok(value) or (
        value == '2026-11-11'
        and item.get('page') in LEGACY_WATCH_PAGES
        and item.get('watchPage') == item['page']
    )

def load_json(path):
    if not path.exists(): return []
    raw = path.read_text(encoding='utf-8-sig').strip()
    if not raw: return []
    try: data = json.loads(raw)
    except json.JSONDecodeError as ex:
        raise ValueError('{}: invalid JSON (line {}, column {}): {}'.format(path, ex.lineno, ex.colno, ex.msg))
    if not isinstance(data, list): raise ValueError('{} must contain a JSON list'.format(path))
    return data

def key(item):
    return (str(item.get('page', '')), str(item.get('src', '')))

def scan(root, manifest):
    existing = load_json(manifest)
    redirects = language_targets(root)
    old = {key(item): item for item in existing if isinstance(item, dict)}
    owners = {resolved(i['src'], urljoin(BASE, i['page'])): i['watchPage'] for i in existing if isinstance(i, dict) and i.get('watchPage') and i.get('enabled')}
    found = []
    seen = set()
    for path in pages(root):
        parsed = parse_page(path)
        relative = path.relative_to(root).as_posix()
        for v in parsed.videos:
            if not v['src']: continue
            identity = (relative, v['src'])
            if identity in seen: continue
            seen.add(identity)
            # Guess descriptions from page metadata, but never invent publication dates.
            previous = old.get(identity, {})
            candidate = {
                'enabled': False,
                'page': relative,
                'src': v['src'],
                'poster': v['poster'],
                'name': (v['label'] or parsed.heading.strip() or parsed.title.strip()).strip(),
                'description': parsed.description.strip(),
                'uploadDate': parsed.published if date_ok(parsed.published) else '',
                'backgroundHint': bool(v['autoplay'] and v['muted'] and v['loop']),
            }
            for field in ('enabled', 'poster', 'name', 'description', 'uploadDate'):
                if field in previous: candidate[field] = previous[field]
            if previous.get('draft') and not previous.get('enabled'):
                candidate['uploadDate'] = previous.get('uploadDate', '')
            candidate.update({k: v for k, v in previous.items() if k not in candidate and k != 'missingFromScan'})
            owner = owners.get(resolved(v['src'], public_url(path, root)))
            if owner and not relative.endswith(re.sub(r'^(en|zh)/', '', owner)):
                candidate['enabled'] = False
            found.append(candidate)
    # Keep previously reviewed items that no longer exist so they are visible for audit,
    # but disable them to prevent stale sitemap entries.
    for identity, previous in old.items():
        if identity[0] in redirects:
            found.append(previous)
        elif identity not in seen:
            item = dict(previous)
            item['enabled'] = False
            item['missingFromScan'] = True
            found.append(item)
    manifest.write_text(json.dumps(found, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Found {} videos across HTML pages. Saved {}.'.format(len(seen), manifest))
    print('Review candidates: set enabled=true for actual video works; confirm name, description, poster, uploadDate.')
    print('BackgroundHint=true suggests decorative autoplay video; review before enabling.')
    print('Retained previous manual edits and enabled flags on repeated scan.')

def validate(item, root):
    required = ('page', 'src', 'poster', 'name', 'description', 'uploadDate')
    missing = [field for field in required if not isinstance(item.get(field), str) or not item[field].strip()]
    if missing: raise ValueError('{}: missing {}'.format(item.get('page', '?'), ', '.join(missing)))
    if not publication_date_ok(item):
        raise ValueError('{}: uploadDate requires an ISO 8601 date and time with a timezone'.format(item['page']))
    duration = item.get('sitemapDuration')
    if 'sitemapDuration' in item and (type(duration) is not int or not 1 <= duration <= 28800):
        raise ValueError('{}: sitemapDuration must be a whole number of seconds from 1 to 28800'.format(item['page']))
    path = (root / item['page']).resolve()
    try: path.relative_to(root.resolve())
    except ValueError: raise ValueError('Unsafe page path: {}'.format(item['page']))
    if not path.is_file(): raise ValueError('Missing HTML page: {}'.format(item['page']))
    parsed = parse_page(path)
    page_url = public_url(path, root)
    src = resolved(item['src'], page_url)
    poster = resolved(item['poster'], page_url)
    if not (valid_http(src) and valid_http(poster)):
        raise ValueError('Invalid video/poster URL: {}'.format(item['page']))
    if not any(resolved(v['src'], page_url) == src and resolved(v['poster'], page_url) == poster for v in parsed.videos):
        raise ValueError('Video src/poster do not match HTML: {}'.format(item['page']))
    rel = path.relative_to(root.resolve()).as_posix()
    preferred = ('https://toshapetrov.com/' + rel[3:]) if rel.startswith('en/') else ('https://toshapetrov.com/' + rel) if rel.startswith('zh/') else page_url
    if parsed.canonical and resolved(parsed.canonical, page_url) not in (page_url, preferred):
        raise ValueError('Canonical differs from page URL: {} -> {}'.format(item['page'], parsed.canonical))
    return path, page_url, src, poster

def strip_generated(raw):
    return re.sub(re.escape(BEGIN) + r'.*?' + re.escape(END) + r'\s*', '', raw, flags=re.S)

def write_page(path, objects):
    raw = path.read_text(encoding='utf-8')
    clean = strip_generated(raw)
    if objects:
        block = BEGIN + '\n<script type="application/ld+json">\n' + json.dumps(
            {'@context': 'https://schema.org', '@graph': objects}, ensure_ascii=False, indent=2
        ).replace('</', '<\\/') + '\n</script>\n' + END + '\n'
        if not re.search(r'</head\s*>', clean, flags=re.I):
            raise ValueError('Missing </head>: {}'.format(path))
        clean = re.sub(r'</head\s*>', lambda m: block + m.group(0), clean, count=1, flags=re.I)
    if clean != raw: path.write_text(clean, encoding='utf-8')

def build(root, manifest):
    entries = load_json(manifest)
    redirects = language_targets(root)
    selected = [e for e in entries if isinstance(e, dict) and e.get('enabled') is True and e.get('page') not in redirects]
    for item in selected:
        if item.get('draft') is True:
            raise ValueError('{}: set draft=false before enabling video SEO'.format(item['page']))
    owned = {resolved(e['src'], urljoin(BASE, e['page'])) for e in selected if e.get('watchPage')}
    ownership = set()
    for e in selected:
        source = resolved(e['src'], urljoin(BASE, e['page']))
        if source in owned:
            if not re.match(r'^(?:(en|zh)/)?videos/', e['page']):
                raise ValueError('Full work must use its watch page: ' + e['page'])
            language = e['page'].split('/')[0] if e['page'].startswith(('en/', 'zh/')) else 'ru'
            identity = (language, source)
            if identity in ownership: raise ValueError('Duplicate full work in language: ' + str(identity))
            ownership.add(identity)
    groups = {}
    sitemap_entries = {}
    # Validate all entries before touching any files.
    for item in selected:
        path, page_url, source, poster = validate(item, root)
        identity = (page_url, source)
        if identity in sitemap_entries: raise ValueError('Duplicate entry: {}'.format(identity))
        sitemap_entries[identity] = (item, page_url, source, poster)
        obj = {
            '@type': 'VideoObject', 'url': page_url, 'mainEntityOfPage': page_url, '@id': page_url + '#video-' + str(len(groups.get(path, [])) + 1),
            'name': item['name'], 'description': item['description'], 'thumbnailUrl': poster,
            'contentUrl': source, 'uploadDate': item['uploadDate'],
        }
        if item.get('schemaId'):
            obj['@id'] = page_url + '#' + item['schemaId']
        if item.get('inLanguage'):
            obj['inLanguage'] = item['inLanguage']
        if item.get('watchPage'):
            obj['inLanguage'] = 'zh-Hans' if item['page'].startswith('zh/') else 'en' if item['page'].startswith('en/') else 'ru'
            obj['creator'] = {'@id': BASE + '#person'}
        if item.get('duration'): obj['duration'] = item['duration']
        groups.setdefault(path, []).append(obj)
    # Remove stale previously generated sections too.
    previously_generated = [p for p in pages(root) if BEGIN in p.read_text(encoding='utf-8')]
    for path in set(previously_generated) | set(groups):
        write_page(path, groups.get(path, []))
    urlset = ET.Element('{{{}}}urlset'.format(SITE_NS))
    by_page = {}
    for item, page_url, source, poster in sitemap_entries.values():
        by_page.setdefault(page_url, []).append((item, source, poster))
    for page_url, videos in sorted(by_page.items()):
        url = ET.SubElement(urlset, '{{{}}}url'.format(SITE_NS))
        ET.SubElement(url, '{{{}}}loc'.format(SITE_NS)).text = page_url
        for item, source, poster in videos:
            video = ET.SubElement(url, '{{{}}}video'.format(VIDEO_NS))
            fields = [('thumbnail_loc', poster), ('title', item['name']),
                      ('description', item['description']), ('content_loc', source)]
            if 'sitemapDuration' in item:
                fields.append(('duration', str(item['sitemapDuration'])))
            fields.append(('publication_date', item['uploadDate']))
            for tag, val in fields:
                ET.SubElement(video, '{{{}}}{}'.format(VIDEO_NS, tag)).text = val
    out = root / 'video-sitemap.xml'
    # Keep manually registered iframe videos as long as their player is still embedded.
    if out.exists():
        loc_tag = '{{{}}}loc'.format(SITE_NS)
        video_tag = '{{{}}}video'.format(VIDEO_NS)
        player_tag = '{{{}}}player_loc'.format(VIDEO_NS)
        rows = {row.findtext(loc_tag): row for row in urlset}
        for old_row in ET.parse(out).getroot():
            address = old_row.findtext(loc_tag)
            if not address or urlparse(address).netloc != urlparse(BASE).netloc:
                continue
            path = root / urlparse(address).path.lstrip('/')
            players = [video for video in old_row.findall(video_tag) if video.findtext(player_tag)]
            if not players or not path.is_file():
                continue
            def player_location(src):
                url = urlparse(urljoin(address, src))
                return url.scheme, url.netloc, url.path
            embedded = {player_location(src) for src in parse_page(path).iframe_sources}
            for video in players:
                if player_location(video.findtext(player_tag)) not in embedded:
                    continue
                if address not in rows:
                    rows[address] = ET.SubElement(urlset, '{{{}}}url'.format(SITE_NS))
                    ET.SubElement(rows[address], loc_tag).text = address
                rows[address].append(video)
    xml_bytes = ET.tostring(urlset, encoding='utf-8', xml_declaration=True)
    out.write_bytes(xml_bytes)
    robots = root / 'robots.txt'
    raw = robots.read_text(encoding='utf-8') if robots.exists() else 'User-agent: *\nAllow: /\n'
    line = 'Sitemap: ' + urljoin(BASE, 'video-sitemap.xml')
    if line not in raw.splitlines(): robots.write_text(raw.rstrip() + '\n' + line + '\n', encoding='utf-8')
    from domain_policy import apply as apply_domain_policy
    apply_domain_policy(root)
    print('Generated {} videos in {} pages; created {}'.format(len(selected), len(groups), out))

if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('command', choices=['scan', 'build'])
    ap.add_argument('--root', default='.')
    ap.add_argument('--manifest', default='videos.json')
    args = ap.parse_args()
    root = Path(args.root).resolve()
    manifest = root / args.manifest
    try:
        if args.command == 'scan': scan(root, manifest)
        else: build(root, manifest)
    except (ValueError, OSError) as exc:
        print('ERROR: {}'.format(exc), file=sys.stderr)
        sys.exit(1)

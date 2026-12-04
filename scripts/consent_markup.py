"""Install consent markup without rewriting SEO or the surrounding page."""
from pathlib import Path
import posixpath
import re
from html import escape

COUNTER = 102196430
LABELS = {
    'ru': ('Политика конфиденциальности', 'Изменить настройки cookie', 'Открыть в'),
    'en': ('Privacy Policy', 'Change cookie settings', 'Open in'),
    'zh': ('隐私政策', '更改 Cookie 设置', '打开'),
}


def strip_consent(text):
    text = re.sub(r'<!-- BEGIN SITE CONSENT -->.*?<!-- END SITE CONSENT -->\s*', '', text, flags=re.S)
    text = re.sub(r'<!-- BEGIN COOKIE SETTINGS -->.*?<!-- END COOKIE SETTINGS -->\s*', '', text, flags=re.S)
    return re.sub(r'<!-- BEGIN COOKIE FOOTER -->.*?<!-- END COOKIE FOOTER -->\s*', '', text, flags=re.S)


def protect_embeds(text, open_label, poster):
    def replace(match):
        tag, url = match.groups()
        if 'tiktok.com/player/' in url:
            provider = 'TikTok'
            href = 'https://www.tiktok.com/@toshapetrov_tut/video/' + url.split('?')[0].rsplit('/', 1)[-1]
            image = f'<img src="{poster}" width="576" height="736" loading="lazy" alt="">'
        else:
            provider = 'Google Docs'
            href = url
            image = ''
        title = re.search(r'\btitle="([^"]*)"', tag)
        label = f' aria-label="{title[1]}"' if title else ''
        return (
            f'<div data-embed-placeholder>{image}<p data-embed-notice></p>'
            f'<button type="button" data-load-embed="{provider}"{label} hidden></button> '
            f'<a href="{href}" target="_blank" rel="noopener noreferrer">{open_label} {provider}</a></div>'
            + tag.replace(f'src="{url}"', f'data-embed-src="{url}"', 1).replace('<iframe ', '<iframe hidden ', 1)
        )

    return re.sub(r'(<iframe\b[^>]*?\ssrc="(https://(?:www\.tiktok\.com/player/|docs\.google\.com/)[^"]+)"[^>]*></iframe>)',
                  replace, text)


def apply(text, lang, rel, analytics=True, *, com=False):
    text = strip_consent(text)
    text = re.sub(r'<script\b[^>]*>.*?</script>\s*',
                  lambda m: '' if 'mc.yandex.ru/metrika/' in m[0] or 'static.cloudflareinsights.com/beacon' in m[0]
                  or re.search(r'\bsrc="(?:[^"]*/)?analytics\.js"', m[0]) else m[0], text, flags=re.S)
    text = re.sub(r'<noscript\b[^>]*>.*?</noscript>\s*',
                  lambda m: '' if 'mc.yandex.ru/watch/' in m[0] else m[0], text, flags=re.S)
    language_root = '' if lang == ('en' if com else 'ru') else lang
    parent = posixpath.dirname(posixpath.join(language_root, rel)) or '.'
    counter = 114751481 if com else COUNTER
    def relative(path):
        return escape(posixpath.relpath(path, parent), quote=True)

    privacy_title, settings_title, open_label = LABELS[lang]
    privacy = relative(posixpath.join(language_root, 'privacy.html'))
    if rel == 'privacy.html':
        settings = ('<!-- BEGIN COOKIE SETTINGS -->'
                    f'<button type="button" class="privacy-cookie-settings" data-cookie-settings>{settings_title}</button>'
                    '<!-- END COOKIE SETTINGS -->')
        text = text.replace('</h1>', '</h1>\n' + settings, 1)
    text = protect_embeds(text, open_label, relative('images/performans-muhi-2026/video-poster.jpg'))
    scripts = (
        '<!-- BEGIN SITE CONSENT -->\n'
        f'<link rel="stylesheet" href="{relative("consent.css")}">\n'
        f'<script defer src="{relative("consent.js")}" data-counter-id="{counter}" data-privacy-url="{privacy}"></script>\n'
    )
    if analytics:
        scripts += f'<script defer src="{relative("analytics.js")}" data-counter-id="{counter}"></script>\n'
    scripts += '<!-- END SITE CONSENT -->\n'
    text = text.replace('</head>', scripts + '</head>', 1)
    footer = ('<!-- BEGIN COOKIE FOOTER -->'
              f'<div class="cookie-footer"><a href="{privacy}">{privacy_title}</a></div>'
              '<!-- END COOKIE FOOTER -->')
    if rel.startswith('pet/'):
        empty = '<footer class="cookie-page-footer"></footer>'
        if empty not in text:
            text = re.sub(r'</body\s*>', lambda m: empty + '\n' + m[0], text, count=1, flags=re.I)
        return text.replace(empty, empty.replace('</footer>', footer + '</footer>'), 1)
    if '</footer>' in text:
        return text.replace('</footer>', footer + '</footer>', 1)
    return re.sub(r'</body\s*>', lambda m: '<footer>' + footer + '</footer>\n' + m[0], text, count=1, flags=re.I)


def update_tree(root):
    """Refresh consent markup for either published directory layout."""
    com = (root / 'CNAME').read_text().strip() == 'toshapetrov.com'
    for page in sorted(root.rglob('*.html')):
        path = page.relative_to(root)
        if any(part.startswith('.') for part in path.parts) or page.name.startswith(('google', 'yandex')):
            continue
        rel = path.as_posix()
        lang = 'en' if com else 'ru'
        if path.parts[0] in ('en', 'ru', 'zh'):
            lang, rel = rel.split('/', 1)
        elif rel.startswith('pet/'):
            lang = 'ru'
        before = page.read_text()
        after = apply(before, lang, rel, analytics=not rel.startswith('pet/'), com=com)
        if before != after:
            page.write_text(after)


if __name__ == '__main__':
    update_tree(Path(__file__).resolve().parents[1])

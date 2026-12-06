"""Install consent markup without rewriting SEO or the surrounding page."""
from pathlib import Path
import posixpath
import re
from html import escape

COUNTER = 102196430
LABELS = {
    'ru': ('Конфиденциальность', 'Изменить настройки cookie', 'Открыть в'),
    'en': ('Privacy', 'Change cookie settings', 'Open in'),
    'zh': ('隐私政策', '更改 Cookie 设置', '打开'),
}


FOOTER_MARKUP = re.compile(r'<!-- BEGIN COOKIE FOOTER -->.*?<!-- END COOKIE FOOTER -->\s*', re.S)
FOOTER_NAME = '<p class="footer-name">Тоша Петров / Tosha Petrov</p>'


def strip_consent(text):
    text = re.sub(r'<!-- BEGIN SITE CONSENT -->.*?<!-- END SITE CONSENT -->\s*', '', text, flags=re.S)
    text = re.sub(r'<!-- BEGIN COOKIE SETTINGS -->.*?<!-- END COOKIE SETTINGS -->\s*', '', text, flags=re.S)
    return FOOTER_MARKUP.sub('', text)


def protect_embeds(text, open_label, poster, *, has_tiktok_caption=False):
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
        use_caption = provider == 'TikTok' and has_tiktok_caption
        label = f' aria-label="{title[1]}"' if title and not use_caption else ''
        fallback = '' if use_caption else f' <a href="{href}" target="_blank" rel="noopener noreferrer">{open_label} {provider}</a>'
        return (
            f'<div data-embed-placeholder>{image}<p data-embed-notice></p>'
            f'<button type="button" data-load-embed="{provider}"{label} hidden></button>{fallback}</div>'
            + tag.replace(f'src="{url}"', f'data-embed-src="{url}"', 1).replace('<iframe ', '<iframe hidden ', 1)
        )

    return re.sub(r'(<iframe\b[^>]*?\ssrc="(https://(?:www\.tiktok\.com/player/|docs\.google\.com/)[^"]+)"[^>]*></iframe>)',
                  replace, text)


def apply(text, lang, rel, analytics=True, *, com=False):
    if '<meta http-equiv="refresh"' in text:
        return text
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
    text = protect_embeds(text, open_label, relative('images/performans-muhi-2026/video-poster.jpg'),
                          has_tiktok_caption=rel == 'performans-muhi-2026.html')
    scripts = (
        '<!-- BEGIN SITE CONSENT -->\n'
        f'<link rel="stylesheet" href="{relative("consent.css")}">\n'
        f'<script defer src="{relative("consent.js")}" data-counter-id="{counter}" data-privacy-url="{privacy}"></script>\n'
    )
    if analytics:
        scripts += f'<script defer src="{relative("analytics.js")}" data-counter-id="{counter}"></script>\n'
    scripts += '<!-- END SITE CONSENT -->\n'
    text = text.replace('</head>', scripts + '</head>', 1)
    return add_privacy_link(text, privacy, privacy_title, rel)


def add_privacy_link(text, privacy, privacy_title, rel):
    text = FOOTER_MARKUP.sub('', text)
    link = ('<!-- BEGIN COOKIE FOOTER -->'
            f'<a class="footer-privacy" href="{privacy}">{privacy_title}</a>'
            '<!-- END COOKIE FOOTER -->')
    if rel.startswith('pet/'):
        # The experiment renders its own footer in React. Keep the site row in the static footer.
        empty = '<footer class="cookie-page-footer"></footer>'
        if '<footer class="cookie-page-footer">' not in text:
            text = re.sub(r'</body\s*>', lambda m: empty + '\n' + m[0], text, count=1, flags=re.I)
        nav = ('<nav class="language-nav" aria-label="Язык сайта">'
               '<a href="scannerglitch.html" lang="ru" hreflang="ru" aria-current="page">ру</a>'
               '<span aria-hidden="true">/</span>'
               '<a href="https://toshapetrov.com/" lang="en" hreflang="en">en</a>'
               '<span aria-hidden="true">/</span>'
               '<a href="https://toshapetrov.com/zh/" lang="zh-Hans" hreflang="zh-Hans">中文</a></nav>')
        empty_row = '<div class="footer-row">' + FOOTER_NAME + nav + '</div>'
        text = text.replace(empty, '<footer class="cookie-page-footer">' + empty_row + '</footer>', 1)
    if '<div class="footer-row">' not in text:
        # Standalone profile pages previously contained only the language switch.
        text = re.sub(r'(<footer[^>]*>(?:(?!</footer>).)*?)(<nav class="language-nav".*?</nav>)',
                      lambda m: m[1] + '<div class="footer-row">' + FOOTER_NAME + m[2] + '</div>',
                      text, count=1, flags=re.S)
    if rel == 'links.html':
        text = text.replace('<div class="footer-row">' + FOOTER_NAME, '<div class="footer-row">', 1)
    return re.sub(r'(<div class="footer-row">.*?)(<nav class="language-nav")',
                  lambda m: m[1] + link + m[2], text, count=1, flags=re.S)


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

"""Generate exact redirects for the audited .ru language URLs."""
import csv
from html import escape
from pathlib import PurePosixPath
from urllib.parse import urlsplit


def targets(root):
    manifest = root / 'scripts/language-redirects.csv'
    if not manifest.is_file():
        return {}
    redirects = {}
    with manifest.open(newline='', encoding='utf-8') as file:
        for path, target in csv.reader(file):
            parts = PurePosixPath(path).parts
            url = urlsplit(target)
            expected = '/' + (path[3:] if path.startswith('en/') else path)
            if expected.endswith('/index.html'):
                expected = expected[:-10]
            if (not parts or parts[0] not in {'en', 'zh'} or '..' in parts
                    or not path.endswith('.html') or path in redirects
                    or url.scheme != 'https' or url.netloc != 'toshapetrov.com'
                    or url.path != expected or url.query or url.fragment):
                raise ValueError(f'Invalid language redirect: {path} → {target}')
            redirects[path] = target
    return redirects


def write_redirects(root):
    for path, target in targets(root).items():
        lang, title = ('en', 'Continue to toshapetrov.com') if path.startswith('en/') else (
            'zh-Hans', '前往 toshapetrov.com')
        href = escape(target, quote=True)
        page = f'''<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<link rel="canonical" href="{href}">
<meta http-equiv="refresh" content="0; url={href}">
</head>
<body><p><a href="{href}">{title}</a></p></body>
</html>
'''
        file = root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        if not file.exists() or file.read_text(encoding='utf-8') != page:
            file.write_text(page, encoding='utf-8')

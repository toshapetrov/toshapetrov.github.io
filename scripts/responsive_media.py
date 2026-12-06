"""Generate static WebP candidates and reserve space in exhibition galleries.

Run after the HTML and translations have been assembled. Build tools: cwebp and ffprobe.
Originals remain in place and continue to be the src fallback and full-size link.
"""

import argparse
import hashlib
from html import escape
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import NamedTemporaryFile
from urllib.parse import quote, unquote, urlsplit

PRIORITY_PAGES = {
    "portfolio.html",
    "performans-muhi-2026.html",
    "exhibitions/defile-v-kostyumah-lva-baksta-2026.html",
    "exhibitions/festival-nur-2025.html",
    "exhibitions/u-reki-dva-berega-2026.html",
}
NUR_PAGE = "exhibitions/festival-nur-2025.html"
NUR_HERO = "images/festival-nur-2025/photo-01.webp"
FLY_HERO = "images/performans-muhi-2026/n1.jpg"
WIDTHS = (480, 780, 1200)
ENCODING_VERSION = 1


def write_if_changed(path, text):
    if not path.is_file() or path.read_text(encoding="utf-8") != text:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")


class Images(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=False)
        self.items = []
        self.line_offsets = [0]
        self.line_offsets.extend(i + 1 for i, char in enumerate(source) if char == "\n")
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag == "img":
            line, column = self.getpos()
            start = self.line_offsets[line - 1] + column
            self.items.append((start, self.get_starttag_text(), dict(attrs)))

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)


def image_path(root, page, location):
    parts = urlsplit(location)
    if parts.scheme or parts.netloc or not parts.path:
        return None
    if parts.path.startswith("/"):
        source = (root / unquote(parts.path).lstrip("/")).resolve()
    else:
        source = (page.parent / unquote(parts.path)).resolve()
    try:
        relative = source.relative_to(root)
    except ValueError:
        return None
    if len(relative.parts) < 2 or relative.parts[0] != "images" or relative.parts[1] == "responsive":
        return None
    return relative


def layout_sizes(page, language, image, width, height, gallery):
    if gallery:
        desktop_width = min(width, 900 * width / height)
        return (
            f"(max-width: 640px) min(calc(100vw - 40px), {width}px), "
            f"min(calc(100vw - 112px), 568px, {desktop_width:.3f}px)"
        )
    if page == "portfolio.html":
        if language == "zh":
            return (
                "(max-width: 360px) calc(100vw - 112px), "
                "(max-width: 640px) calc(100vw - 120px), min(calc(100vw - 160px), 520px)"
            )
        return (
            "(max-width: 360px) calc(100vw - 32px), "
            "(max-width: 640px) calc(100vw - 40px), min(calc(100vw - 80px), 600px)"
        )
    if page == "performans-muhi-2026.html":
        if image.name in {"n1.jpg", "n11.jpg"}:
            return (
                "(max-width: 360px) calc(100vw - 32px), "
                "(max-width: 560px) calc(100vw - 40px), 520px"
            )
        return (
            "(max-width: 360px) calc(100vw - 32px), "
            "(max-width: 560px) calc(100vw - 40px), "
            "(max-width: 640px) calc((100vw - 60px) / 2), "
            "min(calc((100vw - 100px) / 2), 420px)"
        )
    if image.parent.name == "bakst-2026" and image.stem.startswith("workspace"):
        return (
            "(max-width: 560px) calc(100vw - 72px), "
            "min(calc((100vw - 128px) / 2), 276px)"
        )
    # Bakst has a 16px inset on each side inside the site's body.
    return (
        "(max-width: 360px) calc(100vw - 64px), "
        "(max-width: 640px) calc(100vw - 72px), min(calc(100vw - 112px), 568px)"
    )


def image_dimensions(path):
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
            "stream=width,height:stream_side_data=rotation", "-of", "json", str(path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    stream = json.loads(probe.stdout)["streams"][0]
    rotated = any(data.get("rotation") for data in stream.get("side_data_list", []))
    if rotated:
        raise ValueError(f"Check the orientation of {path} before generating variants.")
    return stream["width"], stream["height"]


def generate_variants(root, image, width, height, cache):
    source = root / image
    key = image.as_posix()
    quality = 90 if image.parent.name == "bakst-2026" else 85
    widths = (480, 700, width) if key == FLY_HERO else WIDTHS
    widths = sorted({size for size in widths if size < width or key == FLY_HERO and size == width})
    if not widths:
        return []
    fingerprint = {
        "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "quality": quality,
        "widths": widths,
        "encoding_version": ENCODING_VERSION,
        "source_bytes": source.stat().st_size,
    }
    previous = cache.get(key, {})
    if previous.get("fingerprint") == fingerprint and all(
        (root / result["file"]).is_file() and (root / result["file"]).stat().st_size == result["bytes"]
        for result in previous["variants"]
    ):
        return previous["variants"]

    if image_dimensions(source) != (width, height):
        raise ValueError(f"HTML and source image dimensions disagree for {image}.")

    variants = []
    for size in widths:
        destination = Path("images/responsive", *image.parts[1:-1], f"{image.name}-{size}w.webp")
        output = root / destination
        output.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=output.parent, suffix=".webp", delete=False) as temporary:
            temporary_path = Path(temporary.name)
        try:
            subprocess.run(
                [
                    "cwebp", "-quiet", "-q", str(quality), "-m", "6", "-sharp_yuv",
                    "-metadata", "icc", "-resize", str(size), "0",
                    str(source), "-o", str(temporary_path),
                ],
                check=True,
            )
            length = temporary_path.stat().st_size
            if length < fingerprint["source_bytes"]:
                temporary_path.replace(output)
                variants.append({"file": destination.as_posix(), "width": size, "bytes": length})
        finally:
            if temporary_path.exists():
                temporary_path.unlink()
    cache[key] = {"fingerprint": fingerprint, "variants": variants}
    return variants


def set_style(attrs, name, value):
    style = attrs.get("style", "")
    declaration = f"{name}: {value}"
    match = re.compile(rf"(^|;)\s*{re.escape(name)}:[^;]*")
    if match.search(style):
        attrs["style"] = match.sub(lambda found: (f"; {declaration}" if found[1] else declaration), style)
    else:
        prefix = style.rstrip("; ")
        attrs["style"] = f"{prefix}; {declaration}" if prefix else declaration


def render_image(original, attrs):
    rendered = "".join(
        f' {key}="{escape(value, quote=True)}"' if value is not None else f" {key}"
        for key, value in attrs.items()
    )
    return "<img" + rendered + (" />" if original.endswith("/>") else ">")


def render_page(root, page, source, cache):
    if 'http-equiv="refresh"' in source:
        return source
    relative = page.relative_to(root)
    language = relative.parts[0] if relative.parts[0] in {"ru", "en", "zh"} else ""
    route = Path(*relative.parts[1 if language else 0:]).as_posix()
    gallery = 'class="exhibition-project"' in source
    responsive = route in PRIORITY_PAGES
    if not gallery and not responsive:
        return source

    rendering = []
    for start, original, original_attrs in Images(source).items:
        attrs = original_attrs.copy()
        width = int(attrs.get("width", "0") or "0")
        height = int(attrs.get("height", "0") or "0")
        if min(width, height) <= 0 or not attrs.get("src"):
            continue
        separately_linked = attrs.get("data-responsive-source")
        path = image_path(root, page, separately_linked or attrs["src"])
        if path is None:
            continue
        if gallery and height > 900:
            # At desktop widths the previous intrinsic layout capped the height at 900px.
            # Cap the width proportionally so the attribute-defined width reserves that same box.
            set_style(attrs, "--gallery-max-width", f"{900 * width / height:.3f}px")
        if gallery:
            set_style(attrs, "aspect-ratio", f"{width} / {height}")

        if route == NUR_PAGE and path.as_posix() == NUR_HERO:
            attrs["loading"] = "eager"
            attrs["fetchpriority"] = "high"

        if responsive and path.name != "video-poster.jpg":
            variants = generate_variants(root, path, width, height, cache)
            if variants:
                # A resized raster can round its pixel height. Use the source ratio at every DPR.
                set_style(attrs, "aspect-ratio", f"{width} / {height}")
                candidates = [
                    f"{quote(os.path.relpath(root / item['file'], page.parent))} {item['width']}w"
                    for item in variants
                ]
                if separately_linked:
                    attrs["src"] = quote(os.path.relpath(root / variants[-1]["file"], page.parent))
                elif variants[-1]["width"] < width:
                    candidates.append(f"{attrs['src']} {width}w")
                attrs["srcset"] = ", ".join(candidates)
                attrs["sizes"] = layout_sizes(route, language, path, width, height, gallery)

        if attrs != original_attrs:
            rendering.append((start, original, render_image(original, attrs)))

    for start, original, updated in reversed(rendering):
        source = source[:start] + updated + source[start + len(original):]
    return source


def html_pages(root):
    # Deployable pages only. Content archives and translations dictionaries aren't page roots.
    entries = [root]
    entries.extend(root / name for name in ("ru", "en", "zh") if (root / name).is_dir())
    for directory in entries:
        yield from sorted(directory.glob("*.html"))
        yield from sorted((directory / "exhibitions").glob("*.html"))


def build(root):
    root = root.resolve()
    manifest = root / "images/responsive/manifest.json"
    cache = json.loads(manifest.read_text(encoding="utf-8")) if manifest.is_file() else {}
    updated = []
    for page in html_pages(root):
        source = page.read_text(encoding="utf-8")
        rendered = render_page(root, page, source, cache)
        if rendered != source:
            updated.append((page, rendered))
    for page, rendered in updated:
        write_if_changed(page, rendered)
    write_if_changed(manifest, json.dumps(cache, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
    print(f"{root.name}: updated {len(updated)} HTML files, {sum(len(entry['variants']) for entry in cache.values())} variants.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roots", nargs="*", type=Path, default=[Path(__file__).resolve().parents[1]])
    for site in parser.parse_args().roots:
        build(site)

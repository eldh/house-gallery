"""Assemble the public gallery from the published renders, without Blender."""

import argparse
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODEL = Path("3d-model")
sys.path.insert(0, str(ROOT / MODEL))
import gallery_site


ROBOTS = '<meta name="robots" content="noindex, nofollow, noarchive, noimageindex">'
REDIRECT = """<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>House gallery</title>
<script>location.replace("3d-model/index.html" + location.search + location.hash)</script>
</head><body><a href="3d-model/index.html">Open the gallery</a></body></html>
"""


def public_files():
    for filename in (
        "index.html",
        "style.css",
        "main.js",
        "rooms.js",
        "ui.js",
        "controls.js",
        "physics.js",
        "visuals.js",
        "antialias.js",
        "solar.js",
        "daylight.js",
        "finishes.js",
        "floor-shadows.js",
        "vendor.js",
        "THREE-LICENSE.txt",
    ):
        yield MODEL / "walk" / filename
    yield Path("floor-plan-02.jpg")
    for photo in gallery_site.photo_files(ROOT / MODEL).values():
        yield Path(photo.name)
    for name in (
        "entrance-and-interiors.html",
        "lower-floor.html",
        "stairs-before-and-after.jpg",
    ):
        yield MODEL / "compare" / name

    for state in ("current", "new"):
        folder = MODEL / f"{state}-state"
        for extension in ("glb", "usdz"):
            yield folder / f"klippvagen-10-{state}.{extension}"
        for mode in ("renders", "renders-unfurnished"):
            grid = folder / mode
            yield grid / "index.html"
            yield grid / "contact-sheet.jpg"
            manifest = grid / "render-manifest.json"
            yield manifest
            data = json.loads((ROOT / manifest).read_text(encoding="utf-8"))
            for record in data["renders"].values():
                for key in ("file", "labelled_file"):
                    name = record.get(key)
                    if name:
                        if not re.fullmatch(r"[a-zA-Z0-9_-]+\.png", name):
                            raise ValueError(
                                f"Unexpected image name in {manifest}: {name}"
                            )
                        yield grid / name
            for name, plan in data["floor_plans"].items():
                if plan["file"] != name or not re.fullmatch(
                    r"floor-plan-(lower|upper)\.(png|svg)", name
                ):
                    raise ValueError(f"Unexpected drawing in {manifest}: {name}")
                yield grid / name


def web_page(path):
    # The grid pages use an implicit head. All pages declare UTF-8 first.
    html = path.read_text(encoding="utf-8")
    charset = '<meta charset="utf-8">'
    # Accept both forms of the void meta tags in the gallery and walkthrough.
    for tag in (charset, ROBOTS):
        html = html.replace(tag[:-1] + " />", tag)
    if charset not in html:
        raise ValueError(f"Missing charset in {path}")
    if ROBOTS not in html:
        html = html.replace(charset, charset + "\n" + ROBOTS, 1)
    html = html.replace(' See the <a href="../../README.md">model notes</a>.', "")
    html = re.sub(r'<a href="[^"]+\.blend" download>Blender</a>', "", html)
    path.write_text(html, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--list-files", action="store_true", help="List Git inputs and exit."
    )
    parser.add_argument("--output", type=Path, default=ROOT / "_site")
    args = parser.parse_args()
    files = set(public_files())
    inputs = files | {Path("publish_gallery.py"), MODEL / "gallery_site.py"}
    for name in ("gallery.html", "style.css", "viewer.js"):
        inputs.add(MODEL / "site" / name)
    for component in ("navigation", "menus", "lightbox", "compare"):
        for ext in ("css", "js"):
            inputs.add(MODEL / "site" / f"{component}.{ext}")

    for path in sorted(inputs):
        source = ROOT / path
        if source.resolve() != source or not source.is_file():
            raise ValueError(f"Expected a regular file at {path}")
    if args.list_files:
        for path in sorted(inputs):
            print(path.as_posix())
        return

    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        parser.error(f"Choose an empty output directory. {output} contains files.")
    for path in files:
        target = output / path
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / path, target)
    gallery_site.write_site(output / MODEL, ROOT / MODEL)
    (output / "index.html").write_text(REDIRECT, encoding="utf-8")
    for path in output.rglob("*.html"):
        web_page(path)


if __name__ == "__main__":
    main()

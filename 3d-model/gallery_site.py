"""Generate the offline gallery and comparison viewer from the render manifests."""

import hashlib
import json
from pathlib import Path
from urllib.parse import quote

# Listing photos in order of preference for each camera. Some rooms have
# more than one useful reference, but not every camera has a counterpart.
PHOTO_NUMBERS = {
    "room-01": (31,),
    "room-01-b": (31,),
    "room-02": (36,),
    "room-02-d": (36,),
    "room-02-f": (36,),
    "room-03": (26, 28, 27),
    "room-03-b": (27, 26, 28),
    "room-04": (34,),
    "room-04-c": (35,),
    "room-05": (33,),
    "room-06": (16, 17),
    "room-08": (22, 23),
    "room-09": (24,),
    "room-10-a": (8, 7, 9, 10, 11),
    # Photo 15 shows the sitting area that becomes the dining area.
    # The table in photo 11 is in the original kitchen.
    "room-10-b": (15,),
    "room-10-c": (9, 7),
    "room-10-d": (15,),
    "room-10-e": (7, 8),
    "room-10-f": (8, 9),
    "room-10-m": (11, 10),
    "room-10-q": (10, 7),
    "room-11-a": (4, 3, 5, 6),
    "room-12": (18, 19, 20, 25),
    "room-12-b": (20, 19),
    "room-12-c": (18, 25, 19),
    "room-13": (29, 30),
    "room-14": (21,),
    "room-15": (12, 13),
    "room-16": (32, 25),
    "elevation-north": (40, 44, 2),
    "view-entrance-side-SW": (1, 38, 37),
    "view-entrance-south": (37, 38, 1),
    "view-garden-side-NE": (45, 39, 43, 40, 2, 41, 42),
}


def photo_files(project):
    numbers = {n for group in PHOTO_NUMBERS.values() for n in group}
    files = {}
    for n in sorted(numbers):
        path = Path(f"../photo-{n:02}.jpg")
        if (project / path).is_file():
            files[n] = path
    return files


# Short display names only. The manifests determine which views exist.
NAMES = {
    "room-08": "Northwest bedroom",
    "room-09": "Middle bedroom",
    "room-10-a": "Kitchen",
    "room-10-b": "Sitting area",
    "room-10-c": "Kitchen · Pantry",
    "room-10-d": "Superellips & Sjuan",
    "room-10-e": "Kitchen · Work area",
    "room-10-f": "Sink & shelves",
    "room-10-m": "Peninsula",
    "room-10-q": "Hob, drawers & pendants",
    "room-11-a": "Living room · Windows",
    "room-12": "Entrance hall",
    "room-12-b": "Stained glass",
    "room-12-c": "Stair rail",
    "room-13": "Bathroom",
    "room-14": "Southwest bedroom",
    "room-15": "Balcony",
    "room-01": "Study",
    "room-02": "Utility entrance",
    "room-02-b": "Lower hall",
    "room-02-d": "Groventré · Coat rails",
    "room-02-e": "Groventré · Bathroom threshold",
    "room-02-f": "Groventré · Open shelves",
    "room-03": "Family room",
    "room-03-b": "Family room · Hearth",
    "room-04": "Shower & changing area",
    "room-04-a": "Southeast storage",
    "room-04-c": "Sauna",
    "room-05": "Laundry room",
    "room-06": "WC & shower",
    "room-07": "Storage room",
    "room-16": "Stair hall",
    "view-entrance-side-SW": "Entrance side",
    "view-entrance-south": "South path",
    "view-garden-side-NE": "Garden side",
    "elevation-north": "North elevation",
    "topdown-lower-floor": "Lower floor plan",
    "topdown-upper-floor": "Upper floor plan",
}
PLANNED_NAMES = {
    "room-10-b": "Dining area",
    "room-14": "Office",
    "room-01": "Guest room & yoga",
    "room-01-b": "Guest room · Window seat",
    "room-01-c": "Guest room · Overhead",
    "room-02": "Hall & utility entrance",
    "room-04": "Workshop",
    "room-07": "Computer room",
    "room-07-b": "Desk & shelving",
    "room-07-c": "Braun radio",
}
# The current plans split these rooms. Elsewhere, a suffix is a camera angle.
CURRENT_ROOMS = {
    "room-02": "2a",
    "room-02-b": "2b",
    "room-04-a": "4a",
    "room-04": "4b",
    "room-04-c": "4c",
    "room-10-a": "10a",
    "room-10-b": "10b",
}


def _views(root, folder, state, photos=None):
    manifest = root / folder / "render-manifest.json"
    data = json.loads(manifest.read_text(encoding="utf-8"))
    rows = []
    for entry in data["renders"].values():
        view = entry["view"]
        name = (
            NAMES.get(view) or entry.get("note") or view.replace("-", " ").capitalize()
        )
        if state == "new":
            name = PLANNED_NAMES.get(view, name)
        settings = entry.get("view_settings", {})
        kind = "room" if settings.get("detail") else entry["kind"]
        group = entry["floor"] if kind == "room" else kind
        room = entry.get("room")
        if state == "current":
            room = CURRENT_ROOMS.get(view, room)
        number = (
            view[5:].replace("-", "") if view.startswith("room-") else entry.get("room")
        )
        files = {"": entry["file"]}
        if kind == "plan":
            files["-labelled"] = entry.get("labelled_file")
            for key, ext in (("drawing", "png"), ("svg", "svg")):
                drawing = f"floor-plan-{entry['floor']}.{ext}"
                if drawing in data.get("floor_plans", {}):
                    files[key] = data["floor_plans"][drawing]["file"]
        urls = {}
        for key, file in files.items():
            if not file:
                continue
            path = folder / file
            version = hashlib.sha256((root / path).read_bytes()).hexdigest()[:12]
            urls[key] = f"{quote(path.as_posix())}?v={version}"
        rows.append(
            {
                "id": view,
                "group": group,
                "number": number or "",
                "room": room or "",
                "name": name,
                "files": urls,
                "photos": [
                    photos[n] for n in PHOTO_NUMBERS.get(view, ()) if photos and n in photos
                ],
                "camera": [
                    entry.get("camera"),
                    entry.get("target"),
                    settings.get("lens"),
                    settings.get("ortho"),
                ],
            }
        )
    return sorted(rows, key=lambda row: row["id"])


def write_site(stage: Path, project: Path):
    """Write both HTML pages into the stage. Keep all links relative to the published tree."""
    templates = project / "site"
    catalog = {}
    photos = {
        n: {"number": f"{n:02}", "src": path.as_posix()}
        for n, path in photo_files(project).items()
    }
    for state in ("current", "new"):
        folder = Path(f"{state}-state")
        catalog[state] = _views(stage, folder / "renders", state, photos)
        catalog[state + "-empty"] = _views(stage, folder / "renders-unfurnished", state)

    template = (templates / "gallery.html").read_text(encoding="utf-8")
    links = [
        f'<a href="compare/{file}">{name}</a>'
        for file, name in (
            ("lower-floor.html", "Lower floor"),
            ("entrance-and-interiors.html", "Entrance and interiors"),
        )
        if (project / "compare" / file).is_file()
    ]
    references = ""
    if links:
        references = (
            '<h3>Photo references</h3><section>'
            + "".join(links)
            + "</section>"
        )

    def bundle(names, suffix):
        return "\n".join((templates / (name + suffix)).read_text(encoding="utf-8") for name in names)

    def write(destination, comparing=False):
        components = ["navigation", "lightbox", "menus"]
        if comparing:
            components.append("compare")
        style = bundle(["style", *components], ".css")
        viewer = bundle([*components, "viewer"], ".js")
        # Keep notes with HTML characters safe in the inline script.
        data = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).replace(
            "<", "\\u003c"
        )
        scripts = f"const catalog = {data};\nconst comparing = {json.dumps(comparing)};\n{viewer}"
        page = template.replace("<!-- photo references -->", references)
        page = page.replace("/* styles */", style).replace("/* scripts */", scripts)
        destination.parent.mkdir(exist_ok=True)
        destination.write_text(page, encoding="utf-8")

    write(stage / "index.html")
    write(stage / "compare" / "index.html", comparing=True)

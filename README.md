# House gallery

GitHub Actions publishes the gallery to GitHub Pages on each push to `main`.
You can also run **Publish gallery** from the Actions tab.

The site is public. Each HTML page asks search engines to exclude it from their index.
This request does not restrict access to the site, files or repository.

## Preview

Run `python3 publish_gallery.py --output /tmp/gallery-preview` with an empty output directory.
Open `index.html` in that directory. The exporter uses the saved renders and needs no Blender installation.

## Walkthrough

Serve the exported preview over HTTP so that the browser can load the modules and 3D models.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory /tmp/gallery-preview
```

Open [the preview](http://127.0.0.1:8000/), select a room and click **Walk through the house**.
Click the scene once to capture the mouse. Move the mouse to turn as far as you want.
Press **Esc** to release the mouse. Click the scene again to resume.
If the browser blocks mouse capture, drag to the left or right edge and hold to keep turning.
Use **WASD** to move and **Shift** to run. Aim at a nearby door and press **E**.
Use **L** for the room lights, **N** for day or night, and **P** to switch layouts.
Press **K** to save a PNG without the controls. Press **H** for shortcuts and room selection.

Press **T** to select the time slider. Drag it or use the arrow keys for five-minute steps.
Use **[** and **]** for 15-minute steps, even when the mouse is captured.
Select a date to compare seasons. Both layouts use the same local time in Uppsala.
The default is noon today. You can also specify a [date and time](3d-model/walk/?room=11&date=2026-03-21&time=12:00) in the URL.

The walkthrough estimates the sun position from the [house location](https://widerlov.se/bostader/klippvagen-10/)
and the [US Naval Observatory equations](https://aa.usno.navy.mil/faq/sun_approx).
The balcony faces about 16° west of true north, based on the [house](https://www.openstreetmap.org/way/107576721)
and [garage](https://www.openstreetmap.org/way/107576655) footprints
([© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)).
The simulation assumes clear skies. It excludes shadows from trees and nearby houses.

The walkthrough requires WebGL 2. It loads the selected GLB first and keeps each layout
in memory after its first use. The walkthrough calculates indirect daylight from the window panes when it loads each layout.
The sun casts shadows through the windows. The shadow map updates when the sun or a door moves.
Still views and screenshots combine four samples to smooth fine edges.
Light and material appearance can differ from the offline Blender renders. If the floor plan changes,
check the room boundaries in `3d-model/walk/rooms.js` and the stairs and doors in `physics.js`.
The local `vendor.js` bundle includes Three.js 0.180.0 and its GLTFLoader.
See [the Three.js license](3d-model/walk/THREE-LICENSE.txt).

## Publish changes

If you change the model, rebuild the gallery in the local house project first.
The repository contains only the gallery inputs and publishing files.

The local model project uses a Git filter to remove Blender file paths from PNG metadata.
For a new checkout that produces renders, configure the filter before you stage PNG files.

```sh
git config --local filter.house-render.clean 'python3 strip_render_path.py'
git config --local filter.house-render.required true
git config --local filter.house-render.smudge cat
```

1. Run `git add -u` to stage changes to tracked files.
2. If you added views or photos, run `python3 publish_gallery.py --list-files` and review the list.
   Use `git add -f -- <path>` only for new gallery files on the list.
3. Review the files with `git diff --cached --stat`.
4. Commit the changes and run `git push origin main`.

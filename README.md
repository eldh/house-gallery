# House gallery

GitHub Actions publishes the gallery to GitHub Pages on each push to `main`.
You can also run **Publish gallery** from the Actions tab.

The site is public. Each HTML page asks search engines to exclude it from their index.
This request does not restrict access to the site, files or repository.

## Preview

Run `python3 publish_gallery.py --output /tmp/gallery-preview` with an empty output directory.
Open `index.html` in that directory. The exporter uses the saved renders and needs no Blender installation.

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

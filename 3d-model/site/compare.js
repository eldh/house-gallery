function createComparison({ rebuild, openPhoto, setState }) {
  byId("compare-controls").innerHTML = `
    <select class="control" id="mode" aria-label="Compare">
      <option value="house">Current vs planned</option>
      <option value="furniture">Furnished vs empty</option>
      <option value="photos-current">Photo vs current</option>
      <option value="photos-new">Photo vs planned</option>
    </select>`;
  byId("compare-layout").innerHTML = `
    <div class="segmented" role="group" aria-label="Comparison layout">
      <button id="side" aria-label="Side by side" title="Side by side">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 3h6v14H2zM12 3h6v14h-6z"/></svg>
        <span>Side by side</span>
      </button>
      <button id="reveal" aria-label="Reveal" title="Reveal">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4H2v12h5m6 0h5V4h-5M10 1v18"/></svg>
        <span>Reveal</span>
      </button>
    </div>`;

  function panel(side) {
    return `
      <div class="compare-caption ${side}">
        <button class="compare-expand">
          <span></span>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8V3h5m4 0h5v5M3 12v5h5m4 0h5v-5"/></svg>
        </button>
        <a class="icon-button" target="_blank" rel="noopener">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 4H3v13h13v-5M11 3h6v6m0-6L8 12"/></svg>
        </a>
      </div>
      <button class="compare-photo ${side}"><img alt=""></button>`;
  }

  byId("comparison").innerHTML = `
    <div class="compare-fit">
      <div id="pair">
        ${panel("before")}
        ${panel("after")}
        <div id="drag" hidden>
          <input id="slider" type="range" min="0" max="100" value="50"
                 aria-label="Reveal the left image" aria-describedby="hint">
          <span aria-hidden="true">
            <svg viewBox="0 0 20 20"><path d="m7 6-4 4 4 4m6-8 4 4-4 4"/></svg>
          </span>
        </div>
      </div>
    </div>
    <p id="compare-error" role="alert" hidden>An image is missing. Select another view.</p>
    <p id="angles" hidden>The camera angle changed. Use Side by side to compare details.</p>
    <p id="hint" hidden>Drag the divider or use the arrow keys to move it.</p>`;

  const mode = byId("mode");
  const isPhotoMode = () => mode.value.startsWith("photos-");
  const pair = byId("pair");
  const slider = byId("slider");
  const panels = ["before", "after"].map(side => ({
    button: pair.querySelector(".compare-photo." + side),
    expand: pair.querySelector("." + side + " .compare-expand"),
    link: pair.querySelector("." + side + " a"),
    image: pair.querySelector("." + side + " img")
  }));
  const images = panels.map(panel => panel.image);
  panels[0].link.insertAdjacentHTML("afterend", `
    <div id="reference-nav" role="group" aria-label="Reference photos" hidden>
      <button class="icon-button" aria-label="Previous photo" title="Previous photo">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12 4-6 6 6 6"/></svg>
      </button>
      <span aria-live="polite"></span>
      <button class="icon-button" aria-label="Next photo" title="Next photo">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m8 4 6 6-6 6"/></svg>
      </button>
    </div>`);
  const referenceNav = byId("reference-nav");
  const referenceNumbers = new Map();
  let layout = "side";
  const photos = [];

  function pairs(left, right) {
    const matches = new Map(catalog[right].map(row => [row.id, row]));
    const result = [];
    for (const row of catalog[left]) {
      const match = matches.get(row.id);
      if (!match) continue;
      const files = {};
      for (const [key, file] of Object.entries(row.files)) {
        if (match.files[key]) files[key] = [file, match.files[key]];
      }
      const name = row.name === match.name ? row.name : row.name + " → " + match.name;
      const room = row.room === match.room ? row.room : row.room + " → " + match.room;
      const changed = JSON.stringify(row.camera) !== JSON.stringify(match.camera);
      result.push({ ...row, name, room, files, changed });
    }
    return result;
  }

  function photoPairs(state) {
    return catalog[state].filter(row => row.photos?.length).map(row => ({
      ...row, files: { "": [row.photos[0].src, row.files[""]] }
    }));
  }

  function rows(state) {
    if (isPhotoMode()) mode.value = "photos-" + state;
    const sets = {
      house: pairs("current", "new"),
      furniture: pairs(state, state + "-empty"),
      "photos-current": photoPairs("current"),
      "photos-new": photoPairs("new")
    };
    for (const option of mode.options) option.disabled = !sets[option.value].length;
    if (mode.selectedOptions[0].disabled) mode.value = "house";
    byId("state-switch").hidden = mode.value === "house";
    return sets[mode.value];
  }

  function split() {
    const [left, right] = photos.map(photo => photo.subtitle);
    pair.style.setProperty("--split", slider.value + "%");
    slider.setAttribute("aria-valuetext", `${left} ${slider.value}%, ${right} ${100 - slider.value}%`);
  }

  function showPanel(index, name, file, subtitle) {
    const src = "../" + file;
    const alt = name + " · " + subtitle;
    const { button, expand, link, image } = panels[index];
    expand.querySelector("span").textContent = subtitle;
    expand.title = "Expand " + subtitle;
    expand.setAttribute("aria-label", expand.title);
    link.href = src;
    link.title = "Open " + subtitle + " in a new tab";
    link.setAttribute("aria-label", link.title);
    button.disabled = layout === "reveal";
    image.alt = alt;
    image.src = src;
    photos[index] = { src, alt, subtitle };
  }

  function display({ id, name, files, changed, photos: references }, format, params) {
    byId("gallery").href = "../index.html#" + params;
    const photoMode = isPhotoMode();
    params.set("mode", photoMode ? "photos" : mode.value);
    params.set("layout", layout);
    const reveal = layout === "reveal";
    pair.classList.toggle("reveal", reveal);
    byId("reveal").setAttribute("aria-pressed", String(reveal));
    byId("side").setAttribute("aria-pressed", String(!reveal));
    byId("drag").hidden = !reveal;
    byId("angles").hidden = !changed && !photoMode;
    byId("angles").textContent = photoMode ? "The photo and model can show different angles."
      : "The camera angle changed. Use Side by side to compare details.";
    byId("hint").hidden = !reveal || changed || photoMode;
    byId("compare-error").hidden = true;
    referenceNav.hidden = !photoMode || references.length < 2;
    if (photoMode) {
      showPanel(1, name, files[format][1], params.get("state") === "new" ? "Planned" : "Current");
      let index = Math.max(0, references.findIndex(photo => photo.number === referenceNumbers.get(id)));
      function selectPhoto() {
        const { number, src } = references[index];
        files[format][0] = src;
        referenceNumbers.set(id, number);
        params.set("photo", number);
        referenceNav.querySelector("span").textContent = (index + 1) + " / " + references.length;
        showPanel(0, name, src, "Photo " + number);
      }
      selectPhoto();
      referenceNav.querySelectorAll("button").forEach((button, i) => {
        button.onclick = () => {
          index = (index + (i ? 1 : -1) + references.length) % references.length;
          byId("compare-error").hidden = true;
          selectPhoto();
          split();
          history.replaceState(null, "", "#" + params);
        };
      });
    } else {
      const labels = mode.value === "house" ? ["Current", "Planned"] : ["Furnished", "Empty"];
      labels.forEach((label, i) => showPanel(i, name, files[format][i], label));
    }
    slider.value = 50;
    split();
  }

  function restore(params) {
    mode.value = params.get("mode") === "photos"
      ? (params.get("state") === "current" ? "photos-current" : "photos-new")
      : params.get("mode");
    if (!mode.value) mode.value = "house";
    referenceNumbers.clear();
    if (isPhotoMode()) referenceNumbers.set(params.get("view"), params.get("photo"));
    layout = params.get("layout") === "reveal" ? "reveal" : "side";
  }

  panels.forEach(({ button, expand, image }, index) => {
    image.onerror = () => { byId("compare-error").hidden = false; };
    image.onload = () => {
      if (images.every(img => img.complete && img.naturalHeight)) {
        const ratios = images.map(img => img.naturalWidth / img.naturalHeight);
        pair.style.setProperty("--ratio", isPhotoMode() ? ratios[1] : Math.min(...ratios));
      }
    };
    button.onclick = expand.onclick = event => openPhoto(index, event.currentTarget);
  });
  for (const id of ["side", "reveal"]) {
    byId(id).onclick = () => {
      if (layout === id) return;
      layout = id;
      rebuild();
    };
  }
  slider.oninput = split;
  mode.onchange = () => {
    if (isPhotoMode()) setState(mode.value.slice("photos-".length));
    else rebuild();
  };
  return { rows, display, restore, getPhoto: (index = 0) => photos[index] };
}

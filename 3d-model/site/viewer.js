const byId = id => document.getElementById(id);
const groups = { upper: "Upper floor", lower: "Lower floor", exterior: "Exterior", plan: "Floor plans" };
const drawing = byId("drawing"), area = byId("floor"), furniture = byId("furnishing");
const strip = byId("strip"), photo = byId("photo"), image = byId("image");
const sidebar = byId("sidebar"), toggle = byId("toggle");
const mobile = matchMedia("(max-width: 900px)");
const switches = document.querySelectorAll("[data-state]");
let state, selected, rows, position;

function setSidebar(open) {
  sidebar.hidden = !open;
  toggle.setAttribute("aria-expanded", open);
  const overlay = mobile.matches && open;
  byId("shade").hidden = !overlay;
  document.querySelector("main").inert = overlay;
  if (overlay) byId("dismiss").focus();
  if (!open && sidebar.contains(document.activeElement)) toggle.focus();
}
toggle.onclick = () => setSidebar(sidebar.hidden);
byId("shade").onclick = byId("dismiss").onclick = () => setSidebar(false);
mobile.onchange = () => setSidebar(!mobile.matches);
setSidebar(!mobile.matches);

const navigation = createNavigation({ onSelect(id) {
  if (mobile.matches) setSidebar(false);
  show(id);
}});
const lightbox = createLightbox({ getPhoto, step });
const comparison = comparing ? createComparison({ rebuild, openPhoto, setState }) : null;
for (const id of ["image-tools", "photo", "furniture", "empty-key", "compare"]) byId(id).hidden = comparing;
for (const id of ["comparison", "gallery", "compare-controls", "compare-layout"]) byId(id).hidden = !comparing;
if (comparing) {
  for (const link of document.querySelectorAll("#files-dialog a")) link.href = "../" + link.getAttribute("href");
}
for (const [key, label] of Object.entries(groups)) area.add(new Option(label, key));
const refreshMenus = createMenus();
if (!navigator.platform.includes("Mac")) byId("search-key").textContent = "Ctrl K";
byId("search").onclick = navigation.openSearch;

function getPhoto(index) {
  const subtitle = (state === "new" ? "Planned" : "Current") + " · " + furniture.selectedOptions[0].text;
  return {
    title: rows[position].name,
    count: byId("count").textContent,
    ...(comparing ? comparison.getPhoto(index) : { src: image.src, alt: image.alt, subtitle })
  };
}
function openPhoto(index = comparing ? 1 : 0, trigger = document.activeElement) {
  if (mobile.matches && !sidebar.hidden) {
    setSidebar(false);
    trigger = toggle;
  }
  lightbox.open(index, trigger);
}
byId("expand").onclick = () => openPhoto(0, byId("expand"));
let touch, swiped;
photo.onpointerdown = event => {
  swiped = false;
  touch = event.pointerType === "touch" ? event : null;
};
photo.onpointerup = event => {
  if (touch?.pointerId !== event.pointerId) return;
  const dx = event.clientX - touch.clientX;
  swiped = Math.abs(dx) > Math.max(44, Math.abs(event.clientY - touch.clientY) * 1.5);
  if (swiped) step(dx < 0 ? 1 : -1);
  touch = null;
};
photo.onclick = event => {
  if (!swiped || !event.detail) openPhoto(0, photo);
};
image.onload = () => image.style.setProperty("--ratio", image.naturalWidth / image.naturalHeight);
image.onerror = () => { image.hidden = true; byId("error").hidden = false; };

function thumbnail(row) {
  const button = document.createElement("button");
  button.title = [row.number, row.name].filter(Boolean).join(" · ");
  button.setAttribute("aria-label", button.title);
  button.tabIndex = -1;
  button.onclick = () => show(row.id);
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  img.loading = "lazy";
  img.src = comparing ? "../" + row.files[""][1] : row.files[""];
  button.append(img);
  return button;
}
function rebuild() {
  const key = state + (furniture.value === "empty" ? "-empty" : "");
  const available = comparing ? comparison.rows(state) : catalog[key];
  for (const button of switches) button.setAttribute("aria-pressed", button.dataset.state === state);
  for (const option of area.options) {
    option.disabled = !!option.value && !available.some(row => row.group === option.value);
  }
  if (area.selectedOptions[0]?.disabled) area.value = "";
  rows = (area.value ? [area.value] : Object.keys(groups)).flatMap(group =>
    available.filter(row => row.group === group));
  const room = selected.split("-").slice(0, 2).join("-");
  const active = rows.find(row => row.id === selected)
    || rows.find(row => row.id.split("-").slice(0, 2).join("-") === room) || rows[0];
  const hadFocus = strip.contains(document.activeElement);
  navigation.populate(rows);
  strip.replaceChildren(...rows.map(thumbnail));
  show(active.id);
  if (hadFocus) strip.children[position].focus();
}

function show(id) {
  selected = id;
  position = rows.findIndex(row => row.id === id);
  const row = rows[position];
  const { group, name, files } = row;
  navigation.select(id);
  const last = strip.querySelector("[aria-current]");
  if (last) {
    last.removeAttribute("aria-current");
    last.tabIndex = -1;
  }
  const thumb = strip.children[position];
  thumb.tabIndex = 0;
  thumb.setAttribute("aria-current", "true");
  if (strip.contains(document.activeElement)) thumb.focus({ preventScroll: true });
  thumb.scrollIntoView({ block: "nearest", inline: "center" });
  byId("title").textContent = name;
  document.title = name + " · Klippvägen 10";
  byId("location").textContent = [area.value ? "" : groups[group], row.room ? "Room " + row.room : ""]
    .filter(Boolean).join(" / ");
  byId("count").textContent = String(position + 1).padStart(2, "0") + " / " + rows.length;
  drawing.hidden = group !== "plan";
  for (const option of drawing.options) option.disabled = !files[option.value];
  const format = group === "plan" && files[drawing.value] ? drawing.value : "";
  if (group === "plan") drawing.value = format;
  const params = new URLSearchParams({ state, view: id });
  // Browsers require HTTP to load the WebGL modules and 3D models.
  const walk = location.protocol === "file:" ? "https://eldh.github.io/house-gallery/3d-model/walk/" : comparing ? "../walk/" : "walk/";
  const roomNumber = Number(id.match(/^room-(\d+)/)?.[1]) || 10;
  byId("walk").href = walk + "?" + new URLSearchParams({ state, room: roomNumber });
  if (format) params.set("drawing", format);
  if (area.value) params.set("floor", area.value);
  const empty = furniture.value === "empty";
  if (empty) params.set("empty", 1);
  if (comparing) {
    comparison.display(row, format, params);
  } else {
    byId("error").hidden = true;
    image.hidden = false;
    image.alt = [name, state === "new" ? "Planned" : "Current", furniture.selectedOptions[0].text,
      format && drawing.selectedOptions[0].text].filter(Boolean).join(" · ");
    image.src = byId("full").href = byId("download").href = files[format];
    const hasView = key => catalog[key].some(item => item.id === id && item.files[format]);
    const both = !empty && hasView("new") && hasView("current");
    const link = byId("compare");
    const furnishedPair = hasView(state) && hasView(state + "-empty");
    const mode = both ? "house" : furnishedPair ? "furniture" : "photos";
    link.hidden = mode === "photos" && !row.photos.length;
    link.href = "compare/index.html#" + params + "&mode=" + mode;
  }
  history.replaceState(null, "", "#" + params);
  refreshMenus();
  lightbox.refresh();
}

function restore() {
  const params = new URLSearchParams(location.hash.slice(1));
  state = params.get("state") === "current" ? "current" : "new";
  selected = params.get("view") || "room-11-a";
  furniture.value = params.get("empty") === "1" ? "empty" : "furnished";
  area.value = Object.hasOwn(groups, params.get("floor")) ? params.get("floor") : "";
  drawing.value = params.get("drawing") || "";
  comparison?.restore(params);
  rebuild();
}
function step(direction) {
  show(rows[(position + direction + rows.length) % rows.length].id);
}
function setState(next) {
  state = next;
  rebuild();
}
for (const button of switches) button.onclick = () => setState(button.dataset.state);
area.onchange = furniture.onchange = rebuild;
drawing.onchange = () => show(selected);
byId("previous").onclick = () => step(-1);
byId("next").onclick = () => step(1);
for (const id of ["files", "shortcuts"]) {
  const dialog = byId(id + "-dialog");
  const close = byId("dismiss").cloneNode(true);
  close.removeAttribute("id");
  close.classList.remove("mobile");
  close.setAttribute("aria-label", "Close dialog");
  close.onclick = () => dialog.close();
  dialog.prepend(close);
  dialog.onclick = event => {
    if (event.target === dialog && !dialog.matches(":hover")) dialog.close();
  };
  byId(id).onclick = () => dialog.showModal();
}
document.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || document.querySelector("dialog[open]")) return;
  if (event.target.matches("textarea, input:not([type=range])") || event.target.isContentEditable) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key !== "k" || event.shiftKey) return;
    event.preventDefault();
    navigation.openSearch();
    return;
  }
  if (event.shiftKey && key !== "?") return;
  if (event.target.matches("input, select") && !["/", "?"].includes(key)) return;
  const link = byId(comparing ? "gallery" : "compare");
  if (key === "escape" && mobile.matches && !sidebar.hidden) setSidebar(false);
  else if (key === "[") toggle.click();
  else if (key === "/") navigation.openSearch();
  else if (key === "?") byId("shortcuts").click();
  else if (key === "arrowright") step(1);
  else if (key === "arrowleft") step(-1);
  else if (key === "home") show(rows[0].id);
  else if (key === "end") show(rows.at(-1).id);
  else if (key === "f" || (event.target === document.body && [" ", "enter"].includes(key))) openPhoto();
  else if (key === "p" && !byId("state-switch").hidden) switches[state === "new" ? 0 : 1].click();
  else if (key === "e" && !comparing) {
    furniture.value = furniture.value === "empty" ? "furnished" : "empty";
    rebuild();
  } else if (key === "c" && !link.hidden) link.click();
  else return;
  event.preventDefault();
});
window.addEventListener("hashchange", restore);
restore();

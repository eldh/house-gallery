function createLightbox({ getPhoto, step }) {
  const dialog = document.createElement("dialog");
  dialog.className = "lightbox";
  dialog.setAttribute("aria-labelledby", "lb-title");
  dialog.innerHTML = `
    <div class="lb-caption" aria-live="polite" aria-atomic="true">
      <strong id="lb-title"></strong>
      <span class="lb-subtitle"></span>
    </div>
    <div class="lb-actions">
      <button class="lb-zoom" aria-label="Zoom in" title="Zoom in">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5M7.5 10.5h6"/>
          <path class="lb-plus" d="M10.5 7.5v6"/>
        </svg>
      </button>
      <button class="lb-close" aria-label="Close" title="Close (Esc)" autofocus>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>
        <kbd>Esc</kbd>
      </button>
    </div>
    <div class="lb-stage">
      <img alt="" draggable="false">
      <p role="alert" hidden>The browser cannot open this image. Select another view.</p>
    </div>
    <div class="lb-nav">
      <button class="lb-prev" aria-label="Previous view" title="Previous view (←)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5.5-6.5 6.5 6.5 6.5"/></svg>
      </button>
      <span class="lb-count"></span>
      <button class="lb-next" aria-label="Next view" title="Next view (→)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5.5 6.5 6.5-6.5 6.5"/></svg>
      </button>
    </div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const stage = find(".lb-stage"), image = find("img"), zoom = find(".lb-zoom");
  let side, opener, drag, moved, enlarged = false, x = 0, y = 0;

  function pan(dx, dy) {
    const clamp = (value, limit) => Math.sign(value) * Math.max(0, Math.min(Math.abs(value), limit));
    x = clamp(dx, image.clientWidth - stage.clientWidth / 2);
    y = clamp(dy, image.clientHeight - stage.clientHeight / 2);
    image.style.transform = `translate(${x}px, ${y}px) scale(2)`;
  }

  function setZoom(on, point) {
    enlarged = on;
    dialog.classList.toggle("lb-enlarged", on);
    zoom.title = on ? "Zoom out" : "Zoom in";
    zoom.setAttribute("aria-label", zoom.title);
    if (on) {
      const rect = stage.getBoundingClientRect();
      pan(point ? rect.left + rect.width / 2 - point.clientX : 0,
          point ? rect.top + rect.height / 2 - point.clientY : 0);
    } else {
      image.style.transform = "";
      x = y = 0;
    }
  }

  function refresh() {
    if (!dialog.open) return;
    const photo = getPhoto(side);
    drag = null;
    setZoom(false);
    find("#lb-title").textContent = photo.title;
    find(".lb-subtitle").textContent = photo.subtitle;
    find(".lb-count").textContent = photo.count;
    find("[role=alert]").hidden = true;
    image.alt = photo.alt;
    image.src = photo.src;
  }

  function open(index = 0, trigger = document.activeElement) {
    side = index;
    opener = trigger;
    dialog.showModal();
    refresh();
  }
  const close = () => dialog.close();
  dialog.onclose = () => {
    if (!dialog.open) opener?.focus({ preventScroll: true });
  };
  image.onload = () => {
    image.style.setProperty("--lb-ratio", image.naturalWidth / image.naturalHeight);
    image.hidden = zoom.disabled = false;
  };
  image.onerror = () => {
    image.hidden = zoom.disabled = true;
    find("[role=alert]").hidden = false;
  };
  find(".lb-close").onclick = close;
  find(".lb-prev").onclick = () => step(-1);
  find(".lb-next").onclick = () => step(1);
  zoom.onclick = () => setZoom(!enlarged);
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      step(event.key === "ArrowRight" ? 1 : -1);
    }
  };
  dialog.onclick = event => {
    if (event.target === dialog) close();
  };
  stage.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.target.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y };
    moved = false;
  };
  stage.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 5) moved = true;
    if (enlarged && moved) pan(drag.x + dx, drag.y + dy);
  };
  stage.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    drag = null;
    if (!enlarged && Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.5)) {
      moved = true;
      step(dx < 0 ? 1 : -1);
    }
  };
  stage.onpointercancel = () => { drag = null; };
  stage.onclick = event => {
    if (moved) return;
    if (event.target === image) setZoom(!enlarged, event);
    else close();
  };
  window.addEventListener("resize", () => {
    if (dialog.open && enlarged) pan(x, y);
  });
  return { open, refresh, isOpen: () => dialog.open, close };
}

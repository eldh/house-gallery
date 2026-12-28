function createNavigation({ onSelect }) {
  const list = byId("list");
  const buttons = new Map();
  const expanded = new Map();
  const paths = {
    bed: "M2 19v-6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6M2 16h20M5 11V5h14v6m-7-4v4",
    kitchen: "M3 8h18v13H3zM6 4h3m6 0h3M3 12h18m-13 4h8",
    dining: "M2 10h20M5 10v10m14-10v10M12 3v2m-3 2 3-2 3 2",
    sofa: "M5 10V7q0-3 3-3h8q3 0 3 3v3M5 18v2m14-2v2M3 18h18l1-6a2 2 0 0 0-4-1l-1 3H7l-1-3a2 2 0 0 0-4 1Z",
    door: "M2 21h20M5 21V3h14v18m-5-9h1",
    bath: "M2 11h20m-1 0-1 4q-1 4-5 4H9q-4 0-5-4l-1-4m2 0V6a3 3 0 0 1 6 0M7 19l-1 2m11-2 1 2",
    stairs: "M2 20h5v-5h5v-5h5V5h5M3 11l7-7",
    desk: "M3 4h18v13H3zM12 17v4m-5 0h10",
    balcony: "M2 10h20M4 10v10h16V10M8 10v10m4-10v10m4-10v10M6 7V3h12v4",
    box: "M3 4h18v5H3zM5 9v11h14V9m-9 4h4",
    sauna: "M3 16h18v4H3zM7 12c-4-4 3-5 0-9m5 9c-4-4 3-5 0-9m5 9c-4-4 3-5 0-9",
    tools: "m3 18 10-10a5 5 0 0 1 6-5l-3 3 2 2 3-3a5 5 0 0 1-5 6L6 21z",
    laundry: "M4 3h16v18H4zM8 6h1m3 0h1m3.5 7.5a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0",
    plan: "M3 3h18v18H3zM11 3v8H3m8 6v4m5-10h5",
    house: "M2 11 12 3l10 8M5 9v12h14V9m-9 12v-8h4v8",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
    chevron: "m9 6 6 6-6 6"
  };
  const roomIcons = {
    1: "bed", 2: "door", "2a": "door", "2b": "door", 3: "sofa", 4: "tools",
    "4a": "box", "4b": "bath", "4c": "sauna", 5: "laundry", 6: "bath", 7: "desk",
    8: "bed", 9: "bed", 10: "kitchen", "10a": "kitchen", "10b": "sofa", 11: "sofa",
    12: "door", 13: "bath", 14: "desk", 15: "balcony", 16: "stairs"
  };
  function iconFor(row) {
    if (row.group === "plan") return "plan";
    if (row.name === "Dining area") return "dining";
    if (row.name === "Study") return "desk";
    if (row.name === "Storage room") return "box";
    if (row.name === "Southwest bedroom") return "bed";
    return roomIcons[String(row.room).split(" → ").pop()] || "house";
  }
  function icon(key) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" class="nav-${key}"><path d="${paths[key]}"/></svg>`;
  }
  function span(text, className) {
    const node = document.createElement("span");
    node.className = className;
    node.textContent = text;
    return node;
  }

  function button(parent, label, symbol, number) {
    const node = document.createElement("button");
    node.tabIndex = -1;
    if (symbol) node.innerHTML = icon(symbol);
    node.append(span(label, "nav-label"));
    if (number) node.append(span(number, "nav-number"));
    parent.append(node);
    return node;
  }

  function disclose(toggle, open) {
    toggle.setAttribute("aria-expanded", open);
    toggle.nextElementSibling.hidden = !open;
    expanded.set(toggle.id, open);
  }

  function section(parent, key, label, symbol, number) {
    const toggle = button(parent, label, symbol, number);
    toggle.id = "nav-" + key;
    toggle.querySelector(".nav-label").insertAdjacentHTML("afterend", icon("chevron"));
    const panel = document.createElement("div");
    panel.className = symbol ? "angles" : "rooms";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-labelledby", toggle.id);
    parent.append(panel);
    disclose(toggle, expanded.get(toggle.id) ?? !symbol);
    toggle.onclick = () => {
      makeTabStop(toggle);
      disclose(toggle, panel.hidden);
    };
    return panel;
  }

  const entries = [];
  let restoreFocus = false;
  function populate(rows) {
    restoreFocus = list.contains(document.activeElement);
    list.replaceChildren();
    buttons.clear();
    entries.length = 0;
    for (const [group, floor] of Object.entries(groups)) {
      const members = rows.filter(row => row.group === group);
      if (!members.length) continue;
      const rooms = section(list, group, floor);
      // Subdivided rooms such as 4a and 4b have separate room codes.
      const byRoom = new Map();
      for (const row of members) {
        const key = row.room || row.id;
        if (!byRoom.has(key)) byRoom.set(key, []);
        byRoom.get(key).push(row);
      }
      for (const angles of byRoom.values()) {
        const first = angles[0];
        const room = String(first.room);
        const title = room === "10" ? "Kitchen & dining" : first.name;
        const panel = angles.length > 1
          ? section(rooms, first.id, title, iconFor(first), room.padStart(2, "0"))
          : rooms;
        for (const row of angles) {
          const nested = panel !== rooms;
          let label = row.name;
          if (nested) label = label === title ? "Overview" : label.split(" · ").pop();
          if (row.id === "room-11-a") label = "Living room";
          const code = room.includes("→") ? room.replaceAll(" ", "")
            : /^[0-9]+[a-z]$/.test(room) ? room.padStart(3, "0") : row.number;
          const node = button(panel, label, !nested && iconFor(row), code);
          const name = nested && row.name !== title ? title + " · " + label : row.name;
          node.title = name;
          node.dataset.view = row.id;
          node.onclick = () => onSelect(row.id);
          buttons.set(row.id, node);
          const keywords = normalize([name, row.name, row.id, floor, code, row.number, room, label].join(" "));
          entries.push({ row, name, floor, code, keywords });
        }
      }
    }
    if (dialog.open) filter();
  }

  function makeTabStop(node) {
    const last = list.querySelector('[tabindex="0"]');
    if (last) last.tabIndex = -1;
    node.tabIndex = 0;
  }
  function select(id) {
    const node = buttons.get(id);
    if (!node) return;
    list.querySelector("[aria-current]")?.removeAttribute("aria-current");
    node.setAttribute("aria-current", "true");
    for (let panel = node.parentElement; panel !== list; panel = panel.parentElement) {
      if (panel.hidden) disclose(panel.previousElementSibling, true);
    }
    makeTabStop(node);
    if (restoreFocus || list.contains(document.activeElement)) node.focus({ preventScroll: true });
    restoreFocus = false;
    node.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  list.onkeydown = event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const { key, target } = event;
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const panel = target.hasAttribute("aria-expanded") ? target.nextElementSibling : null;
    if (key === "ArrowLeft") {
      if (panel && !panel.hidden) disclose(target, false);
      else if (target.parentElement !== list) {
        const parent = target.parentElement.previousElementSibling;
        makeTabStop(parent);
        parent.focus();
      }
      return;
    }
    if (key === "ArrowRight" && panel) {
      if (panel.hidden) disclose(target, true);
      else onSelect(panel.querySelector("[data-view]").dataset.view);
      return;
    }

    // Include collapsed cameras. select() opens the path and moves focus.
    const views = [...buttons.values()];
    const first = panel ? panel.querySelector("[data-view]") : target;
    const index = views.indexOf(first);
    if (key === "Home") onSelect(views[0].dataset.view);
    else if (key === "End") onSelect(views.at(-1).dataset.view);
    else {
      const offset = key === "ArrowUp" ? -1 : panel ? 0 : 1;
      onSelect(views[(index + offset + views.length) % views.length].dataset.view);
    }
  };

  const dialog = document.createElement("dialog");
  dialog.className = "search-dialog";
  dialog.setAttribute("aria-label", "Find a view");
  dialog.innerHTML = `
    <div class="search-input">
      ${icon("search")}
      <input role="combobox" aria-label="Search rooms and views" aria-controls="view-results"
        aria-expanded="true" aria-autocomplete="list" placeholder="Search rooms and views…"
        autocomplete="off" spellcheck="false" autofocus>
      <button aria-label="Close search">Esc</button>
    </div>
    <div id="view-results" role="listbox" aria-label="Views"></div>
    <p role="status" hidden>No matching views</p>
    <div class="search-tips"><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>↵</kbd> Open view</div>`;
  document.body.append(dialog);
  const input = dialog.querySelector("input");
  const results = byId("view-results");
  dialog.querySelector("button").onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog) dialog.close();
  };

  function normalize(value) {
    return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  }
  let active;
  function highlight(option, scroll = true) {
    active?.setAttribute("aria-selected", "false");
    active = option;
    if (!active) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    active.setAttribute("aria-selected", "true");
    input.setAttribute("aria-activedescendant", active.id);
    if (scroll) active.scrollIntoView({ block: "nearest" });
  }
  function filter() {
    results.replaceChildren();
    const words = normalize(input.value).trim().split(/\s+/);
    for (const { row, code, floor, name, keywords } of entries) {
      const matches = words.every(word => {
        if (/^\d+$/.test(word)) return Number(word) === parseInt(row.number, 10) || keywords.split(" ").includes(word);
        return keywords.includes(word);
      });
      if (!matches) continue;
      const option = document.createElement("div");
      option.id = "result-" + row.id;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", "false");
      option.innerHTML = icon(iconFor(row));
      option.append(span(name, "nav-label"), span(floor, "search-floor"), span(code, "nav-number"));
      option.onpointermove = event => {
        if (event.pointerType === "mouse" && active !== option) highlight(option, false);
      };
      option.onclick = () => {
        dialog.close();
        onSelect(row.id);
      };
      results.append(option);
    }
    dialog.querySelector("[role=status]").hidden = !!results.childElementCount;
    results.scrollTop = 0;
    highlight(results.firstElementChild);
  }
  input.oninput = filter;
  input.onkeydown = event => {
    if (event.isComposing || !active) return;
    if (event.key === "Enter") active.click();
    else if (event.key === "ArrowDown") highlight(active.nextElementSibling || results.firstElementChild);
    else if (event.key === "ArrowUp") highlight(active.previousElementSibling || results.lastElementChild);
    else return;
    event.preventDefault();
  };
  function openSearch() {
    input.value = "";
    dialog.showModal();
    input.focus();
    filter();
  }
  return { populate, select, openSearch };
}

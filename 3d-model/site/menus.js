function createMenus() {
  const controls = [...document.querySelectorAll("main select")].map(select => {
    const trigger = document.createElement("button");
    const label = select.getAttribute("aria-label");
    trigger.type = "button";
    trigger.id = select.id + "-trigger";
    trigger.className = "menu-trigger " + select.className;
    trigger.setAttribute("role", "combobox");
    trigger.setAttribute("aria-label", label);
    trigger.setAttribute("aria-expanded", "false");
    trigger.innerHTML = '<span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 8 4 4 4-4"/></svg>';

    // Keep the select as the source for values, availability and change events.
    const wrapper = select.closest("label");
    if (wrapper) {
      wrapper.querySelector("select + svg")?.remove();
      wrapper.before(select);
      wrapper.append(trigger);
    } else {
      select.after(trigger);
    }
    select.classList.add("menu-source");
    const anchor = wrapper || trigger;
    const list = document.createElement("div");
    list.id = select.id + "-options";
    list.className = "menu-options";
    list.hidden = true;
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", label);
    document.body.append(list);
    trigger.setAttribute("aria-controls", list.id);

    let active, prefix, lastKey;
    function refresh() {
      trigger.hidden = select.hidden;
      trigger.disabled = select.disabled;
      trigger.firstElementChild.textContent = select.selectedOptions[0]?.text || "";
      if (!list.hidden) close();
    }
    function close() {
      list.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-activedescendant");
    }
    function highlight(item) {
      if (!item || item === active) return;
      active?.classList.remove("active");
      active = item;
      active.classList.add("active");
      trigger.setAttribute("aria-activedescendant", item.id);
      item.scrollIntoView({ block: "nearest" });
    }
    function choose(item) {
      close();
      if (select.selectedIndex === item.index) return;
      select.selectedIndex = item.index;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function open() {
      trigger.focus({ preventScroll: true });
      list.replaceChildren();
      active = null;
      prefix = "";
      for (const option of select.options) {
        if (option.hidden) continue;
        const item = document.createElement("div");
        item.index = option.index;
        item.id = list.id + "-" + option.index;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", option.selected);
        item.textContent = option.text;
        if (option.selected) {
          item.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10 4 4 8-8"/></svg>');
        }
        if (option.disabled) {
          item.setAttribute("aria-disabled", "true");
        } else {
          item.onpointermove = event => {
            if (event.pointerType === "mouse") highlight(item);
          };
          item.onclick = () => choose(item);
        }
        list.append(item);
      }
      const rect = anchor.getBoundingClientRect();
      list.hidden = false;
      list.style.minWidth = Math.max(158, rect.width) + "px";
      const top = rect.bottom + 5;
      list.style.top = top + "px";
      list.style.maxHeight = Math.max(0, innerHeight - top - 8) + "px";
      list.style.left = Math.max(8, Math.min(rect.left, innerWidth - list.offsetWidth - 8)) + "px";
      trigger.setAttribute("aria-expanded", "true");
      highlight(list.querySelector('[aria-selected="true"]') || list.querySelector('[role=option]:not([aria-disabled])'));
    }
    // Focus stays on the combobox, including when a pointer selects an option.
    list.onmousedown = event => event.preventDefault();
    trigger.onclick = () => list.hidden ? open() : close();
    trigger.onblur = close;
    window.addEventListener("resize", close);
    document.addEventListener("pointerdown", event => {
      if (!list.hidden && !anchor.contains(event.target) && !list.contains(event.target)) close();
    });
    trigger.onkeydown = event => {
      const key = event.key;
      if (list.hidden) {
        if (["ArrowDown", "ArrowUp"].includes(key)) {
          event.preventDefault();
          open();
        }
        return;
      }
      event.stopPropagation();
      if (key === "Tab") return close();
      if (event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      const items = [...list.querySelectorAll('[role=option]:not([aria-disabled])')];
      const index = items.indexOf(active);
      if (key === "Escape") close();
      else if (active && (key === "Enter" || key === " ")) choose(active);
      else if (key === "ArrowDown") highlight(items[(index + 1) % items.length]);
      else if (key === "ArrowUp") highlight(items[(index + items.length - 1) % items.length]);
      else if (key === "Home") highlight(items[0]);
      else if (key === "End") highlight(items.at(-1));
      else if (key.length === 1) {
        const letter = key.toLowerCase();
        prefix = event.timeStamp - lastKey < 600 && prefix !== letter ? prefix + letter : letter;
        lastKey = event.timeStamp;
        const ordered = items.slice(index + 1).concat(items.slice(0, index + 1));
        highlight(ordered.find(item => item.textContent.toLowerCase().startsWith(prefix)));
      }
    };
    return refresh;
  });
  return () => controls.forEach(refresh => refresh());
}

const $ = (selector) => document.querySelector(selector);
const shortcuts = [
  ["Move", "W A S D"],
  ["Run", "Shift"],
  ["Start mouse look", "Click scene"],
  ["Look around", "Mouse / ↑ ↓ ← →"],
  ["Release the mouse", "Esc"],
  ["Open or close a door", "E"],
  ["Room lights", "L"],
  ["Focus the time slider", "T"],
  ["Shift time by 15 minutes", "[  ]"],
  ["Day or night", "N"],
  ["Current or planned", "P"],
  ["Save a screenshot", "K"],
  ["Fullscreen", "F"],
  ["Reset position", "R"],
  ["Controls and rooms", "H"],
];

export function createUI(action, rooms) {
  const panel = $("dialog");
  const hud = $("#hud");
  const loader = $("#loader");
  const nightButton = $('[data-action="night"]');
  const lightButton = $('[data-action="light"]');
  const models = document.querySelectorAll("[data-model]");
  const door = $("#interact");
  const message = $("#toast");
  const time = $("#time");
  const calendar = $("#date");
  const previous = {};
  const roomButtons = new Map();
  let toastTimer;

  for (const [label, key] of shortcuts) {
    const row = document.createElement("div");
    row.append(label);
    const kbd = document.createElement("kbd");
    kbd.textContent = key;
    row.append(kbd);
    $("#bindings").append(row);
  }

  for (const floor of new Set(rooms.map((room) => room.floor))) {
    const column = document.createElement("div");
    const title = document.createElement("h4");
    title.textContent = floor;
    column.append(title);
    for (const room of rooms.filter((room) => room.floor === floor)) {
      const button = document.createElement("button");
      button.dataset.room = room.id;
      roomButtons.set(room, button);
      const number = document.createElement("span");
      number.textContent =
        room.id > 16 ? "↗" : String(room.id).padStart(2, "0");
      button.append(number, room.name);
      column.append(button);
    }
    $("#rooms").append(column);
  }

  function help(open) {
    if (open && !panel.open) panel.showModal();
    if (!open && panel.open) panel.close();
  }

  const focusTime = () => time.focus({ preventScroll: true });
  time.oninput = () => action("time", time.valueAsNumber);
  time.onpointerup = () => time.blur();
  calendar.onchange = () => {
    if (calendar.validity.valid) action("date", calendar.value);
  };
  calendar.onblur = () => {
    if (!calendar.validity.valid) calendar.value = previous.date;
  };
  time.onkeydown = (event) => {
    if (event.key === "Escape" || event.key === "Enter") {
      event.preventDefault();
      $("#view").focus({ preventScroll: true });
    }
  };

  $("#close").onclick = () => help(false);
  panel.addEventListener("keydown", (event) => {
    if (
      event.code === "KeyH" &&
      !event.repeat &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      event.stopPropagation();
      action("help");
    }
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.dataset.room) {
      help(false);
      action("jump", Number(button.dataset.room));
    } else if (button.dataset.model) {
      if (button.getAttribute("aria-pressed") !== "true") action("state");
    } else if (button.dataset.action) {
      if (button.dataset.action === "reset") help(false);
      action(button.dataset.action);
    }
  });

  function status({
    room,
    planned,
    night,
    lit,
    look,
    prompt,
    date,
    minutes,
    altitude,
  }) {
    if (date !== previous.date) {
      calendar.value = date;
      previous.date = date;
    }
    if (minutes !== previous.minutes) {
      const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
      const minute = String(minutes % 60).padStart(2, "0");
      const label = `${hour}:${minute}`;
      time.value = minutes;
      time.setAttribute("aria-valuetext", label);
      $("#clock").textContent = label;
      previous.minutes = minutes;
    }
    if (altitude !== previous.altitude) {
      $("#altitude").textContent = `Sun ${Math.round(altitude)}°`;
      previous.altitude = altitude;
    }
    const key = planned ? "plannedName" : "currentName";
    if (room && (previous.room !== room.id || planned !== previous.planned)) {
      $("#room").textContent = room[key] ?? room.name;
      $("#floor").textContent = room.floor;
      for (const button of panel.querySelectorAll("[data-room]")) {
        button.setAttribute(
          "aria-current",
          String(Number(button.dataset.room) === room.id),
        );
      }
      previous.room = room.id;
    }
    if (planned !== previous.planned) {
      for (const [destination, button] of roomButtons) {
        button.lastChild.textContent = destination[key] ?? destination.name;
      }
      for (const item of models) {
        item.setAttribute(
          "aria-pressed",
          String((item.dataset.model === "planned") === planned),
        );
      }
      previous.planned = planned;
    }
    if (night !== previous.night) {
      nightButton.setAttribute("aria-pressed", String(night));
      nightButton.title = night ? "Switch to day (N)" : "Switch to night (N)";
      nightButton
        .querySelector("use")
        .setAttribute("href", night ? "#moon" : "#sun");
      previous.night = night;
    }
    if (lit !== previous.lit) {
      lightButton.setAttribute("aria-pressed", String(lit));
      lightButton.title = lit
        ? "Switch the lights off (L)"
        : "Switch the lights on (L)";
      previous.lit = lit;
    }
    if (look !== previous.look) {
      hud.dataset.look = look;
      $("#look-hint").hidden = look === "paused";
      $("#look-hint span").textContent =
        look === "fallback" ? "Drag to look" : "Look";
      $("#release").hidden = look !== "locked";
      $('[data-action="play"]').hidden = look !== "paused";
      previous.look = look;
    }
    const aiming = look === "locked" && !!prompt;
    if (aiming !== previous.aiming) {
      $("#aim").hidden = !aiming;
      previous.aiming = aiming;
    }
    if (prompt !== previous.prompt) {
      door.hidden = !prompt;
      door.querySelector("span").textContent = prompt;
      previous.prompt = prompt;
    }
  }

  function loading(fraction) {
    loader.hidden = fraction === null;
    hud.hidden = !loader.hidden;
    if (loader.hidden) return;
    loader.querySelector("a").hidden = true;
    loader.querySelector("progress").hidden = false;
    loader.querySelector("progress").value = fraction;
    loader.querySelector("output").textContent =
      Math.floor(fraction * 100) + "%";
    loader.querySelector("p span").textContent =
      fraction >= 1 ? "Preparing the scene" : "Loading the house";
  }
  function error(text) {
    loader.hidden = false;
    hud.hidden = true;
    loader.querySelector("p span").textContent = text;
    loader.querySelector("output").textContent = "";
    loader.querySelector("progress").hidden = true;
    loader.querySelector("a").hidden = false;
  }
  function toast(text) {
    clearTimeout(toastTimer);
    message.textContent = text;
    message.hidden = false;
    toastTimer = setTimeout(() => {
      message.hidden = true;
    }, 2100);
  }

  return {
    status,
    loading,
    error,
    toast,
    help,
    focusTime,
    isHelpOpen: () => panel.open,
  };
}

const shortcuts = {
  Escape: "pause",
  KeyE: "door",
  KeyL: "light",
  KeyN: "night",
  KeyP: "state",
  KeyK: "screenshot",
  KeyF: "fullscreen",
  KeyR: "reset",
  KeyH: "help",
};
const movement = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ShiftLeft",
  "ShiftRight",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const mouseSensitivity = 0.003;

export function bindControls(canvas, action, wake) {
  const keys = new Set();
  let yaw = 0,
    pitch = 0;
  let stick, drag, hover;
  let paused = false;
  const locked = () => document.pointerLockElement === canvas;

  function clear() {
    keys.clear();
    stick = drag = hover = null;
    yaw = pitch = 0;
  }

  function turn(dx, dy, sensitivity = mouseSensitivity) {
    yaw -= dx * sensitivity;
    pitch -= dy * sensitivity;
  }

  function look() {
    const delta = [yaw, pitch];
    yaw = pitch = 0;
    return delta;
  }

  // Hover works without permission. A click allows turns past the screen edge.
  async function lock() {
    paused = false;
    hover = null;
    canvas.focus({ preventScroll: true });
    if (!canvas.requestPointerLock || locked()) return;
    try {
      await canvas.requestPointerLock({ unadjustedMovement: true });
    } catch (error) {
      if (error.name !== "NotSupportedError") return;
      try {
        await canvas.requestPointerLock();
      } catch {
        // Keep hover active if the browser blocks pointer lock.
      }
    }
  }

  window.addEventListener("keydown", (event) => {
    if (
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.defaultPrevented ||
      document.querySelector("dialog[open]") ||
      event.target.closest("input,textarea,select,[contenteditable]")
    )
      return;
    if (movement.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    } else if (shortcuts[event.code]) {
      event.preventDefault();
      if (!event.repeat) action(shortcuts[event.code]);
    }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", clear);
  window.addEventListener("resize", clear);
  document.addEventListener("visibilitychange", clear);
  document.addEventListener("pointerlockchange", () => {
    clear();
    paused = !locked();
    wake();
  });
  document.addEventListener("mousemove", (event) => {
    if (locked()) turn(event.movementX, event.movementY);
  });
  canvas.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse") hover = null;
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (locked() || event.button !== 0) return;
    if (event.pointerType === "mouse") {
      action("play");
      return;
    }
    const pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    if (event.clientX < innerWidth / 2) stick = pointer;
    else drag = pointer;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (locked()) return;
    if (event.pointerType === "mouse") {
      if (paused || !document.hasFocus()) return;
      // Use CSS pixels outside pointer lock. Rebase after leaving the canvas,
      // changing rooms, or using the controls so the view cannot jump.
      if (hover)
        turn(event.clientX - hover.clientX, event.clientY - hover.clientY);
      hover = event;
      return;
    }
    if (event.pointerId === stick?.id) {
      const dx = event.clientX - stick.x,
        dy = event.clientY - stick.y;
      for (const [key, distance] of [
        ["KeyW", -dy],
        ["KeyS", dy],
        ["KeyA", -dx],
        ["KeyD", dx],
      ]) {
        if (distance > 13) keys.add(key);
        else keys.delete(key);
      }
    }
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    turn(dx, dy, 0.004);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  function release(event) {
    if (event.pointerId === stick?.id) {
      for (const key of ["KeyW", "KeyA", "KeyS", "KeyD"]) keys.delete(key);
      stick = null;
    }
    if (event.pointerId === drag?.id) drag = null;
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);
  return {
    keys,
    get mode() {
      return locked() ? "locked" : paused ? "paused" : "hover";
    },
    lock,
    togglePause() {
      if (locked()) document.exitPointerLock();
      else {
        paused = !paused;
        hover = null;
        yaw = pitch = 0;
      }
    },
    look,
    clear,
  };
}

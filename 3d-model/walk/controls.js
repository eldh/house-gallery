const shortcuts = {
  Escape: "pause",
  KeyE: "door",
  KeyL: "light",
  KeyN: "night",
  KeyT: "focusTime",
  BracketLeft: "earlier",
  BracketRight: "later",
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
  let stick, drag;
  let requesting = false;
  let fallback = false;
  let reported = false;
  const locked = () => document.pointerLockElement === canvas;

  function clear() {
    keys.clear();
    stick = drag = null;
    yaw = pitch = 0;
  }

  function turn(dx, dy, sensitivity = mouseSensitivity) {
    yaw -= dx * sensitivity;
    pitch -= dy * sensitivity;
  }

  function look(dt) {
    // When pointer lock fails, keep turning while the drag reaches an edge.
    if (drag?.mouse && fallback) {
      const left = Math.max(0, 1 - drag.x / 35);
      const right = Math.max(0, 1 - (innerWidth - drag.x) / 35);
      yaw += Math.max(-1, Math.min(1, left - right)) * dt * 2.4;
    }
    const delta = [yaw, pitch];
    yaw = pitch = 0;
    return delta;
  }

  function lockError() {
    // A browser can both reject the promise and fire pointerlockerror.
    if (!requesting) return;
    requesting = false;
    fallback = true;
    if (!reported) {
      reported = true;
      action("lockError");
    }
    wake();
  }

  async function lock() {
    if (locked() || requesting) return;
    canvas.focus({ preventScroll: true });
    requesting = true;
    if (!canvas.requestPointerLock) return lockError();
    try {
      await canvas.requestPointerLock();
    } catch {
      lockError();
    }
  }

  function release() {
    requesting = fallback = false;
    clear();
    if (locked()) document.exitPointerLock();
    wake();
  }

  window.addEventListener("keydown", (event) => {
    if (
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.defaultPrevented ||
      document.querySelector("dialog[open]") ||
      event.target.closest(
        "input:not(#time),textarea,select,[contenteditable]",
      ) ||
      (event.target.id === "time" &&
        (event.code.startsWith("Arrow") || event.code === "Escape"))
    )
      return;
    if (movement.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    } else if (shortcuts[event.code]) {
      event.preventDefault();
      if (
        !event.repeat ||
        event.code === "BracketLeft" ||
        event.code === "BracketRight"
      )
        action(shortcuts[event.code]);
    }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", clear);
  window.addEventListener("resize", clear);
  document.addEventListener("visibilitychange", clear);
  document.addEventListener("pointerlockerror", lockError);
  document.addEventListener("pointerlockchange", () => {
    // A menu may have opened while the permission prompt was active.
    if (locked() && !requesting) return release();
    requesting = fallback = false;
    clear();
    wake();
  });
  document.addEventListener("mousemove", (event) => {
    if (locked()) turn(event.movementX, event.movementY);
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (locked() || event.button !== 0) return;
    const mouse = event.pointerType === "mouse";
    if (mouse && !fallback) {
      action("play");
      if (!fallback) return;
    }
    const pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      mouse,
    };
    canvas.setPointerCapture(event.pointerId);
    if (!mouse && event.clientX < innerWidth / 2) stick = pointer;
    else drag = pointer;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (locked()) return;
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
    turn(dx, dy, drag.mouse ? mouseSensitivity : 0.004);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  function endDrag(event) {
    if (event.pointerId === stick?.id) {
      for (const key of ["KeyW", "KeyA", "KeyS", "KeyD"]) keys.delete(key);
      stick = null;
    }
    if (event.pointerId === drag?.id) drag = null;
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("lostpointercapture", endDrag);
  return {
    keys,
    get mode() {
      return locked() ? "locked" : fallback ? "fallback" : "paused";
    },
    lock,
    release,
    look,
    clear,
  };
}

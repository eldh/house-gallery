const shortcuts = {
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

export async function requestLook(canvas) {
  canvas.focus({ preventScroll: true });
  if (matchMedia("(pointer: coarse)").matches) return;
  try {
    await canvas.requestPointerLock();
  } catch {
    document.body.classList.add("drag-only");
  }
}

export function bindControls(canvas, action) {
  const keys = new Set();
  let yaw = 0,
    pitch = 0;
  let stick, drag;
  const locked = () => document.pointerLockElement === canvas;
  function clear() {
    keys.clear();
    stick = drag = null;
    yaw = pitch = 0;
  }
  function look() {
    const delta = [yaw, pitch];
    yaw = pitch = 0;
    return delta;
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
  document.addEventListener("visibilitychange", clear);
  document.addEventListener("pointerlockchange", () => {
    clear();
    if (locked()) document.body.classList.remove("drag-only");
  });
  document.addEventListener("pointerlockerror", () =>
    document.body.classList.add("drag-only"),
  );
  document.addEventListener("mousemove", (event) => {
    if (!locked()) return;
    yaw -= event.movementX * 0.002;
    pitch -= event.movementY * 0.002;
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (locked() || event.button !== 0) return;
    const touch = event.pointerType === "touch";
    const pointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      touch,
      moved: false,
    };
    canvas.setPointerCapture(event.pointerId);
    if (touch && event.clientX < innerWidth / 2) stick = pointer;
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
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    drag.moved = true;
    yaw -= dx * 0.004;
    pitch -= dy * 0.004;
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  function release(event) {
    if (event.pointerId === stick?.id) {
      for (const key of ["KeyW", "KeyA", "KeyS", "KeyD"]) keys.delete(key);
      stick = null;
    }
    if (event.pointerId !== drag?.id) return;
    if (event.type === "pointerup" && !drag.touch && !drag.moved)
      action("play");
    drag = null;
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("lostpointercapture", release);
  return {
    keys,
    get locked() {
      return locked();
    },
    look,
    clear,
  };
}

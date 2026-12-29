import * as THREE from "./vendor.js";
import { GLTFLoader } from "./vendor.js";
import { rooms, roomAt } from "./rooms.js";
import { createUI } from "./ui.js";
import { bindControls } from "./controls.js";
import { createPhysics } from "./physics.js";
import { createVisuals } from "./visuals.js";

const canvas = document.querySelector("#view");
const parameters = new URLSearchParams(location.search);
const eyeHeight = 1.62;
const camera = new THREE.PerspectiveCamera(
  68,
  innerWidth / innerHeight,
  0.035,
  140,
);
camera.rotation.order = "YXZ";
const cache = new Map();
const loader = new GLTFLoader();
const lights = new Set(rooms.map((room) => room.id));
const ui = createUI(action, rooms);
const controls = bindControls(canvas, action, wake);
const roomById = new Map(rooms.map((room) => [room.id, room]));
const startRoom = Number(parameters.get("room")) || 10;

let night = parameters.get("night") === "1";
let renderer;
let house;
let loading = false;
let resumeLook = false;
let remaining = 0;
let lastFrame = 0;

function wake() {
  remaining = 1.3;
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  // Limit edge distortion during turns on wide screens.
  const halfWidth = Math.tan(THREE.MathUtils.degToRad(48));
  camera.fov = Math.min(
    68,
    2 * THREE.MathUtils.radToDeg(Math.atan(halfWidth / camera.aspect)),
  );
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5, 1920 / innerWidth));
  renderer.setSize(innerWidth, innerHeight, false);
  wake();
}

function roomId() {
  const { x, y, z } = camera.position;
  return roomAt(x, y, z);
}

function jump(id) {
  const room = roomById.get(id) || roomById.get(10);
  camera.position.set(
    room.x,
    eyeHeight + (room.floor === "Upper floor" ? 2.75 : 0),
    room.z,
  );
  camera.rotation.set(room.pitch, room.yaw, 0);
  house.physics.place(camera.position, eyeHeight);
  controls.clear();
}

async function load(state) {
  loading = true;
  controls.clear();
  try {
    if (!cache.has(state)) {
      ui.loading(0);
      const url = "../" + state + "-state/klippvagen-10-" + state + ".glb";
      const { scene: model } = await loader.loadAsync(url, (event) => {
        if (event.total) ui.loading(event.loaded / event.total);
      });
      ui.loading(1);
      const scene = new THREE.Scene();
      scene.add(model);
      model.updateMatrixWorld(true);
      const physics = createPhysics(model, state);
      const visuals = createVisuals(scene, model, state, roomAt, renderer);
      cache.set(state, { scene, physics, visuals, state });
    }
    const first = !house;
    house = cache.get(state);
    house.visuals.update(night, lights);
    if (first) jump(startRoom);
    else house.physics.place(camera.position, eyeHeight);
    wake();
    ui.loading(null);
  } catch (error) {
    console.error(error);
    if (house) {
      ui.loading(null);
      ui.toast("Could not load the other house. Press P to retry.");
    } else {
      ui.error(
        "Could not load the house. Check the connection and reload the page.",
      );
    }
  } finally {
    controls.clear();
    loading = false;
  }
}

function screenshot() {
  const file = [
    "klippvagen",
    house.state,
    "room-" + roomId(),
    night ? "night" : "day",
    Date.now(),
  ].join("-");
  renderer.render(house.scene, camera);
  canvas.toBlob((blob) => {
    if (!blob) return ui.toast("Could not save the screenshot.");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = file + ".png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    ui.toast("Screenshot saved");
  }, "image/png");
}

function action(name, value) {
  if (loading || !house) return;
  wake();
  const id = roomId();
  switch (name) {
    case "pause":
      controls.togglePause();
      break;
    case "play":
      controls.lock();
      break;
    case "door":
      if (!house.physics.interact(camera))
        ui.toast("Move closer and look at the door.");
      break;
    case "state":
      load(house.state === "new" ? "current" : "new");
      break;
    case "night":
      night = !night;
      break;
    case "light":
      if (lights.has(id)) lights.delete(id);
      else lights.add(id);
      break;
    case "help":
      controls.clear();
      if (ui.isHelpOpen()) {
        ui.help(false);
        if (resumeLook) controls.lock();
      } else {
        resumeLook = controls.mode === "locked";
        if (resumeLook) document.exitPointerLock();
        ui.help(true);
      }
      break;
    case "fullscreen":
      if (!document.fullscreenEnabled) {
        ui.toast("Fullscreen is unavailable.");
        break;
      }
      (document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      ).catch(() => ui.toast("Fullscreen is unavailable."));
      break;
    case "reset":
      jump(startRoom);
      break;
    case "jump":
      jump(value);
      if (resumeLook) controls.lock();
      break;
    case "screenshot":
      screenshot();
      break;
  }
}

function frame(time) {
  requestAnimationFrame(frame);
  if (!house || loading || document.hidden) return;
  const { keys } = controls;
  const [yaw, pitch] = controls.look();
  if (keys.size || yaw || pitch) wake();
  // Keep the last frame on screen until the controls or the scene change.
  if (remaining <= 0) return;
  const dt = Math.min(0.08, (time - lastFrame) / 1000);
  lastFrame = time;
  // Match the door animation's time step on slower GPUs.
  remaining -= Math.min(dt, 0.04);
  const { physics, visuals, scene, state } = house;
  if (!ui.isHelpOpen()) {
    const axis = (plus, minus) =>
      Number(keys.has(plus)) - Number(keys.has(minus));
    camera.rotation.y += yaw + axis("ArrowLeft", "ArrowRight") * dt * 1.85;
    camera.rotation.x = THREE.MathUtils.clamp(
      camera.rotation.x + pitch + axis("ArrowUp", "ArrowDown") * dt * 1.4,
      -1.53,
      1.53,
    );
    const forward = axis("KeyW", "KeyS");
    const right = axis("KeyD", "KeyA");
    if (forward || right) {
      const speed =
        keys.has("ShiftLeft") || keys.has("ShiftRight") ? 3.75 : 1.85;
      const distance = (dt * speed) / Math.hypot(forward, right);
      const s = Math.sin(camera.rotation.y),
        c = Math.cos(camera.rotation.y);
      physics.move(
        camera.position,
        distance * (right * c - forward * s),
        -distance * (right * s + forward * c),
        eyeHeight,
      );
    }
  }
  if (physics.update(dt, camera.position))
    ui.toast("Step aside to let the door move.");
  const id = roomId();
  visuals.update(night, lights, dt);
  ui.status({
    room: roomById.get(id),
    planned: state === "new",
    night,
    lit: lights.has(id),
    look: controls.mode,
    prompt: physics.target(camera),
  });
  renderer.render(scene, camera);
}

try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.65;
  resize();
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", wake);
  canvas.addEventListener("webglcontextrestored", wake);
  load(parameters.get("state") === "current" ? "current" : "new");
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  ui.error(
    "This walkthrough needs WebGL 2. Enable hardware acceleration or try another browser.",
  );
}

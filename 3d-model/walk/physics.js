import * as THREE from "./vendor.js";

// The model uses metres. North is -Z in the glTF world.
const upper = 2.75,
  radius = 0.172;
const west = 5.16,
  east = 7.35,
  middle = (west + east) / 2;
const stairsEnd = 2.9,
  landing = stairsEnd - 7 * 0.235;
const clamp = THREE.MathUtils.clamp;
const inStairs = (x, north) =>
  x > west && x < east && north > 0 && north < stairsEnd;

function floorAt(x, north, level) {
  if (inStairs(x, north)) {
    // Smooth both flights into ramps to prevent head bob on the individual treads.
    const rise = clamp((north - landing) / (stairsEnd - landing), 0, 1);
    return (upper / 2) * (1 + (x < middle ? -rise : rise));
  }
  if (north < 0) return upper - 0.05; // Front porch
  return level * upper - (north > 8.1 ? 0.03 : 0);
}

// Make a height slice for each storey once, when we load its model. A small
// occupancy grid avoids casting rays against a million triangles on each frame.
const scale = 40,
  width = 16 * scale,
  depth = 10.3 * scale;
function occupancy(model, moving) {
  const cells = [new Uint8Array(width * depth), new Uint8Array(width * depth)];
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  function visit(object) {
    if (
      moving.has(object) ||
      /^(Label|Terrain|Trees|Round_trees|Hedges|Garden|Stair|Balustrade|Landing|Garage|Roof|Attic|Ceiling|Floor_|Lamps|Pendant)/i.test(
        object.name,
      )
    )
      return;
    if (object.isMesh) {
      const geometry = object.geometry;
      const coords = geometry.attributes.position,
        indices = geometry.index?.array;
      const n = indices?.length ?? coords.count;
      for (let i = 0; i < n; i += 3) {
        a.fromBufferAttribute(coords, indices ? indices[i] : i).applyMatrix4(
          object.matrixWorld,
        );
        b.fromBufferAttribute(
          coords,
          indices ? indices[i + 1] : i + 1,
        ).applyMatrix4(object.matrixWorld);
        c.fromBufferAttribute(
          coords,
          indices ? indices[i + 2] : i + 2,
        ).applyMatrix4(object.matrixWorld);
        const low = Math.min(a.y, b.y, c.y),
          high = Math.max(a.y, b.y, c.y);
        const level = low > 2.5 ? 1 : 0;
        if (high < level * upper + 0.12 || low > level * upper + 1.76) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) * scale));
        const x1 = Math.min(
          width,
          Math.floor(Math.max(a.x, b.x, c.x) * scale) + 1,
        );
        const z0 = Math.max(0, Math.floor(-Math.max(a.z, b.z, c.z) * scale));
        const z1 = Math.min(
          depth,
          Math.floor(-Math.min(a.z, b.z, c.z) * scale) + 1,
        );
        // Record height in centimetres so that we can see over low furniture.
        const height = Math.min(255, Math.ceil((high - level * upper) * 100));
        // Model partitions and cabinetry consist mainly of axis-aligned boxes.
        for (let z = z0; z < z1; z++) {
          const base = z * width;
          for (let x = x0; x < x1; x++)
            cells[level][base + x] = Math.max(cells[level][base + x], height);
        }
      }
    }
    for (const child of object.children) visit(child);
  }
  visit(model);
  return cells;
}

// The exterior doors share meshes with the windows and casings. Extract
// their slabs and hardware only, keeping each threshold and jamb fixed.
function exteriorLeaf(model, kind, left, right, hingeLeft = false) {
  const front = kind === "entrance";
  const level = kind === "garden" ? 0 : 1;
  const wall = level ? "Upper" : "Lower";
  const source = front
    ? /^(Upper_south_wall_-_openings_frames|Entrance_door|Entrance_hardware)$/
    : new RegExp("^" + wall + "_north_wall_-_openings");
  const panel = new THREE.Group();
  panel.name = kind + "_leaf";
  panel.position.set(
    hingeLeft ? left : right,
    level * upper,
    front ? -0.14 : -7.96,
  );
  for (const root of model.children.filter((n) => source.test(n.name))) {
    root.traverse((node) => {
      if (!node.isMesh) return;
      const geometry = node.geometry;
      const position = geometry.attributes.position;
      const index = geometry.index.array;
      const keep = [],
        extract = [];
      const inside = (i) => {
        const x = position.getX(i);
        const y = position.getY(i) - panel.position.y;
        const z = position.getZ(i) - panel.position.z;
        if (x < left - 0.001 || x > right + 0.001 || y < 0.027 || y > 2.041)
          return false;
        // Only the handles extend beyond the thickness of the door.
        if (x > left + 0.01 && x < right - 0.01 && y > 0.88 && y < 1.15)
          return Math.abs(z) < 0.11;
        return front ? Math.abs(z) < 0.035 : z > -0.041 && z < 0.034;
      };
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i],
          b = index[i + 1],
          c = index[i + 2];
        const part = inside(a) && inside(b) && inside(c) ? extract : keep;
        part.push(a, b, c);
      }
      if (!extract.length) return;
      const piece = node.clone();
      piece.geometry = geometry.clone();
      piece.geometry.setIndex(extract);
      piece.position.sub(panel.position);
      panel.add(piece);
      geometry.setIndex(keep);
    });
  }
  if (!panel.children.length) return;
  model.add(panel);
  const reach = right - left;
  const direction = hingeLeft ? 1 : -1;
  return {
    nodes: [panel],
    level,
    open: false,
    progress: 0,
    kind,
    segments: [
      (t) => {
        panel.rotation.y = ((front ? -1 : 1) * direction * t * Math.PI) / 2;
        return [
          panel.position.x,
          panel.position.z,
          direction * reach * Math.cos(panel.rotation.y),
          -direction * reach * Math.sin(panel.rotation.y),
        ];
      },
    ],
  };
}

// Directions and the double-door starting angle follow interior_doors.py.
// Each exported leaf has its local origin on the hinge pin.
const swing = {
  1: 1,
  4: 1,
  5: 1,
  6: -1,
  7: -1,
  8: -1,
  9: 1,
  11: -1,
  13: 1,
  14: -1,
};
function doorsFor(model, state) {
  const doors = new Map(),
    moving = new Set();
  for (const node of model.children) {
    const leaf = node.name.match(/^Interior_leaf_(\d+)(_passive)?$/);
    const slider = node.name.startsWith("V237E_west_leaf_");
    if (!leaf && !slider) continue;
    const id = slider ? "balcony" : Number(leaf[1]);
    const level = slider || id >= 8 ? 1 : 0;
    const initiallyOpen = id === 11;
    if (!doors.has(id))
      doors.set(id, {
        nodes: [],
        segments: [],
        level,
        open: initiallyOpen,
        progress: Number(initiallyOpen),
      });
    const door = doors.get(id);
    moving.add(node);
    door.nodes.push(node);
    if (slider) {
      const start = node.position.clone();
      // Pull the moving panel clear of the mullion before it slides east.
      const offset = (t) => Math.max(0, (t - 0.14) / 0.86) * 1.434;
      const lift = (t) => Math.min(t / 0.14, 1) * 0.156;
      door.slide = true;
      door.kind = "balcony";
      door.segments.push((t) => {
        node.position.set(start.x + offset(t), start.y, start.z - lift(t));
        if (node !== door.nodes[0]) return null;
        return [12.52 + offset(t), -8.013 - lift(t), 1.426, 0];
      });
    } else {
      const turn = ((leaf[2] ? 1 : swing[id]) * Math.PI) / 2;
      const closed = node.quaternion.clone();
      const axis = new THREE.Vector3(0, 1, 0),
        rotation = new THREE.Quaternion();
      if (initiallyOpen)
        closed.premultiply(rotation.setFromAxisAngle(axis, -turn));
      const origin = node.position;
      const bounds = new THREE.Box3().setFromObject(node);
      const reach = Math.max(
        bounds.max.x - origin.x,
        origin.x - bounds.min.x,
        bounds.max.z - origin.z,
        origin.z - bounds.min.z,
      );
      const vector = new THREE.Vector3();
      const end = leaf[2] || [4, 5, 7, 8, 13, 14].includes(id);
      door.segments.push((t) => {
        node.quaternion
          .copy(closed)
          .premultiply(rotation.setFromAxisAngle(axis, turn * t));
        vector.set(end ? -reach : reach, 0, 0).applyQuaternion(node.quaternion);
        return [origin.x, origin.z, vector.x, vector.z];
      });
    }
  }
  // The northwest bedroom keeps its door in both states. The renovated
  // kitchen replaces the old garden leaf with the dining area slider.
  for (const entry of [
    exteriorLeaf(model, "balcony", 2.66, 3.36),
    state === "current" && exteriorLeaf(model, "balcony", 8.34, 9.09, true),
    exteriorLeaf(model, "garden", 4.12, 4.88),
    exteriorLeaf(model, "garden", 6.04, 6.86),
    exteriorLeaf(model, "entrance", 7.48, 8.34),
  ]) {
    if (!entry) continue;
    doors.set(entry.nodes[0], entry);
    moving.add(entry.nodes[0]);
  }
  for (const door of doors.values()) {
    door.pose = (t) => {
      const eased = t * t * (3 - 2 * t);
      door.lines = door.segments.map((set) => set(eased)).filter(Boolean);
      for (const node of door.nodes) node.updateMatrixWorld(true);
    };
    door.pose(door.progress);
  }
  return { doors: [...doors.values()], moving };
}

function touches(door, x, z) {
  const clearance = radius + (door.slide ? 0.048 : 0.036);
  for (const [ox, oz, dx, dz] of door.lines) {
    const t = clamp(
      ((x - ox) * dx + (z - oz) * dz) / (dx * dx + dz * dz),
      0,
      1,
    );
    if ((x - ox - t * dx) ** 2 + (z - oz - t * dz) ** 2 < clearance ** 2)
      return true;
  }
  return false;
}

export function createPhysics(model, state) {
  model.updateMatrixWorld(true);
  const { doors, moving } = doorsFor(model, state);
  const levels = occupancy(model, moving);

  const ray = new THREE.Raycaster(),
    direction = new THREE.Vector3();
  ray.far = 2.05;
  let level = 1;
  function blocked(x, z) {
    const north = -z;
    if (
      x < 0.28 + radius ||
      x > 15.62 - radius ||
      north > (level ? 9.8 : 10.3) - radius
    )
      return true;
    const within = (left, right) => x > left + radius && x < right - radius;
    if (north < 0.28 + radius) {
      // The entrance porch stops at its first step and the two handrails.
      if (!level || north < -1.1 + radius || !within(5.18, 8.48)) return true;
      if (north > -radius && !within(7.504, 8.315)) return true;
    }
    if (north > 7.82 - radius && north < 8.1 + radius) {
      const opening = level
        ? within(2.66, 3.36) ||
          (state === "new" ? within(12.56, 13.9) : within(8.34, 9.09))
        : within(4.12, 4.88) || within(6.04, 6.86);
      if (!opening) return true;
    }

    // The upper hall meets only the east flight. The lower hall meets the west.
    if (
      north > 0 &&
      north < stairsEnd + radius &&
      x > west - radius &&
      x < east + radius
    ) {
      if (Math.abs(x - west) < radius || Math.abs(x - east) < radius)
        return true;
      if (
        north > landing - 0.1 - radius &&
        Math.abs(x - middle) < radius + 0.05
      )
        return true;
      if (north > stairsEnd - radius && x < middle === Boolean(level))
        return true;
      if (inStairs(x, north)) return false;
    }

    const grid = levels[level];
    // The current laundry cupboard narrows the entrance. Allow a sideways
    // step past its corner while retaining the collision at its face.
    const laundry =
      !level &&
      state === "current" &&
      x > 7.12 &&
      x < 7.92 &&
      north > 2.86 &&
      north < 3.55;
    const px = x * scale,
      pz = north * scale,
      r = (laundry ? 0.135 : radius) * scale;
    for (let row = Math.max(0, Math.floor(pz - r)); row <= pz + r; row++) {
      const dy = Math.max(0, Math.abs(row + 0.5 - pz) - 0.5);
      const w = Math.sqrt(Math.max(0, r * r - dy * dy));
      for (let col = Math.floor(px - w); col <= px + w; col++)
        if (grid[row * width + col]) return true;
    }
    return doors.some((d) => d.level === level && touches(d, x, z));
  }

  function place(position, eyeHeight = 1.62) {
    level = Number(position.y - eyeHeight > upper / 2);
    const x = position.x,
      z = position.z;
    // Keep the sight line when a piece of furniture moves between designs.
    if (blocked(x, z)) {
      search: for (let r = 0.04; r < 20; r += 0.04) {
        const count = Math.ceil((2 * Math.PI * r) / 0.04);
        for (let i = 0; i < count; i++) {
          const angle = (2 * Math.PI * i) / count;
          const nx = x + r * Math.cos(angle),
            nz = z + r * Math.sin(angle);
          if (!inStairs(nx, -nz) && !blocked(nx, nz)) {
            position.x = nx;
            position.z = nz;
            break search;
          }
        }
      }
    }
    position.y = floorAt(position.x, -position.z, level) + eyeHeight;
  }

  function move(position, dx, dz, eyeHeight = 1.62) {
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.045));
    for (let i = 0; i < steps; i++) {
      if (!blocked(position.x + dx / steps, position.z))
        position.x += dx / steps;
      if (!blocked(position.x, position.z + dz / steps))
        position.z += dz / steps;
      if (inStairs(position.x, -position.z))
        level = Number(position.x > middle);
    }
    position.y = floorAt(position.x, -position.z, level) + eyeHeight;
  }

  let waiting = false;
  function update(dt, position) {
    let obstructed = false;
    for (const door of doors) {
      if (door.progress === Number(door.open)) continue;
      const step = Math.min(dt, 0.04) / (door.slide ? 1.05 : 0.58);
      const next = clamp(door.progress + (door.open ? step : -step), 0, 1);
      door.pose(next);
      // A person in the sweep must step aside before the door can continue.
      if (door.level === level && touches(door, position.x, position.z)) {
        door.pose(door.progress);
        obstructed = true;
      } else door.progress = next;
    }
    const justBlocked = obstructed && !waiting;
    waiting = obstructed;
    return justBlocked;
  }

  function nearest(camera) {
    ray.set(camera.position, camera.getWorldDirection(direction));
    let best = null,
      distance = ray.far;
    for (const door of doors) {
      if (door.level !== level) continue;
      const hit = ray.intersectObjects(door.nodes, true)[0];
      if (hit && hit.distance < distance) {
        distance = hit.distance;
        best = door;
      }
    }
    if (!best) return null;
    // Keep prompts behind walls and cabinets out of sight.
    for (let t = 0.05; t < distance - 0.08; t += 0.025) {
      const col = Math.floor((camera.position.x + t * direction.x) * scale);
      const row = Math.floor(-(camera.position.z + t * direction.z) * scale);
      const height = levels[level][row * width + col];
      if (
        height &&
        height / 100 >= camera.position.y + t * direction.y - level * upper
      )
        return null;
    }
    return best;
  }

  return {
    move,
    place,
    update,
    target(camera) {
      const door = nearest(camera);
      if (!door) return "";
      return (
        (door.open ? "Close" : "Open") +
        (door.kind ? " " + door.kind + " door" : " door")
      );
    },
    interact(camera) {
      const door = nearest(camera);
      if (!door) return false;
      door.open = !door.open;
      return true;
    },
  };
}

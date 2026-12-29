import * as THREE from "./vendor.js";

// Sample the broad faces of the exterior glazing. The GLB combines windows
// into a few meshes. Each rectangular pane has two triangles on each face.
function windowSamples(model) {
  const sources = [];
  const panes = new Set();
  const a = new THREE.Vector3(),
    b = a.clone(),
    c = a.clone();
  model.traverse((node) => {
    if (
      !node.isMesh ||
      !/^(Glass|Obscure glass|Stained glass|Patterned bathroom glass)$/.test(
        node.material.name,
      )
    )
      return;
    const {
      index,
      attributes: { position },
    } = node.geometry;
    const vertex = (v, i) =>
      v
        .fromBufferAttribute(position, index ? index.getX(i) : i)
        .applyMatrix4(node.matrixWorld);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      vertex(a, i);
      vertex(b, i + 1);
      vertex(c, i + 2);
      const west = a.x < 0.25 && b.x < 0.25 && c.x < 0.25;
      const axis = west ? "x" : "z";
      if (
        Math.abs(a[axis] - b[axis]) > 0.001 ||
        Math.abs(a[axis] - c[axis]) > 0.001
      )
        continue;
      const north = a.z < -7.8 && a.z > -8.1;
      if (!west && !north && (a.z < -0.27 || a.z > 0)) continue;
      const horizontal = west ? "z" : "x";
      const left = Math.min(a[horizontal], b[horizontal], c[horizontal]);
      const right = Math.max(a[horizontal], b[horizontal], c[horizontal]);
      const bottom = Math.min(a.y, b.y, c.y),
        top = Math.max(a.y, b.y, c.y);
      if (right - left < 0.07 || top - bottom < 0.07) continue;
      const key = [west, north, left, right, bottom, top].join("/");
      if (panes.has(key)) continue;
      panes.add(key);
      const cols = Math.ceil((right - left) / 0.49),
        rows = Math.ceil((top - bottom) / 0.49);
      const area = ((right - left) * (top - bottom)) / (cols * rows);
      const transmission = node.material.name === "Glass" ? 1 : 0.55;
      for (let j = 0; j < rows; j++) {
        for (let k = 0; k < cols; k++) {
          const u = left + ((k + 0.5) * (right - left)) / cols;
          const y = bottom + ((j + 0.5) * (top - bottom)) / rows;
          sources.push({
            x: west ? 0.18 : u,
            y,
            z: west ? u : north ? -7.92 : -0.18,
            west,
            energy: area * transmission,
          });
        }
      }
    }
  });
  return sources;
}

// Integrate the visible solid angle of the panes at each probe. Reuse the
// 16 cells/m occupancy grid so furniture and partitions interrupt each ray.
// Store both its intensity and its mean direction for the surface response.
function bakeWindows(model, occupancy) {
  const { data, width, height } = occupancy.image;
  const stride = width * height;
  const sources = windowSamples(model);
  const pixels = new Uint8Array(96 * 32 * 49 * 4);
  let i = 0;
  for (let k = 0; k < 49; k++) {
    const z = -(k + 0.5) / 6;
    for (let j = 0; j < 32; j++) {
      const y = (j + 0.5) / 6;
      for (let h = 0; h < 96; h++) {
        const x = (h + 0.5) / 6;
        let vx = 0,
          vy = 0,
          vz = 0,
          sum = 0;
        for (const s of sources) {
          const dx = s.x - x,
            dy = s.y - y,
            dz = s.z - z;
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > 30 || Math.abs(dy) > 2.7) continue;
          const distance = Math.sqrt(d2);
          const steps = Math.ceil(distance * 16);
          let occluded = false;
          for (let step = 1; step < steps; step++) {
            const t = step / steps;
            const col = ((x + t * dx) * 16) | 0,
              row = ((y + t * dy) * 16 + 3) | 0,
              layer = (5 - (z + t * dz) * 16) | 0;
            if (data[col + row * width + layer * stride]) {
              occluded = true;
              break;
            }
          }
          if (occluded) continue;
          const energy =
            (s.energy * Math.abs(s.west ? dx : dz)) / ((d2 + 0.1) * distance);
          const weight = energy / distance;
          vx += dx * weight;
          vy += dy * weight;
          vz += dz * weight;
          sum += energy;
        }
        const scale = 127 / Math.max(sum, 0.001);
        pixels[i++] = 128 + vx * scale;
        pixels[i++] = 128 + vy * scale;
        pixels[i++] = 128 + vz * scale;
        pixels[i++] = Math.min(255, sum * 115);
      }
    }
  }
  const texture = new THREE.Data3DTexture(pixels, 96, 32, 49);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const daylightGLSL = `
  uniform highp sampler3D windowVolume;
  vec4 windowField(vec3 p, vec3 n) {
    vec3 uvw = (p + .13*n)*vec3(6./96.,6./32.,-6./49.);
    vec4 field = texture(windowVolume,uvw);
    return vec4((field.xyz*255.-128.)/127.,field.w*2.);
  }
  vec3 windowLight(vec4 field, vec3 n) {
    float cosine = max(0.,dot(n,field.xyz));
    return vec3(.91,.96,1.)*field.w*(.34+.66*cosine);
  }
`;

export function createDaylight(scene, model, renderer, occupancy) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const midday = new THREE.Color(0xffe6c6);
  const sunset = new THREE.Color(0xff9644);
  const sun = new THREE.DirectionalLight(midday, 0);
  sun.target.position.set(7.95, 2.6, -4.5);
  sun.position.copy(sun.target.position);
  sun.position.z += 22;
  sun.castShadow = true;
  scene.add(sun, sun.target);

  // Keep the shadow grid fixed to the house as the player turns. The
  // horizontal extent covers the plan diagonal from every solar azimuth.
  const shadow = sun.shadow;
  const halfWidth = 10.25;
  Object.assign(shadow.camera, {
    left: -halfWidth,
    right: halfWidth,
    top: 4,
    bottom: -4,
    near: 0.5,
    far: 40,
  });
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(3072, 2048);
  shadow.radius = 1.5;
  shadow.normalBias = 0.012;
  shadow.bias = -0.00006;
  shadow.autoUpdate = false;
  shadow.needsUpdate = true;
  const doors = [];
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (
      /^(Interior_leaf_|V237E_west_leaf_|(garden|entrance|balcony)_leaf$)/.test(
        node.name,
      )
    )
      doors.push({ node, previous: node.matrix.clone() });
    if (!node.isMesh) return;
    node.receiveShadow = true;
    const name = node.name + node.parent.name;
    node.castShadow =
      !node.material.transmission &&
      !node.material.transparent &&
      !/Trees|Round_trees|Hedges|Garden_shrubs/.test(name);
  });
  const sunDirection = { value: new THREE.Vector3() };
  return {
    uniforms: {
      windowVolume: { value: bakeWindows(model, occupancy) },
      sunDirection,
    },
    update({ direction, altitude }) {
      if (!sunDirection.value.equals(direction)) {
        sunDirection.value.copy(direction);
        sun.intensity = 0;
        if (altitude > 0) {
          sun.position.copy(sun.target.position).addScaledVector(direction, 22);
          sun.color
            .copy(sunset)
            .lerp(midday, THREE.MathUtils.smoothstep(altitude, 0, 27));
          sun.intensity =
            7.7 *
            Math.sqrt(Math.min(1, direction.y / 0.52)) *
            THREE.MathUtils.smoothstep(altitude, 0, 4);
          // Project the building's height and depth onto the shadow plane.
          const halfHeight =
            3.5 * Math.hypot(direction.x, direction.z) +
            halfWidth * direction.y;
          shadow.camera.top = halfHeight;
          shadow.camera.bottom = -halfHeight;
          shadow.camera.updateProjectionMatrix();
          shadow.needsUpdate = true;
        }
      }
      if (!sun.intensity) return;
      for (const { node, previous } of doors) {
        if (!previous.equals(node.matrix)) {
          shadow.needsUpdate = true;
          previous.copy(node.matrix);
        }
      }
    },
  };
}

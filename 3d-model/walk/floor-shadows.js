import * as THREE from "./vendor.js";

// Stack two floor plans in one texture. Each pixel covers about 16 mm.
const scale = 64,
  width = 16 * scale,
  depth = 8 * scale;
const furniture =
  /^(Furniture_|Tables?|Sofas|Chairs|Beds|Piano|Shelves|Cabinets|Wardrobes|Kitchen|Peninsula|Elfa|Integrated_cabinet|Room_1_PAX|Bathroom|Laundry|Radiators|Fireplace|Built-in_cupboards|Dusch_bench)/;

function footprints(model) {
  const heights = new Uint8Array(width * depth * 2).fill(255);
  const a = new THREE.Vector3(),
    b = a.clone(),
    c = a.clone();
  const local = new THREE.Matrix4();
  const plan = new THREE.Matrix4().makeScale(scale, 1, -scale);
  model.updateMatrixWorld(true);
  model.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.material.transparent || mesh.material.transmission)
      return;
    if (!furniture.test(mesh.name) && !furniture.test(mesh.parent.name)) return;
    if (
      /rug|yoga_mat|bathroom_tiles|mirror/i.test(mesh.name + mesh.parent.name)
    )
      return;
    local.multiplyMatrices(plan, mesh.matrixWorld);
    const {
      index,
      attributes: { position },
    } = mesh.geometry;
    const vertex = (v, i) =>
      v
        .fromBufferAttribute(position, index ? index.getX(i) : i)
        .applyMatrix4(local);
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      vertex(a, i);
      vertex(b, i + 1);
      vertex(c, i + 2);
      const low = Math.min(a.y, b.y, c.y);
      const upper = low > 2.65;
      const h = low - (upper ? 2.75 : 0);
      if (h < -0.02 || h > 1.2) continue;
      const cm = Math.max(0, Math.round(h * 100));
      const firstX = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        lastX = Math.min(width - 1, Math.floor(Math.max(a.x, b.x, c.x)));
      const firstZ = Math.max(0, Math.floor(Math.min(a.z, b.z, c.z))),
        lastZ = Math.min(depth - 1, Math.floor(Math.max(a.z, b.z, c.z)));
      // In each scanline, interpolate the two projected triangle edges.
      // Keep subpixel legs and vertical surfaces at least one pixel wide.
      let near = a,
        mid = b,
        far = c;
      if (near.z > mid.z) [near, mid] = [mid, near];
      if (mid.z > far.z) [mid, far] = [far, mid];
      if (near.z > mid.z) [near, mid] = [mid, near];
      for (let row = firstZ; row <= lastZ; row++) {
        let lo = firstX,
          hi = lastX;
        if (firstZ !== lastZ) {
          const z = Math.max(near.z, Math.min(far.z, row + 0.5));
          const end = z < mid.z ? near : far;
          const x1 =
            near.x + ((z - near.z) * (far.x - near.x)) / (far.z - near.z);
          const x2 =
            mid.z === end.z
              ? end.x
              : mid.x + ((z - mid.z) * (end.x - mid.x)) / (end.z - mid.z);
          lo = Math.max(lo, Math.floor(Math.min(x1, x2)));
          hi = Math.min(hi, Math.floor(Math.max(x1, x2)));
        }
        const offset = (row + (upper ? depth : 0)) * width;
        for (let x = lo; x <= hi; x++)
          heights[offset + x] = Math.min(cm, heights[offset + x]);
      }
    }
  });
  return heights;
}

// A running average costs the same for narrow contacts and wide penumbras.
function blur(src, dst, radius, stride) {
  const size = stride === 1 ? width : depth;
  const step = stride === 1 ? width : 1;
  for (let floor = 0; floor < 2; floor++) {
    for (let line = 0; line < (width * depth) / size; line++) {
      const origin = floor * width * depth + line * step;
      let sum = 0;
      for (let i = -radius; i < size; i++) {
        if (i + radius < size) sum += src[origin + (i + radius) * stride];
        if (i > radius) sum -= src[origin + (i - radius - 1) * stride];
        if (i >= 0) dst[origin + i * stride] = sum / (2 * radius + 1);
      }
    }
  }
}

export function createFloorShadows(model) {
  const heights = footprints(model);
  const shade = new Uint8Array(heights.length).fill(255);
  const mask = new Uint8Array(shade.length),
    temp = new Uint8Array(shade.length);
  for (const [cm, radius, weight] of [
    [120, 12, 0.33],
    [46, 5, 0.11],
    [10, 1, 0.57],
  ]) {
    for (let i = 0; i < mask.length; i++) mask[i] = heights[i] <= cm ? 255 : 0;
    for (let pass = 0; pass < 2; pass++) {
      blur(mask, temp, radius, 1);
      blur(temp, mask, radius, width);
    }
    for (let i = 0; i < mask.length; i++)
      shade[i] = Math.max(68, shade[i] - weight * mask[i]);
  }
  const texture = new THREE.DataTexture(
    shade,
    width,
    2 * depth,
    THREE.RedFormat,
  );
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export const floorShadowGLSL = `
  uniform sampler2D floorShadows;
  float floorShade(vec3 p){
    float upper=step(2.65,p.y);
    float h=abs(p.y-upper*2.75);
    if(h>.06 || p.z>0. || p.z< -8. || p.x<0. || p.x>16.) return 1.;
    vec2 uv=vec2(p.x, -p.z+upper*8.)/16.;
    return mix(texture2D(floorShadows,uv).r,1.,smoothstep(.028,.06,h));
  }
`;

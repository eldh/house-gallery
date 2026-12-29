import { FrontSide } from "./vendor.js";

// The GLB preserves the image maps and metal finishes. Blender's procedural
// color and roughness nodes can export as plain white, fully matte surfaces.
// These values are sRGB and perceptual roughness, respectively.
const surfaces = {
  "Wall panel - beige": [0xe7dfd0, 0.6],
  "Grey-green timber panel": [0x9aaea4, 0.65],
  "White timber panel": [0xf0f0ec, 0.65],
  "White horizontal timber panel": [0xf0f0ec, 0.65],
  "White-painted brick": [0xefece7, 0.9],
  "Kalksandsten (white brick)": [0xe4e1db, 0.95],
  "Dark decking": [0x6e655c, 0.77],
  "Dark stained wood": [0x704b31, 0.4],
  "Wood (oiled)": [0xb38859, 0.6],
  Pine: [0xbfa073, 0.6],
  "Pine (lamp frame)": [0xcfa975, 0.5],
  Beech: [0xb68b65, 0.48],
  "Oak furniture": [0xb08b65, 0.5],
  Mahogany: [0x733f2a, 0.4],
  Walnut: [0x77523c, 0.42],
  "Cherry cabinets": [0x8e593c, 0.45],
  "Tan leather": [0xad784e, 0.51],
  "Rug - light": [0xdacdbb, 0.97],
  "Picture frame": [0x593a2c, 0.52],
  "Checked upholstery": [0x95836d, 0.89],
  "Microcement – charcoal": [0x30333a, 0.33],
  "Custom green – south cabinets": [0x385332, 0.42],
  "Teal tiles": [0x3e7c84, 0.18],
  "Bathroom wall tiles": [0xdfd3ca, 0.25],
  "Dusch - glazed red tiles": [0x4c201b, 0.14],
  "White glazed wall tiles": [0xf9f9f9, 0.17],
  "Wall tiles - red-brown": [0x7c3530, 0.15],
  "Wall tiles - beige": [0xe7dfd4, 0.25],
  "Gaggenau – Onyx": [0x211c1a, 0.14],
  "Gaggenau – microwave screen": [0x151515, 0.14],
  Grass: [0x739456, 1],
  Foliage: [0x476039, 0.93],
  "Young leaves": [0x75914a, 0.93],
  "Hedge / foliage": [0x476037, 0.93],
  "Tree trunk": [0x6c5139, 0.93],
  Gravel: [0x9d9589, 0.93],
};
const glaze = [0x193b2b, 0x1f4734, 0x224e39, 0x25543c, 0x285b42, 0x2d6149];

function floorRoughness(name) {
  if (/parquet/.test(name)) return 0.32;
  if (/Norrvange/.test(name)) return 0.42;
  if (/vinyl|cork|terrazzo/i.test(name)) return 0.6;
  if (/concrete|sauna/.test(name)) return 0.75;
  return 0.44;
}

// Keep one shader program for these finishes. The selection is uniform
// across each draw call, so the GPU only samples the relevant textures.
const wood = 1,
  foliage = 2,
  oak = 3,
  cement = 4,
  glazed = 5,
  plaster = 6,
  brick = 7,
  panel = 8,
  horizontal = 9,
  tile20 = 10,
  tile15 = 11,
  tile30x10 = 12,
  tile30x15 = 13;

export function applyFinish(m) {
  const name = m.name;
  if (m.transmission || name === "GlassAlpha") {
    m.transmission = 0;
    m.transparent = true;
    m.depthWrite = false;
    m.side = FrontSide;
    m.opacity = /stained/i.test(name)
      ? 0.83
      : /obscure|patterned/i.test(name)
        ? 0.38
        : 0.06;
    if (!m.map) m.color.setHex(0xd0e0e5);
  }
  m.emissiveIntensity = Math.min(m.emissiveIntensity, 4);
  if (m.map) m.map.anisotropy = 8;
  // Blender uses the scalar intensity of these images for subtle relief.
  // Interpreting the RGB photo as a tangent-space normal turns whole faces
  // away from daylight. Preserve genuine normal maps on the other meshes.
  if (
    m.normalMap &&
    (m.normalMap.image === m.map?.image || m.normalMap.name === "oiled-oak")
  ) {
    if (m.normalMap.name === "oiled-oak") {
      m.bumpMap = m.normalMap;
      m.bumpScale = 0.001;
    }
    m.normalMap = null;
  }

  if (surfaces[name] && !m.map) {
    const [color, roughness] = surfaces[name];
    m.color.setHex(color);
    m.roughness = roughness;
  }
  if (name.startsWith("Floor - ") && m.map) m.roughness = floorRoughness(name);
  if (name === "Clear-lacquered pine") m.roughness = 0.35;
  if (name.startsWith("Oak Fudge")) return oak;
  if (name.startsWith("Green glaze")) {
    m.color.setHex(glaze[Number(name.slice(-2)) - 1]);
    return glazed;
  }
  if (m.map) return 0;
  if (name.startsWith("Microcement")) return cement;
  if (name === "Bathroom wall tiles") return tile30x10;
  if (name === "Wall tiles - beige") return tile30x15;
  if (/Teal tiles|White glazed wall tiles/.test(name)) return tile20;
  if (/red tiles|tiles - red-brown/.test(name)) return tile15;
  if (/brick/.test(name)) return brick;
  if (name === "White horizontal timber panel") return horizontal;
  if (/timber panel|Wall panel/.test(name)) return panel;
  if (
    /wood|pine|oak|beech|walnut|cherry|mahogany|veneer|decking|tree trunk/i.test(
      name,
    )
  )
    return wood;
  if (/grass|foliage|gravel|young leaves/i.test(name)) return foliage;
  if (/Interior wall|White render|Granite|Concrete|Solid surface/.test(name))
    return plaster;
  return 0;
}

export const finishGLSL = `
  // Position in metres. Convert spatial frequencies to the 256-pixel map.
  float grainNoise(vec2 uv) {
    return texture2D(noiseMap, uv / 256.).r - .5;
  }

  // Filter subpixel mortar lines in world space to avoid shimmer at a distance.
  float joints(vec2 uv, vec2 size, float width, bool stagger) {
    vec2 pixel = max(fwidth(uv), vec2(.0001));
    if (stagger) uv.x += .5 * size.x * mod(floor(uv.y / size.y), 2.);
    vec2 dist = abs(fract(uv / size + .5) - .5) * size;
    vec2 line = clamp((.5 * (pixel + width) - dist) / pixel, 0., 1.);
    line = min(line, width / pixel);
    line = mix(line, width / size, smoothstep(.3, 1., pixel / size));
    return max(line.x, line.y);
  }

  vec3 surfaceColor(vec3 albedo, vec3 p, vec3 n) {
    if (finish == 0.) return albedo;
    if (finish == ${oak}.) {
      // Recenter the cropped veneer photo on the linear Oak Fudge swatch
      // from kitchen_finishes.py. Soften contrast under the real-time lights.
      return vec3(.34191,.20156,.07227) +
        (albedo - vec3(.54472,.24170,.08734)) * vec3(.43,.47,.51);
    }
    vec2 uv = abs(n.y) > .72 ? p.xz : vec2(p.x - p.z, p.y);
    if (finish == ${wood}.) {
      float warp = grainNoise(uv * vec2(5.,1.2));
      uv.x += warp * .009;
      float grain = .34 * grainNoise(uv * vec2(65.,1.6))
                  + .22 * grainNoise(uv * vec2(315.,7.));
      return albedo * (1. + grain);
    }
    if (finish == ${cement}.) {
      vec2 stroke = mat2(.93,.37,-.37,.93) * uv;
      float value = .39 * grainNoise(uv * 1.8)
                  + .27 * grainNoise(stroke * vec2(3.4,6.3))
                  + .10 * grainNoise(uv * 21.) + .045 * grainNoise(uv * 200.);
      return albedo * (1. + value);
    }
    if (finish == ${foliage}.) return albedo * (1. + .38 * grainNoise(uv * 19.) + .24 * grainNoise(uv * 87.));
    if (finish == ${plaster}.) return albedo * (1. + .018 * grainNoise(uv * 38.) + .046 * grainNoise(uv * 210.));
    if (finish == ${glazed}.) return albedo * (1. + .32 * grainNoise(uv * 49.) + .15 * grainNoise(uv * 135.));

    // The Blender masonry and panel shaders use these module sizes.
    if (finish == ${brick}.) return albedo * (1. - .24 * joints(uv,vec2(.25,.075),.009,true));
    if (finish == ${panel}. || finish == ${horizontal}.) {
      vec2 size = finish == ${panel}. ? vec2(.11,50.) : vec2(50.,.12);
      return albedo * (1. - .28 * joints(uv,size,.0025,false));
    }
    vec2 size = finish == ${tile20}. ? vec2(.2) : finish == ${tile15}. ? vec2(.15)
      : finish == ${tile30x10}. ? vec2(.3,.1) : vec2(.3,.15);
    return mix(albedo, vec3(.56,.55,.51), joints(uv,size,.0025,false));
  }
`;

import * as THREE from "./vendor.js";

// Blender's node-based finishes do not all have glTF equivalents.
// Retain the exported image textures and restore the missing base colours.
const paint = {
  "Wall panel - beige": 0xd3c4ac,
  "Grey-green timber panel": 0x7d8b7c,
  "White-painted brick": 0xf3ede2,
  "Dark decking": 0x795948,
  "Dark stained wood": 0x563e32,
  "Wood (oiled)": 0xc28b5e,
  Pine: 0xd7aa7b,
  Beech: 0xc49365,
  "Oak furniture": 0xb58257,
  Mahogany: 0x74452e,
  Walnut: 0x77523c,
  "Cherry cabinets": 0x984f2b,
  "Tan leather": 0xad784e,
  "Rug - light": 0xdacdbb,
  "Picture frame": 0x593a2c,
  "Checked upholstery": 0x95836d,
  "Microcement – charcoal": 0x30353d,
  "Teal tiles": 0x457a78,
  "Bathroom wall tiles": 0xe9e3da,
  "Dusch - glazed red tiles": 0x9a4e39,
  "Wall tiles - red-brown": 0x954535,
  "Wall tiles - beige": 0xcbb998,
  "Gaggenau – Onyx": 0x211c1a,
  "Gaggenau – microwave screen": 0x151515,
  Grass: 0x7d9958,
  Foliage: 0x567340,
  "Young leaves": 0x78914a,
  "Hedge / foliage": 0x476037,
  "Tree trunk": 0x6c5139,
  Gravel: 0x9d9589,
};
const glaze = [0x193b2b, 0x1f4734, 0x224e39, 0x25543c, 0x285b42, 0x2d6149];

// A static occupancy volume covers the interior in 6.25 cm cells. Sample
// coarser levels just outside each surface for diffuse contact shadows.
function occupancy(model) {
  const size = [256, 96, 144];
  const cells = new Uint8Array(size[0] * size[1] * size[2]);
  const a = new THREE.Vector3(),
    b = a.clone(),
    c = a.clone();
  const toCell = new THREE.Matrix4()
    .makeScale(16, 16, -16)
    .setPosition(0, 3, 5);
  const local = new THREE.Matrix4();
  model.updateMatrixWorld(true);
  model.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.transmission || mesh.material.transparent)
      return;
    if (
      /leaf|garden|trees|terrain|hedges|roof|foliage/i.test(
        mesh.name + mesh.parent.name,
      )
    )
      return;
    local.multiplyMatrices(toCell, mesh.matrixWorld);
    const {
      index,
      attributes: { position },
    } = mesh.geometry;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(
        local,
      );
      b.fromBufferAttribute(
        position,
        index ? index.getX(i + 1) : i + 1,
      ).applyMatrix4(local);
      c.fromBufferAttribute(
        position,
        index ? index.getX(i + 2) : i + 2,
      ).applyMatrix4(local);
      // Sample the triangle in rows, with a spacing of at most one cell.
      const rows = Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c))) || 1;
      if (rows > 340) continue;
      const length = b.distanceTo(c);
      b.sub(a);
      c.sub(a).sub(b);
      for (let j = 0; j <= rows; ++j) {
        const t = j / rows;
        const steps = Math.ceil(length * t) || 1;
        const ox = a.x + b.x * t,
          oy = a.y + b.y * t,
          oz = a.z + b.z * t;
        for (let k = 0; k <= steps; ++k) {
          const f = (t * k) / steps;
          const x = Math.floor(ox + c.x * f),
            y = Math.floor(oy + c.y * f),
            z = Math.floor(oz + c.z * f);
          if (x >= 0 && x < 256 && y >= 0 && y < 96 && z >= 0 && z < 144)
            cells[x + 256 * (y + 96 * z)] = 255;
        }
      }
    }
  });
  const volume = new THREE.Data3DTexture(cells, ...size);
  volume.format = THREE.RedFormat;
  volume.generateMipmaps = true;
  volume.minFilter = THREE.LinearMipmapLinearFilter;
  volume.magFilter = THREE.LinearFilter;
  volume.needsUpdate = true;
  return volume;
}

// X and depth of each light in plan coordinates. The kitchen and family
// room have several pools of light, all on the same local switch.
const fixtures = [
  [],
  [[1.8, 6]],
  [
    [4.25, 4],
    [4.25, 6.65],
  ],
  [
    [7.35, 6.1],
    [10.5, 6.1],
    [13.7, 6.1],
  ],
  [
    [13.4, 3.1],
    [12.6, 1.2],
    [14.5, 1.2],
  ],
  [[9.45, 2]],
  [[4.2, 1.5]],
  [[1.7, 2.1]],
  [[1.8, 6]],
  [[5.8, 6]],
  [
    [8.65, 5.7],
    [10.65, 5.9],
    [13.9, 6.1],
  ],
  [
    [10.8, 2.2],
    [13.9, 2.3],
  ],
  [
    [3.8, 3.45],
    [6.3, 1.45],
    [7.95, 3.1],
  ],
  [[3.85, 1.5]],
  [[1.35, 2.1]],
  [
    [13, 8.5],
    [3, 8.5],
  ],
  [[6.2, 3.55]],
];

function roomMap(roomAt) {
  const pixels = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) {
    const x = ((i % 256) + 0.5) / 16,
      z = ((Math.floor(i / 256) % 128) + 0.5) / 16;
    const room = roomAt(x, i < 32768 ? 1.62 : 4.37, -z) || 0;
    const points = fixtures[room];
    let best = Infinity,
      px = 0,
      pz = 0;
    for (const [cx, cz] of points) {
      const d = (x - cx) ** 2 + (z - cz) ** 2;
      if (d < best) {
        best = d;
        px = cx;
        pz = cz;
      }
    }
    const south = i < 32768 ? 0.18 : 0.95;
    const daylight =
      0.52 +
      0.8 * Math.exp((z - 7.85) * 0.65) +
      south * Math.exp((0.25 - z) * 0.65);
    pixels.set([room, px * 16, pz * 28, Math.min(255, daylight * 170)], i * 4);
  }
  const map = new THREE.DataTexture(pixels, 256, 256);
  map.needsUpdate = true;
  return map;
}

// A single shader handles large wall and floor meshes that span multiple
// rooms. Read the switch on the exposed side of the wall at each fragment.
const lighting = `
  vec3 n = inverseTransformDirection(normal, viewMatrix);
  vec3 p = housePosition;
  vec3 side = p + .065*n;
  vec2 plan = vec2(side.x, -side.z);
  bool upper = side.y > 2.58;
  bool inside = plan.x > .1 && plan.x < 15.8 && plan.y > .1 && plan.y < 7.98 && p.y < 5.3;
  vec4 room = texture2D(roomMap, plan/16. + vec2(0.,upper ? .5 : 0.));
  int id = inside ? int(room.r*255. + .5) : 0;
  bool balcony = upper && plan.x>.1 && plan.x<15.8 && plan.y>=7.98 && plan.y<9.91 && p.y<5.2;
  bool porch = upper && plan.x>5.1 && plan.x<8.55 && plan.y<.1 && plan.y>-1.1 && p.y<5.2;
  bool deck = !upper && plan.x>.1 && plan.x<15.8 && plan.y>=7.98 && plan.y<10.3;
  if (balcony) id = 15;
  if (porch) id = 17;
  if (deck) id = 18;
  float on = switches[id];
  float ao = 1.;
  if (inside) {
    vec3 uvw = (p * vec3(16.,16.,-16.) + vec3(0.,3.,5.)) / vec3(256.,96.,144.);
    vec3 stepN = n * vec3(1.,1.,-1.) / vec3(256.,96.,144.);
    float nearAO = textureLod(occupancy, uvw + stepN * 1.65, 1.).r;
    float farAO = textureLod(occupancy, uvw + stepN * 3.2, 2.).r;
    ao = max(.26, 1. - .76*nearAO - .96*farAO);
  }
  vec3 bulb = vec3(room.g*(255./16.), upper ? 4.93 : 2.2, -room.b*(255./28.));
  if (balcony) bulb = vec3(p.x,4.92,-8.95);
  if (porch) bulb = vec3(7.5,4.93,.48);
  if (deck) bulb = vec3(p.x,2.4,-8.6);
  vec3 delta = bulb - p;
  float radius2 = dot(delta,delta);
  float spot = max(0.,dot(n,normalize(delta))) / (1. + 1.9*radius2);
  float light = .37 + .08*n.y + spot*1.35;
  if (id == 10 && planned) {
    // Indirect light from the shelf strips and three pendants.
    vec2 strip = vec2(p.x-7.54, min(abs(p.y-4.245), abs(p.y-4.665)));
    float led = exp(-10.*length(strip))*smoothstep(5.28,5.4,-p.z);
    vec2 pendant = plan - vec2(clamp(round((p.x-8.68)/1.106),0.,2.)*1.106+8.68,7.51);
    light += led*4.8 + .65*exp(-3.5*dot(pendant,pendant))*max(n.y,0.);
  }
  vec3 bounce = on * light * vec3(1.,.729,.49);
  if (id == 7 && planned) bounce *= vec3(.83,.88,1.8);
  float window = inside ? room.a * 1.5 : 1.45;
  vec3 natural = mix(vec3(.015,.028,.065), vec3(.94,.97,1.), day) * window;
  vec3 albedo = diffuseColor.rgb;
  if (finish == 3.) {
    // Use the grain contrast and colour correction from kitchen_finishes.py.
    albedo = (albedo - vec3(.54472,.24170,.08734))*vec3(.51,.55,.59) + vec3(.34191,.20156,.07227);
  } else if (finish > 0.) {
    vec2 uv = abs(n.y) > .72 ? p.xz : vec2(p.x + p.z,p.y);
    if (finish == 1.) uv = uv*vec2(4.,.23);
    float variation = texture2D(noiseMap,uv*.29).r + texture2D(noiseMap,uv*.041).r - 1.;
    albedo *= 1. + variation*.31;
  }
  // Diffuse bounce for the room, plus highlights on metal and lacquer.
  vec3 spec = reflect(normalize(p-cameraPosition), n);
  float highlight = pow(max(dot(spec,normalize(delta)),0.), 18.)/(1.+radius2);
  float reflection = .36 + .42*max(spec.y,0.) + .42*smoothstep(.72,.93,abs(spec.z));
  vec3 ambient = natural * (.6+.16*n.y-.10*n.z) + bounce;
  vec3 houseDiffuse = albedo * ambient * (1.-metalnessFactor*.62);
  vec3 houseSpecular = (natural + bounce) * reflection * mix(vec3(.042), albedo, metalnessFactor)
                * (1.-.75*roughnessFactor) + on*highlight*(1.-roughnessFactor)*.35;
  outgoingLight = ao*(houseDiffuse + houseSpecular + outgoingLight - totalEmissiveRadiance)
                + totalEmissiveRadiance * (inside ? on : 1.);
`;

function sky(scene, day) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { day },
      vertexShader: `
      varying vec3 direction;
      void main(){
        direction = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix)*position,1.);
        gl_Position = clip.xyww;
      }
    `,
      fragmentShader: `
      varying vec3 direction;
      uniform float day;
      void main() {
        vec3 dir = normalize(direction);
        float h = pow(clamp(dir.y,0.,1.),.52);
        vec3 afternoon = mix(vec3(1.16,1.64,2.1),vec3(.11,.38,.84),h);
        vec3 dusk = mix(vec3(.028,.057,.127),vec3(.002,.006,.02),h);
        // Haze softens the transition between the edge of the lot and the sky.
        float ridge = -.016 + .012*sin(dir.x*18.+dir.z*4.) + .009*cos(dir.z*25.);
        float mist = smoothstep(ridge-.016,ridge+.014,dir.y);
        vec3 horizon = mix(vec3(.006,.011,.021), vec3(.22,.37,.45),day);
        gl_FragColor = vec4(mix(horizon,mix(dusk, afternoon, day),mist),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;
  scene.add(mesh);
}

export function createVisuals(scene, model, state, roomAt) {
  const pixels = new Uint8Array(256 * 256);
  let seed = 113;
  for (let i = 0; i < pixels.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223;
    pixels[i] = seed >>> 24;
  }
  const noise = new THREE.DataTexture(pixels, 256, 256, THREE.RedFormat);
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;

  const day = { value: 1 };
  const switches = new Float32Array(19);
  const uniforms = {
    day,
    switches: { value: switches },
    planned: { value: state === "new" },
    occupancy: { value: occupancy(model) },
    roomMap: { value: roomMap(roomAt) },
    noiseMap: { value: noise },
  };
  sky(scene, day);
  const sun = new THREE.DirectionalLight(0xffefd9, 1);
  sun.position.set(5, 8, -9);
  scene.add(sun);
  const materials = new Set();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    if (materials.has(m)) return;
    materials.add(m);
    if (!m.isMeshStandardMaterial) return;
    if (m.transmission || m.name === "GlassAlpha") {
      m.transmission = 0;
      m.transparent = true;
      m.depthWrite = false;
      m.side = THREE.FrontSide;
      m.opacity = /stained/i.test(m.name)
        ? 0.83
        : /obscure|patterned/i.test(m.name)
          ? 0.38
          : 0.075;
      m.color.set(0xd0e0e5);
    }
    if (m.name in paint && !m.map) m.color.set(paint[m.name]);
    if (m.name.startsWith("Green glaze"))
      m.color.setHex(glaze[Number(m.name.slice(-2)) - 1]);
    m.emissiveIntensity = Math.min(m.emissiveIntensity, 4);
    if (m.map) m.map.anisotropy = 4;
    const wood =
      !m.map &&
      /wood|pine|timber|oak|beech|walnut|cherry|mahogany|veneer/i.test(m.name);
    const finish = m.name.startsWith("Oak Fudge")
      ? 3
      : wood
        ? 1
        : /microcement|grass|foliage|gravel|green glaze/i.test(m.name)
          ? 2
          : 0;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, { finish: { value: finish } });
      shader.vertexShader =
        "varying vec3 housePosition;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          "#include <project_vertex>\nhousePosition = (modelMatrix * vec4(transformed, 1.)).xyz;",
        );
      shader.fragmentShader =
        `
        varying vec3 housePosition;
        uniform highp sampler3D occupancy;
        uniform sampler2D roomMap, noiseMap;
        uniform float switches[19], day, finish;
        uniform bool planned;
      ` +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          lighting + "\n#include <opaque_fragment>",
        );
    };
  });

  let first = true;
  return {
    update(camera, night, lights, dt) {
      const t = first ? 1 : 1 - Math.exp(-dt * 8);
      day.value += ((night ? 0 : 1) - day.value) * t;
      sun.intensity = day.value * 0.72;
      for (let i = 1; i < switches.length; i++)
        switches[i] += (Number(lights.has(i)) - switches[i]) * t;
      first = false;
    },
  };
}

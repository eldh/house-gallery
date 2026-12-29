import * as THREE from "./vendor.js";
import { createFloorShadows, floorShadowGLSL } from "./floor-shadows.js";
import { createDaylight, daylightGLSL } from "./daylight.js";
import { applyFinish, finishGLSL } from "./finishes.js";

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
    if (
      !mesh.visible ||
      !mesh.isMesh ||
      mesh.material.transmission ||
      mesh.material.transparent
    )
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

function roomMap(roomAt, planned) {
  // Positions of the two rows of recessed lamps in build_house.py.
  const kitchen = [5.35, 6.75].flatMap((z) =>
    [8.7, 9.77, 10.83, 11.9].map((x) => [x, z]),
  );
  const family = [5.5, 6.9].flatMap((z) =>
    Array.from({ length: 8 }, (_, i) => [
      5.11 + ((i + 0.5) * (15.62 - 5.11)) / 8,
      z,
    ]),
  );
  const pixels = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < 256 * 256; i++) {
    const x = ((i % 256) + 0.5) / 16,
      z = ((Math.floor(i / 256) % 128) + 0.5) / 16;
    const room = roomAt(x, i < 32768 ? 1.62 : 4.37, -z) || 0;
    const points =
      planned && room === 10 && x < 12.35
        ? kitchen
        : planned && room === 3
          ? family
          : fixtures[room];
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
    pixels.set([room, px * 16, pz * 28, 255], i * 4);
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
  // Light from the sky reaches the room through the window field. The
  // directional sun has its own shadow map and is already in outgoingLight.
  vec3 bulb = vec3(room.g*(255./16.), upper ? 4.93 : 2.2, -room.b*(255./28.));
  if (balcony) bulb = vec3(p.x,4.92,-8.95);
  if (porch) bulb = vec3(7.5,4.93,.48);
  if (deck) bulb = vec3(p.x,2.4,-8.6);
  vec3 delta = bulb - p;
  float radius2 = dot(delta,delta);
  vec3 toBulb = delta * inversesqrt(max(radius2,.001));
  float spot = max(0.,dot(n,toBulb)) / (1. + 1.65*radius2);
  float ao = 1.;
  float shade = 1.;
  vec4 field = vec4(0.);
  if (inside) {
    // Mip levels give a wider shadow as the distance to the blocker grows.
    vec3 uvw = (p * vec3(16.,16.,-16.) + vec3(0.,3.,5.)) / vec3(256.,96.,144.);
    vec3 cell = vec3(1.,1.,-1.) / vec3(256.,96.,144.);
    float contact = textureLod(occupancy, uvw + cell*n*1.95, 1.).r;
    float corner = textureLod(occupancy, uvw + cell*n*3.9, 2.).r;
    float broad = textureLod(occupancy, uvw + cell*n*7.7, 3.).r;
    ao = max(.22, 1. - .55*contact - .52*corner - .51*broad);
    // Area light shadow under chairs, shelves, tables and cabinetry.
    vec3 ray = cell * toBulb;
    vec3 origin = uvw + cell*n*1.55;
    float blocker = textureLod(occupancy, origin + ray*3., 1.).r;
    blocker += textureLod(occupancy, origin + ray*6., 2.).r;
    blocker += textureLod(occupancy, origin + ray*11., 2.5).r;
    shade = exp(-2.8*blocker*smoothstep(.22,1.,radius2));
    field = windowField(p,n);
  }
  // Recessed fixtures illuminate surfaces below them. Keep the ceiling
  // free of seams where the nearest lamp changes.
  shade = mix(1.,shade,smoothstep(.04,.44,delta.y));
  float light = .265 + .042*n.y + spot * 1.45 * shade * smoothstep(.0,.45,toBulb.y);
  if (id == 10 && planned) {
    // The shelf strips shine down the tiled wall. Pendant light falls on the worktop.
    float height = p.y < 4.25 ? 4.245 : 4.665;
    float strip = length(vec2(p.x-7.54,p.y-height));
    float led = exp(-7.*strip)*smoothstep(5.28,5.4,-p.z)*step(p.y,height+.005);
    vec2 pendant = plan - vec2(clamp(round((p.x-8.68)/1.106),0.,2.)*1.106+8.68,7.51);
    light += .145 + led*12. + .90*exp(-3.5*dot(pendant,pendant))*max(n.y,0.);
  }
  vec3 bounce = on * light * vec3(1.,.718,.46);
  if (id == 7 && planned) bounce *= vec3(.83,.88,1.8);
  vec3 daylight = inside ? vec3(.235,.198,.16) + windowLight(field,n) : vec3(.83,.92,1.04);
  // The sky cools at dusk except near windows that face the setting sun.
  float lowSun = 1.-smoothstep(.0,.48,sunDirection.y);
  float facing = max(dot(field.xyz,sunDirection),0.);
  daylight *= mix(vec3(1.),vec3(.75,.82,1.),lowSun);
  daylight += vec3(.82,.36,.08)*lowSun*facing*facing*field.w;
  vec3 natural = mix(vec3(.009,.017,.041)*(inside ? .45+field.w : 1.), daylight, day);
  // A broad, soft reflection follows the direction of the visible panes.
  vec3 spec = reflect(normalize(p-cameraPosition), n);
  float gloss = 1.-roughnessFactor;
  float highlight = pow(max(dot(spec,toBulb),0.), mix(6.,70.,gloss))/(1.+radius2);
  float pane = pow(clamp(dot(spec,field.xyz)/(length(field.xyz)+.001),0.,1.),mix(1.,8.,gloss)) * field.w;
  vec3 reflection = (.28+.32*max(spec.y,0.))*(natural + bounce) + vec3(.92,.97,1.)*day*2.85*pane;
  vec3 reflectance = mix(vec3(.042), diffuseColor.rgb, metalnessFactor);
  vec3 diffuse = diffuseColor.rgb * (natural + bounce) * (1.-metalnessFactor*.84);
  diffuse *= (.73+.27*shade);
  vec3 glints = reflectance * (reflection * (.10+.9*gloss) + on*highlight*gloss*shade*2.*smoothstep(.0,.3,delta.y));
  outgoingLight = ao*floorShade(p)*(diffuse + glints) + outgoingLight - totalEmissiveRadiance*(inside ? 1.-on : 0.);
`;

function sky(scene, day, sunDirection) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { day, sunDirection },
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
      uniform vec3 sunDirection;
      void main() {
        vec3 dir = normalize(direction);
        float h = pow(clamp(dir.y,0.,1.),.52);
        vec3 afternoon = mix(vec3(1.16,1.64,2.1),vec3(.11,.38,.84),h);
        vec3 dusk = mix(vec3(.028,.057,.127),vec3(.002,.006,.02),h);
        vec3 skyColor = mix(dusk, afternoon, day);
        float distanceToSun = length(dir-sunDirection);
        float lowSun = 1.-smoothstep(.0,.48,sunDirection.y);
        vec3 warmth = mix(vec3(1.,.92,.78),vec3(1.,.39,.09),lowSun);
        skyColor += warmth * day * (3.*exp(-5.*distanceToSun) + lowSun*exp(-1.7*distanceToSun));
        // Solar disc, 0.53 degrees across. Smooth its edge over one pixel.
        float edge = max(.0001, .5*fwidth(distanceToSun));
        float disc = 1.-smoothstep(.00465-edge,.00465+edge,distanceToSun);
        skyColor += 12.*warmth*disc*smoothstep(-.00465,.00465,sunDirection.y);
        // Haze softens the transition between the edge of the lot and the sky.
        float ridge = -.016 + .012*sin(dir.x*18.+dir.z*4.) + .009*cos(dir.z*25.);
        float mist = smoothstep(ridge-.016,ridge+.014,dir.y);
        vec3 horizon = mix(vec3(.006,.011,.021), vec3(.22,.37,.45),day);
        gl_FragColor = vec4(mix(horizon,skyColor,mist),1.);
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

export function createVisuals(scene, model, state, roomAt, renderer) {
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
  // Hide floor-plan labels in the walkthrough and its shadows.
  for (const node of model.children)
    if (/^Label_/.test(node.name)) node.visible = false;
  const volume = occupancy(model);
  const sunlight = createDaylight(scene, model, renderer, volume);
  const uniforms = {
    ...sunlight.uniforms,
    floorShadows: { value: createFloorShadows(model) },
    day,
    switches: { value: switches },
    planned: { value: state === "new" },
    occupancy: { value: volume },
    roomMap: { value: roomMap(roomAt, state === "new") },
    noiseMap: { value: noise },
  };
  sky(scene, day, uniforms.sunDirection);
  const materials = new Set();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    if (materials.has(m)) return;
    materials.add(m);
    if (!m.isMeshStandardMaterial) return;
    const finish = applyFinish(m);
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
        uniform vec3 sunDirection;
      ` +
        shader.fragmentShader
          .replace(
            "#include <tonemapping_fragment>",
            "#include <tonemapping_fragment>\ngl_FragColor.rgb = pow(max(gl_FragColor.rgb,vec3(0.)),vec3(1.19))*1.085;",
          )
          .replace(
            "#include <common>",
            "#include <common>\n" +
              daylightGLSL +
              "\n" +
              floorShadowGLSL +
              "\n" +
              finishGLSL,
          )
          .replace(
            "#include <normal_fragment_maps>",
            "#include <normal_fragment_maps>\ndiffuseColor.rgb = surfaceColor(diffuseColor.rgb, housePosition, inverseTransformDirection(normal, viewMatrix));",
          )
          .replace(
            "#include <opaque_fragment>",
            lighting + "\n#include <opaque_fragment>",
          );
    };
  });

  return {
    update(solar, lights, dt) {
      // Set the cached layout to the active switches before its first frame.
      const t = dt === undefined ? 1 : 1 - Math.exp(-dt * 8);
      day.value = solar.day;
      sunlight.update(solar);
      for (let i = 1; i < switches.length; i++)
        switches[i] += (Number(lights.has(i)) - switches[i]) * t;
    },
  };
}

import {
  FramebufferTexture,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "./vendor.js";

// Subpixel offsets in a rotated grid. Keep the centroid on the original ray.
const taps = [
  [-0.375, -0.125],
  [0.125, -0.375],
  [0.375, 0.125],
  [-0.125, 0.375],
];

export function createAntialias(renderer) {
  const gl = renderer.getContext();
  const limit = Math.min(
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    gl.getParameter(gl.MAX_TEXTURE_SIZE),
  );
  const minRatio = gl.getParameter(gl.SAMPLES) >= 4 ? 1.25 : 1.75;
  // Copy the resolved canvas after tone mapping. Accumulate in display space
  // so the shader never applies the lighting or AgX transform twice.
  const history = { value: null };
  const weight = { value: 0 };
  const blend = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { history, weight },
      depthWrite: false,
      depthTest: false,
      transparent: true,
      toneMapped: false,
      vertexShader: `
      void main() { gl_Position = vec4(position.xy, 0., 1.); }
    `,
      fragmentShader: `
      uniform sampler2D history;
      uniform float weight;
      void main() {
        vec3 previous = texelFetch(history, ivec2(gl_FragCoord.xy), 0).rgb;
        gl_FragColor = vec4(previous, weight);
      }
    `,
    }),
  );
  blend.frustumCulled = false;

  function resize(width, height) {
    // Preserve native detail on high-density screens. A pixel budget limits
    // memory for the multisampled color and depth buffers on large displays.
    const ratio = Math.min(
      Math.max(devicePixelRatio, minRatio),
      Math.sqrt(5400000 / (width * height)),
      limit / Math.max(width, height),
    );
    renderer.setDrawingBufferSize(width, height, ratio);
    history.value?.dispose();
    history.value = new FramebufferTexture(
      gl.drawingBufferWidth,
      gl.drawingBufferHeight,
    );
  }

  function render(scene, camera, still = false) {
    // Movement uses native MSAA. Only combine samples of the same view at
    // rest or on a screenshot. There is no frame history across camera turns.
    if (!still) return renderer.render(scene, camera);
    const projection = camera.projectionMatrix.elements;
    const x = projection[8],
      y = projection[9];
    const autoClear = renderer.autoClear;
    try {
      for (let i = 0; i < taps.length; i++) {
        projection[8] = x + (2 * taps[i][0]) / gl.drawingBufferWidth;
        projection[9] = y + (2 * taps[i][1]) / gl.drawingBufferHeight;
        renderer.autoClear = true;
        renderer.render(scene, camera);
        if (i) {
          weight.value = i / (i + 1);
          renderer.autoClear = false;
          renderer.render(blend, camera);
        }
        if (i < taps.length - 1)
          renderer.copyFramebufferToTexture(history.value);
      }
    } finally {
      projection[8] = x;
      projection[9] = y;
      renderer.autoClear = autoClear;
    }
  }

  return { resize, render };
}

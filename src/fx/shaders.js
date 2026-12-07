import { AdditiveBlending, Color, DoubleSide, MeshStandardMaterial, ShaderMaterial } from 'three'

// Animated materials shared by the hub. Every one reads the same `uTime`, which
// main.js advances once per frame, so animating them costs nothing per object.
export const uTime = { value: 0 }

const common = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`
const uvVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

// Spiral portal surface on a circle (uv 0..1): two colours wound into arms that turn
// inward, a bright core and a soft rim. `k` is the HDR brightness (bloom).
export function portalMaterial(a = '#7b5cff', b = '#3fe0ff', k = 1.6, core = '#ffffff') {
  return new ShaderMaterial({
    uniforms: { uTime, uA: { value: new Color(a) }, uB: { value: new Color(b) }, uCore: { value: new Color(core) }, uK: { value: k } },
    vertexShader: uvVertex,
    fragmentShader: common + /* glsl */ `
      uniform vec3 uA, uB, uCore;
      uniform float uK;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float spiral = sin(ang * 3.0 + log(r + 0.02) * 7.0 + uTime * 2.4);
        float n = fbm(vec2(ang * 1.2 + uTime * 0.4, r * 4.0 - uTime * 1.3));
        vec3 col = mix(uA, uB, smoothstep(-0.4, 0.8, spiral + n * 0.8));
        col = mix(col, uCore, smoothstep(0.35, 0.0, r) * 0.9);
        col *= 0.75 + 0.5 * smoothstep(0.75, 1.0, r) + 0.25 * n;
        gl_FragColor = vec4(col * uK, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: DoubleSide,
    fog: false,
  })
}

// Glowing gate curtain (uv 0..1 over an arch): rippling energy, brighter toward the rim.
export function gateMaterial(a = '#ff2bd6', b = '#8a2bff', k = 1.5) {
  return new ShaderMaterial({
    uniforms: { uTime, uA: { value: new Color(a) }, uB: { value: new Color(b) }, uK: { value: k } },
    vertexShader: uvVertex,
    fragmentShader: common + /* glsl */ `
      uniform vec3 uA, uB;
      uniform float uK;
      void main() {
        vec2 p = vUv;
        float n = fbm(vec2(p.x * 3.0, p.y * 2.0 - uTime * 0.6) + fbm(p * 4.0 + uTime * 0.2));
        float edge = smoothstep(0.25, 0.0, min(min(p.x, 1.0 - p.x), 1.0 - p.y) );
        vec3 col = mix(uB, uA, smoothstep(0.3, 0.8, n));
        col += vec3(1.0, 0.7, 1.0) * edge * 0.6;
        col *= 0.8 + 0.35 * sin(p.y * 18.0 - uTime * 3.0 + n * 4.0) * 0.5;
        gl_FragColor = vec4(col * uK, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: DoubleSide,
  })
}

// Molten metal: slow crusty cells over a white-hot flow.
export function lavaMaterial(k = 2.2) {
  return new ShaderMaterial({
    uniforms: { uTime, uK: { value: k } },
    vertexShader: uvVertex,
    fragmentShader: common + /* glsl */ `
      uniform float uK;
      void main() {
        vec2 p = vUv * 3.0;
        float n = fbm(p + vec2(uTime * 0.12, -uTime * 0.08));
        float m = fbm(p * 2.0 - vec2(uTime * 0.2, uTime * 0.05) + n);
        float hot = smoothstep(0.35, 0.75, m);
        vec3 crust = vec3(0.35, 0.05, 0.0);
        vec3 flow = mix(vec3(1.0, 0.35, 0.02), vec3(1.0, 0.85, 0.35), hot);
        vec3 col = mix(crust, flow, smoothstep(0.25, 0.5, n + hot * 0.4));
        gl_FragColor = vec4(col * uK * (0.85 + 0.15 * sin(uTime * 3.0 + n * 6.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

// Soft vertical light shaft (open cylinder, uv.y up): fades to nothing at the top and edges.
export function beamMaterial(color = '#bff3ff', k = 1.2, opacity = 0.35) {
  return new ShaderMaterial({
    uniforms: { uTime, uC: { value: new Color(color) }, uK: { value: k }, uO: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vRim;
      void main() {
        vUv = uv;
        vec3 n = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vRim = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uC;
      uniform float uK, uO;
      varying vec2 vUv;
      varying float vRim;
      void main() {
        float fy = clamp(1.0 - vUv.y, 0.0, 1.0);
        float a = fy * fy * pow(clamp(vRim, 0.0, 1.0), 1.5) * uO;
        a *= 0.8 + 0.2 * sin(vUv.y * 30.0 - uTime * 4.0);
        gl_FragColor = vec4(uC * uK, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    fog: false,
  })
}

// Pulsing ring on a flat disc (uv circle): interaction spots, spawn pads, pedestals.
export function ringMaterial(color = '#5ff4ff', k = 1.8, speed = 1.2) {
  return new ShaderMaterial({
    uniforms: { uTime, uC: { value: new Color(color) }, uK: { value: k }, uS: { value: speed } },
    vertexShader: uvVertex,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uC;
      uniform float uK, uS;
      varying vec2 vUv;
      void main() {
        float r = length(vUv * 2.0 - 1.0);
        if (r > 1.0) discard;
        float rim = smoothstep(0.78, 0.92, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float wave = fract(r - uTime * uS * 0.5);
        float pulse = smoothstep(0.0, 0.08, wave) * (1.0 - smoothstep(0.08, 0.35, wave)) * smoothstep(1.0, 0.2, r);
        float fill = 0.18 * smoothstep(1.0, 0.0, r);
        float a = clamp(rim + pulse * 0.7 + fill, 0.0, 1.0);
        gl_FragColor = vec4(uC * uK, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  })
}

// Scrolling chevron trail (the yellow guide arrows on the ground). uv.y runs along the trail.
export function chevronMaterial(color = '#ffd21a', k = 1.0) {
  return new ShaderMaterial({
    uniforms: { uTime, uC: { value: new Color(color) }, uK: { value: k }, uLen: { value: 10 } },
    vertexShader: uvVertex,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uC;
      uniform float uK, uLen;
      varying vec2 vUv;
      void main() {
        float x = abs(vUv.x - 0.5) * 2.0;
        float y = vUv.y * uLen * 0.9 - uTime * 2.2;
        float chev = fract(y + x * 0.45);
        float on = step(0.45, chev);
        float edge = smoothstep(1.0, 0.85, x);
        float fadeEnds = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float a = on * edge * fadeEnds;
        if (a < 0.02) discard;
        gl_FragColor = vec4(uC * uK, a * 0.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
}

// Standard material whose vertices wave like cloth (flags, banners): the further a
// vertex is from the pole (uv.x), the more it ripples.
export function flagMaterial(map, amp = 0.35) {
  const m = new MeshStandardMaterial({ map, side: DoubleSide, roughness: 0.8 })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float w = uv.x;
       vec4 wp = modelMatrix * vec4(position, 1.0);
       float ph = floor((wp.x + wp.z) * 0.05) * 1.7; // per-flag phase that survives baking
       transformed += objectNormal * sin(uv.x * 6.0 - uTime * 5.0 + ph) * ${amp.toFixed(3)} * w;
       transformed.y += sin(uv.x * 4.0 - uTime * 3.0 + ph) * ${(amp * 0.25).toFixed(3)} * w;`,
    )
  }
  return m
}

// Translucent ice: fresnel-bright edges, see-through middle.
export function iceMaterial(color = '#bfefff') {
  return new ShaderMaterial({
    uniforms: { uTime, uC: { value: new Color(color) } },
    vertexShader: /* glsl */ `
      varying float vF;
      varying vec3 vP;
      void main() {
        vec3 n = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vF = 1.0 - abs(dot(n, normalize(-mv.xyz)));
        vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uC;
      varying float vF;
      varying vec3 vP;
      void main() {
        float glint = pow(max(0.0, sin(vP.x * 3.0 + vP.y * 2.0 + uTime * 1.5)), 24.0);
        vec3 col = uC * (0.7 + vF * 0.9) + glint * 0.8;
        gl_FragColor = vec4(col, 0.28 + vF * 0.55);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  })
}

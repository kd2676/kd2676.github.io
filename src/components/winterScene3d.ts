import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TextureKit, fbm, hash2, ridged, seeded } from './winterTextures';

/**
 * Semi-realistic moonlit Christmas village: PBR materials with procedural textures,
 * soft moon shadows, bloom on every warm light, a castle on a levelled hilltop,
 * snow-laden firs, ridged mountains, a frozen lake and a decorated tree.
 * Loaded on demand during the Christmas season only.
 */

export type WinterSceneHandle = { dispose: () => void };

type Options = {
  animate: boolean;
  onReady?: () => void;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

// ── terrain ───────────────────────────────────────────────

const CASTLE = { x: -34, z: -98, ry: 0.3 };
const LAKE = { x: 14, z: -8, r: 10 };
const CAM_BASE = new THREE.Vector3(0, 19, 68);
const LOOK = new THREE.Vector3(-4, 9, -36);

function naturalHeight(x: number, z: number) {
  let h = (fbm(x * 0.018 + 3, z * 0.018 + 7, 4) - 0.5) * 5;
  h += smooth(-30, -170, z) * fbm(x * 0.008 + 11, z * 0.008, 4) * 40;
  const dc = Math.hypot(x - CASTLE.x, z - CASTLE.z);
  h += 15 * Math.exp(-(dc * dc) / (2 * 42 * 42));
  return h;
}

const PLATEAU_Y = naturalHeight(CASTLE.x, CASTLE.z) + 0.5;

function heightAt(x: number, z: number) {
  let h = naturalHeight(x, z);
  const dc = Math.hypot(x - CASTLE.x, z - CASTLE.z);
  const w = 1 - smooth(31, 42, dc);
  h = h * (1 - w) + PLATEAU_Y * w;
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (dl < LAKE.r + 6) {
    const k = smooth(LAKE.r - 0.5, LAKE.r + 6, dl);
    h = h * k + -0.4 * (1 - k);
  }
  return h;
}

// ── geometry helpers ──────────────────────────────────────

const UNIT = 5; // world units per texture tile

function boxUV(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * dims[f][0]) / UNIT, (uv.getY(i) * dims[f][1]) / UNIT);
    }
  }
  return g;
}

function cylUV(rTop: number, rBot: number, h: number, segs = 28) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const circ = Math.PI * 2 * Math.max(rTop, rBot);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / UNIT, (uv.getY(i) * h) / UNIT);
  return g;
}

function coneUV(r: number, h: number, segs = 32) {
  const g = new THREE.ConeGeometry(r, h, segs, 6);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const circ = Math.PI * 2 * r;
  const slant = Math.hypot(r, h);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * circ) / (UNIT * 0.7), (uv.getY(i) * slant) / (UNIT * 0.7));
  return g;
}

/** Snow cap draped over the upper part of a conical roof, with a ragged lower edge. */
function snowCap(r: number, h: number, seed: number) {
  const k = 0.62;
  const g = new THREE.ConeGeometry(r * k * 1.04, h * k, 40, 4, true);
  const p = g.attributes.position as THREE.BufferAttribute;
  const bottom = (-h * k) / 2;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = 1 - (y - bottom) / (h * k); // 1 at the lower edge
    if (t > 0.01) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const drip = (fbm(a * 2.5 + seed, seed, 3) - 0.3) * h * 0.22 * t;
      p.setY(i, y - Math.max(0, drip));
    }
  }
  g.computeVertexNormals();
  return g;
}

const GREEN_DARK = new THREE.Color('#14301f');
const GREEN_LIGHT = new THREE.Color('#2d5a3a');
const SNOW_COL = new THREE.Color('#eef3fa');
const BARK_COL = new THREE.Color('#3b2a1e');

/** Spruce/fir with jagged drooping whorls and patchy snow, as one vertex-coloured geometry. */
function makeFir(seed: number, H: number, R: number, snowiness: number, segs = 20) {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, fn: (i: number, out: THREE.Color) => void) => {
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      fn(i, c);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  };

  const trunk = new THREE.CylinderGeometry(R * 0.05, R * 0.09, H * 0.3, 8);
  trunk.translate(0, H * 0.15, 0);
  paint(trunk, (_, c) => c.copy(BARK_COL));
  parts.push(trunk);

  const whorls = 10;
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1);
    const y0 = H * (0.12 + 0.76 * t);
    const rr = R * (1 - t * 0.9) * (0.9 + hash2(seed, w) * 0.2);
    const hh = H * (0.22 - 0.09 * t);
    const cone = new THREE.ConeGeometry(rr, hh, segs, 3);
    cone.translate(0, y0 + hh / 2, 0);
    const p = cone.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      const d = Math.hypot(x, z);
      if (d > 1e-4) {
        const a = Math.atan2(z, x);
        const spoke = Math.round(((a + Math.PI) / (Math.PI * 2)) * segs) % segs;
        const k = clamp01(1 - (y - y0) / hh);
        const jag = 0.72 + 0.5 * hash2(spoke + w * 31, seed);
        const sc = 1 + (jag - 1) * k;
        x *= sc;
        z *= sc;
        y -= k * k * hh * 0.28 * (0.5 + hash2(spoke * 7 + w, seed + 3));
      }
      p.setXYZ(i, x, y, z);
    }
    cone.computeVertexNormals();
    const nrm = cone.attributes.normal as THREE.BufferAttribute;
    const green = new THREE.Color();
    paint(cone, (i, c) => {
      const y = p.getY(i);
      const a = Math.atan2(p.getZ(i), p.getX(i));
      green.copy(GREEN_DARK).lerp(GREEN_LIGHT, clamp01((y / H) * 0.7 + hash2(i, seed + w) * 0.25));
      const ny = nrm.getY(i);
      const patch = smooth(0.4, 0.62, fbm(a * 2.2 + w * 1.7, y * 0.55 + seed, 3));
      const s = smooth(0.3, 0.7, ny) * patch * snowiness;
      c.copy(green).lerp(SNOW_COL, s);
    });
    parts.push(cone);
  }
  const merged = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

// ── main ──────────────────────────────────────────────────

/** Lets the browser paint and handle input between the heavy build steps. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Time (s) the still image public/xmas/scene.webp was rendered at; the live scene starts from it. */
const STILL_TIME = 8;

export async function startWinterScene(canvas: HTMLCanvasElement, opts: Options): Promise<WinterSceneHandle> {
  const small = window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
  const pixelRatio = Math.min(window.devicePixelRatio || 1, small ? 1 : 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !small;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const kit = new TextureKit(Math.min(8, renderer.capabilities.getMaxAnisotropy()), small ? 256 : 512);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#27375e', 70, 640);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 2000);
  camera.position.copy(CAM_BASE);

  // ── materials ──
  const snowT = kit.snow();
  const groundMap = snowT.map.clone();
  const groundBump = snowT.bump.clone();
  groundMap.repeat.set(94, 94);
  groundBump.repeat.set(188, 188);
  groundMap.needsUpdate = groundBump.needsUpdate = true;
  await pause();
  const stoneT = kit.stone();
  const stoneDarkT = kit.stone([128, 122, 116]);
  await pause();
  const slateT = kit.slate();
  const plankT = kit.planks();
  await pause();
  const timberT = kit.halfTimber();
  const barkT = kit.bark();
  await pause();
  const bannerT = kit.banner();
  const extraTextures = [groundMap, groundBump];

  const mats = {
    ground: new THREE.MeshStandardMaterial({ map: groundMap, bumpMap: groundBump, bumpScale: 1.4, roughness: 0.82, color: '#f4f7fc' }),
    snow: new THREE.MeshStandardMaterial({ map: snowT.map, bumpMap: snowT.bump, bumpScale: 1.2, roughness: 0.8, side: THREE.DoubleSide }),
    stone: new THREE.MeshStandardMaterial({ map: stoneT.map, bumpMap: stoneT.bump, bumpScale: 2.5, roughness: 0.92 }),
    stoneDark: new THREE.MeshStandardMaterial({ map: stoneDarkT.map, bumpMap: stoneDarkT.bump, bumpScale: 2.5, roughness: 0.95 }),
    slate: new THREE.MeshStandardMaterial({ map: slateT.map, roughness: 0.62, metalness: 0.05 }),
    planks: new THREE.MeshStandardMaterial({ map: plankT.map, roughness: 0.88 }),
    timber: new THREE.MeshStandardMaterial({ map: timberT.map, roughness: 0.9 }),
    gable: new THREE.MeshStandardMaterial({ color: '#5a3a26', roughness: 0.9 }),
    bark: new THREE.MeshStandardMaterial({ map: barkT.map, roughness: 0.95 }),
    fir: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }),
    iron: new THREE.MeshStandardMaterial({ color: '#1c1e23', roughness: 0.55, metalness: 0.75 }),
    darkGlass: new THREE.MeshStandardMaterial({ color: '#141a26', roughness: 0.15, metalness: 0.4 }),
    lit: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.1, 0.95), side: THREE.DoubleSide }),
    gateGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.75, 0.3) }),
    banner: new THREE.MeshStandardMaterial({ map: bannerT.map, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }),
    flag: new THREE.MeshStandardMaterial({ color: '#8f1520', side: THREE.DoubleSide, roughness: 0.8 }),
    ice: new THREE.MeshStandardMaterial({ color: '#c9dcef', roughness: 0.14, metalness: 0.05, envMapIntensity: 1.2 }),
    coal: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
    carrot: new THREE.MeshStandardMaterial({ color: '#e0661c', roughness: 0.7 }),
    scarf: new THREE.MeshStandardMaterial({ color: '#a3161f', roughness: 0.95 }),
    wreath: new THREE.MeshStandardMaterial({ color: '#1f4a2b', roughness: 0.9 }),
  };

  await pause();
  // ── sky ──
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color('#02050e') },
      mid: { value: new THREE.Color('#0b1530') },
      bottom: { value: new THREE.Color('#2a3c6c') },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.1 ? mix(mid, top, smoothstep(0.1, 0.65, h)) : mix(bottom, mid, smoothstep(-0.05, 0.1, h)); gl_FragColor = vec4(c, 1.0); }',
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat));

  // environment light from the sky (subtle reflections on ice, baubles and roofs)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), skyMat));
  const envRT = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.6;

  {
    const r = seeded(3);
    const mk = (count: number, size: number, opacity: number) => {
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const th = r() * Math.PI * 2;
        const ph = Math.acos(0.06 + r() * 0.94);
        pos[i * 3] = 1100 * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = 1100 * Math.cos(ph);
        pos[i * 3 + 2] = 1100 * Math.sin(ph) * Math.sin(th);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#dfe8ff', size, sizeAttenuation: false, transparent: true, opacity, fog: false })));
    };
    mk(small ? 500 : 1100, 1.1, 0.7);
    mk(small ? 60 : 120, 2.2, 0.95);
  }

  const moonDir = new THREE.Vector3(0.46, 0.34, -1).normalize();
  const moonPos = moonDir.clone().multiplyScalar(900);
  {
    const disk = new THREE.Mesh(
      new THREE.PlaneGeometry(56, 56),
      new THREE.MeshBasicMaterial({ map: kit.moon(), transparent: true, fog: false, color: new THREE.Color(1.7, 1.7, 1.8) }),
    );
    disk.position.copy(moonPos);
    disk.lookAt(CAM_BASE);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: kit.glow('rgba(200,215,255,0.9)', 'rgba(140,165,235,0.25)'), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }),
    );
    halo.position.copy(moonPos).multiplyScalar(0.99);
    halo.scale.set(420, 420, 1);
    scene.add(halo, disk);
  }

  // aurora
  const auroraMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader:
      'uniform float time; varying vec2 vUv; void main(){ vUv = uv; vec3 p = position; p.z += sin(p.x * 0.006 + time * 0.2) * 70.0 + sin(p.x * 0.017 - time * 0.33) * 22.0; p.y += sin(p.x * 0.01 + time * 0.25) * 14.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader:
      'uniform float time; varying vec2 vUv; void main(){ float band = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.5, 1.0, vUv.y)); float edge = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.8, 1.0, vUv.x)); float rays = 0.6 + 0.4 * sin(vUv.x * 140.0 + time * 0.7) * sin(vUv.x * 53.0 - time * 0.45); vec3 col = mix(vec3(0.1, 0.95, 0.5), vec3(0.45, 0.3, 0.95), pow(vUv.y, 1.5)); gl_FragColor = vec4(col, band * edge * rays * 0.22); }',
  });
  {
    const a1 = new THREE.Mesh(new THREE.PlaneGeometry(1300, 150, 160, 1), auroraMat);
    a1.position.set(-150, 330, -820);
    a1.rotation.x = -0.35;
    scene.add(a1);
  }

  // ── lights ──
  scene.add(new THREE.HemisphereLight('#5c74b4', '#c3cde2', 0.55));
  const moonLight = new THREE.DirectionalLight('#b3c4ff', 2.0);
  const lightTarget = new THREE.Object3D();
  lightTarget.position.set(-10, 0, -40);
  scene.add(lightTarget);
  moonLight.target = lightTarget;
  moonLight.position.copy(lightTarget.position).addScaledVector(moonDir, 220);
  moonLight.castShadow = !small;
  moonLight.shadow.mapSize.set(2048, 2048);
  Object.assign(moonLight.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 10, far: 450 });
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.6;
  scene.add(moonLight);

  const warmGlowTex = kit.glow('rgba(255,225,160,1)', 'rgba(255,160,70,0.32)');
  const glowMat = new THREE.SpriteMaterial({ map: warmGlowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
  const addGlow = (pos: THREE.Vector3, size: number, parent: THREE.Object3D = scene) => {
    const s = new THREE.Sprite(glowMat);
    s.position.copy(pos);
    s.scale.set(size, size, 1);
    parent.add(s);
    return s;
  };
  const addWarmLight = (pos: THREE.Vector3, intensity: number, distance: number, parent: THREE.Object3D = scene) => {
    const l = new THREE.PointLight('#ffad5a', intensity, distance, 2);
    l.position.copy(pos);
    parent.add(l);
    return l;
  };

  await pause();
  // ── ground ──
  {
    const segs = small ? 150 : 290;
    const g = new THREE.PlaneGeometry(700, 700, segs, segs);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const ground = new THREE.Mesh(g, mats.ground);
    ground.receiveShadow = true;
    scene.add(ground);

    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r, 64), mats.ice);
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(LAKE.x, -0.32, LAKE.z);
    lake.receiveShadow = true;
    scene.add(lake);
  }

  await pause();
  // ── mountains (ridged terrain, rock on steep faces, snow elsewhere) ──
  {
    const g = new THREE.PlaneGeometry(2000, 420, small ? 220 : 400, small ? 46 : 84);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -440);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const front = smooth(-235, -330, z);
      const rg = ridged(x * 0.0042 + 2.3, z * 0.0042 + 1.1, 5);
      p.setY(i, front * (30 + rg * 230) + fbm(x * 0.01, z * 0.01, 3) * 18 - 6);
    }
    g.computeVertexNormals();
    const n = g.attributes.normal as THREE.BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const rock = new THREE.Color('#3b4352');
    const rockLight = new THREE.Color('#596377');
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const ny = n.getY(i);
      const y = p.getY(i);
      const noise = fbm(p.getX(i) * 0.03, p.getZ(i) * 0.03, 3);
      const rocky = (1 - smooth(0.5, 0.78, ny + (noise - 0.5) * 0.3)) * smooth(10, 40, y);
      c.copy(rock).lerp(rockLight, noise);
      c.lerp(SNOW_COL, 1 - rocky);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
  }

  await pause();
  // ── castle on the levelled hilltop ──
  const flags: { mesh: THREE.Mesh; base: Float32Array }[] = [];
  const castle = new THREE.Group();
  castle.position.set(CASTLE.x, PLATEAU_Y, CASTLE.z);
  castle.rotation.y = CASTLE.ry;
  scene.add(castle);
  {
    const sh = !small;
    const add = (m: THREE.Mesh, x: number, y: number, z: number) => {
      m.position.set(x, y, z);
      m.castShadow = sh;
      m.receiveShadow = true;
      castle.add(m);
      return m;
    };
    const W = 20; // half width (x)
    const D = 16; // half depth (z)
    const WH = 10; // wall height
    const T = 2.4; // wall thickness
    const SINK = 3; // walls go into the ground, no floating

    // curtain walls (front wall leaves a gap for the gatehouse)
    const wall = (len: number, along: 'x' | 'z', cx: number, cz: number) => {
      const geo = along === 'x' ? boxUV(len, WH + SINK, T) : boxUV(T, WH + SINK, len);
      add(new THREE.Mesh(geo, mats.stone), cx, (WH - SINK) / 2, cz);
      const snow = new THREE.Mesh(along === 'x' ? new THREE.BoxGeometry(len, 0.35, T + 0.1) : new THREE.BoxGeometry(T + 0.1, 0.35, len), mats.snow);
      add(snow, cx, WH + 0.12, cz);
    };
    wall(2 * W, 'x', 0, -D);
    wall(2 * D, 'z', -W, 0);
    wall(2 * D, 'z', W, 0);
    wall(W - 6, 'x', -(W + 6) / 2, D);
    wall(W - 6, 'x', (W + 6) / 2, D);

    // merlons along the outer edge of every wall
    const merlonSpots: THREE.Vector3[] = [];
    for (let x = -W + 1.5; x <= W - 1.5; x += 2.6) {
      merlonSpots.push(new THREE.Vector3(x, WH + 0.8, -D - T / 2 + 0.5));
      if (Math.abs(x) > 6.5) merlonSpots.push(new THREE.Vector3(x, WH + 0.8, D + T / 2 - 0.5));
    }
    for (let z = -D + 1.5; z <= D - 1.5; z += 2.6) {
      merlonSpots.push(new THREE.Vector3(-W - T / 2 + 0.5, WH + 0.8, z));
      merlonSpots.push(new THREE.Vector3(W + T / 2 - 0.5, WH + 0.8, z));
    }
    const merlons = new THREE.InstancedMesh(boxUV(1.4, 1.6, 1), mats.stone, merlonSpots.length);
    const merlonSnow = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.28, 1.1), mats.snow, merlonSpots.length);
    const m4 = new THREE.Matrix4();
    merlonSpots.forEach((p, i) => {
      merlons.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
      merlonSnow.setMatrixAt(i, m4.makeTranslation(p.x, p.y + 0.9, p.z));
    });
    merlons.castShadow = sh;
    castle.add(merlons, merlonSnow);

    const tower = (x: number, z: number, r: number, h: number, seed: number, flag: boolean) => {
      add(new THREE.Mesh(cylUV(r, r * 1.06, h + SINK), mats.stone), x, (h - SINK) / 2, z);
      add(new THREE.Mesh(cylUV(r * 1.14, r * 1.02, 1.6), mats.stoneDark), x, h + 0.2, z);
      const roofH = r * 2.3;
      add(new THREE.Mesh(coneUV(r * 1.28, roofH), mats.slate), x, h + 1 + roofH / 2, z);
      add(new THREE.Mesh(snowCap(r * 1.28, roofH, seed), mats.snow), x, h + 1 + roofH - (roofH * 0.62) / 2 + 0.03, z);
      // arrow-slit windows facing outwards, some lit
      for (let k = 0; k < 3; k++) {
        const a = -0.5 + k * 0.5;
        const wy = h * (0.45 + (k % 2) * 0.22);
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 1.3), hash2(seed, k) > 0.35 ? mats.lit : mats.darkGlass);
        win.position.set(x + Math.sin(a) * (r * 1.04 + 0.02), wy, z + Math.cos(a) * (r * 1.04 + 0.02));
        win.rotation.y = a;
        castle.add(win);
      }
      if (flag) {
        const top = h + 1 + roofH;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 6), mats.iron);
        pole.position.set(x, top + 1.6, z);
        castle.add(pole);
        const fg = new THREE.PlaneGeometry(3.2, 1.9, 14, 6);
        fg.translate(1.6, 0, 0);
        const fl = new THREE.Mesh(fg, mats.flag);
        fl.position.set(x, top + 2.7, z);
        castle.add(fl);
        flags.push({ mesh: fl, base: (fg.attributes.position.array as Float32Array).slice() });
      }
    };
    tower(-W, -D, 4.2, 17, 1, true);
    tower(W, -D, 4.2, 17, 2, true);
    tower(-W, D, 4.2, 17, 3, true);
    tower(W, D, 4.2, 17, 4, true);

    // gatehouse: two drum towers and a gate block between them
    tower(-5.6, D + 0.6, 3.1, 14, 5, false);
    tower(5.6, D + 0.6, 3.1, 14, 6, false);
    add(new THREE.Mesh(boxUV(8.4, 12 + SINK, 4.6), mats.stone), 0, (12 - SINK) / 2, D + 0.6);
    add(new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.35, 4.8), mats.snow), 0, 12.15, D + 0.6);
    for (let x = -3.4; x <= 3.4; x += 2.27) {
      add(new THREE.Mesh(boxUV(1.2, 1.4, 1), mats.stone), x, 12.9, D + 2.4);
      add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.25, 1.1), mats.snow), x, 13.7, D + 2.4);
    }
    // arched gateway glowing from the courtyard, behind a portcullis
    const arch = new THREE.Shape();
    arch.moveTo(-2.2, 0);
    arch.lineTo(-2.2, 4.2);
    arch.absarc(0, 4.2, 2.2, Math.PI, 0, true);
    arch.lineTo(2.2, 0);
    arch.closePath();
    const gate = new THREE.Mesh(new THREE.ShapeGeometry(arch, 16), mats.gateGlow);
    gate.position.set(0, 0, D + 2.92);
    castle.add(gate);
    for (let x = -1.9; x <= 1.91; x += 0.633) {
      const top = 4.2 + Math.sqrt(Math.max(0, 2.2 * 2.2 - x * x)) - 0.1;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, top, 0.12), mats.iron);
      b.position.set(x, top / 2, D + 3.0);
      castle.add(b);
    }
    for (let y = 0.8; y <= 5.6; y += 0.9) {
      const half = y <= 4.2 ? 2.1 : Math.sqrt(Math.max(0, 2.2 * 2.2 - (y - 4.2) ** 2)) - 0.1;
      const b = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 0.1, 0.1), mats.iron);
      b.position.set(0, y, D + 3.02);
      castle.add(b);
    }
    addWarmLight(new THREE.Vector3(0, 3, D + 6), 90, 26, castle);
    // banners and torches on the gatehouse
    const bannerG = new THREE.PlaneGeometry(1.8, 3.6);
    for (const x of [-3.2, 3.2]) {
      const b = new THREE.Mesh(bannerG, mats.banner);
      b.position.set(x, 8.6, D + 2.93);
      castle.add(b);
    }
    for (const x of [-3.6, 3.6]) {
      const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.8, 6), mats.iron);
      holder.position.set(x, 5.2, D + 3.1);
      castle.add(holder);
      addGlow(new THREE.Vector3(x, 5.8, D + 3.3), 3.2, castle);
    }

    // keep (donjon) at the back, with a tall corner turret
    const KX = 3;
    const KZ = -6;
    add(new THREE.Mesh(boxUV(16, 26 + SINK, 13), mats.stone), KX, (26 - SINK) / 2, KZ);
    add(new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.4, 13.2), mats.snow), KX, 26.2, KZ);
    for (let x = -7; x <= 7; x += 2.33) {
      add(new THREE.Mesh(boxUV(1.3, 1.5, 1), mats.stone), KX + x, 27.1, KZ + 6.1);
      add(new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.25, 1.1), mats.snow), KX + x, 27.95, KZ + 6.1);
    }
    const archWin = new THREE.Shape();
    archWin.moveTo(-0.55, 0);
    archWin.lineTo(-0.55, 1.4);
    archWin.absarc(0, 1.4, 0.55, Math.PI, 0, true);
    archWin.lineTo(0.55, 0);
    archWin.closePath();
    const archWinG = new THREE.ShapeGeometry(archWin, 8);
    let wi = 0;
    for (const wy of [12.5, 16.5, 20.5]) {
      for (const wx of [-4.5, 0, 4.5]) {
        const lit = hash2(wi++, 77) > 0.3;
        const w = new THREE.Mesh(archWinG, lit ? mats.lit : mats.darkGlass);
        w.position.set(KX + wx, wy, KZ + 6.53);
        castle.add(w);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 0.4), mats.snow);
        sill.position.set(KX + wx, wy - 0.05, KZ + 6.7);
        castle.add(sill);
      }
    }
    tower(KX - 8, KZ + 6.5, 2.7, 33, 8, true);
    tower(KX + 8, KZ - 6.5, 2.4, 30, 9, false);

    // great hall inside the walls, its snowy gable roof showing above the curtain wall
    const hall = new THREE.Group();
    hall.position.set(-11, 0, 3);
    castle.add(hall);
    const hallBody = new THREE.Mesh(boxUV(12, 11 + SINK, 9), mats.stoneDark);
    hallBody.position.y = (11 - SINK) / 2;
    hallBody.castShadow = sh;
    hall.add(hallBody);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-6.6, 0);
    roofShape.lineTo(6.6, 0);
    roofShape.lineTo(0, 4.6);
    roofShape.closePath();
    const roofG = new THREE.ExtrudeGeometry(roofShape, { depth: 9.6, bevelEnabled: false });
    roofG.translate(0, 0, -4.8);
    const hallRoof = new THREE.Mesh(roofG, [mats.stoneDark, mats.slate]);
    hallRoof.position.y = 11;
    hallRoof.castShadow = sh;
    hall.add(hallRoof);
    const slope = Math.atan2(4.6, 6.6);
    const slab = Math.hypot(4.6, 6.6);
    for (const side of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(slab + 0.2, 0.5, 9.9), mats.snow);
      s.position.set(side * 3.3 + side * Math.sin(slope) * 0.25, 11 + 2.3 + Math.cos(slope) * 0.25, 0);
      s.rotation.z = -side * slope;
      hall.add(s);
    }
    for (const hz of [-2.5, 0.5, 3.5]) {
      const w = new THREE.Mesh(archWinG, mats.lit);
      w.position.set(6.02, 6.5, hz);
      w.rotation.y = Math.PI / 2;
      hall.add(w);
    }
  }
  castle.updateMatrixWorld(true);

  // ── path from the castle gate down to the village and the foreground ──
  const gateWorld = new THREE.Vector3(0, 0, 16 + 5).applyMatrix4(castle.matrixWorld);
  const pathCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(gateWorld.x, 0, gateWorld.z),
      new THREE.Vector3(gateWorld.x + 10, 0, gateWorld.z + 12),
      new THREE.Vector3(gateWorld.x - 2, 0, gateWorld.z + 26),
      new THREE.Vector3(gateWorld.x + 12, 0, gateWorld.z + 44),
      new THREE.Vector3(-6, 0, -12),
      new THREE.Vector3(1, 0, 2),
      new THREE.Vector3(3, 0, 18),
      new THREE.Vector3(1, 0, 34),
      new THREE.Vector3(-2, 0, 60),
    ],
    false,
    'catmullrom',
    0.4,
  );
  const pathPts = pathCurve.getSpacedPoints(260);
  const distToPath = (x: number, z: number) => {
    let best = Infinity;
    for (let i = 0; i < pathPts.length; i += 2) best = Math.min(best, Math.hypot(pathPts[i].x - x, pathPts[i].z - z));
    return best;
  };
  {
    const PW = 3.4;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    let len = 0;
    for (let i = 0; i < pathPts.length; i++) {
      const p = pathPts[i];
      const q = pathPts[Math.min(i + 1, pathPts.length - 1)];
      const o = pathPts[Math.max(i - 1, 0)];
      if (i > 0) len += p.distanceTo(o);
      const dir = new THREE.Vector3(q.x - o.x, 0, q.z - o.z).normalize();
      const nx = -dir.z;
      const nz = dir.x;
      for (const s of [-1, 1]) {
        const x = p.x + nx * s * PW;
        const z = p.z + nz * s * PW;
        pos.push(x, heightAt(x, z) + 0.07, z);
        uv.push(s < 0 ? 0 : 1, len / 7);
      }
      if (i < pathPts.length - 1) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const path = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({ map: kit.path(), transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    path.receiveShadow = true;
    scene.add(path);
  }

  // street lamps along the lower path
  {
    let side = 1;
    let lights = 0;
    for (let t = 0.5; t < 0.97; t += 0.075) {
      const p = pathCurve.getPointAt(t);
      const tan = pathCurve.getTangentAt(t);
      const x = p.x - tan.z * 4.6 * side;
      const z = p.z + tan.x * 4.6 * side;
      side *= -1;
      const y = heightAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 4.4, 8), mats.iron);
      pole.position.set(x, y + 2.2, z);
      pole.castShadow = !small;
      const cage = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.8, 0.62), mats.iron);
      cage.position.set(x, y + 4.75, z);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.5), mats.lit);
      glass.position.set(x, y + 4.75, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.45, 4), mats.iron);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(x, y + 5.38, z);
      const capSnow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.26, 4), mats.snow);
      capSnow.rotation.y = Math.PI / 4;
      capSnow.position.set(x, y + 5.52, z);
      scene.add(pole, cage, glass, cap, capSnow);
      addGlow(new THREE.Vector3(x, y + 4.75, z), 3.6);
      if (lights < 3 && t > 0.6) {
        addWarmLight(new THREE.Vector3(x, y + 4.4, z), 28, 16);
        lights++;
      }
    }
  }

  await pause();
  // ── village cottages ──
  const smokeSources: THREE.Vector3[] = [];
  const houseBulbs: { p: THREE.Vector3; c: THREE.Color }[] = [];
  const BULB_COLORS = [new THREE.Color(3, 0.5, 0.4), new THREE.Color(3, 2.2, 0.6), new THREE.Color(0.6, 2.6, 0.9), new THREE.Color(0.7, 1.4, 3.2), new THREE.Color(3, 2.4, 1.6)];
  {
    const candidates: [number, number, number][] = [
      [-8, -2, 0.5], [24, -2, -0.6], [28, -18, -1.0], [-2, -24, 0.9], [14, -30, 0.1],
      [-18, 8, 0.2], [34, 4, -0.3], [-16, -16, 0.7], [-24, 22, 0.35], [36, -32, -0.8],
    ];
    const houses = candidates.filter(([x, z]) => distToPath(x, z) > 6.5 && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r + 4);
    const sillG = new THREE.BoxGeometry(1.2, 0.14, 0.3);
    const frameG = new THREE.BoxGeometry(1.1, 1.3, 0.12);
    const paneG = new THREE.PlaneGeometry(0.86, 1.06);
    const mullionV = new THREE.BoxGeometry(0.07, 1.06, 0.05);
    const mullionH = new THREE.BoxGeometry(0.86, 0.07, 0.05);
    houses.forEach(([hx, hz, ry], idx) => {
      const w = 6 + hash2(idx, 5) * 1.6;
      const d = 5 + hash2(idx, 6) * 1.2;
      const wallH = 3.6;
      const roofH = 2.9;
      const ov = 0.6;
      const g = new THREE.Group();
      g.position.set(hx, heightAt(hx, hz) - 0.15, hz);
      g.rotation.y = ry;
      const base = new THREE.Mesh(boxUV(w + 0.25, 1.2, d + 0.25), mats.stone);
      base.position.y = 0.3;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), [mats.timber, mats.timber, mats.gable, mats.gable, mats.timber, mats.timber]);
      walls.position.y = 0.9 + wallH / 2;
      walls.castShadow = walls.receiveShadow = base.castShadow = !small;
      const rs = new THREE.Shape();
      rs.moveTo(-w / 2 - ov, 0);
      rs.lineTo(w / 2 + ov, 0);
      rs.lineTo(0, roofH);
      rs.closePath();
      const rg = new THREE.ExtrudeGeometry(rs, { depth: d + 0.9, bevelEnabled: false });
      rg.translate(0, 0, -(d + 0.9) / 2);
      const roof = new THREE.Mesh(rg, [mats.gable, mats.slate]);
      roof.position.y = 0.9 + wallH;
      roof.castShadow = !small;
      g.add(base, walls, roof);
      // thick snow on both roof slopes and along the ridge
      const run = w / 2 + ov;
      const a = Math.atan2(roofH, run);
      const L = Math.hypot(run, roofH);
      for (const s of [-1, 1]) {
        const slabM = new THREE.Mesh(new THREE.BoxGeometry(L + 0.2, 0.5, d + 1.05), mats.snow);
        slabM.position.set((s * run) / 2 + s * Math.sin(a) * 0.24, 0.9 + wallH + roofH / 2 + Math.cos(a) * 0.24, 0);
        slabM.rotation.z = -s * a;
        slabM.castShadow = !small;
        g.add(slabM);
      }
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, d + 1.05, 10), mats.snow);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.y = 0.9 + wallH + roofH + 0.15;
      g.add(ridge);
      // windows
      const addWindow = (x: number, y: number, z: number, rot: number, lit: boolean) => {
        const wg = new THREE.Group();
        wg.position.set(x, y, z);
        wg.rotation.y = rot;
        const frame = new THREE.Mesh(frameG, mats.gable);
        const pane = new THREE.Mesh(paneG, lit ? mats.lit : mats.darkGlass);
        pane.position.z = 0.065;
        const mv = new THREE.Mesh(mullionV, mats.gable);
        mv.position.z = 0.08;
        const mh = new THREE.Mesh(mullionH, mats.gable);
        mh.position.z = 0.08;
        const sill = new THREE.Mesh(sillG, mats.snow);
        sill.position.set(0, -0.68, 0.12);
        wg.add(frame, pane, mv, mh, sill);
        g.add(wg);
        if (lit) addGlow(new THREE.Vector3(x + Math.sin(rot) * 0.5, y, z + Math.cos(rot) * 0.5), 2.6, g);
      };
      addWindow(-w * 0.28, 0.9 + wallH * 0.5, d / 2 + 0.02, 0, hash2(idx, 1) > 0.25);
      addWindow(w * 0.3, 0.9 + wallH * 0.5, d / 2 + 0.02, 0, hash2(idx, 2) > 0.45);
      addWindow(w / 2 + 0.02, 0.9 + wallH * 0.5, 0, Math.PI / 2, hash2(idx, 3) > 0.4);
      // door with a wreath
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 0.14), mats.planks);
      door.position.set(w * 0.02, 0.9 + 1.05, d / 2 + 0.04);
      const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 8, 18), mats.wreath);
      wreath.position.set(w * 0.02, 0.9 + 1.55, d / 2 + 0.16);
      const bow = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mats.scarf);
      bow.position.set(w * 0.02, 0.9 + 1.28, d / 2 + 0.2);
      g.add(door, wreath, bow);
      // chimney
      const chim = new THREE.Mesh(boxUV(0.9, 2.6, 0.9), mats.stoneDark);
      chim.position.set(-w * 0.25, 0.9 + wallH + roofH * 0.62, -d * 0.2);
      chim.castShadow = !small;
      const chimSnow = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 1.0), mats.snow);
      chimSnow.position.set(-w * 0.25, 0.9 + wallH + roofH * 0.62 + 1.38, -d * 0.2);
      g.add(chim, chimSnow);
      scene.add(g);
      g.updateMatrixWorld(true);
      smokeSources.push(new THREE.Vector3(-w * 0.25, 0.9 + wallH + roofH * 0.62 + 1.7, -d * 0.2).applyMatrix4(g.matrixWorld));
      // string of lights under the front eave
      if (hash2(idx, 9) > 0.3) {
        const n = 14;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const p = new THREE.Vector3(-w / 2 - 0.3 + t * (w + 0.6), 0.9 + wallH - 0.15 - Math.sin(((t * 3) % 1) * Math.PI) * 0.22, d / 2 + 0.5).applyMatrix4(g.matrixWorld);
          houseBulbs.push({ p, c: BULB_COLORS[(k + idx) % BULB_COLORS.length] });
        }
      }
      if (idx < 3) addWarmLight(new THREE.Vector3(0, 2.6, d / 2 + 2.5).applyMatrix4(g.matrixWorld), 22, 14);
    });
  }
  const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), Math.max(1, houseBulbs.length));
  {
    const m4 = new THREE.Matrix4();
    houseBulbs.forEach((b, i) => {
      bulbMesh.setMatrixAt(i, m4.makeTranslation(b.p.x, b.p.y, b.p.z));
      bulbMesh.setColorAt(i, b.c);
    });
    bulbMesh.count = houseBulbs.length;
    scene.add(bulbMesh);
  }

  await pause();
  // ── forest ──
  {
    const r = seeded(29);
    const count = small ? 240 : 560;
    const spots: { x: number; z: number; s: number; ry: number }[] = [];
    let guard = 0;
    while (spots.length < count && guard++ < 40000) {
      const x = -260 + r() * 520;
      const z = -235 + r() * 275;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4) continue;
      if (Math.hypot(x - CASTLE.x, z - CASTLE.z) < 36) continue;
      if (z > 6 && Math.abs(x) < 20) continue;
      if (Math.abs(x - 12) < 30 && z > -36 && z < 24) continue; // village clearing
      if (distToPath(x, z) < 5.5) continue;
      if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 3)) continue;
      spots.push({ x, z, s: 0.75 + r() * 0.8, ry: r() * Math.PI * 2 });
    }
    const variants = [makeFir(11, 12, 3.6, 0.95), makeFir(23, 13, 3.9, 0.85), makeFir(37, 11, 3.3, 1)];
    variants.forEach((geo, vi) => {
      const mine = spots.filter((_, i) => i % variants.length === vi);
      const im = new THREE.InstancedMesh(geo, mats.fir, mine.length);
      const q = new THREE.Quaternion();
      const m4 = new THREE.Matrix4();
      mine.forEach((p, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.ry);
        m4.compose(new THREE.Vector3(p.x, heightAt(p.x, p.z) - 0.2, p.z), q, new THREE.Vector3(p.s, p.s * (0.9 + hash2(i, vi) * 0.25), p.s));
        im.setMatrixAt(i, m4);
      });
      im.castShadow = !small;
      im.receiveShadow = true;
      scene.add(im);
    });
  }

  await pause();
  // ── decorated Christmas tree in the village square (kept near the right edge) ──
  const xmasTree = new THREE.Group();
  const fairyBase = new THREE.Color(1.9, 1.35, 0.7);
  const fairyPhase: number[] = [];
  let fairyMesh: THREE.InstancedMesh;
  let star: THREE.Object3D;
  {
    const H = 20;
    const R = 6.4;
    const tree = new THREE.Mesh(makeFir(99, H, R, 0.35, 28), mats.fir);
    tree.castShadow = !small;
    xmasTree.add(tree);
    const r = seeded(71);
    const envelope = (y: number) => Math.max(0.3, R * (1 - (y - H * 0.12) / (H * 0.88)) * 0.92);
    const lightPts: THREE.Vector3[] = [];
    const nLights = small ? 120 : 220;
    for (let i = 0; i < nLights; i++) {
      const t = i / nLights;
      const y = 2.6 + t * (H - 3.6);
      const a = t * 7 * Math.PI * 2 + r() * 0.5;
      const rad = envelope(y) * (0.92 + r() * 0.1);
      lightPts.push(new THREE.Vector3(Math.cos(a) * rad, y, Math.sin(a) * rad));
    }
    fairyMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), lightPts.length);
    const m4 = new THREE.Matrix4();
    lightPts.forEach((p, i) => {
      fairyMesh.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
      fairyMesh.setColorAt(i, fairyBase);
      fairyPhase.push(r() * Math.PI * 2);
    });
    xmasTree.add(fairyMesh);

    const baubleCols = ['#9e0f1c', '#c8961e', '#b9c1cc', '#7a0d16', '#d6b04a'].map((c) => new THREE.Color(c));
    const nB = 46;
    const baubles = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.92, roughness: 0.18, envMapIntensity: 2.2 }),
      nB,
    );
    for (let i = 0; i < nB; i++) {
      const y = 2.4 + r() * (H - 5);
      const a = r() * Math.PI * 2;
      const rad = envelope(y) * 0.88;
      const s = 0.8 + r() * 0.5;
      m4.compose(new THREE.Vector3(Math.cos(a) * rad, y - 0.3, Math.sin(a) * rad), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      baubles.setMatrixAt(i, m4);
      baubles.setColorAt(i, baubleCols[i % baubleCols.length]);
    }
    xmasTree.add(baubles);

    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? 0.42 : 1.05;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      if (i === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    const starG = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1 });
    starG.center();
    star = new THREE.Mesh(starG, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2, 0.8) }));
    star.position.y = H + 0.9;
    xmasTree.add(star);
    addGlow(new THREE.Vector3(0, H + 0.9, 0), 4.5, xmasTree);
    addWarmLight(new THREE.Vector3(0, 8, 6), 35, 24, xmasTree);

    // wrapped presents
    const giftData: [number, number, number, string, string][] = [
      [-2.8, 3.6, 1.2, '#8f1420', '#d9b44a'],
      [1.9, 4.2, 1.0, '#1f3f8a', '#e8edf5'],
      [-0.6, 4.9, 0.8, '#1c5a33', '#c9333d'],
      [3.6, 2.4, 1.3, '#d9d2c3', '#9e1620'],
      [-3.9, 1.2, 0.9, '#5b2a78', '#e0c060'],
    ];
    for (const [x, z, s, c, rib] of giftData) {
      const gift = new THREE.Group();
      gift.position.set(x, 0, z);
      gift.rotation.y = x * 0.5;
      const box = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.85, s), new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }));
      box.position.y = (s * 0.85) / 2;
      box.castShadow = !small;
      const ribMat = new THREE.MeshStandardMaterial({ color: rib, roughness: 0.35, metalness: 0.3 });
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.01, s * 0.86, s * 0.14), ribMat);
      r1.position.y = (s * 0.85) / 2;
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.14, s * 0.86, s * 1.01), ribMat);
      r2.position.y = (s * 0.85) / 2;
      const bow1 = new THREE.Mesh(new THREE.TorusGeometry(s * 0.16, s * 0.05, 6, 12), ribMat);
      bow1.position.set(-s * 0.12, s * 0.9, 0);
      bow1.rotation.y = 0.6;
      const bow2 = bow1.clone();
      bow2.position.x = s * 0.12;
      bow2.rotation.y = -0.6;
      gift.add(box, r1, r2, bow1, bow2);
      xmasTree.add(gift);
    }
    scene.add(xmasTree);
  }

  // ── snowman ──
  {
    const g = new THREE.Group();
    const sx = -19;
    const sz = 24;
    g.position.set(sx, heightAt(sx, sz) - 0.25, sz);
    g.rotation.y = 0.5;
    const ball = new THREE.SphereGeometry(1, 40, 28);
    for (const [r, y] of [[1.35, 1.1], [1.0, 2.95], [0.7, 4.3]] as const) {
      const b = new THREE.Mesh(ball, mats.snow);
      b.scale.set(r, r * 0.94, r);
      b.position.y = y;
      b.castShadow = !small;
      b.receiveShadow = true;
      g.add(b);
    }
    for (const ex of [-0.23, 0.23]) {
      const e = new THREE.Mesh(ball, mats.coal);
      e.scale.setScalar(0.08);
      e.position.set(ex, 4.45, 0.62);
      g.add(e);
    }
    for (const by of [2.6, 3.0, 3.4]) {
      const b = new THREE.Mesh(ball, mats.coal);
      b.scale.setScalar(0.09);
      b.position.set(0, by, 0.95);
      g.add(b);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.75, 10), mats.carrot);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 4.28, 1.02);
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.17, 10, 24), mats.scarf);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 3.68;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.0, 0.12), mats.scarf);
    tail.position.set(0.38, 3.2, 0.66);
    tail.rotation.z = 0.2;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.08, 24), mats.coal);
    brim.position.y = 4.88;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.85, 24), mats.coal);
    crown.position.y = 5.32;
    const hatSnow = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.06, 24), mats.snow);
    hatSnow.position.y = 5.77;
    g.add(nose, scarf, tail, brim, crown, hatSnow);
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 2.2, 5), mats.bark);
      arm.position.set(side * 1.5, 3.25, 0);
      arm.rotation.z = side * -1.05;
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.6, 4), mats.bark);
      twig.position.set(side * 2.2, 3.85, 0);
      twig.rotation.z = side * -0.3;
      g.add(arm, twig);
    }
    scene.add(g);
  }

  await pause();
  // ── campfire ──
  const flameTex = kit.flame();
  const flames: THREE.Sprite[] = [];
  const sparks: { s: THREE.Sprite; t: number; dx: number; dz: number }[] = [];
  const firePos = new THREE.Vector3(-9, 0, 10);
  firePos.y = heightAt(firePos.x, firePos.z);
  let fireLight: THREE.PointLight;
  let fireGlow: THREE.Sprite;
  {
    const { x: fx, y: fy, z: fz } = firePos;
    const logG = new THREE.CylinderGeometry(0.2, 0.24, 2.3, 10);
    for (let i = 0; i < 6; i++) {
      const log = new THREE.Mesh(logG, mats.bark);
      log.rotation.order = 'YXZ';
      log.rotation.y = (i / 6) * Math.PI * 2;
      log.rotation.z = Math.PI / 2 - 0.5;
      log.position.set(fx, fy + 0.5, fz);
      log.castShadow = !small;
      scene.add(log);
    }
    const stoneG = new THREE.DodecahedronGeometry(0.34);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const st = new THREE.Mesh(stoneG, mats.stoneDark);
      st.position.set(fx + Math.cos(a) * 1.45, fy + 0.12, fz + Math.sin(a) * 1.45);
      st.rotation.set(a, a * 2, 0);
      scene.add(st);
    }
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(2.6, 1.5, 0.7) }));
      s.position.set(fx + (i - 1.5) * 0.25, fy + 1.5, fz);
      scene.add(s);
      flames.push(s);
    }
    fireLight = addWarmLight(new THREE.Vector3(fx, fy + 2, fz), 80, 24);
    fireLight.color.set('#ff8a30');
    fireGlow = addGlow(new THREE.Vector3(fx, fy + 1.4, fz), 7);
    const sparkMat = new THREE.SpriteMaterial({ map: warmGlowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(3, 1.6, 0.6) });
    for (let i = 0; i < (small ? 8 : 18); i++) {
      const s = new THREE.Sprite(sparkMat.clone());
      s.scale.set(0.16, 0.16, 1);
      scene.add(s);
      sparks.push({ s, t: i / 18, dx: (hash2(i, 3) - 0.5) * 1.4, dz: (hash2(i, 4) - 0.5) * 1.4 });
    }
    const benchG = new THREE.CylinderGeometry(0.38, 0.38, 2.6, 12);
    for (const a of [0.7, 2.5, 4.4]) {
      const bx = fx + Math.cos(a) * 3.2;
      const bz = fz + Math.sin(a) * 3.2;
      const b = new THREE.Mesh(benchG, mats.bark);
      b.rotation.order = 'YXZ';
      b.rotation.y = -a;
      b.rotation.x = Math.PI / 2;
      b.position.set(bx, heightAt(bx, bz) + 0.32, bz);
      b.castShadow = !small;
      const bs = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 2.4), mats.snow);
      bs.rotation.y = -a;
      bs.position.set(bx, heightAt(bx, bz) + 0.72, bz);
      scene.add(b, bs);
    }
  }

  // chimney smoke
  const smokeTex = kit.glow('rgba(205,212,228,0.5)', 'rgba(170,180,200,0.22)');
  const puffs: { s: THREE.Sprite; src: THREE.Vector3; t: number }[] = [];
  smokeSources.slice(0, small ? 4 : 9).forEach((src, i) => {
    for (let k = 0; k < 7; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
      scene.add(s);
      puffs.push({ s, src, t: (k / 7 + i * 0.17) % 1 });
    }
  });

  // glints: tiny sparkles on the snow near the camera
  const glintMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, scale: { value: pixelRatio } },
    vertexShader:
      'attribute float phase; uniform float time; uniform float scale; varying float vB; void main(){ vB = pow(max(0.0, sin(time * 0.9 + phase * 60.0)), 40.0); vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = 2.4 * scale; gl_Position = projectionMatrix * mv; }',
    fragmentShader:
      'varying float vB; void main(){ vec2 c = gl_PointCoord - 0.5; float d = 1.0 - smoothstep(0.0, 0.5, length(c)); gl_FragColor = vec4(vec3(1.7, 1.8, 2.2) * vB, d * vB); }',
  });
  {
    const n = small ? 900 : 2400;
    const pos = new Float32Array(n * 3);
    const phase = new Float32Array(n);
    const r = seeded(91);
    for (let i = 0; i < n; i++) {
      const x = -60 + r() * 120;
      const z = -30 + r() * 80;
      pos[i * 3] = x;
      pos[i * 3 + 1] = heightAt(x, z) + 0.08;
      pos[i * 3 + 2] = z;
      phase[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    scene.add(new THREE.Points(g, glintMat));
  }

  // shooting star
  const shootTex = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 16;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.fillRect(0, 6, 256, 4);
    return new THREE.CanvasTexture(c);
  })();
  const shooting = new THREE.Mesh(
    new THREE.PlaneGeometry(70, 1.6),
    new THREE.MeshBasicMaterial({ map: shootTex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.6, 1.7, 2) }),
  );
  shooting.visible = false;
  scene.add(shooting);
  const shoot = { start: 5, from: new THREE.Vector3(), dir: new THREE.Vector3() };

  // Santa's sleigh as a dark silhouette crossing the moon
  const sleigh = new THREE.Group();
  const reindeerLegs: THREE.Object3D[] = [];
  {
    const sil = new THREE.MeshBasicMaterial({ color: '#060912', fog: false });
    const part = (geo: THREE.BufferGeometry, x: number, y: number, z: number, rz = 0, parent: THREE.Object3D = sleigh) => {
      const m = new THREE.Mesh(geo, sil);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      parent.add(m);
      return m;
    };
    part(new THREE.BoxGeometry(3.2, 1.2, 1.6), 0, 1, 0);
    part(new THREE.BoxGeometry(0.5, 1.7, 1.6), -1.5, 1.8, 0);
    part(new THREE.BoxGeometry(4.4, 0.12, 0.12), 0.3, 0.1, 0);
    part(new THREE.TorusGeometry(0.45, 0.07, 6, 12, Math.PI), 2.45, 0.55, 0, -Math.PI / 2);
    part(new THREE.SphereGeometry(0.9, 12, 10), -1, 2.1, 0);
    part(new THREE.SphereGeometry(0.75, 12, 10), 0.4, 2.1, 0);
    part(new THREE.SphereGeometry(0.42, 10, 8), 0.5, 3.0, 0);
    part(new THREE.ConeGeometry(0.4, 0.9, 10), 0.45, 3.55, 0, 0.4);
    const deer = (x: number, lead: boolean) => {
      const d = new THREE.Group();
      d.position.set(x, 1.5, 0);
      part(new THREE.BoxGeometry(1.8, 0.7, 0.6), 0, 0, 0, 0, d);
      part(new THREE.BoxGeometry(0.32, 0.9, 0.32), 0.85, 0.55, 0, -0.5, d);
      part(new THREE.BoxGeometry(0.6, 0.36, 0.38), 1.25, 1.0, 0, 0, d);
      for (const s of [-1, 1]) {
        part(new THREE.CylinderGeometry(0.035, 0.045, 0.75, 4), 1.05, 1.5, s * 0.12, 0.5, d);
        part(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 4), 0.85, 1.75, s * 0.12, -0.6, d);
      }
      for (const lx of [-0.65, 0.65]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.85, 0.14), sil);
        leg.geometry.translate(0, -0.42, 0);
        leg.position.set(lx, -0.28, 0);
        d.add(leg);
        reindeerLegs.push(leg);
      }
      if (lead) {
        const nose = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: warmGlowTex, color: new THREE.Color(3, 0.3, 0.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }),
        );
        nose.position.set(1.6, 1.0, 0);
        nose.scale.set(0.9, 0.9, 1);
        d.add(nose);
      }
      sleigh.add(d);
    };
    deer(4.6, false);
    deer(7.3, false);
    deer(10, true);
    const reins = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(1.2, 2.4, 0), new THREE.Vector3(10, 1.7, 0)]);
    sleigh.add(new THREE.Line(reins, new THREE.LineBasicMaterial({ color: '#060912', fog: false })));
    sleigh.scale.setScalar(1.9);
    scene.add(sleigh);
  }
  const moonCross = CAM_BASE.clone().addScaledVector(moonPos.clone().sub(CAM_BASE).normalize(), 260);
  const SLEIGH_PERIOD = 42;
  const sleighAt = (t: number) => {
    const u = (t % SLEIGH_PERIOD) / SLEIGH_PERIOD;
    return new THREE.Vector3(moonCross.x - 330 + u * 660, moonCross.y + Math.sin(u * Math.PI * 2) * 6 + Math.sin(t * 2.2) * 0.4, moonCross.z);
  };

  await pause();
  // ── post-processing & layout ──
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), small ? 0.55 : 0.65, 0.5, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let portrait = false;
  const layout = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    portrait = camera.aspect < 0.8;
    camera.fov = portrait ? 66 : 50;
    camera.updateProjectionMatrix();
    camera.position.set(CAM_BASE.x, CAM_BASE.y, CAM_BASE.z + (portrait ? 8 : 0));
    camera.lookAt(LOOK);
    const depth = 48;
    const halfW = depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
    const tx = Math.min(halfW * 0.8, 30);
    const tz = CAM_BASE.z - depth;
    xmasTree.position.set(tx, heightAt(tx, tz) - 0.3, tz);
    xmasTree.scale.setScalar(portrait ? 0.7 : 0.85);
  };
  layout();

  // ── animation ──
  const tmpColor = new THREE.Color();
  const clock = new THREE.Clock();
  let frame = 0;
  let lastRender = 0;
  const minFrameMs = small ? 1000 / 30 : 1000 / 50;

  const renderAt = (t: number) => {
    
    fairyPhase.forEach((ph, i) => {
      const k = 0.55 + 0.45 * Math.sin(t * 1.6 + ph);
      fairyMesh.setColorAt(i, tmpColor.copy(fairyBase).multiplyScalar(0.35 + k * 0.8));
    });
    if (fairyMesh.instanceColor) fairyMesh.instanceColor.needsUpdate = true;
    houseBulbs.forEach((b, i) => {
      const k = 0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.7);
      bulbMesh.setColorAt(i, tmpColor.copy(b.c).multiplyScalar(0.3 + k * 0.8));
    });
    if (bulbMesh.instanceColor) bulbMesh.instanceColor.needsUpdate = true;

    star.rotation.y = t * 0.5;
    flags.forEach(({ mesh, base }, fi) => {
      const p = mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3];
        const y = base[i * 3 + 1];
        p.setZ(i, Math.sin(x * 1.6 - t * 4.2 + fi) * 0.28 * (x / 3.2) + Math.sin(y * 2 + t * 3) * 0.05 * (x / 3.2));
      }
      p.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    });

    flames.forEach((f, i) => {
      const k = 1 + Math.sin(t * (8 + i * 2.7) + i) * 0.14 + Math.sin(t * 21 + i * 3) * 0.07;
      f.scale.set(1.3 * (2 - k), 2.6 * k, 1);
      f.position.y = firePos.y + 1.25 + (k - 1) * 0.6;
    });
    fireLight.intensity = 80 + Math.sin(t * 11) * 14 + Math.sin(t * 27) * 8;
    fireGlow.scale.setScalar(6.5 + Math.sin(t * 13) * 0.7);
    for (const sp of sparks) {
      const life = (sp.t + t * 0.45) % 1;
      sp.s.position.set(firePos.x + sp.dx * life + Math.sin(t * 3 + sp.dx * 10) * 0.25, firePos.y + 1.2 + life * 6, firePos.z + sp.dz * life);
      (sp.s.material as THREE.SpriteMaterial).opacity = 1 - life;
    }

    for (const p of puffs) {
      const life = (p.t + t * 0.08) % 1;
      p.s.position.set(p.src.x + life * 2.4 + Math.sin(life * 5 + p.src.x) * 0.5, p.src.y + life * 9, p.src.z);
      const size = 0.9 + life * 4.5;
      p.s.scale.set(size, size, 1);
      (p.s.material as THREE.SpriteMaterial).opacity = Math.sin(life * Math.PI) * 0.4;
    }

    auroraMat.uniforms.time.value = t;
    glintMat.uniforms.time.value = t;

    const since = t - shoot.start;
    if (since > 11) {
      shoot.start = t;
      shoot.from.set(-300 + Math.random() * 600, 380 + Math.random() * 140, -800);
      shoot.dir.set(Math.random() < 0.5 ? -1 : 1, -0.4, 0).normalize();
    }
    if (since >= 0 && since < 1.0) {
      shooting.visible = true;
      shooting.position.copy(shoot.from).addScaledVector(shoot.dir, since * 420);
      shooting.rotation.z = Math.atan2(shoot.dir.y, shoot.dir.x);
      (shooting.material as THREE.MeshBasicMaterial).opacity = Math.sin(since * Math.PI);
    } else shooting.visible = false;

    sleigh.position.copy(sleighAt(t));
    sleigh.lookAt(sleighAt(t + 0.3));
    sleigh.rotateY(-Math.PI / 2);
    reindeerLegs.forEach((leg, i) => {
      leg.rotation.z = Math.sin(t * 8 + (i % 2) * Math.PI + Math.floor(i / 2) * 0.9) * 0.55;
    });

    composer.render();
  };

  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now - lastRender < minFrameMs) return;
    lastRender = now;
    renderAt(STILL_TIME + clock.getElapsedTime());
  };
  const onVisibility = () => {
    cancelAnimationFrame(frame);
    if (!document.hidden && opts.animate) frame = requestAnimationFrame(loop);
  };
  const onResize = () => {
    layout();
    if (!opts.animate) renderAt(STILL_TIME);
  };

  window.addEventListener('resize', onResize);
  if (opts.animate) {
    document.addEventListener('visibilitychange', onVisibility);
    frame = requestAnimationFrame(loop);
  }
  // compile shaders without blocking the page where the browser supports it
  await renderer.compileAsync(scene, camera).catch(() => undefined);
  renderAt(STILL_TIME);
  clock.start();
  opts.onReady?.();

  return {
    dispose() {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      const seen = new Set<THREE.Material>();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => seen.add(x));
      });
      seen.forEach((m) => m.dispose());
      extraTextures.forEach((t) => t.dispose());
      shootTex.dispose();
      kit.dispose();
      envRT.dispose();
      pmrem.dispose();
      bloom.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}

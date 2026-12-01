// The cut-away house the visitor walks through while scrolling.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  COLOR, clamp, lerp, smooth, easeOut, damp, makeRenderer, canvasTexture, glowSprite,
  standard, box, cylinder, addEdges, frameCamera,
} from './lib.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LAMP_ON = new THREE.Color('#fff0d2');
const LAMP_OFF = new THREE.Color('#dfe6f6');
const NIGHT_SKY = new THREE.Color('#7f9dff');

const FLOOR = 3; // height of one storey
const WALL = 2.82; // wall height inside a storey
const TRAY_Y = 2.6; // cable tray height inside the house

// One camera position per scroll step, named to match data-key in index.html.
// The page decides the order.
const SHOTS = {
  home: { target: V(1.3, 3.2, 0.6), hw: 12.4, hh: 6.4, azimuth: 26, elevation: 19, lift: 1.5 },
  rack: { target: V(-3.55, 1.55, -1.6), hw: 2.4, hh: 2.05, azimuth: 27, elevation: 15, lift: 1.9 },
  wifi: { target: V(-1.4, 3.55, -0.8), hw: 5.6, hh: 5.3, azimuth: 15, elevation: 15, lift: 1.3 },
  cameras: { target: V(1.2, 2.0, 2.2), hw: 12.0, hh: 5.6, azimuth: 6, elevation: 30, lift: 0 },
  media: { target: V(1.85, 2.5, -1.2), hw: 3.7, hh: 3.3, azimuth: 14, elevation: 13, lift: 1.1 },
  workshop: { target: V(7.6, 1.9, -0.3), hw: 4.9, hh: 3.5, azimuth: 40, elevation: 24, lift: 0 },
  scenes: { target: V(1.3, 3.2, 0.6), hw: 12.6, hh: 6.6, azimuth: 23, elevation: 16, lift: 1.3 },
};

// How strongly each cable family glows in each step.
const CABLE_LEVELS = {
  home: { wifi: 0.8, cam: 0.8, media: 0.8, link: 0.8 },
  rack: { wifi: 1, cam: 1, media: 1, link: 1 },
  wifi: { wifi: 1, cam: 0.1, media: 0.1, link: 0.1 },
  cameras: { wifi: 0.1, cam: 1, media: 0.1, link: 0.1 },
  media: { wifi: 0.1, cam: 0.1, media: 1, link: 0.1 },
  workshop: { wifi: 0.1, cam: 0.1, media: 0.1, link: 1 },
  scenes: { wifi: 0.5, cam: 0.5, media: 0.5, link: 0.5 },
};

const INTRO_SECONDS = 1.6;

// Targets for everything a scene can change.
const BASE_STATE = { blinds: 0, kitchen: 0, living: 0, bedroom: 0, porch: 0, bias: 0, tv: 0.55, dusk: 0, armed: 0 };
export const SCENES = {
  morning: { blinds: 0, kitchen: 1, living: 0.35, bedroom: 0.8, porch: 0, bias: 0, tv: 0.45, dusk: 0, armed: 0 },
  movie: { blinds: 1, kitchen: 0.1, living: 0.25, bedroom: 0, porch: 0.6, bias: 1, tv: 1, dusk: 0.88, armed: 0 },
  away: { blinds: 1, kitchen: 0, living: 0, bedroom: 0, porch: 1, bias: 0, tv: 0, dusk: 1, armed: 1 },
};

// The visitor's walk: front door, down the path, round to the workshop.
const ROUTE = [V(-3.8, 0, 3.4), V(-3.8, 0, 5.6), V(9.4, 0, 5.6), V(9.4, 0, 2.5)];

const cableVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const cableFragment = /* glsl */ `
  uniform float uTime, uActive, uReveal, uLength, uDirection;
  uniform vec3 uIdle, uLive, uPulse;
  varying vec2 vUv;
  void main() {
    if (vUv.x > uReveal) discard;
    float d = fract((vUv.x * uLength) / 2.2 - uTime * 0.55 * uDirection);
    if (uDirection < 0.0) d = 1.0 - d;
    float pulse = smoothstep(0.55, 0.9, d) * (1.0 - smoothstep(0.9, 0.97, d));
    vec3 colour = mix(uIdle, uLive, uActive);
    colour = mix(colour, uPulse, pulse * uActive);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;
const shellVertex = /* glsl */ `
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal2 = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const shellFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal2;
  varying vec3 vView;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vNormal2), normalize(vView))), 1.8);
    gl_FragColor = vec4(uColor, (rim * 0.85 + 0.03) * uOpacity);
    #include <colorspace_fragment>
  }
`;
const coneFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity, uTime;
  varying vec2 vUv;
  void main() {
    float along = 1.0 - vUv.y;
    float scan = smoothstep(0.9, 1.0, fract(along * 2.0 - uTime * 0.5));
    float alpha = (0.06 + 0.26 * vUv.y + 0.24 * scan) * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
    #include <colorspace_fragment>
  }
`;
const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity, uTime, uLength;
  varying vec2 vUv;
  void main() {
    float d = fract(vUv.y * uLength / 0.9 - uTime * 1.4);
    float packet = smoothstep(0.0, 0.12, d) * (1.0 - smoothstep(0.12, 0.3, d));
    float ends = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
    gl_FragColor = vec4(uColor, (0.16 + packet * 0.75) * uOpacity * ends);
    #include <colorspace_fragment>
  }
`;

/** A polyline with rounded corners, so cables bend like real cable does. */
function bentPath(points, radius = 0.12) {
  const P = points.map((p) => V(...p));
  const path = new THREE.CurvePath();
  let start = P[0].clone();
  for (let i = 1; i < P.length - 1; i++) {
    const cur = P[i];
    const a = cur.clone().sub(start);
    const b = P[i + 1].clone().sub(cur);
    const r = Math.min(radius, a.length() * 0.48, b.length() * 0.48);
    a.normalize();
    b.normalize();
    const p1 = cur.clone().addScaledVector(a, -r);
    const p2 = cur.clone().addScaledVector(b, r);
    if (start.distanceTo(p1) > 1e-4) path.add(new THREE.LineCurve3(start, p1));
    if (r > 1e-4) path.add(new THREE.QuadraticBezierCurve3(p1, cur.clone(), p2));
    start = p2;
  }
  path.add(new THREE.LineCurve3(start, P[P.length - 1]));
  return path;
}

export function createHouse(canvas, { reducedMotion = false, steps = Object.keys(SHOTS), followRate = 9 } = {}) {
  const renderer = makeRenderer(canvas, { shadows: true, maxPixelRatio: 1.5 });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, 1, 1, 200);
  const desktop = window.innerWidth > 760;

  // ---------- lights ----------
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environmentIntensity = 0.3;
  const hemi = new THREE.HemisphereLight('#ffffff', '#b3c2ea', 1.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffffff', 2.3);
  sun.position.set(8, 19, 12);
  sun.target.position.set(0, 0, 0.5);
  sun.castShadow = true;
  const shadowSize = desktop ? 4096 : 1536;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 14, bottom: -14, near: 1, far: 55 });
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  sun.shadow.blurSamples = 16;
  scene.add(sun, sun.target);

  // ---------- ambient occlusion (soft contact shading) ----------
  let composer = null;
  if (desktop) {
    try {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
      composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(scene, camera));
      const ao = new GTAOPass(scene, camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.6, thickness: 1.4, scale: 1.15, samples: 16 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
      ao.blendIntensity = 0.95;
      // Glows, glass and coverage shells should not cast occlusion.
      const hideDefault = ao._overrideVisibility.bind(ao);
      ao._overrideVisibility = function hideSoftThings() {
        hideDefault();
        scene.traverse((o) => {
          if (o.visible && (o.isSprite || o.userData.noAO || (o.material && o.material.transparent))) {
            o.visible = false;
            this._visibilityCache.push(o);
          }
        });
      };
      composer.addPass(ao);
      composer.addPass(new OutputPass());
    } catch (error) {
      console.warn('Ambient occlusion unavailable:', error);
      composer = null;
    }
  }

  // ---------- materials ----------
  const M = {
    wall: standard('#fbfcff'),
    wallInner: standard('#e9eff9'),
    slab: standard('#ffffff'),
    floor: standard('#dbe4f5'),
    concrete: standard('#e3e8f2'),
    wood: standard('#c6d2ea'),
    soft: standard('#f3f6fd'),
    blue: standard('#3c66d8'),
    blueDeep: standard('#1b2f78'),
    roof: standard('#1c3079', { roughness: 0.55, metalness: 0.15 }),
    dark: standard('#16213f', { roughness: 0.45, metalness: 0.3 }),
    metal: standard('#b8c4de', { roughness: 0.35, metalness: 0.55 }),
    grey: standard('#cdd5e6', { roughness: 0.5, metalness: 0.2 }),
    glass: standard('#9fc0ff', { roughness: 0.1, transparent: true, opacity: 0.32, depthWrite: false }),
    plinth: standard('#eaf0fa'),
    paving: standard('#d6e0f3'),
    leaf: standard('#a9c0ee', { flatShading: true }),
    led: new THREE.MeshBasicMaterial({ color: COLOR.led, toneMapped: false }),
    ledSoft: new THREE.MeshBasicMaterial({ color: COLOR.ledSoft, toneMapped: false }),
    lens: standard('#0b1230', { roughness: 0.15, metalness: 0.6 }),
  };

  const world = new THREE.Group();
  scene.add(world);
  const site = new THREE.Group();
  const ground = new THREE.Group();
  const upper = new THREE.Group();
  const roof = new THREE.Group();
  const garage = new THREE.Group();
  const workshop = new THREE.Group();
  workshop.position.set(9.6, 0, -0.4);
  world.add(site, ground, upper, roof, garage, workshop);

  // ---------- site ----------
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ color: '#27408f', opacity: 0.12 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = -0.72;
  catcher.receiveShadow = true;
  scene.add(catcher);

  box(site, [22.8, 0.5, 11.2], [1.0, -0.46, 1.85], M.plinth, { radius: 0.18 });
  const pave = (w, d, x, z) => box(site, [w, 0.04, d], [x, -0.19, z], M.paving, { cast: false, radius: 0.015 });
  pave(3.9, 4.3, -7.0, 5.1); // driveway
  pave(1.2, 4.6, -3.8, 5.0); // to the front door
  pave(14.3, 1.1, 2.8, 5.6); // front path
  pave(1.1, 3.6, 9.4, 3.8); // to the workshop

  const tree = (x, z, s) => {
    cylinder(site, [0.06 * s, 0.08 * s, 0.7 * s], [x, -0.2 + 0.35 * s, z], M.metal, 8);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 * s, 1), M.leaf);
    crown.position.set(x, -0.2 + 1.05 * s, z);
    crown.castShadow = true;
    crown.receiveShadow = true;
    site.add(crown);
  };
  tree(6.4, -3.0, 1.05);
  tree(1.6, 7.0, 0.75);
  tree(-9.7, -2.6, 1.1);
  tree(11.7, 4.7, 0.85);
  tree(-9.9, 6.7, 0.7);

  // Car on the driveway.
  const car = new THREE.Group();
  car.position.set(-7.0, -0.17, 5.15);
  site.add(car);
  box(car, [1.75, 0.55, 3.1], [0, 0.55, 0], M.blue, { radius: 0.24 });
  box(car, [1.55, 0.55, 1.6], [0, 1.0, -0.2], M.soft, { radius: 0.26 });
  box(car, [1.58, 0.28, 1.2], [0, 1.03, -0.2], M.dark, { radius: 0.1 });
  [[-0.82, 1.0], [0.82, 1.0], [-0.82, -1.0], [0.82, -1.0]].forEach(([x, z]) => {
    const wheel = cylinder(car, [0.34, 0.34, 0.24], [x, 0.34, z], M.dark);
    wheel.rotation.z = Math.PI / 2;
  });
  [-0.55, 0.55].forEach((x) => box(car, [0.35, 0.1, 0.05], [x, 0.62, 1.55], M.ledSoft, { cast: false }));

  // A visitor who walks the paths.
  const person = new THREE.Group();
  site.add(person);
  const personMat = standard('#1b2f78', { roughness: 0.6 });
  const skin = standard('#d4ddf0');
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 6, 16), personMat);
  torso.position.y = 1.08;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), skin);
  head.position.y = 1.56;
  person.add(torso, head);
  const limb = (x, y, length, radius, material) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 4, 10), material);
    mesh.position.y = -length / 2 - radius;
    pivot.add(mesh);
    person.add(pivot);
    return pivot;
  };
  const legs = [limb(-0.1, 0.78, 0.5, 0.075, standard('#16213f')), limb(0.1, 0.78, 0.5, 0.075, standard('#16213f'))];
  const arms = [limb(-0.27, 1.34, 0.42, 0.058, personMat), limb(0.27, 1.34, 0.42, 0.058, personMat)];
  person.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  // ---------- walls and windows ----------
  /** A wall in the XY plane, centred on x, standing on y = 0, with rectangular openings. */
  function wall(parent, width, height, openings, material = M.wall) {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(width / 2, height);
    shape.lineTo(-width / 2, height);
    shape.closePath();
    openings.forEach(({ x, y, w, h }) => {
      const hole = new THREE.Path();
      hole.moveTo(x - w / 2, y);
      hole.lineTo(x - w / 2, y + h);
      hole.lineTo(x + w / 2, y + h);
      hole.lineTo(x + w / 2, y);
      hole.closePath();
      shape.holes.push(hole);
    });
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelEnabled: false });
    geometry.translate(0, 0, -0.09);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    addEdges(mesh);
    parent.add(mesh);
    return mesh;
  }

  const blinds = [];
  function windowUnit(parent, { x, y, w, h }, z, withBlind = true) {
    box(parent, [w, h, 0.03], [x, y + h / 2, z], M.glass, { cast: false, receive: false });
    const f = 0.06;
    box(parent, [w + f, f, 0.22], [x, y, z], M.metal);
    box(parent, [w + f, f, 0.22], [x, y + h, z], M.metal);
    box(parent, [f, h, 0.22], [x - w / 2, y + h / 2, z], M.metal);
    box(parent, [f, h, 0.22], [x + w / 2, y + h / 2, z], M.metal);
    box(parent, [f / 2, h, 0.08], [x, y + h / 2, z], M.metal, { cast: false });
    if (!withBlind) return;
    const blind = new THREE.Group();
    blind.position.set(x, y + h - 0.04, z + 0.13);
    const slats = Math.round(h / 0.12);
    for (let i = 0; i < slats; i++) {
      box(blind, [w - 0.04, 0.095, 0.025], [0, -(i + 0.5) * ((h - 0.06) / slats), 0], M.blue, { cast: false });
    }
    parent.add(blind);
    blinds.push(blind);
  }

  /** A slim white cable tray. Runs along x or z. */
  function tray(parent, axis, from, to, at, y) {
    const length = Math.abs(to - from);
    const mid = (from + to) / 2;
    const size = axis === 'x' ? [length, 0.025, 0.16] : [0.16, 0.025, length];
    const pos = axis === 'x' ? [mid, y - 0.04, at] : [at, y - 0.04, mid];
    box(parent, size, pos, M.slab, { radius: 0.008 });
    [-1, 1].forEach((side) => {
      const lip = axis === 'x' ? [length, 0.07, 0.014] : [0.014, 0.07, length];
      const lp = axis === 'x' ? [mid, y - 0.01, at + side * 0.075] : [at + side * 0.075, y - 0.01, mid];
      box(parent, lip, lp, M.slab, { cast: false });
    });
  }

  function storey(parent, backOpenings, leftOpenings) {
    const back = wall(parent, 10, WALL, backOpenings);
    back.position.set(0, 0, -2.7);
    backOpenings.forEach((o) => windowUnit(parent, o, -2.7));
    const left = wall(parent, 5.58, WALL, leftOpenings);
    left.rotation.y = Math.PI / 2;
    left.position.set(-5.0, 0, 0);
    [[-4.96, 2.72], [4.93, 2.72], [4.93, -2.7]].forEach(([x, z]) => box(parent, [0.14, WALL, 0.14], [x, WALL / 2, z], M.wall, { edges: true }));
    // Top plates along the open sides keep the frame square.
    box(parent, [10.0, 0.12, 0.12], [-0.02, WALL - 0.06, 2.72], M.wall, { edges: true });
    box(parent, [0.12, 0.12, 5.4], [4.93, WALL - 0.06, 0.01], M.wall, { edges: true });
    tray(parent, 'x', -4.9, 4.86, -2.52, TRAY_Y);
  }

  // Slabs
  box(ground, [10.2, 0.2, 5.65], [0, -0.1, 0], M.slab, { edges: true });
  box(ground, [9.9, 0.02, 5.4], [0.05, 0.005, 0.03], M.floor, { cast: false });
  box(upper, [10.2, 0.18, 5.65], [0, -0.09, 0], M.slab, { edges: true });
  box(upper, [9.9, 0.02, 5.4], [0.05, 0.005, 0.03], M.floor, { cast: false });
  box(ground, [10.2, 0.045, 0.03], [0, -0.1, 2.84], M.led, { cast: false });
  box(upper, [10.2, 0.045, 0.03], [0, -0.09, 2.84], M.led, { cast: false });

  storey(ground, [
    { x: -1.5, y: 1.35, w: 1.1, h: 0.85 },
    { x: 0.85, y: 0.7, w: 0.75, h: 1.45 },
    { x: 4.35, y: 0.7, w: 0.7, h: 1.45 },
  ], []);
  tray(ground, 'z', -2.44, 2.5, -4.83, TRAY_Y);
  storey(upper, [
    { x: -2.3, y: 1.0, w: 1.5, h: 1.15 },
    { x: 1.05, y: 0.8, w: 0.85, h: 1.35 },
    { x: 4.45, y: 0.8, w: 0.6, h: 1.35 },
  ], [{ x: -0.7, y: 0.9, w: 1.4, h: 1.2 }]);
  tray(upper, 'z', -2.44, 2.5, 4.82, TRAY_Y);

  // Interior partitions, cut low so the rooms stay visible.
  box(ground, [0.12, 0.7, 1.15], [-2.85, 0.35, -2.07], M.wallInner, { edges: true });
  box(upper, [0.12, 0.95, 2.7], [-0.6, 0.475, -1.3], M.wallInner, { edges: true });

  // ---------- roof ----------
  const rise = 1.75;
  const slopeLength = Math.hypot(3.05, rise);
  const pitch = Math.atan2(rise, 3.05);
  const backSlope = box(roof, [10.55, 0.13, slopeLength], [0, rise / 2, -1.525], M.roof, { edges: true });
  backSlope.rotation.x = -pitch;
  for (let i = -5; i <= 5; i += 1.25) {
    box(backSlope, [0.025, 0.02, slopeLength - 0.1], [i, 0.075, 0], M.blue, { cast: false });
  }
  box(roof, [10.55, 0.14, 0.14], [0, rise + 0.03, 0], M.wall, { edges: true });
  [-4.96, 4.96].forEach((x) => {
    const rafter = box(roof, [0.12, 0.12, slopeLength], [x, rise / 2, 1.525], M.wall, { edges: true });
    rafter.rotation.x = pitch;
    box(roof, [0.12, 0.1, 6.0], [x, 0, 0], M.wall, { edges: true });
  });
  box(roof, [10.1, 0.1, 0.12], [0, 0, 2.75], M.wall, { edges: true });
  const gableShape = new THREE.Shape([new THREE.Vector2(-2.75, 0), new THREE.Vector2(2.75, 0), new THREE.Vector2(0, rise - 0.12)]);
  const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(gableShape, { depth: 0.14, bevelEnabled: false }), M.wall);
  gable.rotation.y = Math.PI / 2;
  gable.position.set(-5.07, 0.02, 0);
  gable.castShadow = true;
  addEdges(gable);
  roof.add(gable);

  // ---------- garage ----------
  box(garage, [3.95, 0.2, 5.65], [-7.05, -0.1, 0.0], M.slab, { edges: true });
  box(garage, [3.9, 2.95, 0.18], [-7.05, 1.475, -2.7], M.wall, { edges: true });
  box(garage, [0.18, 2.95, 5.58], [-8.95, 1.475, 0], M.wall, { edges: true });
  box(garage, [0.35, 2.95, 0.18], [-8.7, 1.475, 2.7], M.wall, { edges: true });
  box(garage, [0.35, 2.95, 0.18], [-5.35, 1.475, 2.7], M.wall, { edges: true });
  box(garage, [3.0, 0.55, 0.18], [-7.02, 2.67, 2.7], M.wall, { edges: true });
  for (let i = 0; i < 5; i++) box(garage, [2.98, 0.46, 0.1], [-7.02, 0.25 + i * 0.48, 2.68], M.soft, { edges: true });
  box(garage, [4.2, 0.2, 6.0], [-7.1, 3.04, 0.05], M.slab, { edges: true, radius: 0.04 });
  box(garage, [4.2, 0.06, 0.04], [-7.1, 3.0, 3.07], M.blue, { cast: false });

  // ---------- furniture: ground floor ----------
  // Kitchen
  box(ground, [2.25, 0.86, 0.6], [-1.6, 0.43, -2.28], M.soft, { radius: 0.04 });
  box(ground, [2.35, 0.08, 0.66], [-1.6, 0.9, -2.27], M.blueDeep, { radius: 0.02 });
  box(ground, [1.35, 0.86, 0.65], [-1.5, 0.43, 0.05], M.soft, { radius: 0.04 });
  box(ground, [1.55, 0.08, 0.8], [-1.5, 0.9, 0.07], M.blueDeep, { radius: 0.02 });
  [-1.9, -1.1].forEach((x) => {
    cylinder(ground, [0.19, 0.19, 0.08], [x, 0.66, 0.75], M.blue);
    cylinder(ground, [0.03, 0.05, 0.62], [x, 0.31, 0.75], M.metal, 8);
  });
  // Living room
  box(ground, [3.4, 0.025, 2.3], [2.35, 0.028, 0.1], M.soft, { radius: 0.01, cast: false });
  box(ground, [2.7, 0.34, 0.45], [2.35, 0.22, -2.34], M.blueDeep, { radius: 0.05 });
  box(ground, [2.5, 0.34, 0.9], [2.35, 0.24, 1.12], M.blue, { radius: 0.13 });
  box(ground, [2.5, 0.52, 0.26], [2.35, 0.62, 1.48], M.blue, { radius: 0.12 });
  [1.0, 3.7].forEach((x) => box(ground, [0.24, 0.55, 0.9], [x, 0.36, 1.12], M.blue, { radius: 0.11 }));
  [1.75, 2.95].forEach((x) => box(ground, [0.55, 0.34, 0.14], [x, 0.58, 1.28], M.soft, { radius: 0.06 }));
  box(ground, [1.15, 0.08, 0.6], [2.35, 0.34, -0.05], M.slab, { radius: 0.03 });
  cylinder(ground, [0.05, 0.14, 0.3], [2.35, 0.16, -0.05], M.metal, 12);
  cylinder(ground, [0.2, 0.22, 0.04], [4.45, 0.04, -1.55], M.metal);
  cylinder(ground, [0.022, 0.022, 1.5], [4.45, 0.78, -1.55], M.metal, 8);
  cylinder(ground, [0.24, 0.17, 0.42], [4.45, 0.22, 1.75], M.slab);
  const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 1), M.leaf);
  plant.position.set(4.45, 0.7, 1.75);
  plant.castShadow = true;
  ground.add(plant);
  // Shelving in the utility room
  box(ground, [0.45, 1.15, 1.1], [-4.65, 0.575, 1.55], M.soft, { radius: 0.03 });
  [0.42, 0.82].forEach((y) => box(ground, [0.04, 0.03, 1.0], [-4.41, y, 1.55], M.blue, { cast: false }));

  // ---------- furniture: upper floor ----------
  box(upper, [2.3, 0.025, 1.6], [-2.4, 0.028, -1.1], M.soft, { cast: false });
  box(upper, [1.7, 0.07, 0.72], [-2.3, 0.76, -2.2], M.slab, { radius: 0.02 });
  [-3.08, -1.52].forEach((x) => box(upper, [0.07, 0.73, 0.62], [x, 0.37, -2.2], M.metal));
  box(upper, [0.06, 0.24, 0.06], [-2.3, 0.9, -2.38], M.metal);
  box(upper, [0.95, 0.56, 0.05], [-2.3, 1.27, -2.38], M.dark, { radius: 0.02 });
  box(upper, [0.55, 0.1, 0.55], [-2.3, 0.5, -1.45], M.blue, { radius: 0.05 });
  box(upper, [0.55, 0.6, 0.1], [-2.3, 0.86, -1.15], M.blue, { radius: 0.05 });
  cylinder(upper, [0.04, 0.04, 0.45], [-2.3, 0.25, -1.45], M.metal, 8);
  box(upper, [0.45, 1.7, 1.3], [-4.65, 0.85, 0.9], M.soft, { radius: 0.02 });
  for (let i = 0; i < 9; i++) {
    box(upper, [0.3, 0.34, 0.09], [-4.52, 0.35 + Math.floor(i / 3) * 0.52, 0.55 + (i % 3) * 0.28], i % 2 ? M.blue : M.blueDeep);
  }
  box(upper, [3.2, 0.025, 2.4], [2.7, 0.028, -0.8], M.soft, { cast: false });
  box(upper, [2.15, 0.34, 2.2], [2.7, 0.22, -1.45], M.wood, { radius: 0.06 });
  box(upper, [2.05, 0.24, 2.05], [2.7, 0.49, -1.42], M.slab, { radius: 0.1 });
  box(upper, [2.1, 0.14, 1.3], [2.7, 0.62, -1.02], M.blue, { radius: 0.06 });
  [2.22, 3.18].forEach((x) => box(upper, [0.75, 0.18, 0.42], [x, 0.68, -2.15], M.soft, { radius: 0.09 }));
  box(upper, [2.2, 1.0, 0.12], [2.7, 0.55, -2.53], M.blueDeep, { radius: 0.05 });
  [1.3, 4.1].forEach((x) => box(upper, [0.45, 0.45, 0.45], [x, 0.23, -2.3], M.slab, { radius: 0.04 }));

  // ---------- screens ----------
  const tvTexture = canvasTexture(384, 216, (ctx) => ctx.fillRect(0, 0, 384, 216));
  function drawFilm(t) {
    const { ctx } = tvTexture.userData;
    const sky = ctx.createLinearGradient(0, 0, 0, 216);
    sky.addColorStop(0, '#081a6b');
    sky.addColorStop(1, '#4d86ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 384, 216);
    ctx.fillStyle = '#eaf2ff';
    ctx.beginPath();
    ctx.arc(285, 58 + Math.sin(t * 0.25) * 8, 24, 0, Math.PI * 2);
    ctx.fill();
    [['#2150c8', 132, 22, 9], ['#12339a', 158, 18, 18], ['#071a5c', 184, 13, 34]].forEach(([colour, base, amp, speed], layer) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(0, 216);
      for (let x = 0; x <= 384; x += 8) {
        const u = (x + t * speed) * (0.021 + layer * 0.004);
        ctx.lineTo(x, base + Math.sin(u) * amp + Math.sin(u * 2.3) * amp * 0.4);
      }
      ctx.lineTo(384, 216);
      ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(24, 196, 336, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(24, 196, (t * 6) % 336, 4);
    tvTexture.needsUpdate = true;
  }
  drawFilm(0);
  const tvMaterial = new THREE.MeshBasicMaterial({ map: tvTexture });
  box(ground, [2.35, 1.34, 0.07], [2.35, 1.43, -2.55], M.dark, { radius: 0.02 });
  const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 1.26), tvMaterial);
  tvScreen.position.set(2.35, 1.43, -2.508);
  ground.add(tvScreen);

  const tablet = new THREE.Group();
  tablet.position.set(3.05, 0.93, -0.8);
  tablet.rotation.x = -0.45;
  box(tablet, [0.82, 0.54, 0.04], [0, 0, 0], M.dark, { radius: 0.018 });
  const tabletScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.47), tvMaterial);
  tabletScreen.position.z = 0.022;
  tablet.add(tabletScreen);
  upper.add(tablet);

  const dashboard = canvasTexture(256, 150, (ctx) => {
    ctx.fillStyle = '#0a1550';
    ctx.fillRect(0, 0, 256, 150);
    ctx.fillStyle = '#1e3490';
    [[12, 12, 112, 60], [132, 12, 112, 60], [12, 80, 232, 58]].forEach((r) => ctx.fillRect(...r));
    ctx.strokeStyle = '#8fbaff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= 216; x += 12) ctx.lineTo(20 + x, 115 - Math.abs(Math.sin(x * 0.07)) * 24 - (x % 36) / 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(68, 42, 18, 0, Math.PI * 1.6);
    ctx.stroke();
    ctx.fillStyle = '#8fbaff';
    [24, 38, 30, 44, 35].forEach((h, i) => ctx.fillRect(146 + i * 18, 62 - h, 10, h));
  });
  const monitorScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.89, 0.5), new THREE.MeshBasicMaterial({ map: dashboard }));
  monitorScreen.position.set(-2.3, 1.27, -2.35);
  upper.add(monitorScreen);

  const biasGlow = glowSprite(COLOR.led, 1, 0);
  biasGlow.position.set(2.35, 1.43, -2.58);
  biasGlow.scale.set(4.6, 3.1, 1);
  ground.add(biasGlow);
  const biasLight = new THREE.PointLight(COLOR.led, 0, 6, 1.6);
  biasLight.position.set(2.35, 1.5, -2.15);
  ground.add(biasLight);

  // ---------- lamps ----------
  const lamps = [];
  function lamp(parent, key, position, radius, power, shade = true) {
    const material = new THREE.MeshBasicMaterial({ color: '#dfe6f6' });
    const bulb = new THREE.Mesh(
      shade ? new THREE.CylinderGeometry(radius * 0.7, radius, radius * 1.3, 24) : new THREE.SphereGeometry(radius, 20, 14),
      material,
    );
    bulb.position.copy(position);
    parent.add(bulb);
    const halo = glowSprite('#ffd9a3', radius * 9, 0);
    halo.position.copy(position);
    parent.add(halo);
    let light = null;
    if (power) {
      light = new THREE.PointLight('#ffd7a6', 0, 6.5, 1.5);
      light.position.copy(position).add(V(0, -0.05, 0.25));
      parent.add(light);
    }
    lamps.push({ key, material, halo, light, power });
  }
  lamp(ground, 'kitchen', V(-1.5, 2.05, 0.07), 0.2, 5);
  cylinder(ground, [0.012, 0.012, 0.65], [-1.5, 2.48, 0.07], M.metal, 6);
  lamp(ground, 'living', V(4.45, 1.6, -1.55), 0.27, 5);
  lamp(upper, 'bedroom', V(1.3, 0.74, -2.3), 0.15, 3.5);
  lamp(upper, 'bedroom', V(4.1, 0.74, -2.3), 0.15, 0);
  lamp(ground, 'porch', V(-4.96, 2.15, 2.86), 0.09, 4, false);
  lamp(garage, 'porch', V(-5.35, 2.35, 2.9), 0.09, 0, false);
  lamp(workshop, 'porch', V(-1.2, 2.3, 2.42), 0.08, 3, false);

  // ---------- the rack ----------
  const leds = [];
  const rack = new THREE.Group();
  rack.position.set(-3.88, 0, -1.9);
  ground.add(rack);
  box(rack, [1.04, 0.08, 0.84], [0, 1.94, 0], M.dark, { radius: 0.02 });
  box(rack, [1.04, 0.1, 0.84], [0, 0.07, 0], M.dark, { radius: 0.02 });
  [[-0.49, 0.39], [0.49, 0.39], [-0.49, -0.39], [0.49, -0.39]].forEach(([x, z]) => box(rack, [0.07, 1.85, 0.07], [x, 1.0, z], M.dark));
  box(rack, [0.94, 1.8, 0.04], [0, 1.0, -0.38], M.dark);
  [1.74, 1.55, 1.36, 1.13, 0.84, 0.42].forEach((y, i) => {
    const tall = i > 3 ? 0.25 : 0.15;
    box(rack, [0.9, tall, 0.68], [0, y, 0.0], i === 5 ? M.blueDeep : M.slab, { radius: 0.015 });
    for (let n = 0; n < 8; n++) {
      const led = new THREE.Mesh(new THREE.PlaneGeometry(0.048, 0.034), new THREE.MeshBasicMaterial({ color: COLOR.led, toneMapped: false }));
      led.position.set(-0.33 + n * 0.095, y, 0.343);
      rack.add(led);
      leds.push({ led, phase: (n * 1.7 + i * 2.9) % 6.28, speed: 1.5 + ((n * 7 + i * 3) % 5) });
    }
  });
  const rackGlow = glowSprite(COLOR.led, 3.1, 0.3);
  rackGlow.position.set(0, 1.1, -0.2);
  rack.add(rackGlow);

  // ---------- access points (wall-mounted, below the tray) ----------
  const accessPoints = [];
  function accessPoint(parent, position, { outdoor = false } = {}) {
    const group = new THREE.Group();
    group.position.copy(position);
    const size = outdoor ? 0.34 : 0.42;
    box(group, [size + 0.06, size + 0.06, 0.025], [0, 0, 0.012], M.grey, { radius: 0.02, cast: false });
    box(group, [size, size, 0.07], [0, 0, 0.06], M.slab, { radius: 0.07 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(size * 0.2, 0.013, 12, 48), M.led);
    ring.position.z = 0.097;
    group.add(ring);
    const halo = glowSprite(COLOR.led, 0.9, 0.45);
    halo.position.z = 0.12;
    group.add(halo);
    const shells = [0, 1, 2].map((i) => {
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(1, 40, 24, 0, Math.PI),
        new THREE.ShaderMaterial({
          vertexShader: shellVertex,
          fragmentShader: shellFragment,
          uniforms: { uColor: { value: new THREE.Color(COLOR.led) }, uOpacity: { value: 0 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      shell.position.z = 0.1;
      shell.userData.offset = i / 3;
      shell.renderOrder = 5;
      group.add(shell);
      return shell;
    });
    parent.add(group);
    accessPoints.push({ group, shells, halo });
    return group;
  }
  const backFace = -2.6;
  const apLiving = accessPoint(ground, V(-0.5, 2.27, backFace));
  const apOffice = accessPoint(upper, V(-3.9, 2.27, backFace));
  const apBed = accessPoint(upper, V(0.4, 2.27, backFace));

  // ---------- security cameras that follow people ----------
  const cameras = [];
  function securityCamera(parent, position, home, { range = 7, scale = 1 } = {}) {
    const mount = new THREE.Group();
    mount.position.copy(position);
    mount.scale.setScalar(scale);
    parent.add(mount);
    cylinder(mount, [0.07, 0.09, 0.05], [0, 0.1, 0], M.slab, 20);
    cylinder(mount, [0.025, 0.025, 0.12], [0, 0.04, 0], M.grey, 10);
    const head = new THREE.Group();
    mount.add(head);
    const body = cylinder(head, [0.12, 0.13, 0.42], [0, 0, 0.08], M.slab, 28);
    body.rotation.x = Math.PI / 2;
    const shade = box(head, [0.27, 0.03, 0.34], [0, 0.135, 0.12], M.slab, { radius: 0.012 });
    shade.castShadow = false;
    const lens = cylinder(head, [0.085, 0.085, 0.04], [0, 0, 0.3], M.lens, 24);
    lens.rotation.x = Math.PI / 2;
    const status = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 36), M.led);
    status.position.z = 0.3;
    head.add(status);
    const halo = glowSprite(COLOR.led, 0.55, 0.5);
    halo.position.z = 0.34;
    head.add(halo);

    const coneGeometry = new THREE.ConeGeometry(1, 1, 48, 1, true);
    coneGeometry.translate(0, -0.5, 0);
    coneGeometry.rotateX(-Math.PI / 2);
    const cone = new THREE.Mesh(coneGeometry, new THREE.ShaderMaterial({
      vertexShader: cableVertex,
      fragmentShader: coneFragment,
      uniforms: { uColor: { value: new THREE.Color(COLOR.led) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    cone.renderOrder = 4;
    scene.add(cone);
    const footprint = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 64),
      new THREE.MeshBasicMaterial({ color: COLOR.led, transparent: true, opacity: 0, depthWrite: false }),
    );
    footprint.rotation.x = -Math.PI / 2;
    scene.add(footprint);
    const entry = { mount, head, home: home.clone(), aim: home.clone(), range, cone, footprint, tracking: 0 };
    cameras.push(entry);
    return mount;
  }
  securityCamera(garage, V(-8.85, 2.62, 3.0), V(-7.0, -0.15, 5.3), { range: 7.5 });
  securityCamera(upper, V(4.93, 2.45, 2.92), V(2.6, -0.15, 5.6), { range: 9 });
  const doorbell = securityCamera(ground, V(-4.96, 1.3, 2.86), V(-3.7, -0.15, 4.8), { range: 4.2, scale: 0.65 });
  securityCamera(workshop, V(1.9, 2.3, 2.42), V(-0.4, -0.15, 4.6), { range: 8 });

  // Boxes drawn around what the cameras recognise.
  const carBoxMat = new THREE.LineBasicMaterial({ color: COLOR.led, transparent: true, opacity: 0 });
  const personBoxMat = new THREE.LineBasicMaterial({ color: COLOR.led, transparent: true, opacity: 0 });
  const detectionBox = (parent, size, y, material) => {
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...size)), material);
    lines.position.y = y;
    parent.add(lines);
  };
  detectionBox(car, [2.15, 1.5, 3.45], 0.72, carBoxMat);
  detectionBox(person, [0.8, 1.9, 0.8], 0.95, personBoxMat);

  // ---------- the workshop ----------
  box(workshop, [4.0, 0.2, 4.8], [0, -0.1, 0], M.slab, { edges: true });
  box(workshop, [3.8, 0.02, 4.6], [0, 0.005, 0], M.concrete, { cast: false });
  const wBack = wall(workshop, 3.8, 2.6, [{ x: 0.9, y: 1.3, w: 1.0, h: 0.7 }]);
  wBack.position.set(0, 0, -2.3);
  windowUnit(workshop, { x: 0.9, y: 1.3, w: 1.0, h: 0.7 }, -2.3, false);
  const wLeft = wall(workshop, 4.78, 2.6, []);
  wLeft.rotation.y = Math.PI / 2;
  wLeft.position.set(-1.9, 0, 0);
  [[1.85, 2.3], [1.85, -2.3], [-1.85, 2.3]].forEach(([x, z]) => box(workshop, [0.14, 2.6, 0.14], [x, 1.3, z], M.wall, { edges: true }));
  box(workshop, [3.9, 0.14, 0.14], [0, 2.55, 2.3], M.wall, { edges: true });
  box(workshop, [0.14, 0.14, 4.6], [1.85, 2.55, 0], M.wall, { edges: true });
  const shedRoofMat = standard('#1c3079', { roughness: 0.55, metalness: 0.15, transparent: true });
  const shedRoof = box(workshop, [4.3, 0.1, 1.15], [0, 2.78, -1.85], shedRoofMat, { radius: 0.02 });
  shedRoof.rotation.x = 0.1;
  const drum = cylinder(workshop, [0.17, 0.17, 3.5], [0, 2.32, 2.3], M.grey, 24);
  drum.rotation.z = Math.PI / 2;
  // Workbench, pegboard and tools
  box(workshop, [2.4, 0.08, 0.7], [-0.45, 0.9, -1.85], M.wood, { radius: 0.015 });
  [-1.55, 0.65].forEach((x) => box(workshop, [0.07, 0.86, 0.6], [x, 0.43, -1.85], M.dark));
  box(workshop, [0.6, 0.8, 0.6], [0.3, 0.4, -1.85], M.blue, { radius: 0.03 });
  [0.2, 0.42, 0.62].forEach((y) => box(workshop, [0.5, 0.012, 0.02], [0.3, y, -1.54], M.slab, { cast: false }));
  box(workshop, [2.0, 0.9, 0.03], [-0.6, 1.62, -2.19], M.blueDeep, { radius: 0.01 });
  for (let i = 0; i < 7; i++) {
    box(workshop, [0.06, 0.2 + (i % 3) * 0.12, 0.04], [-1.4 + i * 0.26, 1.7, -2.16], M.metal, { cast: false });
  }
  // Pillar drill
  box(workshop, [0.5, 0.06, 0.5], [1.15, 0.03, 0.2], M.dark);
  cylinder(workshop, [0.04, 0.04, 1.45], [1.15, 0.75, 0.05], M.metal, 12);
  box(workshop, [0.32, 0.3, 0.45], [1.15, 1.35, 0.17], M.blue, { radius: 0.04 });
  box(workshop, [0.34, 0.04, 0.34], [1.15, 0.78, 0.25], M.dark);
  // Storage racking with bins
  box(workshop, [0.5, 1.8, 1.6], [-1.58, 0.9, 0.6], M.soft, { radius: 0.02 });
  for (let i = 0; i < 6; i++) box(workshop, [0.36, 0.3, 0.42], [-1.5, 0.3 + Math.floor(i / 2) * 0.6, 0.25 + (i % 2) * 0.62], i % 2 ? M.blue : M.blueDeep, { radius: 0.02 });
  // Sealed switch box on the back wall
  const enclosure = new THREE.Group();
  enclosure.position.set(1.35, 1.75, -2.08);
  workshop.add(enclosure);
  box(enclosure, [0.55, 0.7, 0.22], [0, 0, 0], M.grey, { radius: 0.03 });
  box(enclosure, [0.5, 0.008, 0.005], [0, 0.18, 0.112], M.dark, { cast: false });
  for (let n = 0; n < 5; n++) {
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.016, 12), new THREE.MeshBasicMaterial({ color: COLOR.led, toneMapped: false }));
    led.position.set(-0.16 + n * 0.08, 0.26, 0.113);
    enclosure.add(led);
    leds.push({ led, phase: n * 1.3, speed: 2 + n });
  }
  tray(workshop, 'x', -1.75, 1.75, -2.12, 2.42);
  const apWorkshop = accessPoint(workshop, V(-0.6, 2.1, -2.2), { outdoor: true });

  // ---------- wireless bridge between house and workshop ----------
  function bridgeDish(parent, position) {
    const group = new THREE.Group();
    group.position.copy(position);
    parent.add(group);
    const aim = new THREE.Group();
    group.add(aim);
    const dish = cylinder(aim, [0.26, 0.14, 0.12], [0, 0, 0.06], M.slab, 32);
    dish.rotation.x = Math.PI / 2;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.24, 32), M.soft);
    face.position.z = 0.125;
    aim.add(face);
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), M.led);
    led.position.set(0, -0.15, 0.127);
    aim.add(led);
    box(group, [0.05, 0.05, 0.35], [0, 0, -0.18], M.grey);
    return { group, aim };
  }
  const dishHouse = bridgeDish(upper, V(5.25, 2.25, -2.2));
  const dishShed = bridgeDish(workshop, V(-2.25, 2.25, -1.6));
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 1, 12, 1, true),
    new THREE.ShaderMaterial({
      vertexShader: cableVertex,
      fragmentShader: beamFragment,
      uniforms: { uColor: { value: new THREE.Color(COLOR.led) }, uOpacity: { value: 0 }, uTime: { value: 0 }, uLength: { value: 1 } },
      transparent: true,
      depthWrite: false,
    }),
  );
  beam.renderOrder = 6;
  scene.add(beam);
  const beamGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 1, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: COLOR.led, transparent: true, opacity: 0, depthWrite: false }),
  );
  scene.add(beamGlow);

  // ---------- cables ----------
  const cables = [];
  function cable(parent, layer, points, direction = 1) {
    const path = bentPath(points);
    const length = path.getLength();
    const material = new THREE.ShaderMaterial({
      vertexShader: cableVertex,
      fragmentShader: cableFragment,
      uniforms: {
        uTime: { value: 0 },
        uActive: { value: 0.8 },
        uReveal: { value: 0 },
        uLength: { value: length },
        uDirection: { value: direction },
        uIdle: { value: new THREE.Color('#a9bbe8') },
        uLive: { value: new THREE.Color(COLOR.cobalt) },
        uPulse: { value: new THREE.Color('#a8d2ff') },
      },
    });
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, Math.ceil(length * 36), 0.02, 8, false), material);
    parent.add(mesh);
    cables.push({ mesh, material, layer });
    return mesh;
  }
  const T = TRAY_Y;
  // Lanes in the back tray and the left tray.
  const zl = [-2.47, -2.51, -2.55, -2.59];
  const xl = [-4.77, -4.82, -4.87];
  // Rack to back tray, then out to each device. Camera data flows back to the rack.
  cable(ground, 'wifi', [[-3.7, 1.98, -2.2], [-3.7, T, -2.2], [-3.7, T, zl[0]], [-0.5, T, zl[0]], [-0.5, 2.48, zl[0]]]);
  cable(ground, 'media', [[-3.8, 1.98, -2.2], [-3.8, T, -2.2], [-3.8, T, zl[1]], [2.35, T, zl[1]], [2.35, 2.1, zl[1]]]);
  cable(ground, 'cam', [[-3.95, 1.98, -2.2], [-3.95, T, -2.2], [-3.95, T, zl[2]], [xl[0], T, zl[2]], [xl[0], T, 2.6], [xl[0], 1.42, 2.6], [-4.93, 1.42, 2.75]], -1);
  cable(ground, 'cam', [[-4.05, 1.98, -2.2], [-4.05, T, -2.2], [-4.05, T, zl[3]], [xl[1], T, zl[3]], [xl[1], T, 2.3], [-8.6, T, 2.3], [-8.6, T, 2.75], [-8.82, 2.72, 2.95]], -1);
  // Riser through the ceiling to the upper floor; its height follows the lifted floor.
  const risers = [['wifi', 1], ['cam', -1], ['link', 1]].map(([layer, dir], i) => {
    const mesh = cable(ground, layer, [[0, 0, 0], [0, 1, 0]], dir);
    mesh.position.set(-4.45 + i * 0.05, T, zl[i]);
    return mesh;
  });
  cable(ground, 'wifi', [[-3.6, 1.98, -2.2], [-3.6, T, -2.2], [-3.6, T, zl[3]], [-4.45, T, zl[3]], [-4.45, T + 0.02, zl[0]]]);
  cable(ground, 'cam', [[-4.15, 1.98, -2.2], [-4.15, T, -2.2], [-4.4, T, zl[1]]], -1);
  // Upper floor runs.
  cable(upper, 'wifi', [[-4.45, T, zl[0]], [-3.9, T, zl[0]], [-3.9, 2.48, zl[0]]]);
  cable(upper, 'wifi', [[-4.42, T, zl[1]], [0.4, T, zl[1]], [0.4, 2.48, zl[1]]]);
  cable(upper, 'cam', [[-4.4, T, zl[2]], [4.77, T, zl[2]], [4.77, T, 2.62], [4.86, 2.5, 2.84]], -1);
  cable(upper, 'link', [[-4.35, T, zl[3]], [4.6, T, zl[3]], [5.08, T, zl[3]], [5.08, 2.25, -2.2], [5.12, 2.25, -2.2]]);
  // Workshop: bridge into the tray, then the switch box feeds Wi-Fi and the camera.
  cable(workshop, 'link', [[-2.12, 2.25, -1.6], [-1.75, 2.25, -1.6], [-1.75, 2.42, -1.6], [-1.75, 2.42, -2.08], [1.2, 2.42, -2.08], [1.2, 2.1, -2.08]]);
  cable(workshop, 'link', [[1.35, 2.1, -2.12], [1.35, 2.42, -2.12], [-0.6, 2.42, -2.12], [-0.6, 2.32, -2.17]]);
  cable(workshop, 'cam', [[1.5, 2.1, -2.16], [1.5, 2.42, -2.16], [1.72, 2.42, -2.16], [1.72, 2.42, 2.2], [1.86, 2.42, 2.3]], -1);

  // Dashed guides that show where the lifted floors came from.
  const guideMaterial = new THREE.LineDashedMaterial({ color: '#6f90dd', dashSize: 0.12, gapSize: 0.1, transparent: true });
  const guides = [[-5.05, 2.8], [5.05, 2.8], [5.05, -2.75]].map(([x, z]) => {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 1, 0)]), guideMaterial);
    line.computeLineDistances();
    line.position.set(x, WALL, z);
    scene.add(line);
    return line;
  });

  // ---------- callouts ----------
  const tmpA = V(0, 0, 0);
  const tmpB = V(0, 0, 0);
  const anchors = [
    { step: 'rack', text: 'Network rack', at: () => rack.localToWorld(V(0.3, 2.02, 0.4)) },
    { step: 'rack', text: 'Cable tray', at: () => ground.localToWorld(V(-2.2, TRAY_Y + 0.04, -2.52)) },
    { step: 'rack', text: 'Battery backup', at: () => rack.localToWorld(V(0.4, 0.42, 0.36)) },
    { step: 'wifi', text: 'Office', at: () => apOffice.localToWorld(V(0, 0.32, 0.1)) },
    { step: 'wifi', text: 'Bedroom', at: () => apBed.localToWorld(V(0, 0.32, 0.1)) },
    { step: 'wifi', text: 'Living area', at: () => apLiving.localToWorld(V(0, 0.32, 0.1)) },
    { step: 'cameras', text: 'Vehicle', at: () => car.localToWorld(V(0, 1.55, 0)) },
    { step: 'cameras', text: 'Person', at: () => person.localToWorld(V(0, 2.0, 0)), follow: true },
    { step: 'cameras', text: 'Doorbell', at: () => doorbell.localToWorld(V(0, 0.3, 0.2)) },
    { step: 'media', text: 'Living room TV', at: () => ground.localToWorld(V(1.7, 2.13, -2.5)) },
    { step: 'media', text: 'Tablet in bed', at: () => tablet.localToWorld(V(0, 0.32, 0)) },
    {
      step: 'workshop',
      text: 'Wireless bridge',
      at: () => {
        dishHouse.group.getWorldPosition(tmpA);
        dishShed.group.getWorldPosition(tmpB);
        return tmpA.clone().lerp(tmpB, 0.5).add(V(0, 0.15, 0));
      },
    },
    { step: 'workshop', text: 'Sealed switch box', at: () => enclosure.localToWorld(V(0, 0.42, 0.1)) },
    { step: 'workshop', text: 'Workshop Wi-Fi', at: () => apWorkshop.localToWorld(V(0, 0.28, 0.1)) },
  ].map((a) => ({ ...a, x: 0, y: 0, opacity: 0 }));

  // ---------- walking ----------
  const routeLengths = ROUTE.slice(1).map((p, i) => p.distanceTo(ROUTE[i]));
  const routeTotal = routeLengths.reduce((a, b) => a + b, 0);
  const walker = { s: reducedMotion ? 9 : 0, dir: 1, pause: 2, phase: 0, heading: 0 };
  function walk(dt) {
    let moving = false;
    if (!reducedMotion) {
      if (walker.pause > 0) walker.pause -= dt;
      else {
        moving = true;
        walker.s += walker.dir * 0.95 * dt;
        if (walker.s >= routeTotal) { walker.s = routeTotal; walker.dir = -1; walker.pause = 2.2; }
        if (walker.s <= 0) { walker.s = 0; walker.dir = 1; walker.pause = 3; }
      }
    }
    let s = walker.s;
    let i = 0;
    while (i < routeLengths.length - 1 && s > routeLengths[i]) { s -= routeLengths[i]; i++; }
    const a = ROUTE[i];
    const b = ROUTE[i + 1];
    const t = clamp(s / routeLengths[i]);
    person.position.set(lerp(a.x, b.x, t), -0.17, lerp(a.z, b.z, t));
    const target = Math.atan2((b.x - a.x) * walker.dir, (b.z - a.z) * walker.dir);
    let delta = target - walker.heading;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    walker.heading += reducedMotion ? delta : delta * (1 - Math.exp(-8 * dt));
    person.rotation.y = walker.heading;
    walker.phase += moving ? dt * 7.5 : 0;
    const swing = moving ? Math.sin(walker.phase) * 0.5 : 0;
    legs[0].rotation.x = swing;
    legs[1].rotation.x = -swing;
    arms[0].rotation.x = -swing * 0.8;
    arms[1].rotation.x = swing * 0.8;
    person.position.y += moving ? Math.abs(Math.cos(walker.phase)) * 0.03 : 0;
  }

  // ---------- animation state ----------
  const state = { ...BASE_STATE };
  let sceneName = 'movie';
  let viewport = { width: 1, height: 1 };
  let area = { x: 0, y: 0, w: 1, h: 1 };
  let progress = 0;
  let intro = reducedMotion ? 1 : 0;
  let introStart = null;
  let first = true;
  let filmClock = 0;
  let lastFilm = -1;
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  const shot = { target: V(0, 0, 0), hw: 1, hh: 1, azimuth: 0, elevation: 0, lift: 0 };
  const projected = V(0, 0, 0);
  const personGround = V(0, 0, 0);
  const camPos = V(0, 0, 0);
  const up = V(0, 1, 0);

  function resize(width, height, nextArea) {
    viewport = { width, height };
    area = nextArea;
    renderer.setSize(width, height, false);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(width, height);
    }
  }

  // Slower machines trade detail for smooth movement: first the soft contact
  // shading goes, then resolution.
  let slowTime = 0;
  let slowFrames = 0;
  function watchSpeed(dt) {
    if (intro < 1 || (!composer && renderer.getPixelRatio() <= 1)) return;
    slowTime += dt;
    if (++slowFrames < 90) return;
    const mean = slowTime / slowFrames;
    slowTime = 0;
    slowFrames = 0;
    if (mean < 0.024) return;
    if (composer) {
      composer.dispose();
      composer = null;
    } else {
      renderer.setPixelRatio(1);
      renderer.setSize(viewport.width, viewport.height, false);
    }
  }

  const weightAt = (key) => clamp(1 - Math.abs(progress - steps.indexOf(key)));

  function render(time, dt, targetProgress) {
    watchSpeed(dt);
    const motion = reducedMotion ? 0 : 1;
    const t = time * motion;
    if (first) {
      progress = targetProgress;
      if (targetProgress > 0.3) intro = 1;
    }
    progress = reducedMotion ? targetProgress : damp(progress, targetProgress, followRate, dt);
    // Timed by the clock, so a slow device still finishes building on schedule.
    // The first frame is excluded because it spends its time compiling shaders.
    if (!first && intro < 1) {
      introStart ??= time;
      intro = clamp((time - introStart) / INTRO_SECONDS);
    }

    const last = steps.length - 1;
    const i = Math.floor(clamp(progress, 0, last));
    const j = Math.min(i + 1, last);
    const f = clamp(progress - i);
    const A = SHOTS[steps[i]];
    const B = SHOTS[steps[j]];
    shot.target.lerpVectors(A.target, B.target, f);
    for (const k of ['hw', 'hh', 'azimuth', 'elevation', 'lift']) shot[k] = lerp(A[k], B[k], f);
    const wWifi = smooth(weightAt('wifi'));
    const wCam = smooth(weightAt('cameras'));
    const wMedia = smooth(weightAt('media'));
    const wLink = smooth(weightAt('workshop'));
    const wScene = smooth(weightAt('scenes'));

    const chosen = SCENES[sceneName];
    for (const key of Object.keys(BASE_STATE)) {
      let target = BASE_STATE[key];
      if (key === 'tv') target = lerp(target, 1, wMedia);
      if (key === 'bias') target = lerp(target, 0.75, wMedia);
      target = lerp(target, chosen[key], wScene);
      state[key] = first || reducedMotion ? target : damp(state[key], target, 4, dt);
    }

    // Intro: floors settle into place, then the cables light up.
    const drop = (start) => easeOut(clamp((intro - start) / 0.45));
    const gT = drop(0);
    const uT = drop(0.14);
    const rT = drop(0.28);
    const reveal = smooth(clamp((intro - 0.55) / 0.45));
    ground.position.y = (1 - gT) * 1.6;
    garage.position.y = (1 - gT) * 2.4;
    workshop.position.y = (1 - gT) * 2.0;
    upper.position.y = FLOOR + shot.lift + (1 - uT) * 5;
    roof.position.y = FLOOR + shot.lift * 1.5 + WALL + 0.06 + (1 - rT) * 7;
    upper.visible = intro > 0.14;
    roof.visible = intro > 0.28;

    walk(dt);
    const presence = 1 - Math.max(weightAt('rack'), weightAt('wifi'), weightAt('media'));
    person.scale.setScalar(Math.max(0.001, presence));
    person.visible = presence > 0.02;
    world.updateMatrixWorld(true);

    const riserHeight = Math.max(0.2, upper.position.y - ground.position.y);
    risers.forEach((r) => {
      r.scale.y = riserHeight;
      r.material.uniforms.uLength.value = riserHeight;
    });
    guides.forEach((line) => {
      line.scale.y = Math.max(0.001, upper.position.y - 0.18 - WALL);
    });
    guideMaterial.opacity = clamp(shot.lift / 1.2) * 0.9 * clamp((intro - 0.7) / 0.3);

    cables.forEach(({ material, layer }) => {
      material.uniforms.uActive.value = lerp(CABLE_LEVELS[steps[i]][layer], CABLE_LEVELS[steps[j]][layer], f);
      material.uniforms.uTime.value = t;
      material.uniforms.uReveal.value = reveal;
    });

    accessPoints.forEach(({ shells, halo }, n) => {
      const level = n === 3 ? Math.max(wWifi, wLink) : wWifi;
      shells.forEach((shell) => {
        const phase = reducedMotion ? shell.userData.offset + 0.2 : (t * 0.28 + shell.userData.offset + n * 0.11) % 1;
        shell.scale.setScalar(0.3 + phase * (n === 3 ? 1.1 : 2.5));
        shell.material.uniforms.uOpacity.value = level * Math.sin(phase * Math.PI) * 0.85;
        shell.visible = level > 0.01;
      });
      halo.material.opacity = 0.35 + 0.25 * level + Math.sin(t * 2 + n) * 0.06;
    });

    // Cameras turn to follow the visitor when they are in range, then return to their post.
    person.getWorldPosition(personGround);
    personGround.y = -0.15;
    const watching = Math.max(wCam, state.armed);
    let anyTracking = 0;
    cameras.forEach((c, n) => {
      c.mount.getWorldPosition(camPos);
      const toPerson = Math.hypot(personGround.x - camPos.x, personGround.z - camPos.z);
      const facing = (personGround.x - camPos.x) * (c.home.x - camPos.x) + (personGround.z - camPos.z) * (c.home.z - camPos.z);
      const sees = presence > 0.5 && toPerson < c.range && facing > 0;
      c.tracking = first ? Number(sees) : damp(c.tracking, sees ? 1 : 0, 5, dt);
      anyTracking = Math.max(anyTracking, c.tracking);
      const target = sees ? personGround : c.home;
      const rate = first ? 1 : 1 - Math.exp(-4.5 * dt);
      c.aim.lerp(target, rate);
      c.head.lookAt(c.aim);
      c.head.updateMatrixWorld(true);
      c.head.getWorldPosition(c.cone.position);
      c.cone.lookAt(c.aim);
      const reach = c.cone.position.distanceTo(c.aim);
      const spread = reach * 0.28;
      c.cone.scale.set(spread, spread, reach);
      c.cone.material.uniforms.uOpacity.value = watching * (0.55 + 0.45 * c.tracking);
      c.cone.material.uniforms.uTime.value = t + n;
      c.cone.visible = watching > 0.01;
      c.footprint.position.set(c.aim.x, -0.15, c.aim.z);
      c.footprint.scale.setScalar(spread * 0.9);
      c.footprint.material.opacity = watching * 0.55;
      c.footprint.visible = watching > 0.01;
    });
    carBoxMat.opacity = wCam;
    personBoxMat.opacity = Math.max(wCam, state.armed) * anyTracking * presence;

    // Bridge beam between the two dishes.
    dishHouse.group.getWorldPosition(tmpA);
    dishShed.group.getWorldPosition(tmpB);
    dishHouse.aim.lookAt(tmpB);
    dishShed.aim.lookAt(tmpA);
    const span = tmpA.distanceTo(tmpB);
    [beam, beamGlow].forEach((m) => {
      m.position.lerpVectors(tmpA, tmpB, 0.5);
      m.quaternion.setFromUnitVectors(up, tmpB.clone().sub(tmpA).normalize());
      m.scale.set(1, Math.max(0.01, span - 0.5), 1);
    });
    const linkLevel = 0.35 + 0.65 * Math.max(wLink, weightAt('home') * 0.4);
    beam.material.uniforms.uOpacity.value = linkLevel * clamp((intro - 0.7) / 0.3);
    beam.material.uniforms.uTime.value = t;
    beam.material.uniforms.uLength.value = span;
    beamGlow.material.opacity = 0.1 * wLink;
    shedRoofMat.opacity = 1 - wLink * 0.9;
    shedRoof.visible = shedRoofMat.opacity > 0.05;

    filmClock += dt * motion;
    if (state.tv > 0.05 && Math.abs(filmClock - lastFilm) > 1 / 20) {
      drawFilm(filmClock + 8);
      lastFilm = filmClock;
    }
    tvMaterial.color.setScalar(0.03 + state.tv * 0.97);
    biasGlow.material.opacity = state.bias * 0.8;
    biasLight.intensity = state.bias * 9;

    lamps.forEach(({ key, material, halo, light, power }) => {
      const level = state[key];
      material.color.copy(LAMP_OFF).lerp(LAMP_ON, level);
      halo.material.opacity = level * (0.22 + state.dusk * 0.55);
      if (light) light.intensity = level * power * (0.4 + state.dusk);
    });
    blinds.forEach((blind) => {
      blind.scale.y = Math.max(0.1, state.blinds);
    });
    hemi.intensity = lerp(1.55, 0.6, state.dusk);
    hemi.color.set('#ffffff').lerp(NIGHT_SKY, state.dusk);
    scene.environmentIntensity = lerp(0.3, 0.05, state.dusk);
    sun.intensity = lerp(2.3, 0.3, state.dusk);
    catcher.material.opacity = lerp(0.12, 0.3, state.dusk);

    leds.forEach(({ led, phase, speed }) => {
      led.material.color.set(Math.sin(t * speed + phase) > 0.55 ? '#bcd4ff' : COLOR.led);
    });

    pointer.sx = damp(pointer.sx, pointer.x * motion, 3, dt);
    pointer.sy = damp(pointer.sy, pointer.y * motion, 3, dt);
    const swing = (1 - intro) * 18;
    frameCamera(camera, {
      target: shot.target,
      hw: shot.hw,
      hh: shot.hh,
      azimuth: shot.azimuth + pointer.sx * 4 + swing * motion,
      elevation: shot.elevation - pointer.sy * 2,
    }, viewport, area);

    if (composer) composer.render(dt);
    else renderer.render(scene, camera);

    anchors.forEach((anchor) => {
      anchor.opacity = clamp((weightAt(anchor.step) - 0.65) / 0.35) * (anchor.follow ? presence * anyTracking : 1);
      if (anchor.opacity <= 0) return;
      projected.copy(anchor.at()).project(camera);
      anchor.x = (projected.x * 0.5 + 0.5) * viewport.width;
      anchor.y = (-projected.y * 0.5 + 0.5) * viewport.height;
    });

    first = false;
    return { dusk: state.dusk, anchors };
  }

  return {
    anchors,
    resize,
    render,
    setArea(nextArea) {
      area = nextArea;
    },
    skipIntro() {
      intro = 1;
    },
    setScene(name) {
      if (SCENES[name]) sceneName = name;
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
  };
}

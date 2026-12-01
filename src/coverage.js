// Wi-Fi coverage map: a 3D floor plan shaded by estimated signal. Compares one
// router in a cupboard with planned access points. Signal is a simple estimate:
// distance loss plus a loss for every wall the signal passes through.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { COLOR, clamp, damp, easeOut, makeRenderer, frameCamera, box, standard, track } from './lib.js';

const PLAN = { w: 16, h: 12.5 }; // metres, including the patio
const RES = 0.1;
const GX = Math.round(PLAN.w / RES);
const GY = Math.round(PLAN.h / RES);
const FALLOFF = 2.7;
const PUCK_Y = 0.55;

// A change of setup: each point drops into place, then its signal spreads out.
const DROP = 0.35; // seconds for a point to land
const STAGGER = 0.3; // seconds between points
const SPREAD = 1.1; // seconds for one signal to cross the plan
const REACH = 21; // metres, further than any corner of the plan
const startsAt = (i) => i * STAGGER + DROP;

const ROOMS = [
  { name: 'Living room', x: 0, y: 0, w: 7, h: 5.5 },
  { name: 'Kitchen', x: 7, y: 0, w: 5, h: 5.5 },
  { name: 'Garage', x: 12, y: 0, w: 4, h: 6 },
  { name: 'Back bedroom', x: 0, y: 5.5, w: 5, h: 4.5 },
  { name: 'Bathroom', x: 5, y: 5.5, w: 2.5, h: 4.5 },
  { name: 'Main bedroom', x: 7.5, y: 5.5, w: 4.5, h: 4.5 },
  { name: 'Utility', x: 12, y: 6, w: 4, h: 4 },
  { name: 'Patio', x: 0, y: 10.25, w: 7, h: 2.1, outdoor: true },
];

// [x1, y1, x2, y2, loss in dB]. Gaps between segments are doorways.
const OUTSIDE = 13;
const INSIDE = 5;
const TILED = 7;
const CONCRETE = 11;
const WALLS = [
  [0, 0, 16, 0, OUTSIDE], [16, 0, 16, 10, OUTSIDE], [16, 10, 0, 10, OUTSIDE], [0, 10, 0, 0, OUTSIDE],
  [0, 5.5, 2, 5.5, INSIDE], [2.9, 5.5, 5.6, 5.5, INSIDE], [6.4, 5.5, 8.5, 5.5, INSIDE], [9.4, 5.5, 12, 5.5, INSIDE],
  [5, 5.5, 5, 10, TILED], [7.5, 5.5, 7.5, 10, TILED],
  [7, 0, 7, 2.2, INSIDE],
  [12, 0, 12, 4.2, CONCRETE], [12, 5, 12, 6, CONCRETE], [12, 6, 13.2, 6, CONCRETE], [14, 6, 16, 6, CONCRETE],
  [12, 6, 12, 10, INSIDE],
];

const LAYOUTS = {
  router: [{ kind: 'router', x: 15, y: 9, power: -37 }],
  planned: [
    { kind: 'ap', x: 3.4, y: 2.8, power: -37 },
    { kind: 'ap', x: 2.6, y: 7.9, power: -37 },
    { kind: 'ap', x: 9.8, y: 7.8, power: -37 },
  ],
};

const LEVELS = [
  { min: -62, key: 'strong', label: 'Strong' },
  { min: -70, key: 'good', label: 'Good' },
  { min: -78, key: 'weak', label: 'Weak' },
  { min: -Infinity, key: 'none', label: 'No signal' },
];
const level = (rssi) => LEVELS.find((l) => rssi >= l.min);

const STOPS = [-86, -78, -70, -62, -52, -42];
const STOP_COLOURS = ['#f4f7fd', '#dde7ff', '#a8c2ff', '#6891ff', '#3866fa', '#2148de'];

function crosses(ax, ay, bx, by, [cx, cy, dx, dy]) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if ((d1 > 0) === (d2 > 0)) return false;
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return (d3 > 0) !== (d4 > 0);
}
function signalFrom(device, x, y) {
  const d = Math.max(0.5, Math.hypot(x - device.x, y - device.y));
  let loss = 10 * FALLOFF * Math.log10(d);
  for (const wall of WALLS) if (crosses(device.x, device.y, x, y, wall)) loss += wall[4];
  return device.power - loss;
}
const signalAt = (devices, x, y) => {
  let best = -200;
  for (const d of devices) best = Math.max(best, signalFrom(d, x, y));
  return best;
};
const inArea = (x, y) => ROOMS.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
const roomAt = (x, y) => ROOMS.find((r) => !r.outdoor && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)?.name || 'the hall';

/** The signal most of a room gets: three quarters of it is at least this strong. */
function roomSignal(devices, room) {
  const samples = [];
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      samples.push(signalAt(devices, room.x + 0.3 + (i / 5) * (room.w - 0.6), room.y + 0.3 + (j / 5) * (room.h - 0.6)));
    }
  }
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length * 0.25)];
}

// ---------- signal field ----------
const MASK = new Uint8Array(GX * GY);
for (let gy = 0; gy < GY; gy++) {
  for (let gx = 0; gx < GX; gx++) MASK[gy * GX + gx] = inArea((gx + 0.5) * RES, (gy + 0.5) * RES) ? 1 : 0;
}
const raw = new Float32Array(GX * GY);
const tmp = new Float32Array(GX * GY);

/** Signal for every cell, softened a little so wall shadows read as gradients, not stairs. */
function fieldFor(devices, out) {
  for (let gy = 0; gy < GY; gy++) {
    for (let gx = 0; gx < GX; gx++) {
      const i = gy * GX + gx;
      raw[i] = MASK[i] ? signalAt(devices, (gx + 0.5) * RES, (gy + 0.5) * RES) : 0;
    }
  }
  const R = 2;
  for (let pass = 0; pass < 2; pass++) {
    const [src, dst, horizontal] = pass === 0 ? [raw, tmp, true] : [tmp, raw, false];
    for (let gy = 0; gy < GY; gy++) {
      for (let gx = 0; gx < GX; gx++) {
        const i = gy * GX + gx;
        if (!MASK[i]) { dst[i] = 0; continue; }
        let sum = 0;
        let n = 0;
        for (let k = -R; k <= R; k++) {
          const x = horizontal ? gx + k : gx;
          const y = horizontal ? gy : gy + k;
          if (x < 0 || y < 0 || x >= GX || y >= GY) continue;
          const j = y * GX + x;
          if (!MASK[j]) continue;
          sum += src[j];
          n++;
        }
        dst[i] = sum / n;
      }
    }
  }
  // Texture rows run bottom-up; plan rows run from the back wall forward.
  for (let gy = 0; gy < GY; gy++) {
    for (let gx = 0; gx < GX; gx++) {
      const i = gy * GX + gx;
      const o = ((GY - 1 - gy) * GX + gx) * 4;
      out[o] = Math.round(clamp((raw[i] + 95) / 60) * 255);
      out[o + 3] = MASK[i] ? 255 : 0;
    }
  }
}

const floorFragment = /* glsl */ `
  uniform sampler2D uField;
  uniform sampler2D uPrev;
  uniform vec3 uOrigins[3]; // x, y on the plan and the radius reached so far
  uniform float uReveal;
  uniform vec3 uColors[6];
  uniform float uStops[6];
  varying vec2 vUv;
  vec3 ramp(float r) {
    vec3 c = uColors[0];
    for (int i = 1; i < 6; i++) {
      c = mix(c, uColors[i], clamp((r - uStops[i - 1]) / (uStops[i] - uStops[i - 1]), 0.0, 1.0));
    }
    return c;
  }
  float contour(float r, float at) {
    float w = fwidth(r) * 1.1;
    return 1.0 - smoothstep(0.0, w, abs(r - at));
  }
  void main() {
    vec4 a = texture2D(uPrev, vUv);
    vec4 b = texture2D(uField, vUv);
    // The new field is uncovered in a growing circle around each Wi-Fi point.
    vec2 p = vec2(vUv.x * 16.0, (1.0 - vUv.y) * 12.5);
    float shown = uReveal;
    float front = 0.0;
    for (int i = 0; i < 3; i++) {
      float radius = uOrigins[i].z;
      if (radius <= 0.0) continue;
      float d = distance(p, uOrigins[i].xy);
      shown = max(shown, 1.0 - smoothstep(radius - 0.9, radius, d));
      front = max(front, (1.0 - smoothstep(0.0, 0.35, abs(d - radius + 0.35))) * (1.0 - radius / 21.0));
    }
    float v = mix(a.r, b.r, shown);
    float m = b.a;
    float r = v * 60.0 - 95.0;
    vec3 c = ramp(r);
    float lines = max(contour(r, -62.0), max(contour(r, -70.0), contour(r, -78.0)));
    vec3 lineColour = r > -74.0 ? vec3(1.0) : uColors[3];
    c = mix(c, lineColour, lines * 0.6);
    c = mix(c, vec3(0.72, 0.84, 1.0), front * (1.0 - uReveal) * 0.85);
    gl_FragColor = vec4(c, smoothstep(0.35, 0.65, m));
    #include <colorspace_fragment>
  }
`;
const floorVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export function initCoverage(root, { reducedMotion = false } = {}) {
  const map = root.querySelector('.coverage__map');
  const canvas = map.querySelector('canvas');
  const list = root.querySelector('#rooms');
  const summary = root.querySelector('#coverage-summary');
  const toggles = [...root.querySelectorAll('[data-layout]')];
  const layouts = Object.fromEntries(Object.entries(LAYOUTS).map(([k, v]) => [k, v.map((d) => ({ ...d }))]));
  let layout = 'router';
  let statuses = [];

  // Two field textures so a layout change can spread from one to the other.
  const fields = [0, 1].map(() => {
    const data = new Uint8Array(GX * GY * 4);
    const texture = new THREE.DataTexture(data, GX, GY, THREE.RGBAFormat, THREE.UnsignedByteType);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    return { data, texture };
  });
  let current = 0;

  // ---------- 3D scene ----------
  let three = null;
  try {
    three = buildScene();
  } catch (error) {
    console.warn('3D coverage map unavailable:', error);
    root.classList.add('coverage--flat');
  }

  function buildScene() {
    const renderer = makeRenderer(canvas, { shadows: true });
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    scene.environmentIntensity = 0.35;
    scene.add(new THREE.HemisphereLight('#ffffff', '#b8c6ea', 1.4));
    const sun = new THREE.DirectionalLight('#ffffff', 1.8);
    sun.position.set(14, 22, 18);
    sun.target.position.set(8, 0, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 });
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 4;
    scene.add(sun, sun.target);
    const camera = new THREE.PerspectiveCamera(28, 1, 1, 200);

    const white = standard('#fbfcff');
    const cap = standard('#1b2f78', { roughness: 0.5 });
    const plinth = standard('#eaf0fa');
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ color: '#27408f', opacity: 0.1 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.position.set(8, -0.42, 6);
    catcher.receiveShadow = true;
    scene.add(catcher);
    box(scene, [17.4, 0.36, 13.6], [8, -0.2, 6.35], plinth, { radius: 0.16 });
    box(scene, [16.3, 0.06, 10.3], [8, -0.01, 5], white, { cast: false });
    const patio = ROOMS[ROOMS.length - 1];
    box(scene, [patio.w, 0.04, patio.h], [patio.x + patio.w / 2, -0.01, patio.y + patio.h / 2], standard('#dfe6f4'), { cast: false });

    // Heat-shaded floor.
    const floorMaterial = new THREE.ShaderMaterial({
      vertexShader: floorVertex,
      fragmentShader: floorFragment,
      transparent: true,
      uniforms: {
        uField: { value: fields[0].texture },
        uPrev: { value: fields[1].texture },
        uOrigins: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
        uReveal: { value: 1 },
        uColors: { value: STOP_COLOURS.map((c) => new THREE.Color(c)) },
        uStops: { value: STOPS },
      },
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(PLAN.w, PLAN.h), floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(PLAN.w / 2, 0.025, PLAN.h / 2);
    scene.add(floor);

    // Walls, cut low so the plan stays readable, with a navy cap on top.
    WALLS.forEach(([x1, y1, x2, y2, loss]) => {
      const thick = loss === OUTSIDE ? 0.24 : loss === CONCRETE ? 0.2 : 0.12;
      const height = loss === OUTSIDE ? 0.95 : 0.8;
      const along = Math.hypot(x2 - x1, y2 - y1) + (loss === OUTSIDE ? thick : 0);
      const horizontal = Math.abs(y2 - y1) < 1e-6;
      const size = horizontal ? [along, height, thick] : [thick, height, along];
      const cx = (x1 + x2) / 2;
      const cz = (y1 + y2) / 2;
      box(scene, size, [cx, height / 2, cz], white, { radius: 0.02 });
      box(scene, horizontal ? [along, 0.03, thick] : [thick, 0.03, along], [cx, height + 0.015, cz], cap, { cast: false });
    });

    // Floor rings that pulse out from each Wi-Fi point.
    const ringGeometry = new THREE.RingGeometry(0.94, 1, 72);
    ringGeometry.rotateX(-Math.PI / 2);
    const pucks = new THREE.Group();
    scene.add(pucks);

    return { renderer, scene, camera, floorMaterial, pucks, ringGeometry, raycaster: new THREE.Raycaster() };
  }

  // ---------- device markers ----------
  let markers = [];
  let deviceMeshes = [];
  const ledMaterial = new THREE.MeshBasicMaterial({ color: COLOR.led, toneMapped: false });

  function buildDevices() {
    markers.forEach((m) => m.remove());
    markers = [];
    if (three) {
      three.pucks.clear();
      deviceMeshes = [];
    }
    layouts[layout].forEach((device, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `device device--${device.kind}`;
      attachDrag(button, device);
      map.append(button);
      markers.push(button);
      if (!three) return;
      const group = new THREE.Group();
      const body = standard(device.kind === 'router' ? '#1b2f78' : '#ffffff', { roughness: 0.35 });
      if (device.kind === 'router') {
        box(group, [0.7, 0.24, 0.5], [0, 0, 0], body, { radius: 0.06 });
        for (let n = 0; n < 4; n++) box(group, [0.06, 0.02, 0.02], [-0.18 + n * 0.12, 0.05, 0.255], ledMaterial, { cast: false });
        [-0.25, 0.25].forEach((x) => box(group, [0.04, 0.42, 0.04], [x, 0.3, -0.18], body, { radius: 0.02 }));
      } else {
        const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.1, 48), body);
        puck.castShadow = true;
        group.add(puck);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 10, 40), ledMaterial);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.055;
        group.add(ring);
      }
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, PUCK_Y, 6), standard('#9fb2e0'));
      stem.position.y = -PUCK_Y / 2;
      group.add(stem);
      const rings = [0, 1, 2].map((n) => {
        const ring = new THREE.Mesh(three.ringGeometry, new THREE.MeshBasicMaterial({ color: COLOR.led, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
        ring.position.y = -PUCK_Y + 0.05;
        ring.userData.offset = n / 3;
        group.add(ring);
        return ring;
      });
      three.pucks.add(group);
      deviceMeshes.push({ group, rings });
    });
    placeDevices();
  }

  function placeDevices() {
    layouts[layout].forEach((device, i) => {
      const name = device.kind === 'router' ? 'Router' : `Access point ${i + 1}`;
      markers[i].setAttribute('aria-label', `${name}, in ${roomAt(device.x, device.y)}. Drag it, or use the arrow keys to move it.`);
      if (deviceMeshes[i]) deviceMeshes[i].group.position.set(device.x, PUCK_Y, device.y);
    });
    if (!three) {
      layouts[layout].forEach((device, i) => {
        markers[i].style.left = `${(device.x / PLAN.w) * 100}%`;
        markers[i].style.top = `${(device.y / PLAN.h) * 100}%`;
      });
    }
  }

  const keepInside = (device) => {
    device.x = clamp(device.x, 0.4, 15.6);
    device.y = clamp(device.y, 0.4, 9.6);
  };
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PUCK_Y);
  const hit = new THREE.Vector3();
  const ndc = new THREE.Vector2();

  function planPoint(event) {
    const rect = map.getBoundingClientRect();
    if (!three) {
      return { x: ((event.clientX - rect.left) / rect.width) * PLAN.w, y: ((event.clientY - rect.top) / rect.height) * PLAN.h };
    }
    ndc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    three.raycaster.setFromCamera(ndc, three.camera);
    if (!three.raycaster.ray.intersectPlane(hitPlane, hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  function attachDrag(button, device) {
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      button.classList.add('is-dragging');
      event.preventDefault();
    });
    button.addEventListener('pointermove', (event) => {
      if (!button.hasPointerCapture(event.pointerId)) return;
      const p = planPoint(event);
      if (!p) return;
      device.x = p.x;
      device.y = p.y;
      keepInside(device);
      placeDevices();
      queue();
    });
    const end = () => button.classList.remove('is-dragging');
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 1 : 0.25;
      const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
      if (!move) return;
      event.preventDefault();
      device.x += move[0];
      device.y += move[1];
      keepInside(device);
      placeDevices();
      queue();
    });
  }

  // ---------- room tags ----------
  const tags = ROOMS.map((room) => {
    const tag = document.createElement('span');
    tag.className = 'room-tag';
    tag.setAttribute('aria-hidden', 'true');
    tag.innerHTML = '<strong></strong><span></span>';
    tag.firstChild.textContent = room.name;
    map.append(tag);
    return tag;
  });

  // ---------- simulation ----------
  const live = root.querySelector('#coverage-live');
  const rows = ROOMS.map((room) => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="room-dot" aria-hidden="true"></span><span class="room-name"></span><span class="room-level"></span>';
    li.querySelector('.room-name').textContent = room.name;
    return li;
  });
  list.replaceChildren(...rows);

  let revealStart = null; // null when nothing is moving
  let timers = [];

  const countText = () => {
    const covered = statuses.filter((key) => key === 'strong' || key === 'good').length;
    return `Strong or good signal in ${covered} of ${ROOMS.length} areas.`;
  };

  function showRoom(i, l, { flash = false } = {}) {
    statuses[i] = l.key;
    tags[i].lastChild.textContent = l.label;
    tags[i].dataset.level = l.key;
    rows[i].firstChild.className = `room-dot room-dot--${l.key}`;
    rows[i].lastChild.textContent = l.label;
    if (flash) rows[i].classList.add('is-updated');
    summary.textContent = countText();
  }

  function finishReveal() {
    timers.forEach(clearTimeout);
    timers = [];
    revealStart = null;
    root.classList.remove('is-revealing');
    if (!three) return;
    three.floorMaterial.uniforms.uReveal.value = 1;
    three.floorMaterial.uniforms.uOrigins.value.forEach((origin) => origin.set(0, 0, 0));
    deviceMeshes.forEach(({ group }) => { group.position.y = PUCK_Y; });
  }

  /** When a spreading signal first reaches a spot, in seconds from the start. */
  const arrivesAt = (devices, x, y) => Math.min(...devices.map((d, i) => {
    const share = clamp(Math.hypot(x - d.x, y - d.y) / REACH);
    return startsAt(i) + (1 - Math.cbrt(1 - share)) * SPREAD; // inverse of easeOut
  }));

  function compute({ animate = false } = {}) {
    const devices = layouts[layout];
    const moving = animate && !reducedMotion && Boolean(three);
    finishReveal();
    if (animate) current = 1 - current;
    fieldFor(devices, fields[current].data);
    fields[current].texture.needsUpdate = true;
    if (!animate) {
      fields[1 - current].data.set(fields[current].data);
      fields[1 - current].texture.needsUpdate = true;
    }
    if (three) {
      three.floorMaterial.uniforms.uField.value = fields[current].texture;
      three.floorMaterial.uniforms.uPrev.value = fields[1 - current].texture;
    }
    const results = ROOMS.map((room) => level(roomSignal(devices, room)));
    if (!moving) {
      results.forEach((l, i) => showRoom(i, l));
      live.textContent = countText();
      if (!three) drawFlat();
      return;
    }
    revealStart = performance.now();
    root.classList.add('is-revealing');
    three.floorMaterial.uniforms.uReveal.value = 0;
    deviceMeshes.forEach(({ group }) => { group.position.y = PUCK_Y + 4; });
    // Each room's reading changes as the signal reaches it.
    timers = results.map((l, i) => {
      rows[i].classList.remove('is-updated');
      const room = ROOMS[i];
      return setTimeout(() => showRoom(i, l, { flash: true }), arrivesAt(devices, room.x + room.w / 2, room.y + room.h / 2) * 1000);
    });
    timers.push(setTimeout(() => {
      finishReveal();
      live.textContent = countText();
    }, (startsAt(devices.length - 1) + SPREAD) * 1000 + 50));
  }

  /** Drop the points in and grow their signal circles. */
  function animateReveal(now) {
    if (revealStart === null) return;
    const t = (now - revealStart) / 1000;
    const origins = three.floorMaterial.uniforms.uOrigins.value;
    layouts[layout].forEach((device, i) => {
      deviceMeshes[i].group.position.y = PUCK_Y + 4 * (1 - easeOut(clamp((t - i * STAGGER) / DROP)));
      origins[i].set(device.x, device.y, easeOut(clamp((t - startsAt(i)) / SPREAD)) * REACH);
    });
  }

  let queued = false;
  function queue() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      compute();
    });
  }

  // ---------- flat fallback ----------
  function drawFlat() {
    const ctx = canvas.getContext('2d');
    const width = map.clientWidth;
    const height = map.clientHeight;
    canvas.width = width * 2;
    canvas.height = height * 2;
    const field = document.createElement('canvas');
    field.width = GX;
    field.height = GY;
    const fctx = field.getContext('2d');
    const image = fctx.createImageData(GX, GY);
    const colours = STOP_COLOURS.map((c) => new THREE.Color(c).getRGB(new THREE.Color(), THREE.SRGBColorSpace));
    const data = fields[current].data;
    for (let gy = 0; gy < GY; gy++) {
      for (let gx = 0; gx < GX; gx++) {
        const o = ((GY - 1 - gy) * GX + gx) * 4;
        const r = (data[o] / 255) * 60 - 95;
        let c = [colours[0].r, colours[0].g, colours[0].b];
        for (let k = 1; k < 6; k++) {
          const t = clamp((r - STOPS[k - 1]) / (STOPS[k] - STOPS[k - 1]));
          c = c.map((v, n) => v + ([colours[k].r, colours[k].g, colours[k].b][n] - v) * t);
        }
        const p = (gy * GX + gx) * 4;
        image.data.set([c[0] * 255, c[1] * 255, c[2] * 255, data[o + 3]], p);
      }
    }
    fctx.putImageData(image, 0, 0);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(field, 0, 0, width, height);
    const s = width / PLAN.w;
    ctx.strokeStyle = '#07112b';
    WALLS.forEach(([x1, y1, x2, y2, loss]) => {
      ctx.lineWidth = Math.max(2, (loss === OUTSIDE ? 0.2 : 0.1) * s);
      ctx.beginPath();
      ctx.moveTo(x1 * s, y1 * s);
      ctx.lineTo(x2 * s, y2 * s);
      ctx.stroke();
    });
    placeTags(ROOMS.map((room) => [(room.x + 0.3) * s, (room.y + 0.3) * s]), width);
  }

  /** Puts each room tag at its spot, kept inside the map and clear of the tags before it. */
  function placeTags(points, mapWidth) {
    const placed = [];
    points.forEach(([px, py], i) => {
      const w = tags[i].offsetWidth;
      const h = tags[i].offsetHeight;
      const x = Math.max(4, Math.min(px, mapWidth - w - 4));
      let y = py;
      let other;
      while ((other = placed.find((p) => x < p.x + p.w && x + w > p.x && y < p.y + p.h && y + h > p.y))) {
        y = other.y + other.h + 2;
      }
      placed.push({ x, y, w, h });
      tags[i].style.transform = `translate(${x}px, ${y}px)`;
    });
  }

  // ---------- render loop ----------
  let visible = false;
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }, { rootMargin: '100px' }).observe(map);
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  map.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    const rect = map.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  });
  map.addEventListener('pointerleave', () => { pointer.x = 0; pointer.y = 0; });

  const target = new THREE.Vector3(8, 0.2, 6.0);
  const projected = new THREE.Vector3();
  let width = 1;
  let height = 1;
  let last = performance.now();

  function resize() {
    width = map.clientWidth;
    height = map.clientHeight;
    if (three) three.renderer.setSize(width, height, false);
    else drawFlat();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!three || !visible) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = reducedMotion ? 0 : now / 1000;
    animateReveal(now);
    if (!reducedMotion) {
      pointer.sx = damp(pointer.sx, pointer.x, 3, dt);
      pointer.sy = damp(pointer.sy, pointer.y, 3, dt);
    }
    const narrow = width < 560;
    frameCamera(three.camera, {
      target,
      hw: narrow ? 9.2 : 9.4,
      hh: narrow ? 8.6 : 6.9,
      azimuth: pointer.sx * 3,
      elevation: (narrow ? 62 : 54) - pointer.sy * 2,
    }, { width, height }, { x: 0, y: 0, w: width, h: height });

    deviceMeshes.forEach(({ group, rings }, n) => {
      rings.forEach((ring) => {
        // Rings sit on the floor, so they wait until their point has landed.
        ring.visible = group.position.y < PUCK_Y + 0.05;
        const phase = reducedMotion ? ring.userData.offset + 0.15 : (t * 0.35 + ring.userData.offset + n * 0.17) % 1;
        ring.scale.setScalar(0.35 + phase * (layout === 'router' ? 1.4 : 2.4));
        ring.material.opacity = Math.sin(phase * Math.PI) * 0.45;
      });
    });
    three.renderer.render(three.scene, three.camera);

    layouts[layout].forEach((device, i) => {
      projected.set(device.x, PUCK_Y, device.y).project(three.camera);
      markers[i].style.transform = `translate(${(projected.x * 0.5 + 0.5) * width}px, ${(-projected.y * 0.5 + 0.5) * height}px) translate(-50%, -50%)`;
    });
    placeTags(ROOMS.map((room) => {
      projected.set(room.x + 0.3, 0.05, room.y + 0.35).project(three.camera);
      return [(projected.x * 0.5 + 0.5) * width, (-projected.y * 0.5 + 0.5) * height];
    }), width);
  }

  toggles.forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.layout === layout) return;
      track('wifi-compare');
      layout = button.dataset.layout;
      toggles.forEach((t) => t.setAttribute('aria-pressed', String(t === button)));
      root.dataset.layout = layout;
      buildDevices();
      compute({ animate: true });
    });
  });

  buildDevices();
  compute();
  resize();
  new ResizeObserver(resize).observe(map);
  requestAnimationFrame(frame);
}

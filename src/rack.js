// The close-up rack: drag to turn it, pick a unit to slide it out.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { COLOR, clamp, damp, makeRenderer, canvasTexture, glowSprite, box, frameCamera } from './lib.js';

const U = 0.5; // height of one rack unit
const WIDTH = 4.6;
const DEPTH = 2.3;

// Listed from the top of the rack to the bottom. Order matches the list in index.html.
export const UNITS = [
  { id: 'gateway', size: 1 },
  { id: 'patch', size: 1 },
  { id: 'switch', size: 1 },
  { id: 'recorder', size: 1 },
  { id: 'media', size: 2 },
  { id: 'battery', size: 2 },
];

const TEX_W = 1380;
const PX_PER_U = 150;

/** Draw a front panel and return the pixel positions of its status lights. */
function drawFace(ctx, id, w, h) {
  const lights = [];
  const metal = ctx.createLinearGradient(0, 0, 0, h);
  metal.addColorStop(0, '#f4f7fd');
  metal.addColorStop(0.5, '#d9e0ee');
  metal.addColorStop(1, '#b9c3da');
  ctx.fillStyle = id === 'patch' ? '#1b2547' : metal;
  ctx.fillRect(0, 0, w, h);
  // brushed grain
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = `rgba(255,255,255,${id === 'patch' ? 0.025 : 0.14 * ((y * 7) % 5) * 0.25})`;
    ctx.fillRect(0, y, w, 1);
  }
  const round = (x, y, rw, rh, r, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, rw, rh, r);
    ctx.fill();
  };
  const port = (x, y, pw = 40, ph = 36) => {
    round(x, y, pw, ph, 5, '#0c1230');
    ctx.fillStyle = '#2a3866';
    ctx.fillRect(x + pw * 0.25, y + ph - 8, pw * 0.5, 8);
  };
  const text = (value, x, y, size = 22, colour = '#35456f', weight = 600) => {
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px Archivo, Arial, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  };
  // mounting ears
  [26, w - 26].forEach((x) => {
    [h * 0.24, h * 0.76].forEach((y) => {
      ctx.fillStyle = '#66728f';
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  if (id === 'gateway') {
    round(80, 28, 250, h - 56, 12, '#071046');
    text('Internet online', 100, 58, 24, '#cfe0ff');
    ctx.strokeStyle = '#5c93ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let x = 0; x <= 205; x += 10) ctx.lineTo(102 + x, 100 - Math.abs(Math.sin(x * 0.11) * 18) - (x % 30) / 4);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      port(560 + i * 62, 62);
      lights.push([580 + i * 62, 40]);
    }
    [1110, 1190].forEach((x) => {
      port(x, 62, 58, 36);
      lights.push([x + 29, 40]);
    });
    text('Gateway', 380, h / 2, 28);
  }
  if (id === 'patch') {
    for (let i = 0; i < 24; i++) {
      const x = 88 + i * 50 + Math.floor(i / 6) * 8;
      port(x, 62, 36, 36);
      ctx.strokeStyle = '#8394c4';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 2, 60, 40, 40);
      text(String(i + 1), x + (i < 9 ? 12 : 6), 36, 19, '#e3ebff', 500);
    }
  }
  if (id === 'switch') {
    round(80, 40, 130, h - 80, 10, '#071046');
    text('PoE+', 108, h / 2, 28, '#cfe0ff');
    for (let i = 0; i < 24; i++) {
      const column = Math.floor(i / 2);
      const x = 270 + column * 68 + Math.floor(column / 4) * 20;
      const y = i % 2 ? 82 : 30;
      port(x, y, 48, 38);
      if (i % 5 !== 3) lights.push([x + 24, i % 2 ? 133 : 15]);
    }
    [1200, 1270].forEach((x) => {
      port(x, 56, 52, 36);
      lights.push([x + 26, 36]);
    });
  }
  if (id === 'recorder') {
    text('Camera recorder', 82, h / 2, 28);
    for (let i = 0; i < 4; i++) {
      const x = 360 + i * 240;
      round(x, 24, 220, h - 48, 10, '#98a4c0');
      round(x + 6, 30, 208, h - 60, 7, '#e8eef9');
      round(x + 22, h / 2 - 7, 120, 14, 7, '#78859f');
      lights.push([x + 186, h / 2]);
    }
  }
  if (id === 'media') {
    for (let i = 0; i < 8; i++) {
      const x = 80 + i * 132;
      round(x, 24, 118, h - 48, 10, '#98a4c0');
      round(x + 5, 29, 108, h - 58, 7, '#e8eef9');
      for (let n = 0; n < 9; n++) round(x + 22, 58 + n * 19, 74, 8, 4, '#a9b5d0');
      lights.push([x + 59, 43]);
    }
    text('Media server', 1160, 80, 28);
    ctx.strokeStyle = '#5b6886';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(1240, 188, 42, 0, Math.PI * 2);
    ctx.stroke();
    lights.push([1240, 188]);
  }
  if (id === 'battery') {
    round(480, 56, 420, h - 112, 18, '#071046');
    text('On mains power', 514, 106, 32, '#cfe0ff');
    text('Battery full', 514, 154, 26, '#8fb2ff', 500);
    for (let i = 0; i < 6; i++) round(514 + i * 60, 188, 46, 28, 6, '#4f86ff');
    [100, 960].forEach((start) => {
      for (let i = 0; i < 13; i++) round(start + i * 26, 56, 11, h - 112, 6, '#7e8aa8');
    });
    lights.push([440, h / 2]);
  }
  return lights;
}

export function createRack(canvas, { reducedMotion = false, onPick = () => {} } = {}) {
  const renderer = makeRenderer(canvas);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 100);

  // Only things brighter than white (the status lights and trim) bloom.
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.32, 2.2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const LED_ON = new THREE.Color(0.9, 1.8, 9);
  const LED_OFF = new THREE.Color('#17255e');

  scene.add(new THREE.HemisphereLight('#b8ccff', '#0a1250', 1.1));
  const key = new THREE.DirectionalLight('#ffffff', 1.5);
  key.position.set(3, 6, 9);
  scene.add(key);
  [[-4.5, 2, -1], [4.5, -1, -1.5]].forEach(([x, y, z]) => {
    const rim = new THREE.PointLight(COLOR.led, 30, 14, 1.7);
    rim.position.set(x, y, z);
    scene.add(rim);
  });

  const rack = new THREE.Group();
  scene.add(rack);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#1a2862', metalness: 0.75, roughness: 0.35 });
  const bodyColor = '#8793b4';

  const totalHeight = UNITS.reduce((sum, u) => sum + u.size * U, 0);
  const top = totalHeight / 2;

  // Frame
  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      box(rack, [0.2, totalHeight + 0.55, 0.2], [sx * (WIDTH / 2 + 0.14), 0, sz * (DEPTH / 2 - 0.1)], frameMat, { radius: 0.03 });
    });
    for (let y = -top + 0.12; y < top; y += U / 2) {
      box(rack, [0.07, 0.07, 0.02], [sx * (WIDTH / 2 + 0.14), y, DEPTH / 2 + 0.005], new THREE.MeshBasicMaterial({ color: '#050a28' }));
    }
  });
  [-1, 1].forEach((sy) => box(rack, [WIDTH + 0.5, 0.18, DEPTH + 0.05], [0, sy * (top + 0.32), 0], frameMat, { radius: 0.05 }));
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.1, 7) });
  [-1, 1].forEach((sy) => box(rack, [WIDTH + 0.1, 0.035, 0.02], [0, sy * (top + 0.32), DEPTH / 2 + 0.04], strip));

  const floorGlow = glowSprite(COLOR.led, 1, 0.6, true);
  floorGlow.scale.set(6.6, 0.9, 1);
  floorGlow.position.set(0, -top - 0.5, 0);
  scene.add(floorGlow);

  // Units
  let cursor = top;
  const units = UNITS.map(({ id, size }) => {
    const height = size * U - 0.035;
    const group = new THREE.Group();
    const y = cursor - (size * U) / 2;
    cursor -= size * U;
    group.position.y = y;
    rack.add(group);

    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, metalness: 0.65, roughness: 0.4 });
    const body = box(group, [WIDTH, height, DEPTH], [0, 0, 0], bodyMat, { radius: 0.025 });
    // lid vents, visible once a unit is pulled out
    for (let i = 0; i < 9; i++) {
      box(group, [0.07, 0.008, 0.8], [-1.4 + i * 0.35, height / 2 + 0.003, -0.2], new THREE.MeshBasicMaterial({ color: '#27345f' }));
    }

    let lights = [];
    const texH = size * PX_PER_U;
    const texture = canvasTexture(TEX_W, texH, (ctx, w, h) => {
      lights = drawFace(ctx, id, w, h);
    });
    const faceMat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH - 0.04, height - 0.02), faceMat);
    face.position.z = DEPTH / 2 + 0.004;
    group.add(face);

    const toLocal = ([px, py]) => [(px / TEX_W - 0.5) * (WIDTH - 0.04), (0.5 - py / texH) * (height - 0.02)];
    const leds = lights.map((point, n) => {
      const [x, ly] = toLocal(point);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.022, 14), new THREE.MeshBasicMaterial({ color: COLOR.led, toneMapped: false }));
      dot.position.set(x, ly, DEPTH / 2 + 0.01);
      const halo = glowSprite(COLOR.led, 0.15, 0.6, true);
      halo.position.set(x, ly, DEPTH / 2 + 0.03);
      group.add(dot, halo);
      return { dot, halo, phase: n * 1.93 + y * 3.1, speed: 2 + ((n * 7) % 6) };
    });

    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(WIDTH + 0.02, height + 0.02, DEPTH + 0.02)),
      new THREE.LineBasicMaterial({ color: '#8fbaff', transparent: true, opacity: 0 }),
    );
    group.add(outline);

    body.userData.id = id;
    face.userData.id = id;
    return { id, group, faceMat, bodyMat, leds, outline, targets: [body, face] };
  });

  // Patch leads loop from the patch panel down into the switch.
  const patchY = units[1].group.position.y;
  const switchY = units[2].group.position.y;
  const leads = new THREE.Group();
  rack.add(leads);
  const leadColours = [COLOR.led, '#ffffff', COLOR.cobalt];
  [0, 1, 3, 5, 8, 10, 13, 15, 18, 20, 22].forEach((n, i) => {
    const px = 88 + n * 50 + Math.floor(n / 6) * 8 + 18;
    const x = (px / TEX_W - 0.5) * (WIDTH - 0.04);
    const column = Math.floor(n / 2);
    const sx = ((270 + column * 68 + Math.floor(column / 4) * 20 + 24) / TEX_W - 0.5) * (WIDTH - 0.04);
    const z = DEPTH / 2;
    const reach = 0.42 + (i % 3) * 0.09;
    const curve = new THREE.CubicBezierCurve3(
      new THREE.Vector3(x, patchY - 0.02, z),
      new THREE.Vector3(x, patchY - 0.05, z + reach),
      new THREE.Vector3(sx, switchY + 0.28, z + reach),
      new THREE.Vector3(sx, switchY + (n % 2 ? -0.07 : 0.09), z),
    );
    const material = new THREE.MeshStandardMaterial({
      color: leadColours[i % 3],
      emissive: leadColours[i % 3],
      emissiveIntensity: 0.28,
      roughness: 0.4,
      transparent: true,
    });
    leads.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.027, 8, false), material));
    [curve.v0, curve.v3].forEach((end) => {
      const plug = box(leads, [0.075, 0.065, 0.13], [end.x, end.y, end.z + 0.05], material, { radius: 0.012 });
      plug.userData.plug = true;
    });
  });

  // ---------- interaction ----------
  let selected = null; // chosen once the rack is on screen, so the slide is seen
  let nudgeLeft = 0; // a short turn that shows the rack can be dragged
  const NUDGE = 1.4;
  let hovered = null;
  let yaw = -0.42;
  let yawTarget = -0.42;
  let drag = null;
  let userTurned = false;
  let viewport = { width: 1, height: 1 };
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function pickAt(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(units.flatMap((u) => u.targets), false)[0];
    return hit ? hit.object.userData.id : null;
  }

  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, y: event.clientY, yaw: yawTarget, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (drag) {
      const dx = event.clientX - drag.x;
      if (Math.abs(dx) > 5) drag.moved = true;
      if (drag.moved) {
        yawTarget = clamp(drag.yaw + dx * 0.006, -0.85, 0.85);
        userTurned = true;
        canvas.style.cursor = 'grabbing';
      }
    } else if (event.pointerType === 'mouse') {
      hovered = pickAt(event);
      canvas.style.cursor = hovered ? 'pointer' : 'grab';
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (drag && !drag.moved && Math.abs(event.clientY - drag.y) < 8) {
      const id = pickAt(event);
      if (id) onPick(id);
    }
    drag = null;
    canvas.style.cursor = 'grab';
  });
  canvas.addEventListener('pointercancel', () => {
    drag = null;
  });
  canvas.addEventListener('pointerleave', () => {
    hovered = null;
  });

  function resize(width, height) {
    viewport = { width, height };
    renderer.setSize(width, height, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
  }

  const target = new THREE.Vector3(0, -0.05, 0.3);
  let first = true;

  function render(time, dt) {
    const t = reducedMotion ? 0 : time;
    const snap = first || reducedMotion;
    const sway = userTurned || reducedMotion ? 0 : Math.sin(t * 0.35) * 0.1;
    yaw = snap ? yawTarget : damp(yaw, yawTarget + sway, 6, dt);
    nudgeLeft = Math.max(0, nudgeLeft - dt);
    const passed = 1 - nudgeLeft / NUDGE;
    const wiggle = nudgeLeft && !userTurned ? Math.sin(passed * Math.PI * 2) * Math.sin(passed * Math.PI) * 0.22 : 0;
    rack.rotation.y = yaw + wiggle;

    units.forEach((unit) => {
      const isSelected = unit.id === selected;
      const isHovered = unit.id === hovered;
      const z = isSelected ? 1.05 : isHovered ? 0.16 : 0;
      unit.group.position.z = snap ? z : damp(unit.group.position.z, z, 7, dt);
      const shade = isSelected || isHovered ? 1 : 0.62;
      const current = snap ? shade : damp(unit.faceMat.color.r, shade, 8, dt);
      unit.faceMat.color.setRGB(current, current, current);
      unit.outline.material.opacity = isSelected ? 0.95 : isHovered ? 0.5 : 0;
      unit.leds.forEach(({ dot, halo, phase, speed }) => {
        const on = Math.sin(t * speed + phase) > -0.65;
        dot.material.color.copy(on ? LED_ON : LED_OFF);
        halo.material.opacity = on ? 0.3 : 0.04;
      });
    });

    // Unplug the leads from view while either end is pulled out.
    const showLeads = selected === 'patch' || selected === 'switch' ? 0 : 1;
    leads.children.forEach((mesh) => {
      mesh.material.opacity = snap ? showLeads : damp(mesh.material.opacity, showLeads, 10, dt);
      mesh.visible = mesh.material.opacity > 0.02;
    });

    frameCamera(
      camera,
      { target, hw: 3.7, hh: 3.15, azimuth: 0, elevation: 11 },
      viewport,
      { x: 0, y: 0, w: viewport.width, h: viewport.height },
    );
    composer.render(dt);
    first = false;
  }

  return {
    resize,
    render,
    select(id) {
      selected = id;
    },
    nudge() {
      if (!reducedMotion) nudgeLeft = NUDGE;
    },
  };
}

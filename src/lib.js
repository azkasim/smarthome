// Shared three.js helpers used by both 3D scenes.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const COLOR = {
  white: '#ffffff',
  frost: '#eef3fb',
  ink: '#07112b',
  cobalt: '#1747e6',
  led: '#2d5bff',
  ledSoft: '#7fb0ff',
  deep: '#061047',
};

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
/** Frame-rate independent smoothing toward a target value. */
export const damp = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));

/** Records a visitor action. Does nothing unless analytics is set up in config.js. */
export const track = (name) => window.trackEvent?.(name);

export function makeRenderer(canvas, { shadows = false, maxPixelRatio = 2 } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
  renderer.setClearColor(0x000000, 0);
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
  }
  return renderer;
}

export function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData = { canvas, ctx };
  return texture;
}

let glowMap;
function getGlowMap() {
  if (!glowMap) {
    glowMap = canvasTexture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    });
  }
  return glowMap;
}

/** A soft round halo, used around status LEDs and lamps. */
export function glowSprite(color, size, opacity = 1, additive = false) {
  const material = new THREE.SpriteMaterial({
    map: getGlowMap(),
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(size, size, 1);
  return sprite;
}

export function standard(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...extra });
}

export const edgeMaterial = new THREE.LineBasicMaterial({
  color: '#7f9ddb',
  transparent: true,
  opacity: 0.3,
});

export function addEdges(mesh, material = edgeMaterial) {
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 30), material);
  mesh.add(lines);
  return lines;
}

/** Add a box (optionally rounded) to a parent. Position is the box centre. */
export function box(parent, [w, h, d], [x, y, z], material, { radius = 0, edges = false, cast = true, receive = true } = {}) {
  const geometry = radius
    ? new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2))
    : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  if (edges) addEdges(mesh);
  parent.add(mesh);
  return mesh;
}

export function cylinder(parent, [rt, rb, h], [x, y, z], material, segments = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Place a perspective camera so that a region of half-size (hw, hh) around the
 * target fits inside a sub-rectangle of the viewport.
 */
export function frameCamera(camera, { target, hw, hh, azimuth, elevation }, viewport, area) {
  const { width, height } = viewport;
  const pixelsPerUnit = Math.min(area.w / (2 * hw), area.h / (2 * hh));
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const distance = height / 2 / (Math.tan(halfFov) * pixelsPerUnit);
  const az = THREE.MathUtils.degToRad(azimuth);
  const el = THREE.MathUtils.degToRad(elevation);
  camera.position.set(
    target.x + distance * Math.sin(az) * Math.cos(el),
    target.y + distance * Math.sin(el),
    target.z + distance * Math.cos(az) * Math.cos(el),
  );
  camera.lookAt(target);
  camera.aspect = width / height;
  camera.near = Math.max(0.5, distance - 60);
  camera.far = distance + 80;
  camera.setViewOffset(
    width,
    height,
    width / 2 - (area.x + area.w / 2),
    height / 2 - (area.y + area.h / 2),
    width,
    height,
  );
  camera.updateProjectionMatrix();
}

import { createHouse } from './house.js';
import { createRack } from './rack.js';
import Lenis from 'lenis';
import { initPage } from './ui.js';
import { initCoverage } from './coverage.js';
import { clamp, smooth } from './lib.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

initPage({ reducedMotion });
initCoverage($('#coverage'), { reducedMotion });

// Eased wheel scrolling. Touch scrolling stays native.
const lenis = !reducedMotion && window.SITE?.smoothScroll !== false
  ? new Lenis({ autoRaf: false, lerp: 0.12, anchors: { offset: -72 } })
  : null;

// ---------- house tour ----------
const tour = $('.tour');
const stage = $('.tour__stage');
const steps = $$('.step');
const layerButtons = $$('.layers button');
const duskPanel = $('.tour__dusk');
const fadePanel = $('.tour__fade');
const labelLayer = $('.tour__labels');

let house = null;
let labels = [];
let currentStep = -1;

try {
  house = createHouse($('#house'), { reducedMotion });
  labels = house.anchors.map((anchor) => {
    const el = document.createElement('span');
    el.className = 'callout';
    el.innerHTML = '<span></span>';
    el.firstChild.textContent = anchor.text;
    labelLayer.append(el);
    return el;
  });
} catch (error) {
  console.warn('3D view unavailable:', error);
  root.classList.add('no-webgl');
}

// On narrow screens the text sits under the house, so measure how much of each
// step's screen is left above the words.
let views = [];
let currentView = 0;

function measureViews() {
  const h = stage.clientHeight;
  views = steps.map((step, i) => {
    const words = step.querySelector(i === 0 ? 'h1' : '.step__body');
    const free = words.getBoundingClientRect().top - step.getBoundingClientRect().top;
    return clamp(free / h - 0.015, 0.36, 0.68);
  });
}

function houseArea(progress) {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (w > 900) return { x: w * 0.39, y: 80, w: w * 0.595, h: h - 80 - 92 };
  const i = Math.floor(clamp(progress, 0, views.length - 1));
  const j = Math.min(i + 1, views.length - 1);
  const view = views[i] + (views[j] - views[i]) * clamp(progress - i);
  if (Math.abs(view - currentView) > 0.001) {
    currentView = view;
    stage.style.setProperty('--view', `${(view * 100).toFixed(2)}%`);
  }
  return { x: 0, y: 62, w, h: Math.max(160, h * view - 62) };
}

function sizeHouse() {
  if (!house) return;
  measureViews();
  house.resize(stage.clientWidth, stage.clientHeight, houseArea(tourProgress()));
}

/** Which step is at the middle of the screen, including the fraction between two. */
function tourProgress() {
  const middle = window.innerHeight / 2;
  const centres = steps.map((step) => {
    const rect = step.getBoundingClientRect();
    return rect.top + rect.height / 2;
  });
  if (middle <= centres[0]) return 0;
  for (let i = 0; i < centres.length - 1; i++) {
    if (middle < centres[i + 1]) {
      const fraction = (middle - centres[i]) / (centres[i + 1] - centres[i]);
      // Rest on each step for a moment before moving to the next.
      return i + smooth(clamp((fraction - 0.16) / 0.68));
    }
  }
  return centres.length - 1;
}

layerButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const step = steps[Number(button.dataset.step)];
    if (lenis) lenis.scrollTo(step, { offset: (step.offsetHeight - window.innerHeight) / 2 });
    else step.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
  });
});

$$('[data-scene]').forEach((button) => {
  button.addEventListener('click', () => {
    house?.setScene(button.dataset.scene);
    $$('[data-scene]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    $('#scene-note').textContent = button.dataset.note;
  });
});

window.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  house?.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
}, { passive: true });

// ---------- rack ----------
const rackCanvas = $('#rack-canvas');
const unitButtons = $$('[data-unit]');
let rack = null;
let selectedUnit = 'gateway';

function selectUnit(id) {
  selectedUnit = id;
  rack?.select(id);
  unitButtons.forEach((button) => {
    const active = button.dataset.unit === id;
    button.setAttribute('aria-expanded', String(active));
    button.closest('li').classList.toggle('is-open', active);
  });
}
unitButtons.forEach((button) => button.addEventListener('click', () => selectUnit(button.dataset.unit)));

function sizeRack() {
  rack?.resize(rackCanvas.clientWidth, rackCanvas.clientHeight);
}

async function startRack() {
  // Panel lettering is painted onto textures, so the font has to be ready first.
  try {
    await document.fonts.load('600 28px Archivo');
  } catch {
    /* the fallback font is fine */
  }
  try {
    rack = createRack(rackCanvas, { reducedMotion, onPick: selectUnit });
    rack.select(selectedUnit);
    sizeRack();
  } catch (error) {
    console.warn('3D rack unavailable:', error);
    $('.rack').classList.add('rack--flat');
  }
}

// ---------- render loop ----------
const visible = new Set();
const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) visible.add(entry.target);
    else visible.delete(entry.target);
  });
}, { rootMargin: '80px' });
observer.observe(tour);
observer.observe(rackCanvas);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  lenis?.raf(now);
  const time = now / 1000;

  if (house && visible.has(tour)) {
    const progress = tourProgress();
    house.setArea(houseArea(progress));
    const { dusk, anchors } = house.render(time, dt, progress);
    duskPanel.style.opacity = clamp(dusk * 1.15).toFixed(3);
    // The white wash behind the text lifts on the last step so the evening panel stays crisp.
    fadePanel.style.opacity = stage.clientWidth > 900 ? clamp(Math.min(0.4 + progress, steps.length - 1 - progress)).toFixed(3) : '1';
    anchors.forEach((anchor, i) => {
      const el = labels[i];
      el.style.opacity = anchor.opacity.toFixed(3);
      if (anchor.opacity > 0) el.style.transform = `translate3d(${anchor.x}px, ${anchor.y}px, 0)`;
    });
    const step = Math.round(progress);
    if (step !== currentStep) {
      currentStep = step;
      layerButtons.forEach((button) => {
        const active = Number(button.dataset.step) === step;
        if (active) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
    }
  }
  if (rack && visible.has(rackCanvas)) rack.render(time, dt);
  requestAnimationFrame(frame);
}

new ResizeObserver(sizeHouse).observe(stage);
new ResizeObserver(sizeRack).observe(rackCanvas);
sizeHouse();
document.fonts.ready.then(sizeHouse);
startRack();
requestAnimationFrame(frame);

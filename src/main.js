import { createHouse } from './house.js';
import { createRack } from './rack.js';
import Lenis from 'lenis';
import { initPage } from './ui.js';
import { initCoverage } from './coverage.js';
import { initExplorer } from './diagrams.js';
import { clamp, smooth, track } from './lib.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const plan = initPage({ reducedMotion });
initExplorer($('.explorer'));

// Eased wheel scrolling. Touch scrolling stays native.
const lenis = !reducedMotion && window.SITE?.smoothScroll !== false
  ? new Lenis({ autoRaf: false, lerp: 0.14, anchors: true })
  : null;

/** Run something once, shortly before an element scrolls into view. */
function whenNear(element, run, rootMargin = '600px') {
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    run();
  }, { rootMargin }).observe(element);
}

// ---------- house tour ----------
const tour = $('.tour');
const stage = $('.tour__stage');
const steps = $$('.step');
const stepKeys = steps.map((step) => step.dataset.key);
const layerButtons = $$('.layers button');
const duskPanel = $('.tour__dusk');
const fadePanel = $('.tour__fade');
const labelLayer = $('.tour__labels');
const scenesAt = stepKeys.indexOf('scenes');

let house = null;
let labels = [];
let currentStep = -1;

try {
  // When the camera already trails a smoothed scroll, it only needs a light follow.
  house = createHouse($('#house'), { reducedMotion, steps: stepKeys, followRate: lenis ? 14 : 9 });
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
// step's screen is left above the words. Positions are measured once per layout
// change rather than on every frame.
let views = [];
let centres = [];
let currentView = 0;

function measureSteps() {
  const h = stage.clientHeight;
  centres = steps.map((step) => {
    const rect = step.getBoundingClientRect();
    return rect.top + window.scrollY + rect.height / 2;
  });
  views = steps.map((step, i) => {
    const words = step.querySelector(i === 0 ? 'h1' : '.step__body');
    const free = words.getBoundingClientRect().top - step.getBoundingClientRect().top;
    return clamp(free / h - 0.015, 0.34, 0.68);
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
  return { x: 0, y: 62, w, h: Math.max(150, h * view - 84) };
}

function sizeHouse() {
  if (!house) return;
  measureSteps();
  house.resize(stage.clientWidth, stage.clientHeight, houseArea(tourProgress()));
}

/** Which step is at the middle of the screen, including the fraction between two. */
function tourProgress() {
  const middle = window.scrollY + window.innerHeight / 2;
  if (middle <= centres[0]) return 0;
  for (let i = 0; i < centres.length - 1; i++) {
    if (middle < centres[i + 1]) {
      const fraction = (middle - centres[i]) / (centres[i + 1] - centres[i]);
      // Rest briefly on each step before moving to the next.
      return i + smooth(clamp((fraction - 0.1) / 0.8));
    }
  }
  return centres.length - 1;
}

function goToStep(key) {
  const step = steps[stepKeys.indexOf(key)];
  if (!step) return;
  if (lenis) lenis.scrollTo(step, { offset: (step.offsetHeight - window.innerHeight) / 2 });
  else step.scrollIntoView({ block: 'center', behavior: reducedMotion ? 'auto' : 'smooth' });
}

layerButtons.forEach((button) => button.addEventListener('click', () => goToStep(button.dataset.step)));

// "What bugs you at home?" Pick a problem, add the fix to the plan, then show it.
$$('[data-problem]').forEach((chip) => {
  chip.addEventListener('click', () => {
    track('problem-chosen');
    chip.classList.add('is-chosen');
    plan.setService(chip.dataset.problem, true, chip);
    const demo = chip.dataset.demo;
    if (demo.startsWith('#')) {
      const target = $(demo);
      if (lenis) lenis.scrollTo(target);
      else target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    } else {
      goToStep(demo);
    }
    if (chip.dataset.highlight) $(chip.dataset.highlight).classList.add('is-called');
  });
});

$$('[data-scene]').forEach((button) => {
  button.addEventListener('click', () => {
    track('scene-tapped');
    house?.setScene(button.dataset.scene);
    $$('[data-scene]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    $('#scene-note').textContent = button.dataset.note;
  });
});

window.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse') return;
  house?.setPointer((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1);
}, { passive: true });

// ---------- Wi-Fi map ----------
const coverage = $('#coverage');
whenNear(coverage, () => initCoverage(coverage, { reducedMotion }));

// ---------- rack ----------
const rackCanvas = $('#rack-canvas');
const unitButtons = $$('[data-unit]');
let rack = null;
let selectedUnit = 'gateway';
let rackArrived = false;

function selectUnit(id) {
  selectedUnit = id;
  rackArrived = true;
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

/** The first part slides out once the rack is on screen, so the movement is seen. */
function presentRack() {
  setTimeout(() => {
    rack?.select(selectedUnit);
    rack?.nudge();
  }, 250);
}

new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  rackArrived = true;
  presentRack();
}, { threshold: 0.45 }).observe(rackCanvas);

async function startRack() {
  // Panel lettering is painted onto textures, so the font has to be ready first.
  try {
    await document.fonts.load('600 28px Archivo');
  } catch {
    /* the fallback font is fine */
  }
  try {
    rack = createRack(rackCanvas, { reducedMotion, onPick: selectUnit });
    sizeRack();
    new ResizeObserver(sizeRack).observe(rackCanvas);
    if (rackArrived) presentRack();
  } catch (error) {
    console.warn('3D rack unavailable:', error);
    $('.rack').classList.add('rack--flat');
  }
}
whenNear(rackCanvas, startRack);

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
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  lenis?.raf(now);
  const time = now / 1000;

  if (house && visible.has(tour)) {
    // If loading was slow, the still picture is already up: go straight to the finished house.
    if (frames === 0 && now > 900) house.skipIntro();
    const progress = tourProgress();
    house.setArea(houseArea(progress));
    const { dusk, anchors } = house.render(time, dt, progress);
    if (++frames === 2) root.classList.add('house-ready');
    duskPanel.style.opacity = clamp(dusk * 1.15).toFixed(3);
    // The white wash behind the text lifts on the scenes step so the evening panel stays crisp.
    fadePanel.style.opacity = stage.clientWidth > 900 ? clamp(Math.min(0.4 + progress, Math.abs(progress - scenesAt))).toFixed(3) : '1';
    const width = stage.clientWidth;
    anchors.forEach((anchor, i) => {
      const el = labels[i];
      const shown = anchor.opacity > 0 && anchor.x > 0 && anchor.x < width;
      el.style.opacity = shown ? anchor.opacity.toFixed(3) : '0';
      if (!shown) return;
      el.style.transform = `translate3d(${anchor.x}px, ${anchor.y}px, 0)`;
      // Near an edge the words slide inward while the dot stays on its device.
      const half = el.firstChild.offsetWidth / 2;
      const shift = Math.max(0, 8 + half - anchor.x) + Math.min(0, width - 8 - half - anchor.x);
      el.style.setProperty('--shift', `${shift.toFixed(1)}px`);
    });
    const step = Math.round(progress);
    if (step !== currentStep) {
      currentStep = step;
      layerButtons.forEach((button) => {
        if (button.dataset.step === stepKeys[step]) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
    }
  }
  if (rack && visible.has(rackCanvas)) rack.render(time, dt);
  requestAnimationFrame(frame);
}

new ResizeObserver(sizeHouse).observe(stage);
// Text can change a step's height; re-measure without resizing the canvas.
new ResizeObserver(() => { if (house) measureSteps(); }).observe(tour);
sizeHouse();
document.fonts.ready.then(sizeHouse);
requestAnimationFrame(frame);

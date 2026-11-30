// Page behaviour that doesn't involve 3D: menu, business details, process line, quote form.
import { clamp } from './lib.js';

const DEFAULTS = { name: 'Steadyblue', email: 'hello@example.com', phone: '', area: '', formEndpoint: '' };

const SIZE = {
  apartment: { label: 'Apartment or townhouse', aps: [1, 2], ports: 8, cameras: [1, 2], rack: 'Small wall cabinet' },
  small: { label: 'House with 2 to 3 bedrooms', aps: [2, 3], ports: 16, cameras: [3, 4], rack: 'Wall-mounted rack' },
  large: { label: 'House with 4 or more bedrooms', aps: [3, 4], ports: 24, cameras: [4, 6], rack: 'Floor-standing rack' },
  estate: { label: 'Large property with outbuildings', aps: [5, 8], ports: 48, cameras: [6, 10], rack: 'Full-height rack' },
};

const SERVICE_LABEL = {
  network: 'Network and rack',
  wifi: 'Whole-home Wi-Fi',
  cameras: 'Security cameras',
  media: 'Media server',
  smart: 'Smart home control',
  outbuilding: 'Workshop or shed',
  homelab: 'Home lab',
};

function startingKit({ size, floors, services }) {
  const home = SIZE[size];
  const kit = [];
  const extra = floors === '3' ? 1 : 0;
  if (services.includes('network')) kit.push('UniFi gateway', `${home.ports}-port PoE switch`, home.rack);
  if (services.includes('wifi')) kit.push(`${home.aps[0] + extra} to ${home.aps[1] + extra} Wi-Fi access points`);
  if (services.includes('cameras')) kit.push(`${home.cameras[0]} to ${home.cameras[1]} cameras`, 'Camera recorder with storage');
  if (services.includes('media')) kit.push('Media server with storage drives', 'Player apps set up on your screens');
  if (services.includes('smart')) kit.push('Smart switches and scene control');
  if (services.includes('outbuilding')) kit.push('Wireless bridge or fibre link to the outbuilding', 'Outdoor-rated access point', 'Sealed switch box');
  if (services.includes('homelab')) kit.push('Full-height rack with cable management', '10-gigabit switch', 'Battery backup sized for your servers');
  // PoE devices need something to power them, even without the full network package.
  if (!services.includes('network') && (services.includes('wifi') || services.includes('cameras') || services.includes('outbuilding'))) kit.push('PoE switch to power the devices');
  return kit;
}

export function initPage({ reducedMotion }) {
  const site = { ...DEFAULTS, ...(window.SITE || {}) };
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  // ---------- business details ----------
  $$('[data-site="name"]').forEach((el) => { el.textContent = site.name; });
  document.title = document.title.replace(DEFAULTS.name, site.name);
  $$('[data-site-link="email"]').forEach((el) => {
    el.href = `mailto:${site.email}`;
    el.textContent = site.email;
  });
  $$('[data-site-link="phone"]').forEach((el) => {
    el.hidden = !site.phone;
    el.href = `tel:${site.phone.replace(/[^+\d]/g, '')}`;
    el.textContent = site.phone;
  });
  $$('[data-site="area"]').forEach((el) => {
    el.hidden = !site.area;
    el.textContent = `Serving ${site.area}`;
  });
  $('#year').textContent = new Date().getFullYear();

  // ---------- header and menu ----------
  const header = $('.site-header');
  const toggle = $('.menu-toggle');
  const setMenu = (open) => {
    header.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => setMenu(!header.classList.contains('is-open')));
  $$('.site-nav a').forEach((link) => link.addEventListener('click', () => setMenu(false)));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && header.classList.contains('is-open')) {
      setMenu(false);
      toggle.focus();
    }
  });

  // ---------- process cable fills as you scroll ----------
  const process = $('.process__track');
  const stages = $$('.process__track li');
  const onScroll = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 8);
    const rect = process.getBoundingClientRect();
    const vertical = window.innerWidth <= 900;
    const start = window.innerHeight * 0.85;
    const span = vertical ? rect.height : window.innerHeight * 0.45;
    const fill = reducedMotion ? 1 : clamp((start - rect.top) / span);
    process.style.setProperty('--fill', fill.toFixed(3));
    stages.forEach((li, i) => li.classList.toggle('is-lit', fill >= i / stages.length + 0.02));
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  // ---------- quote form ----------
  const form = $('#quote');
  const kitList = $('#kit');
  const status = $('#form-status');
  const submit = form.querySelector('[type="submit"]');

  const read = () => {
    const data = new FormData(form);
    return {
      name: String(data.get('name') || '').trim(),
      email: String(data.get('email') || '').trim(),
      phone: String(data.get('phone') || '').trim(),
      town: String(data.get('town') || '').trim(),
      notes: String(data.get('notes') || '').trim(),
      size: data.get('size'),
      floors: data.get('floors'),
      services: data.getAll('services'),
    };
  };

  const renderKit = () => {
    const kit = startingKit(read());
    kitList.replaceChildren(...(kit.length ? kit : ['Tick a service to see what it usually involves.']).map((item) => {
      const li = document.createElement('li');
      li.textContent = item;
      if (!kit.length) li.className = 'is-empty';
      return li;
    }));
  };
  form.addEventListener('change', renderKit);
  renderKit();

  // Every "Add to my plan" button mirrors its tick box in the form.
  const syncAddButtons = () => {
    $$('[data-add]').forEach((button) => {
      const added = form.querySelector(`input[name="services"][value="${button.dataset.add}"]`).checked;
      button.textContent = added ? 'Added to your plan' : 'Add to my plan';
      button.classList.toggle('is-added', added);
    });
  };
  $$('[data-add]').forEach((button) => {
    button.addEventListener('click', () => {
      form.querySelector(`input[name="services"][value="${button.dataset.add}"]`).checked = true;
      renderKit();
      syncAddButtons();
    });
  });
  form.addEventListener('change', (event) => {
    if (event.target.name === 'services') syncAddButtons();
  });
  syncAddButtons();

  const checks = {
    name: (v) => (v ? '' : 'Enter your name.'),
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Enter an email address, like name@domain.com.'),
  };
  const validate = (field) => {
    const input = form.elements[field];
    const message = checks[field](input.value.trim());
    input.setAttribute('aria-invalid', String(Boolean(message)));
    $(`#${field}-error`).textContent = message;
    return !message;
  };
  Object.keys(checks).forEach((field) => {
    form.elements[field].addEventListener('input', () => {
      if (form.elements[field].getAttribute('aria-invalid') === 'true') validate(field);
    });
  });

  const asText = (d) => [
    `Name: ${d.name}`,
    `Email: ${d.email}`,
    d.phone ? `Phone: ${d.phone}` : null,
    d.town ? `Town or suburb: ${d.town}` : null,
    `Home: ${SIZE[d.size].label}`,
    `Floors: ${d.floors === '3' ? '3 or more' : d.floors}`,
    `Interested in: ${d.services.map((s) => SERVICE_LABEL[s]).join(', ') || 'Not sure yet'}`,
    '',
    'Suggested starting kit:',
    ...startingKit(d).map((item) => `- ${item}`),
    d.notes ? `\nNotes:\n${d.notes}` : null,
  ].filter((line) => line !== null).join('\n');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const invalid = Object.keys(checks).filter((field) => !validate(field));
    if (invalid.length) {
      status.textContent = '';
      form.elements[invalid[0]].focus();
      return;
    }
    const data = read();

    if (!site.formEndpoint) {
      const subject = `Smart home request from ${data.name}`;
      window.location.href = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(asText(data))}`;
      status.dataset.state = 'info';
      status.textContent = `Your email app should open with the request written out. Press send there to finish. If nothing opened, email ${site.email}.`;
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Sending request';
    status.textContent = '';
    try {
      const response = await fetch(site.formEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...data, summary: asText(data) }),
      });
      if (!response.ok) throw new Error(`Form endpoint returned ${response.status}`);
      status.dataset.state = 'ok';
      status.textContent = `Request sent. We'll reply to ${data.email}.`;
      form.reset();
      renderKit();
      syncAddButtons();
    } catch (error) {
      console.error(error);
      status.dataset.state = 'error';
      status.textContent = `The request didn't send. Check your connection and try again, or email ${site.email}.`;
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send request';
    }
  });
}

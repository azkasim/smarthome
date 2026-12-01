// Page behaviour that doesn't involve 3D: menu, business details, plan, prices, quote form.
import { clamp, track } from './lib.js';

const DEFAULTS = {
  name: 'Steadyblue', email: 'hello@example.com', phone: '', area: '', formEndpoint: '',
  replyTime: '', walkthrough: '', currency: '$', prices: {}, photos: [], reviews: [], licences: [],
};

const SIZE = {
  apartment: { label: 'Apartment or townhouse', aps: [1, 2], ports: 8, cameras: [1, 2], rack: 'Small wall cabinet' },
  small: { label: 'House with 2 to 3 bedrooms', aps: [2, 3], ports: 16, cameras: [3, 4], rack: 'Wall-mounted rack' },
  large: { label: 'House with 4 or more bedrooms', aps: [3, 4], ports: 24, cameras: [4, 6], rack: 'Floor-standing rack' },
  estate: { label: 'Large property with outbuildings', aps: [5, 8], ports: 48, cameras: [6, 10], rack: 'Full-height rack' },
};

const SERVICES = {
  network: { label: 'Network and rack', short: 'Network' },
  wifi: { label: 'Whole-home Wi-Fi', short: 'Wi-Fi' },
  cameras: { label: 'Security cameras', short: 'Cameras' },
  media: { label: 'Media server', short: 'Media' },
  smart: { label: 'Smart home control', short: 'Smart controls' },
  outbuilding: { label: 'Workshop or shed', short: 'Shed' },
  homelab: { label: 'Home lab', short: 'Home lab' },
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

/** A usable [low, high] pair, or null. Zeros mean "not filled in yet". */
const validPrice = (pair) => (Array.isArray(pair) && pair[0] > 0 && pair[1] >= pair[0] ? pair : null);

/** Adds up the chosen services. Anything without a price is named, never guessed. */
function priceRange(prices, { size, services }) {
  let low = 0;
  let high = 0;
  const unpriced = [];
  services.forEach((service) => {
    const pair = validPrice(prices?.[service]?.[size]);
    if (!pair) {
      unpriced.push(SERVICES[service].short);
      return;
    }
    low += pair[0];
    high += pair[1];
  });
  return high ? { low, high, unpriced } : null;
}

export function initPage({ reducedMotion }) {
  const site = { ...DEFAULTS, ...(window.SITE || {}) };
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const money = (value) => `${site.currency}${Math.round(value).toLocaleString()}`;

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
  const optional = {
    area: site.area ? `Serving ${site.area}` : '',
    'area-phrase': site.area ? ` in ${site.area}` : '',
    replyTime: site.replyTime,
    walkthrough: site.walkthrough,
  };
  Object.entries(optional).forEach(([key, text]) => {
    $$(`[data-site="${key}"]`).forEach((el) => {
      el.hidden = !text;
      el.textContent = text;
    });
  });
  $$('[data-currency]').forEach((el) => { el.textContent = site.currency; });
  $('#year').textContent = new Date().getFullYear();

  // ---------- proof: only what config.js really contains ----------
  const proof = $('#proof');
  const make = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const fill = (selector, items, build) => {
    const list = proof.querySelector(selector);
    list.hidden = !items.length;
    list.replaceChildren(...items.map(build));
  };
  fill('.proof__photos', site.photos || [], ({ src, alt = '', caption }) => {
    const li = make('li');
    const figure = make('figure');
    const img = make('img');
    Object.assign(img, { src, alt, loading: 'lazy' });
    figure.append(img);
    if (caption) figure.append(make('figcaption', caption));
    li.append(figure);
    return li;
  });
  fill('.proof__reviews', site.reviews || [], ({ quote, name, place }) => {
    const li = make('li');
    li.append(make('blockquote', quote), make('p', [name, place].filter(Boolean).join(', ')));
    return li;
  });
  fill('.proof__licences', site.licences || [], (line) => make('li', line));
  proof.hidden = !['photos', 'reviews', 'licences'].some((key) => site[key]?.length);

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

  // ---------- quote form ----------
  const form = $('#quote');
  const kitList = $('#kit');
  const status = $('#form-status');
  const submit = form.querySelector('[type="submit"]');
  const priceBox = $('#price');
  const stepPanels = [...form.querySelectorAll('[data-form-step]')];
  const serviceBox = (service) => form.querySelector(`input[name="services"][value="${service}"]`);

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

  const priceText = (data) => {
    const range = priceRange(site.prices, data);
    if (!range) return null;
    return {
      figure: range.low === range.high ? money(range.low) : `${money(range.low)} to ${money(range.high)}`,
      note: `${range.unpriced.length ? `${range.unpriced.join(', ')} not included: quoted after the walkthrough. ` : ''}An estimate, confirmed once we've seen your home.`,
    };
  };

  // ---------- plan bar ----------
  const bar = $('.plan-bar');
  const hasPrices = Object.values(site.prices || {}).some((sizes) => Object.values(sizes || {}).some(validPrice));
  bar.querySelector('a').textContent = hasPrices ? 'See my price range' : 'Plan my home';
  const covering = new Set(); // sections that already offer the same action
  const updateBar = () => {
    const { services } = read();
    bar.classList.toggle('is-shown', services.length > 0 && covering.size === 0);
    document.body.classList.toggle('has-plan', services.length > 0);
    // Keep the last words while the bar slides away.
    if (!services.length) return;
    $('#plan-bar-count').textContent = `${services.length} chosen`;
    $('#plan-bar-list').textContent = services.map((s) => SERVICES[s].short).join(', ');
  };
  const coverObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) covering.add(entry.target);
      else covering.delete(entry.target);
    });
    updateBar();
  }, { rootMargin: '0px 0px -15% 0px' });
  [$('#plan'), $('#rooms'), $('.site-footer')].forEach((el) => coverObserver.observe(el));

  /** A dot travels from the button that added something to the plan bar. */
  const flyToPlan = (from) => {
    if (reducedMotion || !bar.classList.contains('is-shown')) return;
    const a = from.getBoundingClientRect();
    const b = $('#plan-bar-count').getBoundingClientRect();
    // The bar may still be sliding in, so aim at where it will come to rest.
    const slide = new DOMMatrix(getComputedStyle(bar).transform).m42;
    const dot = make('span', '', 'fly-dot');
    document.body.append(dot);
    const start = [a.left + a.width / 2, a.top + a.height / 2];
    const end = [b.left + 8, b.top - slide + b.height / 2];
    const at = (x, y, scale) => `translate(${x}px, ${y}px) scale(${scale})`;
    dot.animate([
      { transform: at(...start, 1) },
      { transform: at((start[0] + end[0]) / 2, Math.min(start[1], end[1]) - 60, 1.3), offset: 0.45 },
      { transform: at(...end, 0.7) },
    ], { duration: 400, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }).finished.finally(() => {
      dot.remove();
      bar.animate([{ scale: 1 }, { scale: 1.03 }, { scale: 1 }], { duration: 220 });
    });
  };

  const renderPlan = () => {
    const data = read();
    const kit = startingKit(data);
    // Leave unchanged rows where they are, so only new items animate in.
    const items = kit.length ? kit : ['Tick a service to see what it usually involves.'];
    const existing = new Map([...kitList.children].map((li) => [li.textContent, li]));
    [...existing].forEach(([text, li]) => { if (!items.includes(text)) li.remove(); });
    items.forEach((item, i) => {
      const li = existing.get(item) || make('li', item, kit.length ? '' : 'is-empty');
      if (kitList.children[i] !== li) kitList.insertBefore(li, kitList.children[i] || null);
    });
    const price = priceText(data);
    priceBox.hidden = !price;
    if (price) {
      priceBox.querySelector('strong').textContent = price.figure;
      priceBox.querySelector('small').textContent = price.note;
    }
    // Every "Add to my plan" button mirrors its tick box in the form.
    $$('[data-add]').forEach((button) => {
      const added = serviceBox(button.dataset.add).checked;
      button.textContent = added ? 'Added to your plan' : 'Add to my plan';
      button.setAttribute('aria-pressed', String(added));
    });
    // A picked problem stays marked for as long as its fix is in the plan.
    $$('[data-problem]').forEach((chip) => {
      if (!serviceBox(chip.dataset.problem).checked) chip.classList.remove('is-chosen');
    });
    if (!data.services.includes('cameras')) $('#fee-box').classList.remove('is-called');
    $('#plan-summary').textContent = data.services.map((s) => SERVICES[s].short).join(', ') || 'Not sure yet';
    updateBar();
  };

  /** Tick (or untick) a service from anywhere on the page. */
  const setService = (service, on, from) => {
    const box = serviceBox(service);
    if (!box || box.checked === on) return;
    box.checked = on;
    renderPlan();
    if (on) {
      track('add-to-plan');
      if (from) flyToPlan(from);
    }
  };

  form.addEventListener('change', (event) => {
    if (event.target.name === 'services' && event.target.checked) track('add-to-plan');
    renderPlan();
  });
  $$('[data-add]').forEach((button) => {
    button.addEventListener('click', () => setService(button.dataset.add, !serviceBox(button.dataset.add).checked, button));
  });
  $$('[data-choose]').forEach((link) => {
    link.addEventListener('click', () => setService(link.dataset.choose, true));
  });

  // Links from the other pages arrive with the service already chosen: ?add=wifi
  new URLSearchParams(window.location.search).getAll('add').forEach((service) => {
    if (SERVICES[service]) serviceBox(service).checked = true;
  });

  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    track('price-seen');
    observer.disconnect();
  }, { threshold: 0.9 }).observe(priceBox);

  // ---------- the two form steps ----------
  let formStep = 1;
  const showStep = (next, { focus = true } = {}) => {
    formStep = next;
    stepPanels.forEach((panel) => { panel.hidden = Number(panel.dataset.formStep) !== next; });
    if (!focus) return;
    const target = next === 2 ? form.elements.name : form.querySelector('#to-details');
    target.focus({ preventScroll: true });
    const top = form.getBoundingClientRect().top;
    if (top < 0) form.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
  };
  $('#to-details').addEventListener('click', () => {
    status.textContent = '';
    showStep(2);
  });
  $('#to-services').addEventListener('click', () => showStep(1));
  showStep(1, { focus: false });

  // Name, plus at least one way to reply.
  const checks = {
    name: (d) => (d.name ? '' : 'Enter your name.'),
    email: (d) => {
      if (d.email) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) ? '' : 'Enter an email address, like name@domain.com.';
      return d.phone ? '' : 'Enter an email address or a phone number.';
    },
    phone: (d) => (!d.phone || d.phone.replace(/\D/g, '').length >= 6 ? '' : 'Enter a phone number with at least 6 digits.'),
  };
  const validate = (field) => {
    const input = form.elements[field];
    const message = checks[field](read());
    input.setAttribute('aria-invalid', String(Boolean(message)));
    $(`#${field}-error`).textContent = message;
    return !message;
  };
  Object.keys(checks).forEach((field) => {
    form.elements[field].addEventListener('input', () => {
      Object.keys(checks).forEach((other) => {
        if (form.elements[other].getAttribute('aria-invalid') === 'true') validate(other);
      });
    });
  });

  const asText = (d) => {
    const price = priceText(d);
    return [
      `Name: ${d.name}`,
      d.email ? `Email: ${d.email}` : null,
      d.phone ? `Phone: ${d.phone}` : null,
      d.town ? `Town or suburb: ${d.town}` : null,
      `Home: ${SIZE[d.size].label}`,
      `Floors: ${d.floors === '3' ? '3 or more' : d.floors}`,
      `Interested in: ${d.services.map((s) => SERVICES[s].label).join(', ') || 'Not sure yet'}`,
      price ? `Estimate shown: ${price.figure}` : null,
      '',
      'Suggested starting kit:',
      ...startingKit(d).map((item) => `- ${item}`),
      d.notes ? `\nNotes:\n${d.notes}` : null,
    ].filter((line) => line !== null).join('\n');
  };

  const say = (state, message) => {
    status.dataset.state = state;
    status.textContent = message;
  };
  const done = (data, { counted = true } = {}) => {
    if (counted) track('request-sent');
    form.reset();
    renderPlan();
    showStep(1, { focus: false });
    say('ok', `Request sent. We'll ${data.email ? `reply to ${data.email}` : `call ${data.phone}`}.`);
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // Enter pressed on the first step moves on rather than sending.
    if (formStep === 1) {
      showStep(2);
      return;
    }
    const invalid = Object.keys(checks).filter((field) => !validate(field));
    if (invalid.length) {
      status.textContent = '';
      form.elements[invalid[0]].focus();
      return;
    }
    const data = read();
    // A field people can't see. Only automated spam fills it in.
    if (form.elements._gotcha.value) {
      done(data, { counted: false });
      return;
    }

    if (!site.formEndpoint) {
      if (/@example\.(com|org|net)$/i.test(site.email)) {
        console.warn('Set email or formEndpoint in config.js before launch.');
        say('error', "This form isn't connected yet, so nothing was sent.");
        return;
      }
      const subject = `Smart home request from ${data.name}`;
      window.location.href = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(asText(data))}`;
      say('info', `Your email app should open with the request written out. Press send there to finish. If nothing opened, email ${site.email}.`);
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
      done(data);
    } catch (error) {
      console.error(error);
      say('error', `The request didn't send. Check your connection and try again, or email ${site.email}.`);
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send request';
    }
  });

  // ---------- camera fee calculator ----------
  const fee = $('#fee');
  const feeTotal = $('#fee-total');
  const feePrompt = feeTotal.textContent;
  fee.addEventListener('input', () => {
    const monthly = Number(fee.value);
    feeTotal.textContent = monthly > 0
      ? `That's ${money(monthly * 60)} in fees over five years. Recording to your own recorder has no monthly fee; the equipment is a separate one-off cost in your quote.`
      : feePrompt;
    feeTotal.classList.toggle('is-total', monthly > 0);
  });

  // ---------- header state and the process cable, which fills as you scroll ----------
  const process = $('.process__track');
  const stages = $$('.process__track li');
  const navySections = $$('.rack, .beyond, .site-footer');
  const onScroll = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 8);
    const middle = header.offsetHeight / 2;
    header.classList.toggle('is-dark', navySections.some((section) => {
      const { top, bottom } = section.getBoundingClientRect();
      return top <= middle && bottom > middle;
    }));
    const rect = process.getBoundingClientRect();
    const vertical = window.innerWidth <= 900;
    const start = window.innerHeight * 0.85;
    const span = vertical ? rect.height : window.innerHeight * 0.45;
    const filled = reducedMotion ? 1 : clamp((start - rect.top) / span);
    process.style.setProperty('--fill', filled.toFixed(3));
    stages.forEach((li, i) => li.classList.toggle('is-lit', filled >= i / stages.length + 0.02));
    updateBar();
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  renderPlan();
  onScroll();

  return { setService };
}

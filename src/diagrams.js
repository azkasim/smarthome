// Wiring diagrams for the "What we install" picker, drawn from short descriptions.

// 48 x 48 line icons.
const ICONS = {
  internet: 'M24 7a17 17 0 1 0 0 34 17 17 0 1 0 0-34M7 24h34M24 7c-11 10-11 24 0 34M24 7c11 10 11 24 0 34',
  gateway: 'M7 28h34v12H7zM13 34h2M20 34h2M24 28V16M16 14a11 11 0 0 1 16 0',
  switch: 'M5 15h38v18H5zM11 22v5M18 22v5M24 22v5M30 22v5M37 22v5',
  wifi: 'M7 19a25 25 0 0 1 34 0M13.5 26a16 16 0 0 1 21 0M20 33a7 7 0 0 1 8 0M24 39h.01',
  camera: 'M7 14l28 7-4 13-28-7zM33 25l8 2-2 7-8-2M13 30v9H7',
  recorder: 'M7 12h34v24H7zM13 18h14v12H13zM33 20h3M33 28h3',
  server: 'M9 7h30v34H9zM9 18h30M9 29h30M15 12.5h2M15 23.5h2M15 35h2',
  tv: 'M6 9h36v25H6zM20 16l10 5.5L20 27zM16 41h16',
  tablet: 'M11 6h26v36H11zM22 36h4',
  phone: 'M15 5h18v38H15zM21 37h6',
  desk: 'M8 10h32v20H8zM4 38h40M24 30v8',
  sofa: 'M10 24v-8h28v8M5 22h6v8h26v-8h6v14H5zM9 36v4M39 36v4',
  hub: 'M24 8l17 13v19H7V21zM24 24a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
  bulb: 'M17 32c-4-3-6-6.5-6-11a13 13 0 0 1 26 0c0 4.5-2 8-6 11v4H17zM19 42h10',
  blinds: 'M9 8h30M11 15h26M11 22h26M11 29h26M33 29v11',
  lock: 'M11 21h26v20H11zM16 21v-6a8 8 0 0 1 16 0v6M24 28v6',
  heat: 'M20 28V10a4 4 0 0 1 8 0v18a9 9 0 1 1-8 0M24 18v17',
  box: 'M11 7h26v34H11zM11 18h26M18 25v8M24 25v8M30 25v8',
  solar: 'M8 10h32l5 18H3zM18 10l-3 18M30 10l3 18M5 19h38M24 28v12M16 40h16',
  battery: 'M8 15h28v18H8zM36 21h5v6h-5M23 17l-6 8h8l-4 6',
  door: 'M12 42V7h24v35M7 42h34M29 25h.01',
};

// Nodes are [id, x, y, icon, label] on a 420 x 360 sheet.
// Links are [from, to, kind, bend], where kind is 'cable', 'radio' or 'away'.
const DIAGRAMS = {
  network: {
    nodes: [['net', 210, 44, 'internet', 'Internet'], ['gw', 210, 132, 'gateway', 'Gateway'], ['sw', 210, 220, 'switch', 'Switch'],
      ['a', 70, 306, 'desk', 'Study'], ['b', 210, 306, 'tv', 'Living room'], ['c', 350, 306, 'wifi', 'Guest Wi-Fi']],
    links: [['net', 'gw'], ['gw', 'sw'], ['sw', 'a', 'cable', 'h'], ['sw', 'b'], ['sw', 'c', 'cable', 'h']],
  },
  wifi: {
    nodes: [['sw', 70, 180, 'switch', 'Switch'], ['up', 214, 62, 'wifi', 'Upstairs'], ['down', 214, 180, 'wifi', 'Downstairs'],
      ['patio', 214, 298, 'wifi', 'Patio'], ['phone', 360, 180, 'phone', 'Your phone']],
    links: [['sw', 'up', 'cable', 'v'], ['sw', 'down'], ['sw', 'patio', 'cable', 'v'], ['up', 'phone', 'radio'], ['down', 'phone', 'radio'], ['patio', 'phone', 'radio']],
  },
  cameras: {
    nodes: [['door', 62, 62, 'door', 'Doorbell'], ['drive', 62, 180, 'camera', 'Driveway'], ['yard', 62, 298, 'camera', 'Garden'],
      ['rec', 222, 180, 'recorder', 'Recorder at home'], ['phone', 362, 180, 'phone', 'Your phone']],
    links: [['door', 'rec', 'cable', 'h-late'], ['drive', 'rec'], ['yard', 'rec', 'cable', 'h-late'], ['rec', 'phone', 'away']],
  },
  media: {
    nodes: [['srv', 70, 180, 'server', 'Media server'], ['tv', 240, 62, 'tv', 'TV'], ['tab', 240, 180, 'tablet', 'Tablet'],
      ['away', 350, 298, 'phone', 'Away from home']],
    links: [['srv', 'tv', 'cable', 'v'], ['srv', 'tab', 'radio'], ['srv', 'away', 'away', 'v']],
  },
  smart: {
    nodes: [['hub', 210, 180, 'hub', 'Controller'], ['l', 76, 62, 'bulb', 'Lights'], ['b', 344, 62, 'blinds', 'Blinds'],
      ['k', 76, 298, 'lock', 'Locks'], ['t', 344, 298, 'heat', 'Thermostat']],
    links: [['hub', 'l', 'radio', 'h'], ['hub', 'b', 'radio', 'h'], ['hub', 'k', 'radio', 'h'], ['hub', 't', 'radio', 'h']],
  },
  outbuilding: {
    nodes: [['house', 70, 70, 'hub', 'House'], ['box', 300, 180, 'box', 'Shed switch box'], ['cam', 230, 298, 'camera', 'Shed camera'],
      ['ap', 364, 298, 'wifi', 'Shed Wi-Fi'], ['gate', 70, 298, 'solar', 'Solar gate camera']],
    links: [['house', 'box', 'radio', 'v-late'], ['box', 'cam', 'cable', 'h'], ['box', 'ap', 'cable', 'h'], ['house', 'gate', 'radio']],
  },
  homelab: {
    nodes: [['vpn', 70, 66, 'phone', 'VPN from away'], ['sw', 210, 180, 'switch', 'Lab switch'], ['bat', 350, 66, 'battery', 'Battery backup'],
      ['srv', 100, 298, 'server', 'Servers'], ['sto', 320, 298, 'recorder', 'Storage']],
    links: [['vpn', 'sw', 'away', 'v'], ['bat', 'sw', 'cable', 'v'], ['sw', 'srv', 'cable', 'h'], ['sw', 'sto', 'cable', 'h']],
    notes: [[210, 304, '10 gigabit']],
  },
  business: {
    nodes: [['main', 128, 52, 'internet', 'Main internet'], ['backup', 292, 52, 'internet', 'Backup internet'], ['gw', 210, 180, 'gateway', 'Gateway'],
      ['home', 70, 298, 'sofa', 'Household'], ['work', 210, 298, 'desk', 'Work'], ['guest', 350, 298, 'wifi', 'Visitors']],
    links: [['main', 'gw', 'cable', 'v-late'], ['backup', 'gw', 'away', 'v-late'], ['gw', 'home', 'cable', 'h'], ['gw', 'work'], ['gw', 'guest', 'cable', 'h']],
  },
};

/** A right-angled route between two points, with rounded corners. */
function route([x1, y1], [x2, y2], bend) {
  if (x1 === x2 || y1 === y2) return `M${x1} ${y1}L${x2} ${y2}`;
  const sx = Math.sign(x2 - x1);
  const sy = Math.sign(y2 - y1);
  const r = Math.min(14, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2);
  if (bend?.startsWith('h')) {
    // Down or up first, across, then into the target.
    const mid = y1 + (y2 - y1) * (bend === 'h-late' ? 0.5 : 0.52);
    if (bend === 'h-late') {
      const mx = x1 + (x2 - x1) * 0.55;
      return `M${x1} ${y1}H${mx - sx * r}Q${mx} ${y1} ${mx} ${y1 + sy * r}V${y2 - sy * r}Q${mx} ${y2} ${mx + sx * r} ${y2}H${x2}`;
    }
    return `M${x1} ${y1}V${mid - sy * r}Q${x1} ${mid} ${x1 + sx * r} ${mid}H${x2 - sx * r}Q${x2} ${mid} ${x2} ${mid + sy * r}V${y2}`;
  }
  if (bend === 'v-late') {
    return `M${x1} ${y1}H${x2 - sx * r}Q${x2} ${y1} ${x2} ${y1 + sy * r}V${y2}`;
  }
  const mx = x1 + (x2 - x1) * 0.45;
  return `M${x1} ${y1}H${mx - sx * r}Q${mx} ${y1} ${mx} ${y1 + sy * r}V${y2 - sy * r}Q${mx} ${y2} ${mx + sx * r} ${y2}H${x2}`;
}

function draw({ nodes, links, notes = [] }) {
  const at = Object.fromEntries(nodes.map(([id, x, y]) => [id, [x, y]]));
  const wires = links.map(([from, to, kind = 'cable', bend]) => {
    const d = route(at[from], at[to], bend);
    return `<path class="wire wire--${kind}" d="${d}"/><path class="pulse" d="${d}" pathLength="100"/>`;
  }).join('');
  const tiles = nodes.map(([, x, y, icon, label]) => `<g transform="translate(${x} ${y})">`
    + '<rect class="tile" x="-27" y="-27" width="54" height="54" rx="6"/>'
    + `<path class="glyph" transform="translate(-18 -18) scale(.75)" d="${ICONS[icon]}"/>`
    + `<text y="44">${label}</text></g>`).join('');
  const extra = notes.map(([x, y, text]) => `<text class="note" x="${x}" y="${y}">${text}</text>`).join('');
  return `<svg viewBox="0 0 420 360" aria-hidden="true" focusable="false">${wires}${tiles}${extra}</svg>`;
}

/** The SVG for one job. The service pages have theirs written in at build time. */
export const diagramSvg = (name) => draw(DIAGRAMS[name]);

/** Turns the list of jobs into tabs. Without scripts the jobs simply stack. */
export function initExplorer(root) {
  if (!root) return;
  const list = root.querySelector('.explorer__tabs');
  const tabs = [...list.querySelectorAll('a')];
  const panels = tabs.map((tab) => root.querySelector(tab.getAttribute('href')));
  panels.forEach((panel) => {
    const holder = panel.querySelector('[data-diagram]');
    holder.innerHTML = draw(DIAGRAMS[holder.dataset.diagram]);
  });

  const select = (index, focus = false) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    if (focus) tabs[index].focus();
  };

  list.setAttribute('role', 'tablist');
  tabs.forEach((tab, i) => {
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panels[i].id);
    panels[i].setAttribute('role', 'tabpanel');
    panels[i].setAttribute('aria-labelledby', tab.id);
    tab.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation(); // keep smooth scrolling from jumping to the panel
      select(i);
    });
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
      let next = null;
      if (step) next = (i + step + tabs.length) % tabs.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = tabs.length - 1;
      if (event.key === ' ') next = i;
      if (next === null) return;
      event.preventDefault();
      select(next, true);
    });
  });
  root.classList.add('is-tabbed');
  select(0);

  // Hold the signal along the wires until someone can see it. A diagram shown
  // later by its tab runs it as it appears.
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    root.classList.add('is-live');
  }, { threshold: 0.3 }).observe(root.querySelector('.explorer__panels'));
}

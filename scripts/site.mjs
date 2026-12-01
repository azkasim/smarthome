// Writes the details from config.js into the pages as real text, so search
// engines and link previews see them without running any script. Also writes
// robots.txt and, once a domain is set, sitemap.xml. Safe to run repeatedly.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { diagramSvg } from '../src/diagrams.js';

const context = { window: {} };
runInNewContext(readFileSync('config.js', 'utf8'), context);
const site = context.window.SITE;

const domain = (site.domain || '').replace(/\/+$/, '');
const area = site.area || '';
const email = /@example\.(com|org|net)$/i.test(site.email || '') ? '' : site.email;
const inArea = area ? ` in ${area}` : '';

const PAGES = [
  {
    file: 'index.html',
    path: '/',
    title: area ? `Wi-Fi, security camera and smart home installers in ${area} | ${site.name}` : `Wi-Fi, security camera and smart home installers | ${site.name}`,
    description: `Wi-Fi in every room, cameras that record at home with no monthly recording fee, media servers and smart controls, installed${inArea} and handed over to you.`,
    business: true,
  },
  {
    file: 'wifi-installation.html',
    path: '/wifi-installation.html',
    title: `Wi-Fi installation${inArea} | ${site.name}`,
    description: `Fix Wi-Fi dead spots${inArea}: wired access points placed where you use your devices, all under one network name.`,
  },
  {
    file: 'security-cameras.html',
    path: '/security-cameras.html',
    title: `Security camera installation${inArea} | ${site.name}`,
    description: `Home security cameras${inArea} that record to your own hardware, with no monthly recording fee.`,
  },
  {
    file: 'sheds-and-acreage.html',
    path: '/sheds-and-acreage.html',
    title: `Shed, farm and acreage Wi-Fi and cameras${inArea} | ${site.name}`,
    description: `Wi-Fi, cameras and wired ports in sheds, workshops and gateways away from the house${inArea}.`,
  },
];

const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const address = (path) => (domain ? `${domain}${path}` : '');

function head(page) {
  const url = address(page.path);
  const image = address('/assets/og.jpg') || 'assets/og.jpg';
  const lines = [
    `<title>${escape(page.title)}</title>`,
    `<meta name="description" content="${escape(page.description)}">`,
    '<meta name="theme-color" content="#ffffff">',
    url && `<link rel="canonical" href="${escape(url)}">`,
    `<meta property="og:title" content="${escape(page.title)}">`,
    `<meta property="og:description" content="${escape(page.description)}">`,
    '<meta property="og:type" content="website">',
    url && `<meta property="og:url" content="${escape(url)}">`,
    `<meta property="og:image" content="${escape(image)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
  ];
  // A business that visits customers: a service area, no street address.
  if (page.business && area) {
    const data = {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: site.name,
      description: page.description,
      areaServed: area,
      url: url || undefined,
      image: domain ? image : undefined,
      email: email || undefined,
      telephone: site.phone || undefined,
    };
    lines.push(`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`);
  }
  return lines.filter(Boolean).map((line) => `  ${line}`).join('\n');
}

const TEXT = {
  name: site.name,
  area: area ? `Serving ${area}` : '',
  'area-phrase': inArea,
  replyTime: site.replyTime || '',
  walkthrough: site.walkthrough || '',
  year: String(new Date().getFullYear()),
};

/** Fill every element marked data-site="key", hiding the ones with nothing to say. */
function fillText(html) {
  return html.replace(/<(\w+)([^<>]*?\sdata-site="([\w-]+)"[^<>]*)>[^<]*<\/\1>/g, (match, tag, attributes, key) => {
    if (!(key in TEXT)) return match;
    const kept = attributes.replace(/\s+hidden(?=\s|$)/g, '');
    return `<${tag}${kept}${TEXT[key] ? '' : ' hidden'}>${escape(TEXT[key])}</${tag}>`;
  });
}

function fillLinks(html) {
  const phone = site.phone || '';
  return html
    .replace(/<a data-site-link="email"[^<>]*>[^<]*<\/a>/g, `<a data-site-link="email" href="mailto:${escape(site.email)}">${escape(site.email)}</a>`)
    .replace(/<a data-site-link="phone"[^<>]*>[^<]*<\/a>/g, phone
      ? `<a data-site-link="phone" href="tel:${phone.replace(/[^+\d]/g, '')}">${escape(phone)}</a>`
      : '<a data-site-link="phone" hidden></a>');
}

/** Draw each wiring diagram into its empty box, so these pages need no extra script. */
const fillDiagrams = (html) => html.replace(/(<div[^<>]*\sdata-diagram="(\w+)"[^<>]*>)(?:<svg[\s\S]*?<\/svg>)?<\/div>/g,
  (match, open, key) => `${open}${diagramSvg(key)}</div>`);

for (const page of PAGES) {
  const original = readFileSync(page.file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  let html = original.replace(/\r\n/g, '\n');
  if (!html.includes('<!-- seo:start -->')) throw new Error(`${page.file} is missing the seo:start marker`);
  html = html.replace(/<!-- seo:start -->[\s\S]*?<!-- seo:end -->/, () => `<!-- seo:start -->\n${head(page)}\n  <!-- seo:end -->`);
  html = fillLinks(fillText(html));
  // The home page draws its own diagrams as it loads.
  if (page.path !== '/') html = fillDiagrams(html);
  html = html.replace(/\n/g, eol);
  if (html !== original) writeFileSync(page.file, html);
}

writeFileSync('robots.txt', `User-agent: *\nAllow: /\n${domain ? `Sitemap: ${domain}/sitemap.xml\n` : ''}`);

if (domain) {
  const urls = PAGES.map((page) => `  <url><loc>${escape(address(page.path))}</loc></url>`).join('\n');
  writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
} else if (existsSync('sitemap.xml')) {
  rmSync('sitemap.xml');
}

const missing = [!email && 'email', !domain && 'domain', !area && 'area', !site.formEndpoint && 'formEndpoint'].filter(Boolean);
if (missing.length) console.log(`Still to fill in config.js before launch: ${missing.join(', ')}`);

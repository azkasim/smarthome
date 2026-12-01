# Steadyblue website

A static site with interactive 3D scenes (three.js). No server or database needed.

## View it

Double-click `index.html`.

## Change your business details

Edit `config.js`, then refresh.

| Setting        | What it does                                                          |
| -------------- | --------------------------------------------------------------------- |
| `name`         | Business name shown across the pages                                  |
| `email`        | Where quote requests go (currently a placeholder)                     |
| `phone`        | Shown in the footer when filled in                                    |
| `area`         | The region you take jobs in. Shown in headings, footer and search     |
| `domain`       | Full address of the live site. Needed for the sitemap and previews    |
| `formEndpoint` | Form service URL. While empty, the form opens the visitor's email app |
| `replyTime`    | A reply promise shown beside the form, e.g. when you answer           |
| `walkthrough`  | A line about the walkthrough shown beside the form                    |
| `currency`     | Symbol used for prices                                                |
| `prices`       | `[low, high]` per service and home size. No prices show while empty   |
| `photos`, `reviews`, `licences` | The "Our work" section, hidden while all are empty   |
| `analytics`    | Cookieless visitor counting (Plausible or GoatCounter)                |
| `smoothScroll` | Eased mouse-wheel scrolling. Set to `false` for normal scrolling      |

After changing `name`, `email`, `phone`, `area`, `domain`, `replyTime` or
`walkthrough`, also run `npm run build`. That writes them into the pages as real
text, so search engines and link previews see them.

Until `email` or `formEndpoint` is real, the form tells visitors that nothing was
sent.

### Visitor counting

Events recorded, once per visit: `problem-chosen`, `add-to-plan`, `wifi-compare`,
`scene-tapped`, `price-seen`, `request-sent`. In Plausible, add each as a goal
so it appears in the dashboard. Compare them to see where people drop off.

## Change text or design

- Home page wording: `index.html`
- Service pages: `wifi-installation.html`, `security-cameras.html`, `sheds-and-acreage.html`
- Page titles and search descriptions: `PAGES` in `scripts/site.mjs`
- Colours, type and layout: `styles.css` (colour variables are at the top)
- Starting-kit estimates and price adding: `SIZE`, `startingKit` and `priceRange` in `src/ui.js`
- Wiring diagrams under "What we install": `src/diagrams.js`

## Change the 3D scenes

- House, workshop, cable runs (`cable(...)` calls), camera stops (`SHOTS`), the visitor's walk (`ROUTE`) and lighting scenes (`SCENES`): `src/house.js`
- Tour order: the order of the `step` blocks in `index.html`. Each `data-key` matches a name in `SHOTS`; keep the tabs (`data-step`) in the same order
- Rack: `src/rack.js`
- Wi-Fi coverage map (rooms, walls, device positions, signal model, reveal timing): `src/coverage.js`. The map's starting readings are also written in `index.html`, so update both if you change the plan

Anything in `src/` needs a rebuild:

    npm install
    npm run build      # or: npm run watch

If the house changes noticeably, retake `assets/house.webp` (the still shown while
the 3D view loads).

## Put it online

Upload the `.html` files, `styles.css`, `config.js`, `analytics.js`, `robots.txt`,
`sitemap.xml` (made once `domain` is set) and the `assets` folder to any static
host (Cloudflare Pages, Netlify, GitHub Pages, or ordinary web hosting).

## Check before launch

- [ ] The name is available to register where you trade (domain and business name)
- [ ] Real `email`, `formEndpoint`, `domain` and `area` in `config.js`, then `npm run build`
- [ ] Send a test request from the live site and confirm it arrives
- [ ] Every promise on all four pages matches how you work (Wi-Fi in every room, no recording fee, fire-stopping, cable testing, remote care, solar links, privacy note)
- [ ] Starting-kit estimates and price ranges match what you would actually quote
- [ ] Reviews and photos are real and used with permission
- [ ] Any licence your area requires for cabling or security camera installation
- [ ] Keep the Ubiquiti non-affiliation notice in the footers
- [ ] Retake `assets/og.jpg` if you change the name or the opening section

## Bring people in

These happen off the site, and matter as much as the site does.

1. Set up a Google Business Profile as a service-area business.
2. Ask early customers for a review and permission to photograph the work.
3. Post short screen recordings of the Wi-Fi map clearing and the Movie night scene.
4. Arrange referrals with builders, electricians and real estate agents.
5. Test a small paid search budget once visitor counting works.

After about four weeks, compare visits, problems chosen, prices seen and requests
sent, and fix the biggest drop first.

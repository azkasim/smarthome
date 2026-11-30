# Steadyblue website

A static site with two interactive 3D scenes (three.js). No server or database needed.

## View it

Double-click `index.html`.

## Change your business details

Edit `config.js`, then refresh. No build step.

| Setting        | What it does                                                          |
| -------------- | --------------------------------------------------------------------- |
| `name`         | Business name shown across the page                                   |
| `email`        | Where quote requests go (currently a placeholder)                     |
| `phone`, `area`| Shown in the footer when filled in                                    |
| `formEndpoint` | Form service URL. While empty, the form opens the visitor's email app |
| `smoothScroll` | Eased mouse-wheel scrolling. Set to `false` for normal scrolling      |

When you rename the business, also update the `<title>`, `og:title` and fallback
name text in `index.html`, so search engines and link previews match.

## Change text or design

- Page wording: `index.html`
- Colours, type and layout: `styles.css` (colour variables are at the top)
- Starting-kit estimates in the quote form: `SIZE` and `startingKit` in `src/ui.js`
- Bigger jobs, workmanship standards, handover pack and aftercare wording: `index.html`

## Change the 3D scenes

- House, workshop, cable runs (`cable(...)` calls), camera stops (`SHOTS`), the visitor's walk (`ROUTE`) and lighting scenes (`SCENES`): `src/house.js`
- Rack: `src/rack.js`
- Wi-Fi coverage map (rooms, walls, device positions, signal model): `src/coverage.js`

Anything in `src/` needs a rebuild:

    npm install
    npm run build      # or: npm run watch

## Put it online

Upload `index.html`, `styles.css`, `config.js` and the `assets` folder to any
static host (Cloudflare Pages, Netlify, GitHub Pages, or ordinary web hosting).

## Check before launch

- [ ] The name is available to register where you trade (domain and business name)
- [ ] Real email address in `config.js`, plus a `formEndpoint`
- [ ] Every promise in the process, services, standards, aftercare and questions sections matches how you work (fire-stopping, cable testing, remote care, solar links)
- [ ] Starting-kit estimates match what you would actually quote
- [ ] Any licence your area requires for cabling or security camera installation
- [ ] Keep the Ubiquiti non-affiliation notice in the footer
- [ ] Make the `og:image` address in `index.html` a full URL so link previews show the picture
- [ ] Retake `assets/og.jpg` if you change the name or the opening section
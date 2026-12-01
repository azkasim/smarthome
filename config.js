// Your business details.
// Edit these and refresh the page. After changing name, email, phone, area or
// domain, also run `npm run build` so search engines and link previews match.
window.SITE = {
  // Business name shown across the site.
  name: 'Steadyblue',

  // Where quote requests go. While this ends in @example.com and formEndpoint is
  // empty, the form tells visitors nothing was sent.
  email: 'hello@example.com',

  // Leave phone or area empty ('') to hide them.
  // area is the region you take jobs in, e.g. 'the Waikato' or 'Greater Geelong'.
  phone: '',
  area: '',

  // Full address of the live site, e.g. 'https://www.yourdomain.com'.
  domain: '',

  // A form service URL that accepts a JSON POST (Formspree, Basin, your own
  // server, etc). While empty, the form opens the visitor's email app with the
  // request already written out.
  formEndpoint: '',

  // Promises shown beside the form. Fill in only what you will keep, e.g.
  // replyTime: 'We reply within one working day.'
  // walkthrough: 'The walkthrough is free.'
  replyTime: '',
  walkthrough: '',

  // Price ranges shown with the starting kit: [low, high] for each home size.
  // Include everything the service needs (a switch for cameras, for example).
  // A service with no price is listed as "quoted after the walkthrough".
  // While this is empty, no prices appear anywhere.
  currency: '$',
  prices: {
    // network: { apartment: [0, 0], small: [0, 0], large: [0, 0], estate: [0, 0] },
    // wifi: { apartment: [0, 0], small: [0, 0], large: [0, 0], estate: [0, 0] },
    // cameras: { ... }, media: { ... }, smart: { ... }, outbuilding: { ... }, homelab: { ... },
  },

  // Real proof only. The "Our work" section stays hidden while all three are empty.
  // photos: { src: 'assets/work/rack.jpg', alt: 'Describe the photo', caption: 'Optional' }
  // reviews: { quote: 'Their words', name: 'Their name', place: 'Town' }  (with permission)
  // licences: 'Licence or insurance line'
  photos: [],
  reviews: [],
  licences: [],

  // Visitor counting without cookies. Leave provider empty to switch it off.
  // Plausible:   { provider: 'plausible', script: 'https://plausible.io/js/pa-XXXX.js' }
  // GoatCounter: { provider: 'goatcounter', code: 'yourcode' }
  analytics: { provider: '', script: '', code: '' },

  // Eased scrolling with a mouse wheel. Set to false for the browser's own scrolling.
  smoothScroll: true,
};

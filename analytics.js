// Cookieless visitor counting, switched on in config.js. Used by every page.
(() => {
  const settings = window.SITE?.analytics || {};
  const queue = [];
  const sent = new Set();
  const load = (src, attributes = {}) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    Object.entries(attributes).forEach(([name, value]) => script.setAttribute(name, value));
    document.head.append(script);
    return script;
  };
  let send = () => {};

  if (settings.provider === 'plausible' && settings.script) {
    window.plausible = window.plausible || function plausible() { (window.plausible.q = window.plausible.q || []).push(arguments); };
    window.plausible.init = window.plausible.init || function init(options) { window.plausible.o = options || {}; };
    window.plausible.init();
    load(settings.script);
    send = (name) => window.plausible(name);
  } else if (settings.provider === 'goatcounter' && settings.code) {
    const count = (name) => window.goatcounter.count({ path: name, title: name, event: true });
    send = (name) => (window.goatcounter?.count ? count(name) : queue.push(name));
    load('https://gc.zgo.at/count.js', { 'data-goatcounter': `https://${settings.code}.goatcounter.com/count` })
      .addEventListener('load', () => queue.splice(0).forEach(count));
  }

  /** Records a named action once per visit, so one keen visitor doesn't skew the numbers. */
  window.trackEvent = (name) => {
    if (sent.has(name)) return;
    sent.add(name);
    send(name);
  };
})();

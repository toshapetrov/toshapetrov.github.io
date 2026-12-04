const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'consent.js'), 'utf8');
const hostname = fs.readFileSync(path.join(root, 'CNAME'), 'utf8').trim();
const counterId = hostname === 'toshapetrov.com' ? 114751481 : 102196430;
const key = 'tosha.cookie-consent';
const counter = 'disableYaCounter' + counterId;

function storage() {
  return Object.create({
    getItem(name) { return this[name] ?? null; },
    setItem(name, value) { this[name] = value; },
    removeItem(name) { delete this[name]; },
  });
}

function node(tag) {
  const handlers = {};
  return {
    tag, children: [], hidden: false, attributes: {},
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(name, fn) { handlers[name] = fn; },
    fire(name, event = {}) { handlers[name]?.(event); },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() { this.focused = true; },
    remove() { this.removed = true; },
    getAttribute(name) { return this.attributes[name] ?? null; },
  };
}

function fixture({local = storage(), lang = 'ru', embeds = true} = {}) {
  const session = storage();
  const settings = node('button');
  const embedButton = node('button');
  embedButton.dataset = {loadEmbed: 'TikTok'};
  const placeholder = node('div');
  const notice = node('p');
  placeholder.querySelector = selector => selector === '[data-load-embed]' ? embedButton : notice;
  const iframe = node('iframe');
  iframe.hidden = true;
  iframe.previousElementSibling = placeholder;
  iframe.dataset = {embedSrc: 'https://www.tiktok.com/player/v1/1234'};
  const events = [];
  let reloads = 0;
  let cookies = {'_ym_uid': 'example', theme: 'light'};
  const document = {
    currentScript: {dataset: {counterId: String(counterId), privacyUrl: 'privacy.html'}},
    documentElement: {lang}, body: node('body'), head: node('head'),
    createElement: node,
    get cookie() { return Object.entries(cookies).map(([k, v]) => k + '=' + v).join('; '); },
    set cookie(value) { delete cookies[value.split('=')[0]]; },
    querySelectorAll: selector => selector === '[data-cookie-settings]' ? [settings] : embeds ? [iframe] : [],
    dispatchEvent: event => events.push(event.type),
  };
  const handlers = {};
  const window = {
    localStorage: local, sessionStorage: session,
    addEventListener(name, fn) { handlers[name] = fn; },
  };
  const context = {
    window, document, localStorage: local, Event,
    location: {hostname, pathname: '/en/test.html', reload() { reloads++; }},
  };
  const evaluate = () => vm.runInNewContext(source, context);
  evaluate();
  const banner = document.body.children[0];
  const [message, accept, reject] = banner.children;
  return {document, window, events, local, session, iframe, embedButton, handlers, banner, evaluate, settingsButton: settings,
    accept: () => accept.fire('click'), reject: () => reject.fire('click'),
    settings: () => settings.fire('click', {preventDefault() {}}),
    buttons: [accept.textContent, reject.textContent],
    message: message.children.map(line => line.textContent).join(''),
    closeLabel: reject.getAttribute('aria-label'),
    scripts: () => document.head.children.filter(child => !child.removed),
    reloads: () => reloads,
  };
}

for (const state of ['accepted', 'rejected']) {
  const local = storage();
  const saved = JSON.stringify({state, version: 1, chosenAt: '2026-12-01T12:00:00Z'});
  local[key] = saved;
  const returning = fixture({local});
  assert.equal(returning.banner.hidden, true);
  assert.equal(returning.scripts().length, state === 'accepted' ? 1 : 0);
  assert.equal(local[key], saved);
}

{
  const fresh = fixture();
  assert.equal(fresh.banner.hidden, false);
  assert.deepEqual(fresh.buttons, ['Хорошо', '×']);
  assert.deepEqual(fresh.banner.children.map(node => node.tag), ['p', 'button', 'button']);
  assert.equal(fresh.message, 'Cookie помогают анализировать посещаемость и интерес к работам.');
  assert.equal(fresh.closeLabel, 'Отклонить аналитические cookie');
  assert.equal(fresh.window[counter], true);
  assert.equal(fresh.scripts().length, 0);
  assert.equal(fresh.window.ym, undefined);
  assert.equal(fresh.iframe.src, undefined);
  fresh.embedButton.fire('click');
  assert.match(fresh.iframe.src, /tiktok/);
  assert.equal(fresh.scripts().length, 0);

  fresh.reject();
  assert.equal(fresh.banner.hidden, true);
  assert.equal(fresh.scripts().length, 0);
  const stored = JSON.parse(fresh.local[key]);
  assert.deepEqual(Object.keys(stored).sort(), ['chosenAt', 'state', 'version']);
  assert.equal(stored.state, 'rejected');
  assert.equal(stored.version, 1);
  assert.ok(Number.isFinite(Date.parse(stored.chosenAt)));

  const next = fixture({local: fresh.local, lang: 'en'});
  assert.equal(next.banner.hidden, true);
  assert.deepEqual(next.buttons, ['OK', '×']);
  assert.equal(next.message, 'Cookies help analyse site traffic and interest in the artworks.');
  assert.equal(next.closeLabel, 'Decline analytics cookies');
  next.settings();
  assert.equal(next.banner.hidden, false);
  assert.equal(next.banner.focused, true);
  next.accept();
  assert.equal(next.settingsButton.focused, true);
  next.evaluate();
  next.accept();
  assert.equal(next.scripts().length, 1);
  assert.equal(next.scripts()[0].src, 'https://mc.yandex.ru/metrika/tag.js');
  const [id, method, options] = Array.from(next.window.ym.a[0]);
  assert.equal(id, counterId);
  assert.equal(method, 'init');
  assert.equal(next.window.ym.a.length, 1);
  assert.equal(options.webvisor, true);
  assert.equal(options.trackLinks, true);
  assert.equal(next.window[counter], false);

  const reloaded = fixture({local: next.local, lang: 'zh-Hans'});
  assert.deepEqual(reloaded.buttons, ['好的', '×']);
  assert.equal(reloaded.message, 'Cookie 有助于分析网站访问量及访客对作品的兴趣。');
  assert.equal(reloaded.closeLabel, '拒绝分析类 Cookie');
  assert.equal(reloaded.banner.hidden, true);
  assert.equal(reloaded.scripts().length, 1);
  assert.equal(reloaded.iframe.src, undefined);
  reloaded.local._ym_uid = 'abc';
  reloaded.local.theme = 'light';
  reloaded.session._ym_example = 'abc';
  reloaded.settings();
  reloaded.reject();
  assert.equal(reloaded.window.siteCookieConsent.analyticsAllowed(), false);
  assert.equal(reloaded.window[counter], true);
  assert.equal(reloaded.scripts().length, 0);
  assert.equal(reloaded.local._ym_uid, undefined);
  assert.equal(reloaded.local.theme, 'light');
  assert.equal(reloaded.session._ym_example, undefined);
  assert.equal(reloaded.document.cookie, 'theme=light');
  assert.equal(reloaded.reloads(), 1);
  next.handlers.storage({key});
  assert.equal(next.window[counter], true);
  assert.equal(next.reloads(), 1);
  assert.equal(fixture({local: reloaded.local}).scripts().length, 0);

  reloaded.local[key] = JSON.stringify({...stored, version: 0, state: 'accepted'});
  const outdated = fixture({local: reloaded.local});
  assert.equal(outdated.banner.hidden, false);
  assert.equal(outdated.scripts().length, 0);
}
console.log('Consent, storage, refresh, locale, initialization, embed separation, and revocation passed.');

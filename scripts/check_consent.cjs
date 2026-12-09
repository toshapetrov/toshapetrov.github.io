const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'consent.js'), 'utf8');
const hostname = fs.readFileSync(path.join(root, 'CNAME'), 'utf8').trim();
const counterId = hostname === 'toshapetrov.com' ? 114751481 : 102196430;
const key = 'tosha.cookie-notice-dismissed';
const legacy = 'tosha.cookie-consent';
const disable = 'disableYaCounter' + counterId;

function node(tag) {
  const handlers = {};
  const attributes = {};
  return {
    tag, children: [], hidden: false,
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(name, fn) { handlers[name] = fn; },
    fire(name, event = {}) { handlers[name]?.(event); },
    setAttribute(name, value) { attributes[name] = value; },
    getAttribute(name) { return attributes[name]; },
    focus() { this.focused = true; },
  };
}

function fixture({local = new Map(), lang = 'ru', optOut, blockedStorage = false} = {}) {
  const frames = ['TikTok', 'Google Docs'].map(provider => {
    const button = node('button');
    button.dataset = {loadEmbed: provider};
    button.hidden = true;
    const notice = node('p');
    const placeholder = node('div');
    placeholder.querySelector = selector => selector === '[data-load-embed]' ? button : notice;
    const frame = node('iframe');
    frame.hidden = true;
    frame.previousElementSibling = placeholder;
    frame.dataset = {embedSrc: provider === 'TikTok' ? 'https://www.tiktok.com/player/v1/1234' : 'https://docs.google.com/example'};
    return {frame, button, notice, placeholder};
  });
  const handlers = {};
  const window = {addEventListener(name, fn) { handlers[name] = fn; }};
  if (optOut !== undefined) window[disable] = optOut;
  const document = {
    currentScript: {dataset: {counterId: String(counterId)}},
    documentElement: {lang}, body: node('body'), head: node('head'),
    referrer: 'https://example.test/',
    createElement: node,
    get cookie() { throw Error('Notice must not touch cookie'); },
    set cookie(_) { throw Error('Notice must not touch cookie'); },
    querySelector: () => null,
    querySelectorAll: selector => selector === 'iframe[data-embed-src]' ? frames.map(({frame}) => frame) : [],
  };
  const location = new URL('https://' + hostname + '/links.html');
  const storage = {
    getItem(name) {
      assert.equal(name, key);
      if (blockedStorage) throw Error('Storage disabled');
      return local.get(name) ?? null;
    },
    setItem(name, value) {
      assert.equal(name, key);
      if (blockedStorage) throw Error('Storage disabled');
      local.set(name, value);
    },
  };
  const context = {window, document, localStorage: storage, location};
  const evaluate = () => vm.runInNewContext(source, context);
  evaluate();
  const [banner] = document.body.children;
  const [message, ok, close] = banner.children;
  return {banner, local, frames, handlers, document, window, location, evaluate, ok, close,
    message: message.children.map(line => line.textContent).join('')};
}

for (const [lang, message, button, label] of [
  ['ru', 'Сайт использует cookie для анализа посещаемости и интереса к работам.', 'Хорошо', 'Закрыть уведомление о cookie'],
  ['en', 'This site uses cookies to measure traffic and interest in the artworks.', 'OK', 'Close cookie notice'],
  ['zh-Hans', '本站使用 Cookie 分析访问量及访客对作品的兴趣。', '好的', '关闭 Cookie 提示'],
]) {
  for (const [action, oldState] of [['ok', 'accepted'], ['close', 'rejected']]) {
    const local = new Map([[legacy, JSON.stringify({state: oldState, version: 1})], ['_ym_uid', 'existing']]);
    const old = local.get(legacy);
    const fresh = fixture({lang, local});
    assert.equal(fresh.banner.hidden, false);
    assert.deepEqual(fresh.banner.children.map(n => n.tag), ['p', 'button', 'button']);
    assert.equal(fresh.message, message);
    assert.equal(fresh.ok.textContent, button);
    assert.equal(fresh.close.getAttribute('aria-label'), label);
    assert.equal(fresh.close.textContent, '×');
    assert.equal(local.has(key), false);
    const [id, method, options] = fresh.window.ym.a[0];
    assert.equal(id, counterId);
    assert.equal(method, 'init');
    const expected = {clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: true};
    if (counterId === 114751481) Object.assign(expected, {
      ssr: true, ecommerce: 'dataLayer', referrer: fresh.document.referrer, url: fresh.location.href,
    });
    assert.deepEqual({...options}, expected);
    assert.equal(fresh.document.head.children[0].src, 'https://mc.yandex.ru/metrika/tag.js');
    assert.equal(fresh.document.head.children[0].async, true);
    for (const embed of fresh.frames) {
      assert.equal(embed.frame.src, undefined);
      assert.equal(embed.button.hidden, false);
      embed.button.fire('click');
      assert.equal(embed.frame.src, embed.frame.dataset.embedSrc);
      assert.equal(embed.placeholder.hidden, true);
    }

    fresh[action].fire('click');
    fresh.evaluate();
    assert.equal(fresh.banner.hidden, true);
    assert.equal(local.get(key), '1');
    assert.equal(local.get(legacy), old);
    assert.equal(local.get('_ym_uid'), 'existing');
    assert.equal(fresh.window[disable], undefined);
    assert.equal(fresh.window.ym.a.length, 1);
    assert.equal(fresh.document.head.children.length, 1);
    assert.equal(fresh.document.body.children.length, 1);
    const next = fixture({lang, local});
    assert.equal(next.banner.hidden, true);
    assert.equal(next.window.ym.a.length, 1);
  }
}

{
  const blocked = fixture({optOut: true});
  assert.equal(blocked.window[disable], true);
  assert.equal(blocked.window.ym, undefined);
  assert.equal(blocked.document.head.children.length, 0);
  blocked.close.fire('click');
  assert.equal(blocked.window[disable], true);
  assert.equal(blocked.banner.hidden, true);

  const storageDisabled = fixture({blockedStorage: true});
  assert.equal(storageDisabled.banner.hidden, false);
  assert.equal(storageDisabled.window.ym.a.length, 1);
  storageDisabled.ok.fire('click');
  assert.equal(storageDisabled.banner.hidden, true);

  const local = new Map();
  const other = fixture({local});
  fixture({local}).close.fire('click');
  other.handlers.storage({key});
  assert.equal(other.banner.hidden, true);
  assert.equal(other.window.ym.a.length, 1);
}
console.log(hostname + ': cookie notice, init, counter options, opt-out, legacy storage and embedded content passed.');

(() => {
  'use strict';

  const script = document.currentScript;
  const counter = Number(script.dataset.counterId);
  if (!counter || window.siteCookieConsent) return;

  const key = 'tosha.cookie-consent';
  const version = 1;
  const disable = 'disableYaCounter' + counter;
  const copy = {
    ru: ['Файлы cookie', 'Я использую Яндекс Метрику, чтобы понимать, как посетители взаимодействуют с сайтом и моими работами.', 'Политика конфиденциальности', 'Принять', 'Отклонить', 'Загрузить', 'При загрузке откроется сторонний сервис. Он может использовать свои cookie.'],
    en: ['Cookies', 'I use Yandex Metrica to understand how visitors interact with the site and my work.', 'Privacy Policy', 'Accept', 'Reject', 'Load', 'Loading connects to a third-party service that may use its own cookies.'],
    zh: ['Cookie 设置', '我使用 Yandex Metrica 了解访客如何与网站和我的作品互动。', '隐私政策', '接受', '拒绝', '加载', '加载后将连接第三方服务，该服务可能使用自己的 Cookie。'],
  }[document.documentElement.lang.split('-')[0]];

  function readChoice() {
    try {
      const choice = JSON.parse(localStorage.getItem(key));
      if (choice?.version === version && Number.isFinite(Date.parse(choice.chosenAt)) &&
          ['accepted', 'rejected'].includes(choice.state)) return choice.state;
    } catch { /* Storage may be disabled. */ }
    return 'unknown';
  }

  let state = readChoice();
  let started = false;
  let metricaScript;
  let opener;
  window[disable] = state !== 'accepted';
  window.siteCookieConsent = Object.freeze({ analyticsAllowed: () => state === 'accepted' });

  function startMetrica() {
    if (started || state !== 'accepted') return;
    started = true;
    window[disable] = false;
    window.ym = window.ym || function () { (window.ym.a ||= []).push(arguments); };
    window.ym.l = Date.now();
    window.ym(counter, 'init', {clickmap: true, trackLinks: true, accurateTrackBounce: true, webvisor: true});
    metricaScript = document.createElement('script');
    metricaScript.async = true;
    metricaScript.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.append(metricaScript);
  }

  function clearMetricaStorage() {
    // Limit deletion to the Metrica namespace on this origin.
    for (const storageName of ['localStorage', 'sessionStorage']) {
      try {
        const storage = window[storageName];
        for (const name of Object.keys(storage)) if (/^_ym_/.test(name)) storage.removeItem(name);
      } catch { /* Storage may be disabled. */ }
    }
    const names = document.cookie.split(';').map(part => part.trim().split('=')[0])
      .filter(name => /^_ym_[a-z\d_]+$/i.test(name));
    const segments = location.pathname.split('/').slice(1);
    const paths = ['/', location.pathname];
    for (let i = 1; i < segments.length; i++) {
      const path = '/' + segments.slice(0, i).join('/');
      paths.push(path, path + '/');
    }
    const site = location.hostname.replace(/^www\./, '');
    const domains = ['', '; Domain=' + location.hostname];
    if (site !== location.hostname) domains.push('; Domain=' + site);
    for (const name of names) {
      for (const path of new Set(paths)) {
        for (const domain of domains) {
          document.cookie = name + '=; Max-Age=0; Path=' + path + domain;
        }
      }
    }
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  const banner = element('section');
  banner.className = 'cookie-banner';
  banner.hidden = true;
  banner.setAttribute('aria-labelledby', 'cookie-banner-title');
  banner.tabIndex = -1;
  const heading = element('h2', copy[0]);
  heading.id = 'cookie-banner-title';
  const privacy = element('a', copy[2]);
  privacy.href = script.dataset.privacyUrl;
  const actions = element('div');
  actions.className = 'cookie-actions';
  const accept = element('button', copy[3]);
  const reject = element('button', copy[4]);
  accept.type = reject.type = 'button';
  actions.append(accept, reject);
  banner.append(heading, element('p', copy[1]), privacy, actions);
  document.body.append(banner);

  function update(choice) {
    state = choice;
    window[disable] = state !== 'accepted';
    banner.hidden = state !== 'unknown';
    if (state === 'accepted') {
      document.dispatchEvent(new Event('site:analytics-consent'));
      startMetrica();
    } else {
      clearMetricaStorage();
      if (started) {
        metricaScript?.remove();
        if (window.ym?.a) window.ym.a.length = 0;
        // A fresh document has no tag or active Webvisor observers.
        // Reload only if the stored preference will not restart the tag.
        if (readChoice() !== 'accepted') location.reload();
      }
    }
  }

  function choose(choice) {
    try {
      localStorage.setItem(key, JSON.stringify({state: choice, version, chosenAt: new Date().toISOString()}));
    } catch {
      if (choice === 'rejected') {
        try { localStorage.removeItem(key); } catch { /* Use the current document state. */ }
      }
    }
    update(choice);
    opener?.focus();
  }

  accept.addEventListener('click', () => choose('accepted'));
  reject.addEventListener('click', () => choose('rejected'));
  document.querySelectorAll('[data-cookie-settings]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      opener = link;
      banner.hidden = false;
      banner.focus();
    });
  });
  document.querySelectorAll('iframe[data-embed-src]').forEach(frame => {
    const placeholder = frame.previousElementSibling;
    const button = placeholder.querySelector('[data-load-embed]');
    if (!button) return;
    const provider = button.dataset.loadEmbed;
    button.textContent = copy[5] + ' ' + provider;
    placeholder.querySelector('[data-embed-notice]').textContent = copy[6];
    button.hidden = false;
    button.addEventListener('click', () => {
      frame.src = frame.dataset.embedSrc;
      frame.hidden = false;
      placeholder.hidden = true;
      frame.focus();
    }, {once: true});
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      const choice = readChoice();
      if (choice !== state) update(choice);
    }
  });
  window.addEventListener('pageshow', event => {
    const choice = readChoice();
    if (event.persisted && choice !== state) update(choice);
  });
  if (state === 'accepted') startMetrica();
  else {
    clearMetricaStorage();
    banner.hidden = false;
    if (state === 'rejected') banner.hidden = true;
  }
})();

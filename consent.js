(() => {
  'use strict';

  const script = document.currentScript;
  const counter = Number(script.dataset.counterId);
  if (!counter || window.siteCookieConsent) return;

  const key = 'tosha.cookie-consent';
  const version = 1;
  const disable = 'disableYaCounter' + counter;
  const copy = {
    ru: {
      lines: ['Cookie помогают анализировать', 'посещаемость и интерес к работам.'],
      separator: ' ', accept: 'Хорошо', reject: 'Отклонить аналитические cookie',
      load: 'Загрузить', tiktokPlay: 'Смотреть видео', tiktokNotice: 'Плеер TikTok может использовать cookie.', embedNotice: 'При загрузке откроется сторонний сервис. Он может использовать свои cookie.',
    },
    en: {
      lines: ['Cookies help analyse site traffic', 'and interest in the artworks.'],
      separator: ' ', accept: 'OK', reject: 'Decline analytics cookies',
      load: 'Load', tiktokPlay: 'Play video', tiktokNotice: 'The TikTok player may use cookies.', embedNotice: 'Loading connects to a third-party service that may use its own cookies.',
    },
    zh: {
      lines: ['Cookie 有助于分析网站访问量', '及访客对作品的兴趣。'],
      separator: '', accept: '好的', reject: '拒绝分析类 Cookie',
      load: '加载', tiktokPlay: '播放视频', tiktokNotice: 'TikTok 播放器可能使用 Cookie。', embedNotice: '加载后将连接第三方服务，该服务可能使用自己的 Cookie。',
    },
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
  banner.setAttribute('aria-labelledby', 'cookie-banner-message');
  banner.tabIndex = -1;
  const message = element('p');
  message.id = 'cookie-banner-message';
  const [firstLine, secondLine] = copy.lines;
  message.append(element('span', firstLine), element('span', copy.separator + secondLine));
  const accept = element('button', copy.accept);
  accept.className = 'cookie-accept';
  const reject = element('button', '×');
  reject.className = 'cookie-close';
  reject.setAttribute('aria-label', copy.reject);
  accept.type = reject.type = 'button';
  banner.append(message, accept, reject);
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
    const isTikTok = provider === 'TikTok';
    button.textContent = isTikTok ? copy.tiktokPlay : copy.load + ' ' + provider;
    placeholder.querySelector('[data-embed-notice]').textContent = isTikTok ? copy.tiktokNotice : copy.embedNotice;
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

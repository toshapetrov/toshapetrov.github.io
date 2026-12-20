(() => {
  'use strict';

  const script = document.currentScript;
  const counter = Number(script.dataset.counterId);
  if (!counter || window.__cookieNoticeLoaded) return;

  window.__cookieNoticeLoaded = true;

  const key = 'tosha.cookie-notice-dismissed';
  const disable = 'disableYaCounter' + counter;
  const copy = {
    ru: {
      lines: ['Сайт использует cookie для анализа', 'посещаемости и интереса к работам.'],
      separator: ' ', ok: 'Хорошо', close: 'Закрыть уведомление о cookie',
      load: 'Загрузить', tiktokPlay: 'Смотреть видео', tiktokNotice: 'Плеер TikTok может использовать cookie.', embedNotice: 'При загрузке откроется сторонний сервис. Он может использовать свои cookie.',
    },
    en: {
      lines: ['This site uses cookies to measure', 'traffic and interest in the artworks.'],
      separator: ' ', ok: 'OK', close: 'Close cookie notice',
      load: 'Load', tiktokPlay: 'Play video', tiktokNotice: 'The TikTok player may use cookies.', embedNotice: 'Loading connects to a third-party service that may use its own cookies.',
    },
    zh: {
      lines: ['本站使用 Cookie 分析访问量', '及访客对作品的兴趣。'],
      separator: '', ok: '好的', close: '关闭 Cookie 提示',
      load: '加载', tiktokPlay: '播放视频', tiktokNotice: 'TikTok 播放器可能使用 Cookie。', embedNotice: '加载后将连接第三方服务，该服务可能使用自己的 Cookie。',
    },
  }[document.documentElement.lang.split('-')[0]];

  function dismissed() {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  function startMetrica() {
    if (window[disable] === true) return;
    if (typeof window.ym !== 'function') {
      window.ym = function () { (window.ym.a ||= []).push(arguments); };
      window.ym.l = Date.now();
    }
    window.ym(counter, 'init', {clickmap: !location.pathname.startsWith('/room/') && !location.pathname.endsWith('/notes.html'), trackLinks: true, accurateTrackBounce: true, webvisor: !location.pathname.startsWith('/room/') && !location.pathname.endsWith('/notes.html')});
    const url = 'https://mc.yandex.ru/metrika/tag.js';
    if (document.querySelector(`script[src="${url}"]`)) return;
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = url;
    document.head.append(tag);
  }

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  startMetrica();

  const banner = element('section');
  banner.className = 'cookie-banner';
  banner.hidden = dismissed();
  banner.setAttribute('aria-labelledby', 'cookie-banner-message');
  const message = element('p');
  message.id = 'cookie-banner-message';
  const [firstLine, secondLine] = copy.lines;
  message.append(element('span', firstLine), element('span', copy.separator + secondLine));
  const ok = element('button', copy.ok);
  ok.className = 'cookie-accept';
  const close = element('button', '×');
  close.className = 'cookie-close';
  close.setAttribute('aria-label', copy.close);
  ok.type = close.type = 'button';
  banner.append(message, ok, close);
  document.body.append(banner);

  function dismiss() {
    banner.hidden = true;
    try {
      localStorage.setItem(key, '1');
    } catch { /* The notice stays closed in this document. */ }
  }

  ok.addEventListener('click', dismiss);
  close.addEventListener('click', dismiss);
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
    if ((event.key === key || event.key === null) && dismissed()) banner.hidden = true;
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && dismissed()) banner.hidden = true;
  });
})();

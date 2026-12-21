(() => {
  'use strict';

  const counterId = Number(document.currentScript?.dataset.counterId);
  if (!counterId || window.__artworkAnalyticsLoaded) return;
  window.__artworkAnalyticsLoaded = true;

  const pagePath = location.pathname;
  const language = document.documentElement.lang;
  const route = path => path.replace(/^\/(?:ru|en|zh)(?=\/|$)/, '').replace(/\/index\.html$/, '/').replace(/^$/, '/');
  const currentRoute = route(pagePath);
  const ownHosts = new Set([location.hostname, 'toshapetrov.ru', 'toshapetrov.com',
    'www.toshapetrov.ru', 'www.toshapetrov.com', 'toshapetrov.github.io', 'stlaurentjr.ru', 'www.stlaurentjr.ru']);
  const socialDomains = ['t.me', 'telegram.me', 'instagram.com', 'facebook.com', 'vk.com',
    'twitter.com', 'x.com', 'tiktok.com', 'youtube.com', 'youtu.be', 'vimeo.com',
    'linkedin.com', 'whatsapp.com', 'discord.com', 'threads.net', 'ok.ru'];

  function parseURL(value) {
    if (!value) return null;
    try {
      const url = new URL(value, document.baseURI);
      return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  const text = node => node?.textContent.trim().replace(/\s+/g, ' ') || undefined;
  const pageType = currentRoute.startsWith('/videos/') ? 'watch'
    : /^\/(?:exhibitions\/|performans-muhi-2026\.html$)/.test(currentRoute) ? 'project'
    : currentRoute === '/press.html' ? 'press'
    : currentRoute === '/' ? 'home'
    : currentRoute.slice(1).replace(/\.html$/, '');

  const watchProject = pageType === 'watch' && [...document.querySelectorAll('main a[href]')]
    .map(link => parseURL(link.href))
    .find(url => url && ownHosts.has(url.hostname) && route(url.pathname).startsWith('/exhibitions/'));
  const projectPath = pageType === 'project' ? currentRoute : watchProject && route(watchProject.pathname);
  const projectTitle = pageType === 'project' ? text(document.querySelector('main h1')) : undefined;

  function project(element) {
    return {
      project_id: element.closest('[data-project-id]')?.dataset.projectId ||
        (projectPath ? projectPath.split('/').pop().replace(/\.html$/, '') : undefined),
      project_title: element.closest('[data-project-title]')?.dataset.projectTitle || projectTitle,
    };
  }

  const enabled = () => window['disableYaCounter' + counterId] !== true && typeof window.ym === 'function';

  function send(name, params) {
    if (!enabled()) return;
    const payload = { page_path: pagePath, language, ...params };
    for (const key of Object.keys(payload)) {
      if (payload[key] === undefined || (payload[key] === '' && key !== 'link_label')) delete payload[key];
    }
    try {
      window.ym(counterId, 'reachGoal', name, payload);
    } catch {
      // Analytics is optional, including when a blocker intercepts the counter.
    }
  }

  if (currentRoute === '/exhibitions.html') {
    const source = language.startsWith('zh') ? 'zh' : language === 'ru' ? 'ru' : 'en';
    const params = {entry_source:'secret', ui_language:source === 'zh' ? 'en' : source, source_language:source};
    window.addEventListener('room:discover', () => send('room_discover', params), {once:true});
    window.addEventListener('room:enter', () => send('room_enter', params));
  }
  if (currentRoute === '/room/') {
    let progress = 0, completed = false, started = false;
    function context(data) {
      return {
        entry_source: ['secret','reload'].includes(data.entry_source) ? data.entry_source : 'direct',
        ui_language: data.ui_language === 'en' ? 'en' : 'ru',
        source_language: ['en','ru','zh'].includes(data.source_language) ? data.source_language : undefined
      };
    }
    window.addEventListener('room:ready', ({detail}) => {
      started = true;
      const params = context(detail);
      if (params.entry_source === 'secret' && Number.isSafeInteger(detail.elapsed_ms) && detail.elapsed_ms >= 0)
        params.elapsed_ms = detail.elapsed_ms;
      send('room_ready', params);
    }, {once:true});
    window.addEventListener('room:state', ({detail}) => {
      const {from,to} = detail;
      if (!started || !/^R0[0-4]$/.test(from) || !/^R0[0-4]$/.test(to) || from === to) return;
      send('room_state', {...context(detail),from,to});
      if (completed) return;
      if (from === 'R0'+progress && to === 'R0'+((progress+1)%5)) progress++;
      else progress = from === 'R00' && to === 'R01' ? 1 : 0;
      if (progress === 5) {
        completed = true;
        send('room_complete', context(detail));
      }
    });
    window.addEventListener('room:exit', ({detail}) => send('room_exit',context(detail)));
  }

  const externalCategories = new Set(['media', 'collaborator', 'institution', 'festival', 'organizer', 'source', 'other']);

  function trackExternal(event, link, url, social, details) {
    if (['/contact.html', '/links.html'].includes(currentRoute) ||
        (event.type === 'click' && event.button > 0) ||
        link.closest('.language-nav') ||
        link.hasAttribute('data-external-link-ignore') ||
        /[.](?:avif|gif|jpe?g|png|svg|webp|mp4|webm|mov|m3u8)$/i.test(url.pathname) ||
        ((social || url.hostname === 'civitai.com') &&
         /(?:^|\/)(?:@?stlaurentjr|@?toshapetrov_tut)(?:\/|$)/i.test(url.pathname))) return;
    const category = link.dataset.linkCategory;
    send('external_link_click', {
      language: undefined,
      page_language: language,
      project_id: project(link).project_id,
      link_category: externalCategories.has(category) ? category : pageType === 'press' ? 'media' : 'other',
      link_domain: url.hostname,
      link_url: details,
      link_label: text(link) || link.getAttribute('aria-label') || link.querySelector('img')?.alt ||
        link.getAttribute('title') || '',
    });
  }

  const related = document.querySelector('.bakst-related');
  if (related && !related.hidden && typeof IntersectionObserver === 'function') {
    let timer;
    function cancel() {
      clearTimeout(timer);
      timer = undefined;
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (document.hidden || !entry.isIntersecting || entry.intersectionRatio < 0.25) {
          cancel();
        } else if (timer === undefined) {
          timer = setTimeout(recordView, 1000);
        }
      }
    }, {threshold: 0.25});

    function recordView() {
      timer = undefined;
      if (document.hidden || related.hidden || !related.isConnected) return;
      const rect = related.getBoundingClientRect();
      const width = Math.min(rect.right, innerWidth) - Math.max(rect.left, 0);
      const height = Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0);
      if (width <= 0 || height <= 0 || width * height < rect.width * rect.height * 0.25) return;
      observer.disconnect();
      document.removeEventListener('visibilitychange', watch);
      send('related_work_view', {source: related.querySelector('a').dataset.source, language});
    }

    function watch() {
      cancel();
      observer.disconnect();
      if (!document.hidden) observer.observe(related);
    }
    document.addEventListener('visibilitychange', watch);
    watch();
  }

  function handleLink(event) {
    if (!enabled()) return;
    if (event.defaultPrevented || (event.type === 'auxclick' && event.button !== 1)) return;
    const link = event.target.closest?.('a[href], [data-image-open]');
    if (!link) return;
    if (related && !related.hidden && link.dataset.destination && related.contains(link)) {
      if (event.type === 'click' && event.button === 0) {
        const {source, destination, position} = link.dataset;
        send('related_work_click', {source, destination, position: Number(position), language});
      }
      return;
    }
    const url = parseURL(link.dataset.imageOpen || link.href);
    if (!url) return;
    const pdf = /^\/downloads\/(tosha-petrov-(cv|portfolio)-(ru|en)\.pdf)$/.exec(url.pathname);
    if (pdf && url.origin === location.origin && link.dataset.documentVersion) {
      const placement = {'/contact.html': 'contact', '/art-statement.html': 'art_statement',
        '/portfolio.html': 'portfolio'}[currentRoute];
      if (placement && !(event.type === 'click' && event.button > 0)) {
        const [ , filename, type, documentLanguage] = pdf;
        send(type + '_pdf_click', {
          language: undefined,
          document_type: type,
          document_language: documentLanguage,
          document_version: link.dataset.documentVersion,
          document_action: link.hasAttribute('download') ? 'download' : 'open',
          document_filename: filename,
          document_url: url.origin + url.pathname,
          page_language: language,
          link_placement: placement,
        });
      }
      return;
    }
    if (link.closest('.language-nav') && link.hreflang &&
        !link.hasAttribute('aria-current') && link.hreflang !== language) {
      send('language_switch', {
        from_language: language, to_language: link.hreflang,
        destination_path: url.pathname, destination_host: url.host,
        destination_type: currentRoute !== '/' && route(url.pathname) === '/' ? 'language_home' : 'translation',
      });
      return;
    }

    if (link.dataset.imageOpen || (ownHosts.has(url.hostname) && /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(url.pathname))) {
      send('image_open', {
        ...project(link), image_id: url.pathname,
        image_title: link.dataset.imageTitle || text(link.closest('figure')?.querySelector('figcaption')) ||
          link.querySelector('img')?.alt || link.getAttribute('aria-label') || text(link),
      });
      return;
    }

    if (ownHosts.has(url.hostname) || link.hasAttribute('download')) return;
    const social = socialDomains.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain));
    const details = url.origin + url.pathname;
    trackExternal(event, link, url, social, details);
    if (pageType === 'press' && !social) {
      send('press_outbound', {
        publication_title: text(link), publication_domain: url.hostname, destination_url: details,
      });
    } else if (projectPath && pageType === 'project' && link.closest('main') &&
               (!social || link.hasAttribute('data-project-source'))) {
      send('project_source', {
        ...project(link), source_title: text(link), source_domain: url.hostname, destination_url: details,
      });
    }
  }

  document.addEventListener('click', handleLink);
  document.addEventListener('auxclick', handleLink);

  const states = new WeakMap();
  const sentByVideo = new Map();
  let structuredVideos;
  function videoSchema(url) {
    if (!structuredVideos) {
      structuredVideos = new Map();
      for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const schema = JSON.parse(script.textContent);
          for (const item of schema['@graph'] || [schema]) {
            if (item['@type'] !== 'VideoObject') continue;
            const source = parseURL(item.contentUrl || item.embedUrl);
            if (source) structuredVideos.set(source.origin + source.pathname, item);
          }
        } catch {
          // A malformed structured data block should not prevent analytics.
        }
      }
    }
    return structuredVideos.get(url.origin + url.pathname);
  }

  function videoState(element, url, playerType) {
    if (states.has(element)) return states.get(element);
    const id = element.dataset.videoId || (playerType === 'tiktok'
      ? 'tiktok:' + url.pathname.split('/').pop()
      : ownHosts.has(url.hostname) ? url.pathname : url.origin + url.pathname);
    if (!sentByVideo.has(id)) sentByVideo.set(id, new Set());
    const schema = videoSchema(url);
    const isoDuration = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(schema?.duration || '');
    const seconds = isoDuration && (Number(isoDuration[1] || 0) * 3600 +
      Number(isoDuration[2] || 0) * 60 + Number(isoDuration[3] || 0));
    const state = {
      metadata: {
        ...project(element), video_id: id, player_type: playerType, page_type: pageType,
        video_type: element.dataset.videoType || (pageType === 'watch' ? 'artwork' : 'unknown'),
        video_title: element.dataset.videoTitle ||
          (pageType === 'watch' ? text(document.querySelector('main h1')) : undefined) ||
          schema?.name || element.getAttribute('aria-label') || element.title ||
          text(element.closest('figure')?.querySelector('figcaption')),
      },
      sent: sentByVideo.get(id),
      started: false,
      progress: playerType === 'html5' ? 0 : undefined,
      duration: seconds || undefined,
      lastTime: undefined,
    };
    states.set(element, state);
    return state;
  }

  function videoGoal(state, name) {
    if (!enabled() || state.sent.has(name)) return;
    state.sent.add(name);
    send(name, {
      ...state.metadata, video_duration: state.duration,
      video_progress: state.progress === undefined ? undefined : Math.floor(state.progress + 1e-8),
    });
  }

  function nativeState(video) {
    if (!video.matches('video') || video.autoplay || video.closest('[data-analytics-ignore]')) return null;
    const known = states.get(video);
    if (known) {
      if (Number.isFinite(video.duration) && video.duration > 0) known.duration = video.duration;
      return known;
    }
    const url = parseURL(video.currentSrc || video.getAttribute('src') || video.querySelector('source[src]')?.src);
    if (!url) return null;
    const state = videoState(video, url, 'html5');
    if (Number.isFinite(video.duration) && video.duration > 0) state.duration = video.duration;
    return state;
  }

  function measure(video, state, reachedEnd) {
    if (!state.duration) return;
    const ranges = video.played;
    let covered = 0;
    let end = 0;
    // TimeRanges is normalized by the browser. The previous end also guards against overlap.
    for (let i = 0; i < ranges.length; i++) {
      const nextEnd = Math.min(state.duration, ranges.end(i));
      const start = Math.max(0, end, ranges.start(i));
      covered += Math.max(0, nextEnd - start);
      end = Math.max(end, nextEnd);
    }
    state.progress = Math.max(0, Math.min(100, 100 * covered / state.duration));
    for (const mark of [25, 50, 75, 90]) {
      if (state.progress + 1e-8 >= mark) videoGoal(state, 'video_' + mark);
    }
    if (reachedEnd && state.progress >= 95) videoGoal(state, 'video_complete');
  }

  function handleNative(event) {
    const video = event.target;
    if (!video.matches?.('video')) return;
    if (event.type === 'emptied') {
      states.delete(video);
      return;
    }
    if (!enabled()) return;
    const state = nativeState(video);
    if (!state) return;
    if (event.type === 'playing') {
      state.started = true;
      videoGoal(state, 'video_play');
    }
    if (event.type === 'webkitbeginfullscreen') videoGoal(state, 'video_fullscreen');
    if (event.type === 'seeking') {
      // A seek invalidates loop detection but does not erase the browser's played intervals.
      // Some browsers implement automatic looping as a seek and omit the ended event.
      const looped = video.loop && video.currentTime < 0.25 && state.duration &&
        state.lastTime >= state.duration - Math.min(1, state.duration / 4) &&
        video.played.length && video.played.end(video.played.length - 1) >= state.duration - 0.05;
      if (looped && state.started) measure(video, state, true);
      state.lastTime = undefined;
    } else if (state.started && !video.seeking) {
      const wrapped = video.loop && video.currentTime < state.lastTime &&
        state.lastTime >= state.duration - Math.min(1, state.duration / 4);
      measure(video, state, event.type === 'ended' || wrapped);
      state.lastTime = video.currentTime;
    }
  }

  for (const name of ['playing', 'timeupdate', 'pause', 'seeking', 'seeked', 'ended', 'emptied', 'webkitbeginfullscreen']) {
    document.addEventListener(name, handleNative, true);
  }

  const tikTok = new Map();
  for (const frame of document.querySelectorAll('iframe[src], iframe[data-embed-src]')) {
    const url = parseURL(frame.dataset.embedSrc || frame.src);
    if (url?.origin !== 'https://www.tiktok.com' || !/^\/player\/v1\/\d+\/?$/.test(url.pathname) ||
        url.searchParams.get('autoplay') === '1' || frame.closest('[data-analytics-ignore]')) continue;
    tikTok.set(frame, videoState(frame, url, 'tiktok'));
  }

  if (tikTok.size) window.addEventListener('message', event => {
    const data = event.data;
    if (!enabled() || event.origin !== 'https://www.tiktok.com' || data?.['x-tiktok-player'] !== true) return;
    for (const [frame, state] of tikTok) {
      if (event.source !== frame.contentWindow || frame.hidden) continue;
      if (data.type === 'onCurrentTime' && Number.isFinite(data.value?.duration) && data.value.duration > 0) {
        state.duration = data.value.duration;
      }
      if (data.type === 'onStateChange' && data.value === 1) {
        state.started = true;
        videoGoal(state, 'video_play');
      }
    }
  });

  function fullscreen() {
    if (!enabled()) return;
    const element = document.fullscreenElement || document.webkitFullscreenElement;
    if (!element) return;
    let state = element.matches('video') ? nativeState(element) : tikTok.get(element);
    if (!state) {
      const playing = [...element.querySelectorAll('video')].filter(video => !video.paused && nativeState(video));
      if (playing.length === 1) state = nativeState(playing[0]);
    }
    if (state) videoGoal(state, 'video_fullscreen');
  }
  document.addEventListener('fullscreenchange', fullscreen);
  document.addEventListener('webkitfullscreenchange', fullscreen);
})();

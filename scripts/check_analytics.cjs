const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'analytics.js'), 'utf8');
const counter = fs.readFileSync(path.join(root, 'CNAME'), 'utf8').trim().endsWith('.com') ? 114751481 : 102196430;
const host = 'https://toshapetrov.ru';

function fixture(page = '/exhibitions/test.html', lang = 'ru', frames = []) {
  const calls = [];
  const handlers = {};
  const frameHandlers = {};
  const document = {
    currentScript: {dataset: {counterId: String(counter)}},
    documentElement: {lang},
    baseURI: host + page + '?private=1',
    querySelector: () => ({textContent: 'Проект'}),
    querySelectorAll: selector => selector.startsWith('iframe[src]') ? frames : [],
    addEventListener(name, callback) {
      (handlers[name] ??= []).push(callback);
    },
  };
  const window = {
    ym(...args) { calls.push(args); },
    addEventListener(name, callback) { frameHandlers[name] = callback; },
  };
  const context = {window, document, URL, location: new URL(document.baseURI)};
  const fire = (type, target, more = {}) => handlers[type]?.forEach(fn => fn({type, target, ...more}));
  vm.runInNewContext(source, context);
  return {
    document, window, fire, calls,
    goals: () => calls.map(call => call[2]).filter(name => name !== 'external_link_click'),
    external: () => calls.filter(call => call[2] === 'external_link_click').map(call => call[3]),
    message: data => frameHandlers.message(data),
    reloadScript: () => vm.runInNewContext(source, context),
  };
}

function video(id, options = {}) {
  return {
    currentSrc: host + '/images/project/' + id + '.mp4',
    currentTime: 0, duration: 100, dataset: {videoType: 'artwork'}, played: {length: 0},
    matches: selector => selector === 'video', closest: () => null,
    getAttribute: name => name === 'aria-label' ? 'Работа' : null,
    setRanges(ranges, time = ranges.at(-1)?.[1] ?? 0) {
      this.currentTime = time;
      this.played = {length: ranges.length, start: i => ranges[i][0], end: i => ranges[i][1]};
    },
    ...options,
  };
}

function link(href, options = {}) {
  const target = {
    href, dataset: {}, textContent: 'Подпись', hasAttribute: () => false,
    closest: selector => selector === 'main' || selector.startsWith('a[') ? target : null,
    querySelector: () => null, getAttribute: () => null, ...options,
  };
  return target;
}

{
  const f = fixture();
  const work = video('one');
  f.reloadScript();
  f.fire('playing', work);
  work.setRanges([[0, 10]]);
  f.fire('pause', work);
  f.fire('playing', work);
  assert.deepEqual(f.goals(), ['video_play']);
  for (const mark of [25, 50, 75, 90]) {
    work.setRanges([[0, mark]]);
    f.fire('timeupdate', work);
    assert.equal(f.calls.at(-1)[3].video_progress, mark);
  }
  work.setRanges([[0, 100]]);
  f.fire('ended', work);
  f.fire('ended', work);
  assert.deepEqual(f.goals(), ['video_play', 'video_25', 'video_50', 'video_75', 'video_90', 'video_complete']);
  const [, method, , params] = f.calls[0];
  assert.equal(method, 'reachGoal');
  assert.equal(params.video_id, '/images/project/one.mp4');
  assert.equal(params.project_id, 'test');
  assert.equal(params.page_path, '/exhibitions/test.html');
}

{
  const f = fixture();
  const seek = video('seek');
  f.fire('playing', seek);
  seek.setRanges([[0, 3]], 99);
  f.fire('seeking', seek);
  f.fire('seeked', seek);
  seek.setRanges([[0, 3], [99, 100]]);
  f.fire('ended', seek);
  assert.deepEqual(f.goals(), ['video_play']);
  seek.setRanges([[0, 24], [99, 100]]);
  f.fire('timeupdate', seek);
  seek.setRanges([[0, 24], [10, 23], [99, 100]], 23);
  f.fire('timeupdate', seek);
  assert.deepEqual(f.goals(), ['video_play', 'video_25']);
  const loop = video('loop', {loop: true});
  f.fire('playing', loop);
  loop.setRanges([[0, 99.8]]);
  f.fire('timeupdate', loop);
  loop.setRanges([[0, 100]], 0);
  f.fire('seeking', loop);
  f.fire('timeupdate', loop);
  loop.setRanges([[0, 100]], 0.1);
  f.fire('timeupdate', loop);
  assert.equal(f.goals().filter(goal => goal === 'video_complete').length, 1);
  assert.equal(f.goals().filter(goal => goal === 'video_play').length, 2);
  f.document.fullscreenElement = loop;
  f.fire('fullscreenchange');
  f.fire('webkitbeginfullscreen', loop);
  assert.equal(f.goals().filter(goal => goal === 'video_fullscreen').length, 1);
  f.fire('playing', video('background', {autoplay: true}));
  assert.equal(f.goals().filter(goal => goal === 'video_play').length, 2);
}

{
  const f = fixture();
  f.fire('click', link(host + '/images/picture.webp'));
  f.fire('click', link('https://museum.example/exhibition?token=secret#private'));
  assert.deepEqual(f.goals(), ['image_open', 'project_source']);
  assert.equal(f.calls.find(call => call[2] === 'project_source')[3].destination_url, 'https://museum.example/exhibition');
  for (const [destination, expected] of [['/exhibitions/test.html', 'translation'], ['/zh/', 'language_home']]) {
    const translated = link('https://toshapetrov.com' + destination, {hreflang: 'zh-Hans'});
    translated.closest = () => translated;
    f.fire('click', translated);
    assert.equal(f.calls.at(-1)[3].destination_type, expected);
    assert.equal(f.calls.at(-1)[3].destination_host, 'toshapetrov.com');
  }
  delete f.window.ym;
  assert.doesNotThrow(() => f.fire('click', link('https://museum.example/')));
  f.window.ym = () => { throw Error('blocked'); };
  assert.doesNotThrow(() => f.fire('playing', video('blocked')));
}

{
  const f = fixture('/en/press.html', 'en');
  for (const target of [host, 'https://toshapetrov.com/', 'https://t.me/artist', 'mailto:a@example.com']) {
    f.fire('click', link(target));
  }
  f.fire('auxclick', link('https://magazine.example/story?tracking=1'), {button: 1});
  assert.deepEqual(f.goals(), ['press_outbound']);
  assert.equal(f.calls.find(call => call[2] === 'press_outbound')[3].destination_url, 'https://magazine.example/story');
}

{
  const frame = {
    src: 'https://www.tiktok.com/player/v1/7714422563434155272?autoplay=0',
    dataset: {videoType: 'artwork'},
    contentWindow: {}, closest: () => null,
    getAttribute: () => null, title: 'The Fly’s Performance',
  };
  const f = fixture('/performans-muhi-2026.html', 'ru', [frame]);
  const message = (type, value, overrides) => f.message({
    origin: 'https://www.tiktok.com', source: frame.contentWindow,
    data: {'x-tiktok-player': true, type, value}, ...overrides,
  });
  message('onStateChange', 1, {origin: 'https://unrelated.example'});
  message('onStateChange', 1, {source: {}});
  message('onStateChange', 0);
  assert.deepEqual(f.goals(), []);
  message('onCurrentTime', {currentTime: 0, duration: 30});
  message('onStateChange', 1);
  message('onCurrentTime', {currentTime: 29, duration: 30});
  message('onStateChange', 0);
  message('onStateChange', 1);
  assert.deepEqual(f.goals(), ['video_play']);
  assert.equal(f.calls[0][3].video_duration, 30);
  assert.equal(f.calls[0][3].video_progress, undefined);
}
{
  const f = fixture();
  f.window['disableYaCounter' + counter] = true;
  f.fire('playing', video('opt-out'));
  f.fire('click', link('https://museum.example/'));
  assert.deepEqual(f.goals(), []);
}

{
  const f = fixture('/links.html');
  f.fire('click', link('https://t.me/artist'));
  // Outbound tracking here is the counter's built-in trackLinks.
  // Custom reachGoal still handles language navigation.
  const languageLink = link('https://toshapetrov.com/links.html', {hreflang: 'en'});
  languageLink.closest = () => languageLink;
  f.fire('click', languageLink);
  assert.deepEqual(f.goals(), ['language_switch']);
  assert.equal(f.calls[0][0], counter);
  assert.deepEqual(f.external(), []);
}
{
  const f = fixture('/zh/exhibitions/test.html', 'zh-Hans');
  const collab = link('https://t.me/nevlnk?private=1#private', {
    dataset: {linkCategory: 'collaborator'}, textContent: ' Dima   Nevolnik ',
  });
  f.reloadScript();
  f.fire('click', collab, {button: 0});
  f.fire('auxclick', collab, {button: 1});
  f.fire('auxclick', collab, {button: 2});
  f.fire('click', collab, {button: 0, defaultPrevented: true});
  assert.equal(f.external().length, 2);
  assert.deepEqual({...f.external()[0]}, {
    page_path: '/zh/exhibitions/test.html', page_language: 'zh-Hans',
    project_id: 'test', link_category: 'collaborator', link_domain: 't.me',
    link_url: 'https://t.me/nevlnk', link_label: 'Dima Nevolnik',
  });
  for (const target of ['https://t.me/s/StLaurentJr/634', 'https://toshapetrov.com/',
    'https://example.test/a.webp', 'https://example.test/a.mp4', 'mailto:a@example.com', 'tel:+123']) {
    f.fire('click', link(target));
  }
  f.fire('click', link('https://vimeo.com/123', {hasAttribute: name => name === 'data-external-link-ignore'}));
  assert.equal(f.external().length, 2);
  const contact = fixture('/ru/contact.html');
  contact.fire('click', collab);
  assert.deepEqual(contact.external(), []);
  const press = fixture('/press.html');
  press.fire('click', link('https://magazine.example/story'));
  assert.equal(press.external()[0].link_category, 'media');
  assert.deepEqual(press.goals(), ['press_outbound']);
}
{
  const f = fixture('/zh/contact.html', 'zh-Hans');
  const cv = link(host + '/downloads/tosha-petrov-cv-en.pdf?private=1#test', {
    dataset: {documentVersion: '2026-12'},
  });
  assert.equal(f.calls.length, 0);
  f.reloadScript();
  f.fire('mouseover', cv);
  f.fire('click', cv, {button: 0});
  f.fire('auxclick', cv, {button: 1});
  f.fire('auxclick', cv, {button: 2});
  assert.deepEqual(f.goals(), ['cv_pdf_click', 'cv_pdf_click']);
  assert.deepEqual({...f.calls[0][3]}, {
    page_path: '/zh/contact.html', page_language: 'zh-Hans',
    document_type: 'cv', document_language: 'en', document_version: '2026-12',
    document_action: 'open', document_filename: 'tosha-petrov-cv-en.pdf',
    document_url: host + '/downloads/tosha-petrov-cv-en.pdf', link_placement: 'contact',
  });
  assert.deepEqual(f.external(), []);
  const p = fixture('/ru/portfolio.html');
  const pdf = link(host + '/downloads/tosha-petrov-portfolio-ru.pdf', {
    dataset: {documentVersion: '2026-12'}, hasAttribute: key => key === 'download',
  });
  p.fire('click', pdf, {button: 0, defaultPrevented: true});
  p.fire('click', pdf);
  assert.deepEqual(p.goals(), ['portfolio_pdf_click']);
  assert.equal(p.calls[0][3].document_action, 'download');
  assert.equal(p.calls[0][3].link_placement, 'portfolio');
  delete p.window.ym;
  p.fire('click', pdf);
  assert.equal(p.calls.length, 1);
}
console.log('Analytics event scenarios passed without contacting Yandex Metrica.');

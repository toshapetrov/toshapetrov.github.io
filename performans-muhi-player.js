document.querySelectorAll('.film').forEach((film) => {
  const frame = film.querySelector('.tiktok-player');
  const fallback = film.querySelector('.player-fallback');
  const retry = film.querySelector('.player-retry');
  if (!frame || !fallback || !retry) return;
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://www.tiktok.com' || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data['x-tiktok-player'] !== true) return;
    if (data.type === 'onPlayerError' || data.type === 'onError') {
      frame.hidden = true;
      fallback.hidden = false;
    }
  });
  retry.addEventListener('click', () => {
    fallback.hidden = true;
    frame.hidden = false;
    frame.src = frame.src;
  });
});

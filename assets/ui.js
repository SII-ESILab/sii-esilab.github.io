(() => {
  'use strict';
  const root = document.documentElement;
  const language = document.querySelector('#language');
  const text = [...document.querySelectorAll('[data-zh]')].map(node => [node, node.textContent]);
  const names = [...document.querySelectorAll('[data-aria-zh]')].map(node => [node, node.getAttribute('aria-label')]);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  const automatic = () => !(motion.matches || connection?.saveData);
  let chinese = false;
  try { chinese = localStorage.getItem('esi-language') === 'zh-CN'; } catch {}

  function preview(container) {
    const movie = container.querySelector('video');
    const control = container.querySelector('.toggle');
    const glyph = control.querySelector('.transport use');
    const ring = control.querySelector('.elapsed');
    const name = control.dataset.name;
    let inView = !('IntersectionObserver' in window);
    let requested = automatic();
    let last = 0;

    function label() {
      const playing = !movie.paused;
      control.setAttribute('aria-label', chinese
        ? (playing ? '暂停' : '播放') + ' ' + name + ' 预览'
        : (playing ? 'Pause' : 'Play') + ' ' + name + ' preview');
      glyph.setAttribute('href', playing ? '#pause' : '#transport');
    }
    function sync() {
      if (!requested || !inView || document.hidden) {
        movie.pause();
        return;
      }
      movie.muted = true;
      movie.play().catch(error => {
        if (error.name === 'AbortError') return;
        // Some phones disable muted autoplay in low power mode.
        requested = false;
        label();
      });
    }
    function updatePreference() {
      requested = automatic();
      sync();
    }
    movie.addEventListener('play', label);
    movie.addEventListener('pause', label);
    movie.addEventListener('timeupdate', () => {
      if (!Number.isFinite(movie.duration) || !movie.duration) return;
      const part = movie.currentTime / movie.duration;
      ring.classList.toggle('reset', part < last);
      ring.style.strokeDashoffset = 1 - part;
      last = part;
    });
    movie.addEventListener('error', () => {
      control.hidden = true;
      const still = new Image();
      still.src = movie.poster;
      still.alt = '';
      movie.replaceWith(still);
    }, {once:true});
    control.addEventListener('click', () => {
      requested = movie.paused;
      inView = true;
      sync();
    });
    control.hidden = false;
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting && entry.intersectionRatio >= .08;
        sync();
      }, {threshold:[0,.08]});
      observer.observe(container);
    }
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', sync);
    motion.addEventListener?.('change', updatePreference);
    connection?.addEventListener?.('change', updatePreference);
    sync();
    return label;
  }

  const labels = [...document.querySelectorAll('.visual')].map(preview);
  function renderLanguage() {
    root.lang = chinese ? 'zh-CN' : 'en';
    for (const [node, en] of text) node.textContent = chinese ? node.dataset.zh : en;
    for (const [node, en] of names) node.setAttribute('aria-label', chinese ? node.dataset.ariaZh : en);
    language.textContent = chinese ? 'EN' : '中文';
    language.lang = chinese ? 'en' : 'zh-CN';
    language.setAttribute('aria-label', chinese ? 'Switch to English' : '切换到中文');
    labels.forEach(refresh => refresh());
  }
  language.addEventListener('click', () => {
    chinese = !chinese;
    renderLanguage();
    try { localStorage.setItem('esi-language', root.lang); } catch {}
  });
  language.hidden = false;
  renderLanguage();
})();

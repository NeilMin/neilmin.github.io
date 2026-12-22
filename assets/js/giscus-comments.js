// Loads Giscus and keeps its theme in sync with the site's light/dark toggle.
(function () {
  var mount = document.querySelector('[data-giscus-mount]');
  if (!mount) return;

  function resolveTheme() {
    var current = document.documentElement.dataset.theme;
    if (current === 'dark') return 'transparent_dark';
    if (current === 'light') return 'light';
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'transparent_dark'
      : 'light';
  }

  function sendTheme(theme) {
    var iframe = mount.querySelector('iframe.giscus-frame');
    if (!iframe || !iframe.contentWindow) return;
    iframe.contentWindow.postMessage(
      { giscus: { setConfig: { theme: theme } } },
      'https://giscus.app'
    );
  }

  var script = document.createElement('script');
  script.src = 'https://giscus.app/client.js';
  script.crossOrigin = 'anonymous';
  script.async = true;

  var attrs = [
    'data-repo',
    'data-repo-id',
    'data-category',
    'data-category-id',
    'data-mapping',
    'data-term',
    'data-strict',
    'data-reactions-enabled',
    'data-emit-metadata',
    'data-input-position',
    'data-lang',
  ];
  attrs.forEach(function (name) {
    var value = mount.getAttribute(name);
    if (value !== null && value !== '') script.setAttribute(name, value);
  });
  script.setAttribute('data-theme', resolveTheme());
  mount.appendChild(script);

  // Sync if the reader toggles the site theme before or after Giscus loads.
  var themeSynced = false;
  window.addEventListener('message', function (event) {
    if (event.origin !== 'https://giscus.app') return;
    if (!event.data || !event.data.giscus || themeSynced) return;
    themeSynced = true;
    sendTheme(resolveTheme());
  });

  var observer = new MutationObserver(function () {
    sendTheme(resolveTheme());
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
})();

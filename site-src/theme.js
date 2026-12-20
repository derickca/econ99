(function () {
  var root = document.documentElement;
  root.className += ' js';
  function readTheme() {
    if (typeof window.localStorage === 'undefined') return null;
    try {
      return window.localStorage.getItem('ea-theme');
    } catch (err) {
      console.warn('theme.read_failed', err && err.name ? err.name : 'Error');
      return null;
    }
  }
  function saveTheme(val) {
    if (typeof window.localStorage === 'undefined') return;
    try {
      window.localStorage.setItem('ea-theme', val);
    } catch (err) {
      console.warn('theme.save_failed', err && err.name ? err.name : 'Error');
    }
  }
  var stored = readTheme();
  if (stored === 'light' || stored === 'dark') {
    root.setAttribute('data-theme', stored);
  }
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('theme');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var dark = root.getAttribute('data-theme') === 'dark' ||
        (!root.getAttribute('data-theme') && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      var next = dark ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      saveTheme(next);
    });
  });
})();

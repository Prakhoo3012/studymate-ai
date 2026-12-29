// Apply the saved theme before the page paints: light unless the student chose otherwise.
(function () {
  try {
    var theme = localStorage.getItem('theme') || 'light';
    var dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) {
    // Storage blocked: keep the light theme.
  }
})();

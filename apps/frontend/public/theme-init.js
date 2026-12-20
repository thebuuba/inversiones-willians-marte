(() => {
  try {
    const stored = localStorage.getItem('theme');
    document.documentElement.dataset.theme = stored === 'dark' ? 'dark' : 'light';
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();

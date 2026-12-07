// Тема применяется до показа страницы, чтобы не мелькала тёмная
(function applySavedTheme() {
  document.documentElement.dataset.theme = localStorage.getItem('theme') || 'dark';
})();

const Theme = {
  toggle() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
  }
};

// Устройство: телефон или ПК. Тема, фон и размер текста сохраняются отдельно для каждого устройства
const Device = {
  isMobile() {
    return /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent) || window.matchMedia('(max-width: 760px)').matches;
  },
  key() {
    return this.isMobile() ? 'mobile' : 'desktop';
  }
};

// Тема и размер текста применяются до показа страницы, чтобы не мелькало
(function applySavedTheme() {
  document.documentElement.dataset.theme = localStorage.getItem('theme_' + Device.key()) || 'dark';
  document.documentElement.dataset.font = localStorage.getItem('fontSize') || 'medium';
})();

const Theme = {
  current() {
    return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  },
  toggle() {
    const next = this.current() === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme_' + Device.key(), next);
    window.dispatchEvent(new Event('themechange'));
  },
  setFont(size) {
    document.documentElement.dataset.font = size;
    localStorage.setItem('fontSize', size);
  }
};

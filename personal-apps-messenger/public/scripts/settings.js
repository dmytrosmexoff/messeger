const avatarPreview = document.getElementById('avatarPreview');
const avatarInput = document.getElementById('avatarInput');
const avatarButton = document.getElementById('avatarBtn');
const avatarMessage = document.getElementById('avatarMessage');
const profileForm = document.getElementById('profileForm');
const profileMessage = document.getElementById('profileMessage');
const backgroundTitle = document.getElementById('bgTitle');
const backgroundGrid = document.getElementById('bgGrid');
const backgroundMessage = document.getElementById('bgMessage');
const themeButton = document.getElementById('themeBtn');
const notifyButton = document.getElementById('notifyBtn');
const notifyMessage = document.getElementById('notifyMessage');

let me = null;

function showMessage(element, text, isOk = false) {
  element.textContent = text;
  element.style.color = isOk ? 'var(--accent)' : '';
}

function refreshAvatar() {
  if (me.hasAvatar) {
    avatarPreview.src = `/api/auth/avatar/${me.userId}?t=${Date.now()}`;
    avatarPreview.style.background = '';
  } else {
    avatarPreview.removeAttribute('src');
    avatarPreview.style.background = 'var(--field)';
  }
}

async function loadMe() {
  try {
    me = await api('/api/auth/me');
  } catch (error) {
    location.replace('login.html');
    return false;
  }
  profileForm.elements.email.value = me.email;
  refreshAvatar();
  if (me.fontSize) Theme.setFont(me.fontSize);
  renderFontOptions();
  return true;
}

avatarButton.addEventListener('click', async () => {
  const file = avatarInput.files[0];
  if (!file) {
    showMessage(avatarMessage, 'Выберите картинку');
    return;
  }
  const form = new FormData();
  form.append('avatar', file);
  try {
    const response = await fetch('/api/auth/avatar', { method: 'POST', body: form, credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Не удалось загрузить аватар');
    me = data;
    refreshAvatar();
    avatarInput.value = '';
    showMessage(avatarMessage, 'Аватар обновлён', true);
  } catch (error) {
    showMessage(avatarMessage, error.message);
  }
});

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(profileForm).entries());
  if (!data.newPassword) delete data.newPassword;
  try {
    me = await api('/api/auth/profile', 'PATCH', data);
    profileForm.elements.currentPassword.value = '';
    profileForm.elements.newPassword.value = '';
    showMessage(profileMessage, 'Изменения сохранены', true);
  } catch (error) {
    showMessage(profileMessage, error.message);
  }
});

function scopeLabel() {
  const device = Device.isMobile() ? 'телефон' : 'ПК';
  const theme = Theme.current() === 'light' ? 'светлая тема' : 'тёмная тема';
  return `${theme}, ${device}`;
}

function makeBackgroundCard(title, backgroundId, selected) {
  const card = document.createElement('div');
  card.className = 'bg-option' + (selected ? ' selected' : '');
  card.addEventListener('click', () => chooseBackground(backgroundId));

  if (backgroundId) {
    const img = document.createElement('img');
    img.src = `/api/backgrounds/${backgroundId}/file`;
    img.alt = title;
    // Если картинку не удалось открыть, карточку скрываем
    img.addEventListener('error', () => card.remove());
    card.append(img);
  }

  const label = document.createElement('span');
  label.textContent = title;
  card.append(label);
  return card;
}

// Показываем фоны только для текущего устройства и темы
async function loadBackgrounds() {
  const scope = `device=${Device.key()}&theme=${Theme.current()}`;
  backgroundTitle.textContent = `Фон чата: ${scopeLabel()}`;

  const [list, current] = await Promise.all([
    api(`/api/backgrounds?${scope}`),
    api(`/api/backgrounds/current?${scope}`)
  ]);
  backgroundGrid.replaceChildren();
  const chosen = current.own ? current.backgroundId : null;
  backgroundGrid.append(makeBackgroundCard('По умолчанию', null, chosen === null));
  list.forEach((bg) => {
    backgroundGrid.append(makeBackgroundCard(bg.title, bg.id, chosen === bg.id));
  });
}

async function chooseBackground(backgroundId) {
  try {
    await api('/api/auth/background', 'PATCH', {
      device: Device.key(),
      theme: Theme.current(),
      backgroundId
    });
    showMessage(backgroundMessage, 'Фон сохранён. Откройте чат, чтобы увидеть его', true);
    await loadBackgrounds();
  } catch (error) {
    showMessage(backgroundMessage, error.message);
  }
}

const FONT_OPTIONS = [
  { size: 'small', label: 'Маленький' },
  { size: 'medium', label: 'Средний (по умолчанию)' },
  { size: 'large', label: 'Большой' },
  { size: 'huge', label: 'Огромный' }
];
const fontSelect = document.getElementById('fontSelect');

function renderFontOptions() {
  const current = (me && me.fontSize) || 'medium';
  fontSelect.replaceChildren();
  FONT_OPTIONS.forEach((option) => {
    const item = document.createElement('option');
    item.value = option.size;
    item.textContent = option.label;
    item.selected = option.size === current;
    fontSelect.append(item);
  });
}

fontSelect.addEventListener('change', () => chooseFont(fontSelect.value));

async function chooseFont(size) {
  Theme.setFont(size);
  try {
    me = await api('/api/auth/font-size', 'PATCH', { fontSize: size });
    showMessage(profileMessage, 'Размер текста сохранён', true);
  } catch (error) {
    showMessage(profileMessage, error.message);
  }
}

themeButton.addEventListener('click', () => Theme.toggle());
window.addEventListener('themechange', () => loadBackgrounds().catch(() => {}));

notifyButton.addEventListener('click', async () => {
  try {
    await Push.enable();
    showMessage(notifyMessage, 'Уведомления включены', true);
  } catch (error) {
    showMessage(notifyMessage, error.message);
  }
});

window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

(async () => {
  if (await loadMe()) {
    await loadBackgrounds();
  }
})();

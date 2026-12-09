const pendingList = document.getElementById('pending');
const allList = document.getElementById('all');
const backgroundForm = document.getElementById('backgroundForm');
const backgroundMessage = document.getElementById('backgroundMessage');
const backgroundList = document.getElementById('backgroundList');
const settingsForm = document.getElementById('settingsForm');
const settingsMessage = document.getElementById('settingsMessage');

const STATUS_TEXT = {
  pending: 'ожидает подтверждения',
  approved: 'подтверждён',
  rejected: 'отклонён'
};

function fullName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ');
}

function createButton(text, onClick, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  if (extraClass) button.classList.add(extraClass);
  button.addEventListener('click', onClick);
  return button;
}

function showMessage(element, text, isOk = false) {
  element.textContent = text;
  element.style.color = isOk ? 'var(--accent)' : '';
}

// ----- Вкладки -----
document.querySelectorAll('.tab[data-tab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.panel !== tab.dataset.tab);
    });
    if (tab.dataset.tab === 'backgrounds') loadBackgrounds();
    if (tab.dataset.tab === 'settings') loadSettings();
    if (tab.dataset.tab === 'ringtones') loadRingtones();
    if (tab.dataset.tab === 'stats') loadStats();
  });
});

document.getElementById('themeBtn').addEventListener('click', () => Theme.toggle());

// ----- Пользователи -----
async function changeStatus(userId, action) {
  await api(`/api/admin/users/${userId}/${action}`, 'POST');
  loadUsers();
}

async function resetPassword(user) {
  if (!confirm(`Сбросить пароль для ${fullName(user)} (ID ${user.user_id})?`)) return;
  const result = await api(`/api/admin/users/${user.user_id}/reset-password`, 'POST');
  alert(`Временный пароль для ID ${user.user_id}: ${result.password}\nПередайте его пользователю. Он сможет сменить пароль в настройках.`);
}

function renderUser(user) {
  const item = document.createElement('li');
  item.className = 'request';

  const info = document.createElement('div');
  const name = document.createElement('strong');
  const meta = document.createElement('span');
  name.textContent = fullName(user) + (user.is_admin ? ' (админ)' : '');
  meta.className = 'meta';
  meta.textContent = `ID ${user.user_id} · ${user.email} · ${STATUS_TEXT[user.status]}`;
  info.append(name, meta);
  item.append(info);

  const actions = document.createElement('div');
  actions.className = 'actions';
  if (user.status === 'pending') {
    actions.append(
      createButton('Принять', () => changeStatus(user.user_id, 'approve')),
      createButton('Отклонить', () => changeStatus(user.user_id, 'reject'), 'danger')
    );
  }
  if (!user.is_admin) {
    actions.append(createButton('Сбросить пароль', () => resetPassword(user), 'secondary'));
  }
  item.append(actions);
  return item;
}

function renderList(list, users, emptyText) {
  list.replaceChildren();
  if (users.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = emptyText;
    list.append(empty);
    return;
  }
  users.forEach((user) => list.append(renderUser(user)));
}

async function loadUsers() {
  const users = await api('/api/admin/users');
  renderList(pendingList, users.filter((u) => u.status === 'pending'), 'Новых заявок нет');
  renderList(allList, users, 'Пользователей пока нет');
}

// ----- Фоны чатов -----
function makeBackgroundCard(bg) {
  const card = document.createElement('div');
  card.className = 'bg-option' + (bg.isDefault ? ' selected' : '');

  const img = document.createElement('img');
  img.src = `/api/backgrounds/${bg.id}/file`;
  img.alt = bg.title;
  img.addEventListener('error', () => { img.style.display = 'none'; });
  card.append(img);

  const label = document.createElement('span');
  const deviceText = { both: 'телефон и ПК', mobile: 'телефон', desktop: 'ПК' }[bg.device] || '';
  const themeText = { both: 'светлая и тёмная', dark: 'тёмная', light: 'светлая' }[bg.theme] || '';
  label.textContent = `${bg.title} · ${deviceText}, ${themeText}${bg.isDefault ? ' · по умолчанию' : ''}`;
  card.append(label);

  card.addEventListener('click', async () => {
    const actions = [];
    if (!bg.isDefault) actions.push('Сделать фоном по умолчанию');
    actions.push('Удалить');
    const choice = prompt(`Фон «${bg.title}». Введите номер действия:\n1 — ${actions[0]}${actions[1] ? '\n2 — ' + actions[1] : ''}`);
    try {
      if (choice === '1' && !bg.isDefault) {
        await api(`/api/admin/backgrounds/${bg.id}/default`, 'PUT');
      } else if ((choice === '2' && !bg.isDefault) || (choice === '1' && bg.isDefault)) {
        if (!confirm(`Удалить фон «${bg.title}»?`)) return;
        await api(`/api/admin/backgrounds/${bg.id}`, 'DELETE');
      } else {
        return;
      }
      loadBackgrounds();
    } catch (error) {
      alert(error.message);
    }
  });
  return card;
}

async function loadBackgrounds() {
  const list = await api('/api/admin/backgrounds');
  backgroundList.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted-note';
    empty.textContent = 'Фонов пока нет. Добавьте первый выше.';
    backgroundList.append(empty);
    return;
  }
  list.forEach((bg) => backgroundList.append(makeBackgroundCard(bg)));
}

backgroundForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(backgroundForm);
  if (!form.get('file') || !form.get('file').name) {
    showMessage(backgroundMessage, 'Выберите файл');
    return;
  }
  try {
    const response = await fetch('/api/admin/backgrounds', { method: 'POST', body: form, credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Не удалось добавить фон');
    backgroundForm.reset();
    showMessage(backgroundMessage, 'Фон добавлен', true);
    loadBackgrounds();
  } catch (error) {
    showMessage(backgroundMessage, error.message);
  }
});

// ----- Настройки мессенджера -----
async function loadSettings() {
  const settings = await api('/api/admin/settings');
  settingsForm.elements.appName.value = settings.appName;
  settingsForm.elements.registrationOpen.checked = settings.registrationOpen;
  settingsForm.elements.requireApproval.checked = settings.requireApproval;
  settingsForm.elements.allowFiles.checked = settings.allowFiles;
  settingsForm.elements.allowCalls.checked = settings.allowCalls;
}

settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const body = {
    appName: settingsForm.elements.appName.value.trim(),
    registrationOpen: settingsForm.elements.registrationOpen.checked,
    requireApproval: settingsForm.elements.requireApproval.checked,
    allowFiles: settingsForm.elements.allowFiles.checked,
    allowCalls: settingsForm.elements.allowCalls.checked
  };
  try {
    await api('/api/admin/settings', 'PUT', body);
    showMessage(settingsMessage, 'Настройки сохранены', true);
  } catch (error) {
    showMessage(settingsMessage, error.message);
  }
});

// ----- Мелодии входящего звонка -----
const ringtoneForm = document.getElementById('ringtoneForm');
const ringtoneMessage = document.getElementById('ringtoneMessage');
const ringtoneList = document.getElementById('ringtoneList');

function formatMegabytes(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
}

async function loadRingtones() {
  const list = await api('/api/admin/ringtones');
  ringtoneList.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'Мелодий пока нет';
    ringtoneList.append(empty);
    return;
  }

  list.forEach((ringtone) => {
    const item = document.createElement('li');
    item.className = 'request';

    const info = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = ringtone.title + (ringtone.isActive ? ' (активная)' : '');
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = formatMegabytes(ringtone.size);
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'none';
    audio.src = `/api/ringtones/${ringtone.id}/file`;
    info.append(name, meta, audio);

    const actions = document.createElement('div');
    actions.className = 'actions';
    if (!ringtone.isActive) {
      actions.append(createButton('Сделать активной', async () => {
        await api(`/api/admin/ringtones/${ringtone.id}/active`, 'PUT');
        loadRingtones();
      }, 'secondary'));
    }
    actions.append(createButton('Удалить', async () => {
      if (!confirm(`Удалить мелодию «${ringtone.title}»?`)) return;
      await api(`/api/admin/ringtones/${ringtone.id}`, 'DELETE');
      loadRingtones();
    }, 'danger'));

    item.append(info, actions);
    ringtoneList.append(item);
  });
}

ringtoneForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(ringtoneForm);
  if (!form.get('file') || !form.get('file').name) {
    showMessage(ringtoneMessage, 'Выберите файл');
    return;
  }
  try {
    const response = await fetch('/api/admin/ringtones', { method: 'POST', body: form, credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Не удалось загрузить мелодию');
    ringtoneForm.reset();
    showMessage(ringtoneMessage, 'Мелодия загружена', true);
    loadRingtones();
  } catch (error) {
    showMessage(ringtoneMessage, error.message);
  }
});

// ----- Статистика -----
function statCard(title, value) {
  const card = document.createElement('div');
  card.className = 'stat-card';
  const number = document.createElement('strong');
  number.textContent = value;
  const label = document.createElement('span');
  label.textContent = title;
  card.append(number, label);
  return card;
}

async function loadStats() {
  const stats = await api('/api/admin/stats');
  const grid = document.getElementById('statGrid');
  grid.replaceChildren(
    statCard('Пользователей', stats.users.total),
    statCard('Онлайн сейчас', stats.users.online),
    statCard('Подтверждены', stats.users.approved),
    statCard('Ожидают заявки', stats.users.pending),
    statCard('Отклонены', stats.users.rejected),
    statCard('Сообщений всего', stats.messages.total),
    statCard('Сообщений сегодня', stats.messages.today),
    statCard('Отозвано сообщений', stats.messages.recalled),
    statCard('Дружеских связей', stats.friendships),
    statCard('Файлов', stats.files.count),
    statCard('Объём файлов, МБ', stats.files.totalMb),
    statCard('Фонов', stats.backgrounds),
    statCard('Мелодий', stats.ringtones)
  );

  const dayList = document.getElementById('dayList');
  dayList.replaceChildren();
  const max = Math.max(1, ...stats.messages.last7Days.map((d) => d.messages));
  stats.messages.last7Days.forEach((day) => {
    const row = document.createElement('li');
    row.className = 'day-row';
    const date = document.createElement('span');
    date.textContent = day.date;
    const bar = document.createElement('div');
    bar.className = 'day-bar';
    bar.style.width = Math.round((day.messages / max) * 100) + '%';
    const count = document.createElement('span');
    count.textContent = day.messages;
    row.append(date, bar, count);
    dayList.append(row);
  });
}

loadUsers();

const pendingList = document.getElementById('pending');
const allList = document.getElementById('all');
const backgroundForm = document.getElementById('backgroundForm');
const backgroundMessage = document.getElementById('backgroundMessage');
const backgroundList = document.getElementById('backgroundList');
const settingsForm = document.getElementById('settingsForm');
const settingsMessage = document.getElementById('settingsMessage');
const ringtoneForm = document.getElementById('ringtoneForm');
const ringtoneMessage = document.getElementById('ringtoneMessage');
const ringtoneList = document.getElementById('ringtoneList');
const statGrid = document.getElementById('statGrid');
const chartModal = document.getElementById('chartModal');
const chartTitle = document.getElementById('chartTitle');
const chartBody = document.getElementById('chartBody');

const STATUS_TEXT = { pending: 'ожидает подтверждения', approved: 'подтверждён', rejected: 'отклонён' };
const FONT_TEXT = { small: 'Маленький', medium: 'Средний', large: 'Большой', huge: 'Огромный' };
// Фоны хранятся отдельно для каждой темы и устройства
const SLOTS = [
  { key: 'dark_desktop', label: 'Тёмная тема, ПК', device: 'desktop', theme: 'dark' },
  { key: 'light_desktop', label: 'Светлая тема, ПК', device: 'desktop', theme: 'light' },
  { key: 'dark_mobile', label: 'Тёмная тема, телефон', device: 'mobile', theme: 'dark' },
  { key: 'light_mobile', label: 'Светлая тема, телефон', device: 'mobile', theme: 'light' }
];

let allBackgrounds = [];

function fullName(user) {
  return [user.first_name, user.last_name].filter(Boolean).join(' ');
}

function showMessage(element, text, isOk = false) {
  element.textContent = text;
  element.style.color = isOk ? 'var(--accent)' : '';
}

function createButton(text, onClick, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  if (extraClass) button.classList.add(extraClass);
  button.addEventListener('click', onClick);
  return button;
}

function labelled(text, control) {
  const label = document.createElement('label');
  label.className = 'field-label';
  label.textContent = text;
  label.append(control);
  return label;
}

function selectWith(options, value) {
  const select = document.createElement('select');
  options.forEach(([optionValue, text]) => {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = text;
    option.selected = String(optionValue) === String(value);
    select.append(option);
  });
  return select;
}

// ----- Вкладки -----
document.querySelectorAll('.tab[data-tab]').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab[data-tab]').forEach((t) => t.classList.toggle('active', t === tab));
    document.querySelectorAll('[data-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.panel !== tab.dataset.tab);
    });
    const loaders = { stats: loadStats, users: loadUsers, backgrounds: loadBackgrounds, ringtones: loadRingtones, settings: loadSettings };
    if (loaders[tab.dataset.tab]) loaders[tab.dataset.tab]();
  });
});

document.getElementById('themeBtn').addEventListener('click', () => Theme.toggle());
document.getElementById('chartClose').addEventListener('click', () => chartModal.classList.add('hidden'));
chartModal.addEventListener('click', (event) => {
  if (event.target === chartModal) chartModal.classList.add('hidden');
});

// ----- Статистика -----
const STAT_CARDS = [
  { title: 'Пользователей', value: (s) => s.users.total, series: 'usersTotal' },
  { title: 'Онлайн сейчас', value: (s) => s.users.online, series: null },
  { title: 'Подтверждены', value: (s) => s.users.approved, series: null },
  { title: 'Ожидают заявки', value: (s) => s.users.pending, series: null },
  { title: 'Отклонены', value: (s) => s.users.rejected, series: null },
  { title: 'Сообщений всего', value: (s) => s.messages.total, series: 'messages' },
  { title: 'Сообщений сегодня', value: (s) => s.messages.today, series: 'messages' },
  { title: 'Отозвано сообщений', value: (s) => s.messages.recalled, series: 'recalled' },
  { title: 'Дружеских связей', value: (s) => s.friendships, series: 'friendships' },
  { title: 'Файлов', value: (s) => s.files.count, series: 'files' },
  { title: 'Объём файлов, МБ', value: (s) => s.files.totalMb, series: 'filesMb' },
  { title: 'Фонов', value: (s) => s.backgrounds, series: 'backgrounds' },
  { title: 'Мелодий', value: (s) => s.ringtones, series: 'ringtones' }
];

let lastStats = null;

async function loadStats() {
  lastStats = await api('/api/admin/stats');
  statGrid.replaceChildren();
  STAT_CARDS.forEach((card) => {
    const block = document.createElement('div');
    block.className = 'stat-card clickable';
    const number = document.createElement('strong');
    number.textContent = card.value(lastStats);
    const label = document.createElement('span');
    label.textContent = card.title;
    block.append(number, label);
    block.addEventListener('click', () => openChart(card));
    statGrid.append(block);
  });
}

function openChart(card) {
  chartTitle.textContent = card.title;
  chartBody.replaceChildren();
  const series = card.series && lastStats && lastStats.series ? lastStats.series[card.series] : null;
  if (!series) {
    const note = document.createElement('p');
    note.className = 'muted-note';
    note.textContent = 'История для этого показателя не ведётся. Показано только текущее значение.';
    const current = document.createElement('strong');
    current.className = 'chart-current';
    current.textContent = card.value(lastStats);
    chartBody.append(current, note);
  } else {
    chartBody.append(drawWave(series));
  }
  chartModal.classList.remove('hidden');
}

// Плавная волнистая линия по точкам
function smoothPath(points) {
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const cur = points[i];
    const middle = (prev.x + cur.x) / 2;
    path += ` C ${middle} ${prev.y}, ${middle} ${cur.y}, ${cur.x} ${cur.y}`;
  }
  return path;
}

function drawWave(series) {
  const width = 320;
  const height = 200;
  const pad = 24;
  const values = series.map((p) => p.value);
  const max = Math.max(1, ...values);
  const step = series.length > 1 ? (width - pad * 2) / (series.length - 1) : 0;
  const points = series.map((p, i) => ({
    x: pad + i * step,
    y: height - pad - (p.value / max) * (height - pad * 2)
  }));

  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'wave-chart');

  const defs = document.createElementNS(svgNs, 'defs');
  const gradient = document.createElementNS(svgNs, 'linearGradient');
  gradient.setAttribute('id', 'waveFill');
  gradient.setAttribute('x1', '0');
  gradient.setAttribute('y1', '0');
  gradient.setAttribute('x2', '0');
  gradient.setAttribute('y2', '1');
  const stop1 = document.createElementNS(svgNs, 'stop');
  stop1.setAttribute('offset', '0%');
  stop1.setAttribute('stop-color', 'var(--accent)');
  stop1.setAttribute('stop-opacity', '0.45');
  const stop2 = document.createElementNS(svgNs, 'stop');
  stop2.setAttribute('offset', '100%');
  stop2.setAttribute('stop-color', 'var(--accent)');
  stop2.setAttribute('stop-opacity', '0');
  gradient.append(stop1, stop2);
  defs.append(gradient);
  svg.append(defs);

  const line = smoothPath(points);
  const area = document.createElementNS(svgNs, 'path');
  area.setAttribute('d', `${line} L ${points[points.length - 1].x} ${height - pad} L ${points[0].x} ${height - pad} Z`);
  area.setAttribute('fill', 'url(#waveFill)');
  const stroke = document.createElementNS(svgNs, 'path');
  stroke.setAttribute('d', line);
  stroke.setAttribute('fill', 'none');
  stroke.setAttribute('stroke', 'var(--accent)');
  stroke.setAttribute('stroke-width', '3');
  stroke.setAttribute('stroke-linecap', 'round');
  svg.append(area, stroke);

  const wrap = document.createElement('div');
  wrap.append(svg);
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  const first = document.createElement('span');
  first.textContent = series[0].date;
  const peak = document.createElement('span');
  peak.textContent = `максимум: ${max}`;
  const last = document.createElement('span');
  last.textContent = series[series.length - 1].date;
  legend.append(first, peak, last);
  wrap.append(legend);
  return wrap;
}

// ----- Пользователи -----
async function changeStatus(userId, action) {
  await api(`/api/admin/users/${userId}/${action}`, 'POST');
  loadUsers();
}

async function resetPassword(user) {
  if (!confirm(`Сбросить пароль для ${fullName(user)} (ID ${user.user_id})?`)) return;
  const result = await api(`/api/admin/users/${user.user_id}/reset-password`, 'POST');
  alert(`Временный пароль для ID ${user.user_id}: ${result.password}\nПередайте его пользователю.`);
}

// Выпадающий блок с настройками одного пользователя
function buildUserSettings(user) {
  const form = document.createElement('form');
  form.className = 'user-settings';

  const firstName = document.createElement('input');
  firstName.value = user.first_name || '';
  firstName.maxLength = 64;
  const lastName = document.createElement('input');
  lastName.value = user.last_name || '';
  lastName.maxLength = 64;
  const email = document.createElement('input');
  email.type = 'email';
  email.value = user.email || '';
  email.maxLength = 128;

  const status = selectWith([['approved', 'Подтверждён'], ['pending', 'Ожидает'], ['rejected', 'Отклонён']], user.status);
  const font = selectWith(Object.entries(FONT_TEXT), user.font_size || 'medium');

  form.append(
    labelled('Имя', firstName),
    labelled('Фамилия', lastName),
    labelled('Почта', email),
    labelled('Статус', status),
    labelled('Размер текста', font)
  );

  const backgroundSelects = {};
  SLOTS.forEach((slot) => {
    const options = [['', 'По умолчанию']];
    allBackgrounds
      .filter((bg) => (bg.device === 'both' || bg.device === slot.device)
        && (bg.theme === 'both' || bg.theme === slot.theme))
      .forEach((bg) => options.push([bg.id, bg.title]));
    const select = selectWith(options, user[`bg_${slot.key}`] || '');
    backgroundSelects[slot.key] = select;
    form.append(labelled(`Фон: ${slot.label}`, select));
  });

  const actions = document.createElement('div');
  actions.className = 'actions';
  const save = createButton('Сохранить', null);
  save.type = 'submit';
  actions.append(save, createButton('Сбросить пароль', () => resetPassword(user), 'secondary'));
  const message = document.createElement('p');
  message.className = 'message';
  form.append(actions, message);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const backgrounds = {};
    SLOTS.forEach((slot) => {
      backgrounds[slot.key] = backgroundSelects[slot.key].value || null;
    });
    try {
      await api(`/api/admin/users/${user.user_id}`, 'PATCH', {
        firstName: firstName.value.trim(),
        lastName: lastName.value.trim(),
        email: email.value.trim(),
        status: status.value,
        fontSize: font.value,
        backgrounds
      });
      showMessage(message, 'Сохранено', true);
      setTimeout(loadUsers, 600);
    } catch (error) {
      showMessage(message, error.message);
    }
  });
  return form;
}

function renderUser(user) {
  const item = document.createElement('li');
  item.className = 'request user-item';

  const row = document.createElement('div');
  row.className = 'user-row';
  const info = document.createElement('div');
  const name = document.createElement('strong');
  const meta = document.createElement('span');
  name.textContent = fullName(user) + (user.is_admin ? ' (админ)' : '');
  meta.className = 'meta';
  meta.textContent = `ID ${user.user_id} · ${user.email} · ${STATUS_TEXT[user.status]}`;
  info.append(name, meta);
  row.append(info);

  const actions = document.createElement('div');
  actions.className = 'actions';
  if (user.status === 'pending') {
    actions.append(
      createButton('Принять', () => changeStatus(user.user_id, 'approve')),
      createButton('Отклонить', () => changeStatus(user.user_id, 'reject'), 'danger')
    );
  }
  if (!user.is_admin) {
    const toggle = createButton('Настройки ▾', () => {
      const open = item.querySelector('.user-settings');
      if (open) {
        open.remove();
        toggle.textContent = 'Настройки ▾';
      } else {
        item.append(buildUserSettings(user));
        toggle.textContent = 'Настройки ▴';
      }
    }, 'secondary');
    actions.append(toggle);
  }
  row.append(actions);
  item.append(row);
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
  allBackgrounds = await api('/api/admin/backgrounds');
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

  const deviceText = { both: 'телефон и ПК', mobile: 'телефон', desktop: 'ПК' }[bg.device] || '';
  const themeText = { both: 'светлая и тёмная', dark: 'тёмная', light: 'светлая' }[bg.theme] || '';
  const label = document.createElement('span');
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
  allBackgrounds = list;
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

// ----- Мелодии -----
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
    meta.textContent = (ringtone.size / (1024 * 1024)).toFixed(1) + ' МБ';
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

loadStats();

const pendingList = document.getElementById('pending');
const allList = document.getElementById('all');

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
  button.textContent = text;
  if (extraClass) button.classList.add(extraClass);
  button.addEventListener('click', onClick);
  return button;
}

async function changeStatus(userId, action) {
  await api(`/api/admin/users/${userId}/${action}`, 'POST');
  loadUsers();
}

async function resetPassword(user) {
  if (!confirm(`Сбросить пароль для ${fullName(user)} (ID ${user.user_id})?`)) return;
  const result = await api(`/api/admin/users/${user.user_id}/reset-password`, 'POST');
  alert(`Временный пароль для ID ${user.user_id}: ${result.password}\nПередайте его пользователю. Он сможет сменить пароль в профиле.`);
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

loadUsers();

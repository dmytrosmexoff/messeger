const requestsList = document.getElementById('requests');

async function loadRequests() {
  const items = await api('/api/admin/requests');
  requestsList.innerHTML = '';

  if (items.length === 0) {
    requestsList.innerHTML = '<li class="empty">Новых заявок нет</li>';
    return;
  }

  items.forEach((user) => {
    const item = document.createElement('li');
    item.className = 'request';

    const info = document.createElement('div');
    const name = document.createElement('strong');
    const meta = document.createElement('span');
    name.textContent = user.display_name;
    meta.className = 'meta';
    meta.textContent = '@' + user.login;
    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'actions';
    actions.append(
      createButton('Принять', 'approve'),
      createButton('Отклонить', 'reject', 'danger')
    );

    actions.addEventListener('click', async (event) => {
      const action = event.target.dataset.action;
      if (!action) return;
      await api(`/api/admin/requests/${user.id}/${action}`, 'POST');
      loadRequests();
    });

    item.append(info, actions);
    requestsList.appendChild(item);
  });
}

function createButton(text, action, extraClass = '') {
  const button = document.createElement('button');
  button.textContent = text;
  button.dataset.action = action;
  if (extraClass) button.classList.add(extraClass);
  return button;
}

loadRequests();

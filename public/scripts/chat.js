const app = document.getElementById('app');
const friendsList = document.getElementById('friends');
const messagesList = document.getElementById('messages');
const chatHead = document.getElementById('chatHead');
const sendForm = document.getElementById('sendForm');
const addFriendForm = document.getElementById('addFriendForm');
const sideMessage = document.getElementById('sideMessage');
const backButton = document.getElementById('backBtn');
const meName = document.getElementById('meName');
const logoutButton = document.getElementById('logoutBtn');
const fileInput = document.getElementById('fileInput');
const emojiButton = document.getElementById('emojiBtn');
const emojiPanel = document.getElementById('emojiPanel');
const notifyButton = document.getElementById('notifyBtn');
const themeButton = document.getElementById('themeBtn');

const EMOJIS = ['😀', '😂', '😍', '😊', '😘', '😎', '🤔', '😢', '😡', '🙂', '😉', '😴',
  '👍', '👎', '👏', '🙏', '🤝', '🎉', '❤️', '🔥', '✅', '❌', '🙈', '😜'];

let me = null;
let friends = [];
let activeUserId = null;
let socket = null;

function initials(name) {
  return name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase();
}

// Время из базы приходит в UTC
function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso.replace(' ', 'T') + 'Z').toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
}

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' КБ';
  return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
}

function setSideMessage(text, isError = true) {
  sideMessage.textContent = text;
  sideMessage.style.color = isError ? '' : 'var(--accent)';
}

function scrollToBottom() {
  messagesList.scrollTop = messagesList.scrollHeight;
}

// Высота приложения равна видимой области, поэтому клавиатура не закрывает поле ввода
function fitToViewport() {
  const viewport = window.visualViewport;
  app.style.height = (viewport ? viewport.height : window.innerHeight) + 'px';
  scrollToBottom();
}

function renderFriends() {
  friendsList.replaceChildren();
  if (friends.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'friend empty';
    empty.textContent = 'Пока нет друзей. Добавьте по ID.';
    friendsList.append(empty);
    return;
  }

  friends.forEach((friend) => {
    const item = document.createElement('li');
    item.className = 'friend' + (friend.userId === activeUserId ? ' active' : '');
    item.addEventListener('click', () => openChat(friend.userId));

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = initials(friend.name);

    const body = document.createElement('div');
    body.className = 'friend-body';

    const row = document.createElement('div');
    row.className = 'friend-row';
    const name = document.createElement('span');
    name.className = 'friend-name';
    name.textContent = friend.name;
    const time = document.createElement('span');
    time.className = 'friend-time';
    time.textContent = formatTime(friend.lastAt);
    row.append(name, time);

    const previewRow = document.createElement('div');
    previewRow.className = 'friend-preview-row';
    const preview = document.createElement('span');
    preview.className = 'friend-preview';
    preview.textContent = friend.lastText || (friend.lastAt ? '📎 Вложение' : '');
    previewRow.append(preview);
    if (friend.unread > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = friend.unread;
      previewRow.append(badge);
    }

    body.append(row, previewRow);
    item.append(avatar, body);
    friendsList.append(item);
  });
}

function renderAttachment(attachment) {
  const link = document.createElement('a');
  link.href = `/api/files/${attachment.id}`;
  if (attachment.mime && attachment.mime.startsWith('image/')) {
    link.target = '_blank';
    const img = document.createElement('img');
    img.className = 'bubble-img';
    img.src = `/api/files/${attachment.id}`;
    img.alt = attachment.name;
    link.append(img);
    return link;
  }
  link.className = 'bubble-file';
  link.textContent = `📎 ${attachment.name} (${formatSize(attachment.size)})`;
  return link;
}

function renderMessage(message) {
  if (messagesList.querySelector(`[data-id="${message.id}"]`)) return;

  const item = document.createElement('li');
  item.className = 'bubble' + (message.from_id === me.userId ? ' mine' : '');
  item.dataset.id = message.id;

  if (message.attachment) {
    item.append(renderAttachment(message.attachment));
  }
  if (message.text) {
    const text = document.createElement('span');
    text.textContent = message.text;
    item.append(text);
  }

  const time = document.createElement('span');
  time.className = 'bubble-time';
  time.textContent = formatTime(message.created_at);
  item.append(time);

  if (message.from_id === me.userId) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'bubble-delete';
    remove.textContent = 'Удалить';
    remove.addEventListener('click', async () => {
      if (!confirm('Удалить сообщение у обоих собеседников?')) return;
      try {
        await api(`/api/messages/${message.id}`, 'DELETE');
        item.remove();
        await loadFriends();
      } catch (error) {
        setSideMessage(error.message);
      }
    });
    item.append(remove);
  }

  messagesList.append(item);
  scrollToBottom();
}

async function loadFriends() {
  friends = await api('/api/friends');
  renderFriends();
}

// Возврат к списку чатов. fromHistory = true, когда закрытие вызвано кнопкой «назад» браузера
function closeChat() {
  activeUserId = null;
  messagesList.replaceChildren();
  chatHead.replaceChildren();
  const hint = document.createElement('span');
  hint.className = 'muted';
  hint.textContent = 'Выберите чат';
  chatHead.append(hint);
  sendForm.classList.add('hidden');
  emojiPanel.classList.add('hidden');
  app.classList.remove('show-chat');
  renderFriends();
}

function makeIconAction(svg, label, onClick, extraClass = '') {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-action' + (extraClass ? ' ' + extraClass : '');
  button.title = label;
  button.innerHTML = svg;
  const text = document.createElement('span');
  text.textContent = label;
  button.append(text);
  button.addEventListener('click', onClick);
  return button;
}

async function openChat(userId) {
  const friend = friends.find((f) => f.userId === userId);
  if (!friend) return;

  activeUserId = userId;
  messagesList.replaceChildren();

  // Для кнопки «назад» браузера добавляем запись в историю
  if (!(history.state && history.state.chat === userId)) {
    history.pushState({ chat: userId }, '');
  }

  chatHead.replaceChildren();
  const info = document.createElement('div');
  info.className = 'chat-info';
  const title = document.createElement('strong');
  title.textContent = friend.name;
  const sub = document.createElement('span');
  sub.className = 'muted';
  sub.textContent = ' · ID ' + friend.userId;
  info.append(title, sub);

  const actions = document.createElement('div');
  actions.className = 'chat-actions';
  actions.append(
    makeIconAction(ICONS.phone, 'Позвонить', () => Calls.startCall(friend.userId, friend.name)),
    makeIconAction(ICONS.trash, 'Удалить чат', async () => {
      if (!confirm('Удалить переписку, файлы и этого друга из списка у обоих?')) return;
      try {
        await api(`/api/messages/chat/${friend.userId}`, 'DELETE');
        closeChat();
        await loadFriends();
      } catch (error) {
        setSideMessage(error.message);
      }
    }, 'danger-icon')
  );
  chatHead.append(info, actions);

  sendForm.classList.remove('hidden');
  app.classList.add('show-chat');

  const messages = await api(`/api/messages/${userId}`);
  messages.forEach(renderMessage);
  await api(`/api/messages/read/${userId}`, 'POST');
  await loadFriends();
}

function insertEmoji(emoji) {
  const textarea = sendForm.elements.text;
  textarea.setRangeText(emoji, textarea.selectionStart, textarea.selectionEnd, 'end');
  textarea.focus();
}

EMOJIS.forEach((emoji) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = emoji;
  button.addEventListener('click', () => insertEmoji(emoji));
  emojiPanel.append(button);
});

emojiButton.addEventListener('click', () => emojiPanel.classList.toggle('hidden'));

// Кнопка «назад» в чате: если есть запись в истории, идём назад, иначе просто закрываем чат
backButton.addEventListener('click', () => {
  if (history.state && history.state.chat) {
    history.back();
  } else {
    closeChat();
  }
});

// Системная кнопка «назад»: закрываем чат, но не уходим со страницы
window.addEventListener('popstate', () => {
  if (activeUserId) closeChat();
});

sendForm.elements.text.addEventListener('focus', () => {
  setTimeout(scrollToBottom, 300);
});

sendForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const textarea = sendForm.elements.text;
  const text = textarea.value.trim();
  if (!text || !activeUserId) return;

  try {
    const message = await api('/api/messages', 'POST', { to: activeUserId, text });
    textarea.value = '';
    renderMessage(message);
    await loadFriends();
  } catch (error) {
    setSideMessage(error.message);
  }
});

// Enter отправляет, Shift+Enter переносит строку
sendForm.elements.text.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendForm.requestSubmit();
  }
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file || !activeUserId) return;

  const form = new FormData();
  form.append('to', activeUserId);
  form.append('text', sendForm.elements.text.value.trim());
  form.append('file', file);

  try {
    const response = await fetch('/api/messages/file', { method: 'POST', body: form, credentials: 'same-origin' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Не удалось отправить файл');
    sendForm.elements.text.value = '';
    renderMessage(data);
    await loadFriends();
  } catch (error) {
    setSideMessage(error.message);
  } finally {
    fileInput.value = '';
  }
});

addFriendForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const userId = addFriendForm.elements.userId.value.trim();
  try {
    const friend = await api('/api/friends', 'POST', { userId });
    addFriendForm.reset();
    setSideMessage(`${friend.name} добавлен(а) в друзья`, false);
    await loadFriends();
  } catch (error) {
    setSideMessage(error.message);
  }
});

logoutButton.addEventListener('click', async (event) => {
  event.preventDefault();
  await api('/api/auth/logout', 'POST');
  location.replace('login.html');
});

themeButton.addEventListener('click', () => Theme.toggle());

window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitToViewport);
}
fitToViewport();

async function start() {
  try {
    me = await api('/api/auth/me');
  } catch (error) {
    location.replace('login.html');
    return;
  }
  meName.textContent = [me.firstName, me.lastName].filter(Boolean).join(' ');

  socket = io();
  Calls.init(socket);

  if (!Push.isSupported()) {
    notifyButton.classList.add('hidden');
  }
  notifyButton.addEventListener('click', async () => {
    try {
      await Push.enable();
      notifyButton.classList.add('hidden');
      setSideMessage('Уведомления включены', false);
    } catch (error) {
      setSideMessage(error.message);
    }
  });

  socket.on('message:new', async (message) => {
    const relevant = activeUserId && (message.from_id === activeUserId || message.to_id === activeUserId);
    if (relevant) {
      renderMessage(message);
      if (message.from_id === activeUserId) {
        await api(`/api/messages/read/${activeUserId}`, 'POST');
      }
    }
    await loadFriends();
  });

  socket.on('message:deleted', async ({ id }) => {
    const element = messagesList.querySelector(`[data-id="${id}"]`);
    if (element) element.remove();
    await loadFriends();
  });

  socket.on('chat:deleted', async ({ userId }) => {
    if (userId === activeUserId) closeChat();
    await loadFriends();
  });

  await loadFriends();
}

start();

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

let me = null;
let friends = [];
let activeUserId = null;
const shownMessageIds = new Set();

function initials(name) {
  return name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase();
}

// Время из базы приходит в UTC
function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso.replace(' ', 'T') + 'Z').toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
}

function setSideMessage(text, isError = true) {
  sideMessage.textContent = text;
  sideMessage.style.color = isError ? '' : 'var(--accent)';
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
    preview.textContent = friend.lastText;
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

function renderMessage(message) {
  if (shownMessageIds.has(message.id)) return;
  shownMessageIds.add(message.id);

  const item = document.createElement('li');
  item.className = 'bubble' + (message.from_id === me.userId ? ' mine' : '');

  const text = document.createElement('span');
  text.textContent = message.text;

  const time = document.createElement('span');
  time.className = 'bubble-time';
  time.textContent = formatTime(message.created_at);

  item.append(text, time);
  messagesList.append(item);
  messagesList.scrollTop = messagesList.scrollHeight;
}

async function loadFriends() {
  friends = await api('/api/friends');
  renderFriends();
}

async function openChat(userId) {
  const friend = friends.find((f) => f.userId === userId);
  if (!friend) return;

  activeUserId = userId;
  shownMessageIds.clear();
  messagesList.replaceChildren();

  chatHead.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = friend.name;
  const sub = document.createElement('span');
  sub.className = 'muted';
  sub.textContent = ' · ID ' + friend.userId;
  chatHead.append(title, sub);

  sendForm.classList.remove('hidden');
  app.classList.add('show-chat');

  const messages = await api(`/api/messages/${userId}`);
  messages.forEach(renderMessage);
  await api(`/api/messages/read/${userId}`, 'POST');
  await loadFriends();
}

backButton.addEventListener('click', () => {
  app.classList.remove('show-chat');
  activeUserId = null;
  sendForm.classList.add('hidden');
  renderFriends();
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
  location.href = 'login.html';
});

async function start() {
  try {
    me = await api('/api/auth/me');
  } catch (error) {
    location.href = 'login.html';
    return;
  }
  meName.textContent = [me.firstName, me.lastName].filter(Boolean).join(' ');

  const socket = io();
  socket.on('message:new', async (message) => {
    const isActiveChat = activeUserId && (message.from_id === activeUserId || message.to_id === activeUserId);
    if (isActiveChat) {
      renderMessage(message);
      if (message.from_id === activeUserId) {
        await api(`/api/messages/read/${activeUserId}`, 'POST');
      }
    }
    await loadFriends();
  });

  await loadFriends();
}

start();

const app = document.getElementById('app');
const appTitle = document.getElementById('appTitle');
const friendsList = document.getElementById('friends');
const messagesList = document.getElementById('messages');
const chatHead = document.getElementById('chatHead');
const sendForm = document.getElementById('sendForm');
const addFriendForm = document.getElementById('addFriendForm');
const sideMessage = document.getElementById('sideMessage');
const backButton = document.getElementById('backBtn');
const meName = document.getElementById('meName');
const adminLink = document.getElementById('adminLink');
const logoutButton = document.getElementById('logoutBtn');
const fileInput = document.getElementById('fileInput');
const attachLabel = document.getElementById('attachLabel');
const voiceButton = document.getElementById('voiceBtn');
const emojiButton = document.getElementById('emojiBtn');
const emojiPanel = document.getElementById('emojiPanel');
const notifyButton = document.getElementById('notifyBtn');
const selectBar = document.getElementById('selectBar');
const selectCount = document.getElementById('selectCount');
const replyButton = document.getElementById('replyBtn');
const editButton = document.getElementById('editBtn');
const deleteMeButton = document.getElementById('deleteMeBtn');
const deleteAllButton = document.getElementById('deleteAllBtn');
const cancelSelectButton = document.getElementById('cancelSelectBtn');
const contextBar = document.getElementById('contextBar');
const contextText = document.getElementById('contextText');
const contextCancel = document.getElementById('contextCancel');
const jumpButton = document.getElementById('jumpBtn');

let bulkRender = false;
let firstNewId = null;
let newCount = 0;
const friendModal = document.getElementById('friendModal');
const fmAvatar = document.getElementById('fmAvatar');
const fmName = document.getElementById('fmName');
const fmId = document.getElementById('fmId');
const fmStatus = document.getElementById('fmStatus');
const fmRemove = document.getElementById('fmRemove');
const fmClose = document.getElementById('fmClose');
let profileFriendId = null;

const EMOJIS = ['😀', '😂', '😍', '😊', '😘', '😎', '🤔', '😢', '😡', '🙂', '😉', '😴',
  '👍', '👎', '👏', '🙏', '🤝', '🎉', '❤️', '🔥', '✅', '❌', '🙈', '😜'];

let me = null;
let settings = { allowFiles: true, allowCalls: true, appName: 'Мессенджер' };
let friends = [];
let activeUserId = null;
let socket = null;
let statusElement = null;
let selecting = false;
const selected = new Set();
let justSelected = null;
const messageCache = new Map();
let replyTo = null;
let editingId = null;
let recorder = null;
let recordChunks = [];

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

function isNearBottom() {
  return messagesList.scrollHeight - messagesList.scrollTop - messagesList.clientHeight < 120;
}

function showJump() {
  jumpButton.textContent = `Новые сообщения${newCount ? ' (' + newCount + ')' : ''} ↓`;
  jumpButton.classList.remove('hidden');
}

function clearJump() {
  newCount = 0;
  firstNewId = null;
  jumpButton.classList.add('hidden');
}

// Переход к первому новому сообщению, а если его нет — вниз
function goToNew() {
  const element = firstNewId ? messagesList.querySelector(`[data-id="${firstNewId}"]`) : null;
  if (element) {
    messagesList.scrollTop = element.offsetTop - 12;
  } else {
    scrollToBottom();
  }
  clearJump();
}

messagesList.addEventListener('scroll', () => {
  if (isNearBottom()) clearJump();
});

jumpButton.addEventListener('click', goToNew);

function scrollToBottom() {
  requestAnimationFrame(() => {
    messagesList.scrollTop = messagesList.scrollHeight;
  });
}

// Высота приложения равна видимой области, поэтому клавиатура не закрывает поле ввода
function fitToViewport() {
  const viewport = window.visualViewport;
  app.style.height = (viewport ? viewport.height : window.innerHeight) + 'px';
  window.scrollTo(0, 0);
  scrollToBottom();
}

function applyBackground(backgroundId) {
  messagesList.style.backgroundImage = backgroundId
    ? `url("/api/backgrounds/${backgroundId}/file")`
    : '';
}

// Фон для текущего устройства и темы
async function loadBackground() {
  try {
    const data = await api(`/api/backgrounds/current?device=${Device.key()}&theme=${Theme.current()}`);
    applyBackground(data.backgroundId);
  } catch (error) {
    applyBackground(null);
  }
}

function statusTextFor(friend) {
  if (friend.online) return 'в сети';
  if (friend.lastSeen) return `был(а) в сети ${formatTime(friend.lastSeen)}`;
  return 'не в сети';
}

function updateHeaderStatus() {
  if (!statusElement || !activeUserId) return;
  const friend = friends.find((f) => f.userId === activeUserId);
  if (!friend) return;
  statusElement.textContent = statusTextFor(friend);
  statusElement.classList.toggle('online', !!friend.online);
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
    avatar.className = 'avatar' + (friend.online ? ' online' : '');
    if (friend.avatarUrl) {
      const img = document.createElement('img');
      img.src = friend.avatarUrl;
      img.alt = '';
      avatar.append(img);
    } else {
      avatar.textContent = initials(friend.name);
    }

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
  const url = `/api/files/${attachment.id}`;
  if (attachment.mime && attachment.mime.startsWith('audio/')) {
    const audio = document.createElement('audio');
    audio.className = 'bubble-audio';
    audio.controls = true;
    audio.preload = 'metadata';
    audio.src = url;
    return audio;
  }
  const link = document.createElement('a');
  link.href = url;
  if (attachment.mime && attachment.mime.startsWith('image/')) {
    link.target = '_blank';
    const img = document.createElement('img');
    img.className = 'bubble-img';
    img.src = url;
    img.alt = attachment.name;
    link.append(img);
    return link;
  }
  link.className = 'bubble-file';
  link.textContent = `📎 ${attachment.name} (${formatSize(attachment.size)})`;
  return link;
}

// Долгое нажатие выделяет сообщение, обычный тап в режиме выделения переключает его
function bindSelection(item, id) {
  let timer = null;
  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  item.addEventListener('pointerdown', () => {
    justSelected = null;
    timer = setTimeout(() => {
      timer = null;
      justSelected = id;
      enterSelect(id, item);
    }, 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach((type) => {
    item.addEventListener(type, cancel);
  });

  item.addEventListener('click', (event) => {
    if (justSelected === id) {
      justSelected = null;
      event.preventDefault();
      return;
    }
    if (selecting) {
      event.preventDefault();
      toggleSelect(id, item);
    }
  });
}

function enterSelect(id, item) {
  selecting = true;
  selected.add(id);
  item.classList.add('selected');
  updateSelectBar();
}

function toggleSelect(id, item) {
  if (selected.has(id)) {
    selected.delete(id);
    item.classList.remove('selected');
  } else {
    selected.add(id);
    item.classList.add('selected');
  }
  if (selected.size === 0) {
    exitSelect();
  } else {
    updateSelectBar();
  }
}

function exitSelect() {
  selecting = false;
  selected.clear();
  messagesList.querySelectorAll('.selected').forEach((el) => el.classList.remove('selected'));
  selectBar.classList.add('hidden');
}

function updateSelectBar() {
  selectCount.textContent = `Выбрано: ${selected.size}`;
  const ids = [...selected];
  const messages = ids.map((id) => messageCache.get(id)).filter(Boolean);
  const hasMine = messages.some((m) => m.from_id === me.userId);
  const single = messages.length === 1 ? messages[0] : null;

  replyButton.classList.toggle('hidden', !single);
  editButton.classList.toggle('hidden', !(single && single.from_id === me.userId && !single.attachment && single.text));
  deleteAllButton.classList.toggle('hidden', !hasMine);
  selectBar.classList.remove('hidden');
}

async function bulkDelete(scope) {
  if (selected.size === 0) return;
  try {
    const result = await api('/api/messages/delete-many', 'POST', { ids: [...selected], scope });
    removeMessages(result.ids);
    exitSelect();
    await loadFriends();
  } catch (error) {
    setSideMessage(error.message);
  }
}

function removeMessages(ids) {
  ids.forEach((id) => {
    messageCache.delete(id);
    const element = messagesList.querySelector(`[data-id="${id}"]`);
    if (element) element.remove();
  });
}

function snippetOf(message) {
  return (message.text || (message.attachment ? '📎 Вложение' : '')).slice(0, 60);
}

function showContext(text) {
  contextText.textContent = text;
  contextBar.classList.remove('hidden');
}

function clearContext() {
  if (editingId) sendForm.elements.text.value = '';
  replyTo = null;
  editingId = null;
  contextBar.classList.add('hidden');
}

function tickFor(message) {
  const tick = document.createElement('span');
  tick.className = 'tick' + (message.readAt ? ' read' : '');
  tick.textContent = message.readAt ? '✓✓' : '✓';
  return tick;
}

function updateBubble(message) {
  const item = messagesList.querySelector(`[data-id="${message.id}"]`);
  if (!item) return;
  const text = item.querySelector('.msg-text');
  if (text) text.textContent = message.text;
  const meta = item.querySelector('.bubble-meta');
  if (meta && message.editedAt && !meta.querySelector('.edited-mark')) {
    const mark = document.createElement('span');
    mark.className = 'edited-mark';
    mark.textContent = 'изменено';
    meta.prepend(mark);
  }
}

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;

// Ссылки в тексте становятся кликабельными; остальной текст вставляется без HTML
function appendLinkedText(parent, text) {
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = match[0];
    if (match.index > last) parent.append(document.createTextNode(text.slice(last, match.index)));
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = url;
    parent.append(link);
    last = match.index + url.length;
  }
  if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
}

// Карточка с заголовком, описанием и картинкой страницы
async function loadLinkPreview(url, card) {
  try {
    const data = await api(`/api/links/preview?url=${encodeURIComponent(url)}`);
    if (!data.title && !data.description && !data.image) {
      card.remove();
      return;
    }
    if (data.image) {
      const img = document.createElement('img');
      img.className = 'link-image';
      img.src = data.image;
      img.alt = '';
      img.addEventListener('error', () => img.remove());
      card.append(img);
    }
    const site = document.createElement('span');
    site.className = 'link-site';
    site.textContent = data.site || '';
    const title = document.createElement('strong');
    title.className = 'link-title';
    title.textContent = data.title || url;
    card.append(site, title);
    if (data.description) {
      const description = document.createElement('span');
      description.className = 'link-description';
      description.textContent = data.description;
      card.append(description);
    }
    card.addEventListener('click', () => window.open(url, '_blank', 'noopener'));
  } catch (error) {
    card.remove();
  }
}

function renderMessage(message) {
  if (messagesList.querySelector(`[data-id="${message.id}"]`)) return;
  messageCache.set(message.id, message);

  const mine = message.from_id === me.userId;
  const item = document.createElement('li');
  item.className = 'bubble' + (mine ? ' mine' : '');
  item.dataset.id = message.id;

  if (message.replyTo) {
    const quote = document.createElement('div');
    quote.className = 'quote';
    const quoteName = document.createElement('strong');
    quoteName.textContent = message.replyTo.name;
    const quoteText = document.createElement('span');
    quoteText.textContent = message.replyTo.text;
    quote.append(quoteName, quoteText);
    item.append(quote);
  }

  if (message.attachment) {
    item.append(renderAttachment(message.attachment));
  }
  if (message.text) {
    const text = document.createElement('span');
    text.className = 'msg-text';
    appendLinkedText(text, message.text);
    item.append(text);

    const firstLink = message.text.match(URL_PATTERN);
    if (firstLink) {
      const card = document.createElement('div');
      card.className = 'link-card';
      item.append(card);
      loadLinkPreview(firstLink[0], card);
    }
  }

  const meta = document.createElement('div');
  meta.className = 'bubble-meta';
  if (message.edited) {
    const mark = document.createElement('span');
    mark.className = 'edited-mark';
    mark.textContent = 'изменено';
    meta.append(mark);
  }
  const time = document.createElement('span');
  time.textContent = formatTime(message.created_at);
  meta.append(time);
  if (mine) meta.append(tickFor(message));
  item.append(meta);

  bindSelection(item, message.id);
  messagesList.append(item);

  if (bulkRender) return;
  // Свои сообщения и сообщения внизу экрана прокручивают чат; остальные оставляют на месте
  if (mine || isNearBottom()) {
    scrollToBottom();
    clearJump();
  } else {
    if (!mine) {
      if (!firstNewId) firstNewId = message.id;
      newCount += 1;
    }
    showJump();
  }
}

async function loadFriends() {
  friends = await api('/api/friends');
  renderFriends();
  updateHeaderStatus();
}

function closeChat() {
  exitSelect();
  clearContext();
  activeUserId = null;
  statusElement = null;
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

  exitSelect();
  clearContext();
  activeUserId = userId;
  messagesList.replaceChildren();
  messageCache.clear();

  // Пустой элемент, который прижимает сообщения к низу экрана
  const spacer = document.createElement('li');
  spacer.className = 'spacer';
  messagesList.append(spacer);

  if (!(history.state && history.state.chat === userId)) {
    history.pushState({ chat: userId }, '');
  }

  chatHead.replaceChildren();
  const info = document.createElement('div');
  info.className = 'chat-info';
  const title = document.createElement('strong');
  title.textContent = friend.name;
  title.className = 'chat-name';
  title.addEventListener('click', () => openFriendModal(friend.userId));
  statusElement = document.createElement('span');
  statusElement.className = 'status-text';
  statusElement.textContent = statusTextFor(friend);
  statusElement.classList.toggle('online', !!friend.online);
  info.append(title, statusElement);

  const actions = document.createElement('div');
  actions.className = 'chat-actions';
  if (settings.allowCalls) {
    actions.append(makeIconAction(ICONS.phone, 'Позвонить', () => Calls.startCall(friend.userId, friend.name)));
  }
  actions.append(makeIconAction(ICONS.trash, 'Удалить чат', async () => {
    if (!confirm('Скрыть переписку у вас? Собеседник её увидит по-прежнему.')) return;
    try {
      await api(`/api/messages/chat/${friend.userId}`, 'DELETE');
      closeChat();
      await loadFriends();
    } catch (error) {
      setSideMessage(error.message);
    }
  }, 'danger-icon'));
  chatHead.append(info, actions);

  sendForm.classList.remove('hidden');
  app.classList.add('show-chat');

  const messages = await api(`/api/messages/${userId}`);
  clearJump();
  bulkRender = true;
  messages.forEach(renderMessage);
  bulkRender = false;

  // Если есть непрочитанные, чат открывается с первого из них; иначе — внизу
  const firstUnread = messages.find((m) => m.from_id !== me.userId && !m.readAt);
  const element = firstUnread ? messagesList.querySelector(`[data-id="${firstUnread.id}"]`) : null;
  if (element) {
    messagesList.scrollTop = element.offsetTop - 12;
  } else {
    scrollToBottom();
  }

  await api(`/api/messages/read/${userId}`, 'POST');
  await loadFriends();
}

// Окно друга: здесь его можно удалить из своего списка (с подтверждением)
function openFriendModal(userId) {
  const friend = friends.find((f) => f.userId === userId);
  if (!friend) return;
  profileFriendId = userId;
  fmAvatar.replaceChildren();
  if (friend.avatarUrl) {
    const img = document.createElement('img');
    img.src = friend.avatarUrl;
    img.alt = '';
    fmAvatar.append(img);
  } else {
    fmAvatar.textContent = initials(friend.name);
  }
  fmName.textContent = friend.name;
  fmId.textContent = 'ID ' + friend.userId;
  fmStatus.textContent = statusTextFor(friend);
  friendModal.classList.remove('hidden');
}

function closeFriendModal() {
  profileFriendId = null;
  friendModal.classList.add('hidden');
}

fmClose.addEventListener('click', closeFriendModal);

fmRemove.addEventListener('click', async () => {
  if (!profileFriendId) return;
  if (!confirm('Удалить этого человека из друзей? Переписка сохранится. Вернуть его можно по ID.')) return;
  try {
    await api(`/api/friends/${profileFriendId}`, 'DELETE');
    const removedId = profileFriendId;
    closeFriendModal();
    if (removedId === activeUserId) closeChat();
    await loadFriends();
  } catch (error) {
    setSideMessage(error.message);
  }
});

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

replyButton.addEventListener('click', () => {
  const message = messageCache.get([...selected][0]);
  exitSelect();
  if (!message) return;
  replyTo = message;
  editingId = null;
  showContext(`Ответ: ${snippetOf(message)}`);
  sendForm.elements.text.focus();
});

editButton.addEventListener('click', () => {
  const message = messageCache.get([...selected][0]);
  exitSelect();
  if (!message) return;
  replyTo = null;
  editingId = message.id;
  sendForm.elements.text.value = message.text;
  showContext('Редактирование сообщения');
  sendForm.elements.text.focus();
});

contextCancel.addEventListener('click', clearContext);

deleteMeButton.addEventListener('click', () => bulkDelete('me'));
deleteAllButton.addEventListener('click', () => {
  if (confirm('Удалить выбранные сообщения у всех собеседников?')) bulkDelete('all');
});
cancelSelectButton.addEventListener('click', exitSelect);

backButton.addEventListener('click', () => {
  if (history.state && history.state.chat) {
    history.back();
  } else {
    closeChat();
  }
});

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
    if (editingId) {
      const id = editingId;
      const result = await api(`/api/messages/${id}`, 'PATCH', { text });
      const cached = messageCache.get(id);
      if (cached) {
        cached.text = result.text;
        cached.editedAt = result.editedAt;
        cached.edited = true;
      }
      updateBubble({ id, text: result.text, editedAt: result.editedAt });
    } else {
      const body = { to: activeUserId, text };
      if (replyTo) body.replyTo = replyTo.id;
      const message = await api('/api/messages', 'POST', body);
      renderMessage(message);
    }
    textarea.value = '';
    clearContext();
    await loadFriends();
  } catch (error) {
    setSideMessage(error.message);
  }
});

sendForm.elements.text.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    sendForm.requestSubmit();
  }
});

// Отправка любого файла, включая голосовые
async function sendFile(file, caption = '') {
  if (!activeUserId) return;
  const form = new FormData();
  form.append('to', activeUserId);
  form.append('text', caption);
  if (replyTo) form.append('replyTo', String(replyTo.id));
  form.append('file', file);

  const response = await fetch('/api/messages/file', { method: 'POST', body: form, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Не удалось отправить файл');
  renderMessage(data);
  clearContext();
  await loadFriends();
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  try {
    await sendFile(file, sendForm.elements.text.value.trim());
    sendForm.elements.text.value = '';
  } catch (error) {
    setSideMessage(error.message);
  } finally {
    fileInput.value = '';
  }
});

// Голосовое: нажмите, чтобы начать запись, нажмите ещё раз, чтобы отправить
voiceButton.addEventListener('click', async () => {
  if (recorder) {
    recorder.stop();
    return;
  }
  if (!activeUserId) return;
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    setSideMessage('Запись голоса не поддерживается в этом браузере');
    return;
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    setSideMessage('Нет доступа к микрофону');
    return;
  }

  recordChunks = [];
  recorder = new MediaRecorder(stream);
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data && event.data.size > 0) recordChunks.push(event.data);
  });
  recorder.addEventListener('stop', async () => {
    stream.getTracks().forEach((track) => track.stop());
    const type = recorder.mimeType || 'audio/webm';
    recorder = null;
    voiceButton.classList.remove('recording');
    const extension = type.includes('mp4') ? 'm4a' : 'webm';
    const blob = new Blob(recordChunks, { type });
    try {
      await sendFile(new File([blob], `voice.${extension}`, { type }));
    } catch (error) {
      setSideMessage(error.message);
    }
  });

  recorder.start();
  voiceButton.classList.add('recording');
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

window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', fitToViewport);
  // Если iPhone сдвинул страницу при вводе текста, возвращаем её на место
  window.visualViewport.addEventListener('scroll', () => window.scrollTo(0, 0));
}
fitToViewport();

async function start() {
  try {
    me = await api('/api/auth/me');
  } catch (error) {
    location.replace('login.html');
    return;
  }

  // Админ попадает в чаты так же, как обычный пользователь; админка открывается ссылкой
  if (me.isAdmin) adminLink.classList.remove('hidden');
  if (me.fontSize) Theme.setFont(me.fontSize);

  meName.textContent = [me.firstName, me.lastName].filter(Boolean).join(' ');
  document.getElementById('meId').textContent = 'ID ' + me.userId;
  const drawerAvatar = document.getElementById('drawerAvatar');
  drawerAvatar.replaceChildren();
  if (me.hasAvatar) {
    const img = document.createElement('img');
    img.src = `/api/auth/avatar/${me.userId}`;
    img.alt = '';
    drawerAvatar.append(img);
  } else {
    drawerAvatar.textContent = initials([me.firstName, me.lastName].filter(Boolean).join(' '));
  }
  await loadBackground();
  window.addEventListener('themechange', loadBackground);

  try {
    settings = await api('/api/settings');
  } catch (error) {
    settings = { appName: 'Мессенджер', allowFiles: true, allowCalls: true };
  }
  appTitle.textContent = settings.appName;
  if (!settings.allowFiles) {
    attachLabel.classList.add('hidden');
    voiceButton.classList.add('hidden');
  }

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

  // Собеседник прочитал мои сообщения: галочки становятся двойными
  socket.on('chat:read', ({ userId }) => {
    if (userId !== activeUserId) return;
    messagesList.querySelectorAll('.bubble.mine .tick').forEach((tick) => {
      tick.textContent = '✓✓';
      tick.classList.add('read');
    });
  });

  socket.on('message:edited', ({ id, text, editedAt }) => {
    const cached = messageCache.get(id);
    if (cached) {
      cached.text = text;
      cached.editedAt = editedAt;
      cached.edited = true;
    }
    updateBubble({ id, text, editedAt });
  });

  // Отозванные сообщения у собеседника и скрытые у меня исчезают из чата
  socket.on('message:deleted', async (payload) => {
    removeMessages(payload.ids || [payload.id]);
    await loadFriends();
  });

  socket.on('message:hidden', async (payload) => {
    removeMessages(payload.ids || []);
    await loadFriends();
  });

  socket.on('chat:deleted', async ({ userId }) => {
    if (userId === activeUserId) closeChat();
    await loadFriends();
  });

  // Статус «в сети» обновляется периодически
  setInterval(() => {
    loadFriends().catch(() => {});
  }, 15000);

  await loadFriends();
}

// Выдвижная панель меню
const menuButton = document.getElementById('menuBtn');
const drawer = document.getElementById('drawer');
const drawerOverlay = document.getElementById('drawerOverlay');
const themeMenuButton = document.getElementById('themeBtn');

function openDrawer() {
  drawer.classList.add('open');
  drawerOverlay.classList.add('open');
}

function closeDrawer() {
  drawer.classList.remove('open');
  drawerOverlay.classList.remove('open');
}

menuButton.addEventListener('click', openDrawer);
drawerOverlay.addEventListener('click', closeDrawer);
themeMenuButton.addEventListener('click', () => Theme.toggle());

start();

const setupForm = document.getElementById('setupForm');
const setupMessage = document.getElementById('message');
const externalFields = document.getElementById('externalFields');
const testButton = document.getElementById('testBtn');
const doneBlock = document.getElementById('done');
const adminIdText = document.getElementById('adminId');
const storageSelect = setupForm.elements.storage;

function collectData() {
  return Object.fromEntries(new FormData(setupForm).entries());
}

function showMessage(text, isError = true) {
  setupMessage.textContent = text;
  setupMessage.style.color = isError ? '' : 'var(--accent)';
}

function toggleExternal() {
  const isExternal = storageSelect.value !== 'sqlite';
  externalFields.classList.toggle('hidden', !isExternal);
  externalFields.querySelectorAll('[data-external]').forEach((input) => {
    input.required = isExternal;
  });
}

storageSelect.addEventListener('change', toggleExternal);
toggleExternal();

testButton.addEventListener('click', async () => {
  showMessage('');
  try {
    await api('/api/setup/test', 'POST', collectData());
    showMessage('Подключение успешно', false);
  } catch (error) {
    showMessage(error.message);
  }
});

setupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMessage('');
  try {
    const result = await api('/api/setup/init', 'POST', collectData());
    adminIdText.textContent = result.userId;
    setupForm.classList.add('hidden');
    doneBlock.classList.remove('hidden');
  } catch (error) {
    showMessage(error.message);
  }
});

// Если настройка уже выполнена, сразу ведём ко входу
api('/api/setup/status').then((status) => {
  if (status.done) location.href = 'login.html';
});

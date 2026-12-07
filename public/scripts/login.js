const loginForm = document.getElementById('loginForm');
const loginMessage = document.getElementById('message');

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginMessage.textContent = '';

  const form = new FormData(loginForm);
  try {
    const user = await api('/api/auth/login', 'POST', {
      login: form.get('login'),
      password: form.get('password')
    });
    // replace: страница входа не остаётся в истории, и «назад» не возвращает на неё
    location.replace(user.isAdmin ? 'admin.html' : 'chat.html');
  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

// Если страница восстановлена из кэша браузера, загружаем её заново
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

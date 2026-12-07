const loginForm = document.getElementById('loginForm');
const loginMessage = document.getElementById('message');

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginMessage.textContent = '';

  const form = new FormData(loginForm);
  try {
    const user = await api('/api/auth/login', 'POST', {
      userId: form.get('userId'),
      password: form.get('password')
    });
    location.href = user.isAdmin ? 'admin.html' : 'chat.html';
  } catch (error) {
    loginMessage.textContent = error.message;
  }
});

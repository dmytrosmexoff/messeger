const registerForm = document.getElementById('registerForm');
const registerMessage = document.getElementById('message');

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  registerMessage.textContent = '';
  registerMessage.style.color = '';

  const form = new FormData(registerForm);
  try {
    const result = await api('/api/auth/register', 'POST', {
      displayName: form.get('displayName'),
      login: form.get('login'),
      password: form.get('password')
    });
    registerMessage.style.color = 'var(--accent)';
    registerMessage.textContent = result.message;
    registerForm.reset();
  } catch (error) {
    registerMessage.textContent = error.message;
  }
});

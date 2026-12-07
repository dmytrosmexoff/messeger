const registerForm = document.getElementById('registerForm');
const registerMessage = document.getElementById('message');
const resultBlock = document.getElementById('result');
const newIdText = document.getElementById('newId');

// Если регистрация закрыта администратором, форма не показывается
api('/api/settings').then((settings) => {
  if (!settings.registrationOpen) {
    registerForm.classList.add('hidden');
    registerMessage.textContent = 'Регистрация закрыта администратором';
  }
}).catch(() => {});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  registerMessage.textContent = '';

  const form = new FormData(registerForm);
  try {
    const result = await api('/api/auth/register', 'POST', {
      firstName: form.get('firstName'),
      lastName: form.get('lastName'),
      email: form.get('email'),
      password: form.get('password')
    });
    newIdText.textContent = result.userId;
    registerForm.classList.add('hidden');
    resultBlock.classList.remove('hidden');
  } catch (error) {
    registerMessage.textContent = error.message;
  }
});

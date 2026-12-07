const profileForm = document.getElementById('profileForm');
const profileMessage = document.getElementById('message');

async function loadProfile() {
  try {
    const me = await api('/api/auth/me');
    profileForm.elements.email.value = me.email;
  } catch (error) {
    location.href = 'login.html';
  }
}

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  profileMessage.textContent = '';
  profileMessage.style.color = '';

  const data = Object.fromEntries(new FormData(profileForm).entries());
  if (!data.newPassword) delete data.newPassword;

  try {
    await api('/api/auth/profile', 'PATCH', data);
    profileForm.elements.currentPassword.value = '';
    profileForm.elements.newPassword.value = '';
    profileMessage.style.color = 'var(--accent)';
    profileMessage.textContent = 'Изменения сохранены';
  } catch (error) {
    profileMessage.textContent = error.message;
  }
});

loadProfile();

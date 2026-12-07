// Регистрация service worker и подписка на уведомления
const Push = (() => {
  const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  function urlBase64ToUint8Array(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const text = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  }

  async function register() {
    return navigator.serviceWorker.register('/sw.js');
  }

  // Вызывается по нажатию кнопки: на iPhone разрешение запрашивается только по действию пользователя
  async function enable() {
    if (!isSupported()) {
      throw new Error('Уведомления недоступны. На iPhone сначала добавьте приложение на экран «Домой»');
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error('Разрешите уведомления в настройках браузера');
    }

    const registration = await register();
    await navigator.serviceWorker.ready;
    const { publicKey } = await api('/api/push/key');

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
    }
    await api('/api/push/subscribe', 'POST', subscription.toJSON());
  }

  if (isSupported()) {
    register().catch((error) => console.error('Service worker не зарегистрирован', error));
  }

  return { enable, isSupported };
})();

# Messeger

Личный мессенджер с регистрацией и подтверждением заявок администратором,
а также магазин приложений для Umbrel, в котором он опубликован.

## Структура

- `umbrel-app-store.yml` — описание магазина для Umbrel
- `apps/personal-apps-messenger/` — описание приложения для Umbrel
- `server/`, `public/`, `package.json`, `Dockerfile` — код мессенджера
- `.github/workflows/docker.yml` — сборка образа в GitHub Container Registry
- `publish.sh` — загрузка репозитория на GitHub и выпуск версии

## Запуск без Docker

    npm install
    ADMIN_LOGIN=admin ADMIN_PASSWORD=ваш_пароль npm start

Сервер работает на порту 7850: http://localhost:7850

Переменные окружения:
- `ADMIN_LOGIN`, `ADMIN_PASSWORD` — создают администратора при первом запуске
- `SESSION_SECRET` — ключ сессий (если не задан, генерируется при запуске)
- `DB_PATH` — путь к базе (по умолчанию `data/messenger.db`)

## Выпуск версии

    bash publish.sh

Скрипт загрузит репозиторий на GitHub и создаст тег `v0.1.1`. GitHub соберёт образ
`ghcr.io/dmytrosmexoff/messenger:0.1.1` для amd64 и arm64. Пакет нужно сделать публичным.

Не коммитьте пароли, `.env` и папку `data/`. Они уже в `.gitignore`.

# Messeger

Личный мессенджер и магазин приложений для Umbrel, в котором он опубликован.

## Структура

- `umbrel-app-store.yml` — описание магазина
- `apps/personal-apps-messenger/` — всё приложение:
  - код мессенджера (`server/`, `public/`, `package.json`, `Dockerfile`)
  - описание для Umbrel (`umbrel-app.yml`, `docker-compose.yml`, `icon.svg`)
- `.github/workflows/docker.yml` — сборка образа в GitHub Container Registry
- `publish.sh` — загрузка репозитория на GitHub и выпуск версии

## Запуск без Docker

    cd apps/personal-apps-messenger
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

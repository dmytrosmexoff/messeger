# Personal Apps

Личный репозиторий: магазин приложений для Umbrel и исходники мессенджера.

## Структура

- `umbrel-app-store.yml` — описание магазина для Umbrel
- `apps/personal-apps-messenger/` — описание приложения для Umbrel
- `messenger/` — исходный код мессенджера и Dockerfile
- `.github/workflows/docker.yml` — сборка образа в GitHub Container Registry

## Добавление в Umbrel

Settings → Community App Stores → вставьте `https://github.com/ВАШ_ЛОГИН/personal-apps`.

## Выпуск версии

    git tag v0.1.0
    git push origin v0.1.0

GitHub соберёт образ `ghcr.io/ВАШ_ЛОГИН/messenger:0.1.0`. Пакет нужно сделать публичным в настройках Packages.

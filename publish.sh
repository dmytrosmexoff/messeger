#!/bin/bash
# Загружает весь репозиторий на GitHub и выпускает версию.
# Перед запуском создайте пустой ПУБЛИЧНЫЙ репозиторий messeger на github.com
set -e

GH_USER=dmytrosmexoff
REPO=messeger
VERSION=0.1.1

cd "$(dirname "$0")"

git init -q -b main 2>/dev/null || true
git add -A
git -c user.name="$GH_USER" -c user.email="$GH_USER@users.noreply.github.com" \
  commit -q -m "Версия $VERSION" 2>/dev/null || true

git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$GH_USER/$REPO.git"

git push -u origin main --force
git tag -f "v$VERSION"
git push -f origin "v$VERSION"

echo ""
echo "Готово. Дальше:"
echo "1. Дождитесь зелёной галочки в Actions."
echo "2. Packages -> messenger -> Change visibility -> Public."
echo "3. В Umbrel удалите магазин и добавьте https://github.com/$GH_USER/$REPO"

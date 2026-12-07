FROM node:20-bookworm-slim

# Инструменты для сборки better-sqlite3, если готового бинарника не окажется
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY . .

ENV DATA_DIR=/data
ENV DB_PATH=/data/messenger.db
EXPOSE 7850

CMD ["node", "server/index.js"]

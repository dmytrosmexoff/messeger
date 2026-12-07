// Проверка подключения к внешней базе. Драйверы подключаются только при необходимости.
async function testConnection(cfg) {
  if (cfg.storage === 'mysql') {
    const mysql = require('mysql2/promise');
    const conn = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      password: cfg.password,
      connectTimeout: 5000,
      allowPublicKeyRetrieval: true
    });
    try {
      await conn.ping();
    } finally {
      await conn.end();
    }
    return;
  }

  if (cfg.storage === 'postgres') {
    const { Client } = require('pg');
    const client = new Client({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database,
      user: cfg.user,
      password: cfg.password,
      connectionTimeoutMillis: 5000
    });
    await client.connect();
    try {
      await client.query('SELECT 1');
    } finally {
      await client.end();
    }
    return;
  }

  throw new Error('Неизвестный тип базы');
}

module.exports = { testConnection };

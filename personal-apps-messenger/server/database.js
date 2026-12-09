const fs = require('fs');
const path = require('path');
const { DB_PATH } = require('./config');

// Текущее подключение: SQLite внутри приложения или внешняя база
let current = null;

// Время в UTC в формате, который одинаково понимают все базы
function stamp(date = new Date()) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function db() {
  if (!current) throw new Error('База данных не подключена');
  return current;
}

function toPgPlaceholders(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

async function openSqlite() {
  const Database = require('better-sqlite3');
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const sqlite = new Database(DB_PATH);
  sqlite.pragma('journal_mode = WAL');
  return {
    dialect: 'sqlite',
    query: async (sql, params = []) => sqlite.prepare(sql).all(...params),
    run: async (sql, params = []) => { sqlite.prepare(sql).run(...params); },
    insert: async (sql, params = []) => Number(sqlite.prepare(sql).run(...params).lastInsertRowid),
    close: async () => sqlite.close()
  };
}

async function openMysql(cfg) {
  const mysql = require('mysql2/promise');
  const pool = mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    connectTimeout: 5000,
    connectionLimit: 5,
    allowPublicKeyRetrieval: true
  });
  return {
    dialect: 'mysql',
    query: async (sql, params = []) => (await pool.query(sql, params))[0],
    run: async (sql, params = []) => { await pool.query(sql, params); },
    insert: async (sql, params = []) => (await pool.query(sql, params))[0].insertId,
    close: async () => pool.end()
  };
}

async function openPostgres(cfg) {
  const { Pool } = require('pg');
  const pool = new Pool({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    connectionTimeoutMillis: 5000,
    max: 5
  });
  return {
    dialect: 'postgres',
    query: async (sql, params = []) => (await pool.query(toPgPlaceholders(sql), params)).rows,
    run: async (sql, params = []) => { await pool.query(toPgPlaceholders(sql), params); },
    insert: async (sql, params = []) => {
      const result = await pool.query(`${toPgPlaceholders(sql)} RETURNING id`, params);
      return Number(result.rows[0].id);
    },
    close: async () => pool.end()
  };
}

async function openExternal(cfg) {
  if (cfg.storage === 'mysql') return openMysql(cfg);
  if (cfg.storage === 'postgres') return openPostgres(cfg);
  throw new Error('Неизвестный тип базы');
}

// Проверка подключения без сохранения
async function testConnection(cfg) {
  if (cfg.storage === 'sqlite') return;
  const conn = await openExternal(cfg);
  try {
    await conn.query('SELECT 1');
  } finally {
    await conn.close();
  }
}

function schemaStatements(dialect) {
  const idColumn = dialect === 'sqlite'
    ? 'INTEGER PRIMARY KEY AUTOINCREMENT'
    : dialect === 'mysql' ? 'INT AUTO_INCREMENT PRIMARY KEY' : 'SERIAL PRIMARY KEY';
  const str = (n) => (dialect === 'mysql' ? `VARCHAR(${n})` : 'TEXT');

  return [
    `CREATE TABLE IF NOT EXISTS users (
      id ${idColumn},
      user_id ${str(6)} UNIQUE NOT NULL,
      first_name ${str(64)} NOT NULL,
      last_name ${str(64)},
      email ${str(128)} UNIQUE NOT NULL,
      password_hash ${str(100)} NOT NULL,
      status ${str(16)} NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      created_at ${str(19)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS friendships (
      id ${idColumn},
      user_a INTEGER NOT NULL,
      user_b INTEGER NOT NULL,
      created_at ${str(19)} NOT NULL,
      UNIQUE (user_a, user_b)
    )`,
    `CREATE TABLE IF NOT EXISTS messages (
      id ${idColumn},
      sender_id INTEGER NOT NULL,
      receiver_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      created_at ${str(19)} NOT NULL,
      read_at ${str(19)}
    )`,
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
      id ${idColumn},
      user_id INTEGER NOT NULL,
      endpoint TEXT NOT NULL,
      subscription TEXT NOT NULL,
      created_at ${str(19)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS attachments (
      id ${idColumn},
      message_id INTEGER NOT NULL,
      file_path ${str(512)} NOT NULL,
      original_name ${str(255)} NOT NULL,
      mime_type ${str(128)} NOT NULL,
      file_size INTEGER NOT NULL,
      created_at ${str(19)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
      setting_key ${str(64)} PRIMARY KEY,
      setting_value ${str(255)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS backgrounds (
      id ${idColumn},
      title ${str(120)} NOT NULL,
      file_path ${str(512)} NOT NULL,
      mime_type ${str(64)} NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at ${str(19)} NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ringtones (
      id ${idColumn},
      title ${str(120)} NOT NULL,
      file_path ${str(512)} NOT NULL,
      mime_type ${str(64)} NOT NULL,
      file_size INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at ${str(19)} NOT NULL
    )`
  ];
}

// Старая схема SQLite (вход по логину) пересоздаётся
async function migrateLegacySqlite(conn) {
  const columns = (await conn.query('PRAGMA table_info(users)')).map((c) => c.name);
  if (columns.length > 0 && !columns.includes('email')) {
    for (const table of ['messages', 'friendships', 'users']) {
      await conn.run(`DROP TABLE IF EXISTS ${table}`);
    }
  }
}

// Старые 7-значные ID переписываются: админ 0, остальные 1, 2, 3...
async function renumberSqliteUsers(conn) {
  const rows = await conn.query('SELECT id, user_id, is_admin FROM users ORDER BY id');
  const needsRenumber = rows.some((r) => String(r.user_id).length > 6 || (r.is_admin ? r.user_id !== '0' : r.user_id === '0'));
  if (!needsRenumber) return;

  await conn.run("UPDATE users SET user_id = 'tmp' || id");
  let next = 1;
  for (const row of rows) {
    await conn.run('UPDATE users SET user_id = ? WHERE id = ?', [row.is_admin ? '0' : String(next++), row.id]);
  }
}


// Ключ переписки для пары пользователей: всегда "меньший-больший", например "3-7"
function conversationKey(a, b) {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

async function columnExists(conn, table, column) {
  if (conn.dialect === 'sqlite') {
    const rows = await conn.query(`PRAGMA table_info(${table})`);
    return rows.some((r) => r.name === column);
  }
  if (conn.dialect === 'mysql') {
    const rows = await conn.query(
      'SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
      [table, column]
    );
    return Number(rows[0].n) > 0;
  }
  const rows = await conn.query(
    'SELECT 1 FROM information_schema.columns WHERE table_name = ? AND column_name = ?',
    [table, column]
  );
  return rows.length > 0;
}

// Добавляет новые поля и индексы в уже существующие таблицы, ничего не удаляя
async function upgradeSchema(conn) {
  const str = (n) => (conn.dialect === 'mysql' ? `VARCHAR(${n})` : 'TEXT');
  const columns = [
    ['messages', 'conversation_key', str(32)],
    ['messages', 'hidden_by_sender', 'INTEGER NOT NULL DEFAULT 0'],
    ['messages', 'hidden_by_receiver', 'INTEGER NOT NULL DEFAULT 0'],
    ['messages', 'recalled_at', str(19)],
    ['friendships', 'hidden_for_a', 'INTEGER NOT NULL DEFAULT 0'],
    ['friendships', 'hidden_for_b', 'INTEGER NOT NULL DEFAULT 0'],
    ['users', 'avatar_path', str(512)],
    ['users', 'background_id', 'INTEGER'],
    ['messages', 'reply_to_id', 'INTEGER'],
    ['messages', 'edited_at', str(19)],
    ['users', 'last_seen', str(19)],
    ['backgrounds', 'device', `${str(16)} NOT NULL DEFAULT 'both'`],
    ['backgrounds', 'theme', `${str(16)} NOT NULL DEFAULT 'both'`],
    ['users', 'bg_dark_desktop', 'INTEGER'],
    ['users', 'bg_light_desktop', 'INTEGER'],
    ['users', 'bg_dark_mobile', 'INTEGER'],
    ['users', 'bg_light_mobile', 'INTEGER'],
    ['users', 'font_size', `${str(16)} NOT NULL DEFAULT 'medium'`]
  ];
  for (const [table, column, definition] of columns) {
    if (!(await columnExists(conn, table, column))) {
      await conn.run(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }

  const indexes = [
    ['idx_messages_conversation', 'messages', 'conversation_key, id'],
    ['idx_messages_sender', 'messages', 'sender_id, receiver_id'],
    ['idx_messages_receiver', 'messages', 'receiver_id, sender_id']
  ];
  for (const [name, table, cols] of indexes) {
    try {
      await conn.run(`CREATE INDEX ${name} ON ${table} (${cols})`);
    } catch (err) {
      // Индекс уже существует
    }
  }

  // Старым сообщениям заполняем ключ переписки
  const rows = await conn.query('SELECT id, sender_id, receiver_id FROM messages WHERE conversation_key IS NULL');
  for (const row of rows) {
    await conn.run('UPDATE messages SET conversation_key = ? WHERE id = ?',
      [conversationKey(row.sender_id, row.receiver_id), row.id]);
  }
}

async function createSchema(conn) {
  if (conn.dialect === 'sqlite') await migrateLegacySqlite(conn);
  for (const sql of schemaStatements(conn.dialect)) {
    await conn.run(sql);
  }
  await upgradeSchema(conn);
  if (conn.dialect === 'sqlite') await renumberSqliteUsers(conn);
}

// Подключает выбранную базу (external = null означает SQLite) и создаёт таблицы
async function connectDatabase(external) {
  if (current) {
    await current.close();
    current = null;
  }
  const conn = external ? await openExternal(external) : await openSqlite();
  await createSchema(conn);
  current = conn;
  return conn;
}

module.exports = { connectDatabase, testConnection, db, stamp, conversationKey };

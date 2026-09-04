const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Kalau ada DATA_DIR (di-set lewat environment variable, arahnya ke Volume permanen di Railway),
// simpan database di situ supaya tidak ikut hilang saat server restart/redeploy.
// Kalau tidak ada (misal saat development lokal), tetap simpan di folder proyek seperti biasa.
const DATA_DIR = process.env.DATA_DIR || __dirname;
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const db = new Database(path.join(DATA_DIR, 'chat.db'));

db.pragma('journal_mode = WAL');

// Tabel pengguna
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT,
    chatku_id TEXT,
    avatar_url TEXT,
    created_at INTEGER NOT NULL
  )
`);

// Migrasi otomatis untuk database lama yang belum punya kolom-kolom berikut
const userColumns = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
if (!userColumns.includes('password_hash')) {
  db.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
}
if (!userColumns.includes('chatku_id')) {
  db.exec('ALTER TABLE users ADD COLUMN chatku_id TEXT');
}
if (!userColumns.includes('avatar_url')) {
  db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT');
}

// Generator ChatKu ID: 7 karakter acak, huruf besar + angka, tanpa karakter ambigu (0/O, 1/I)
// supaya mudah dibaca & diketik ulang saat berbagi ID ke teman.
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateChatkuId() {
  let id;
  do {
    id = Array.from({ length: 7 }, () => ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]).join('');
  } while (db.prepare('SELECT 1 FROM users WHERE chatku_id = ?').get(id));
  return id;
}

// Berikan ChatKu ID ke user lama yang belum punya (migrasi dari versi sebelumnya)
const usersWithoutId = db.prepare('SELECT id FROM users WHERE chatku_id IS NULL').all();
for (const u of usersWithoutId) {
  db.prepare('UPDATE users SET chatku_id = ? WHERE id = ?').run(generateChatkuId(), u.id);
}

// Tabel pesan
db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    receiver_id TEXT NOT NULL,
    content TEXT NOT NULL,
    message_type TEXT DEFAULT 'text',
    file_url TEXT,
    file_name TEXT,
    file_size INTEGER,
    created_at INTEGER NOT NULL,
    is_read INTEGER DEFAULT 0
  )
`);

// Migrasi otomatis untuk database lama yang belum punya kolom-kolom file
const messageColumns = db.prepare("PRAGMA table_info(messages)").all().map(c => c.name);
const requiredMessageColumns = {
  message_type: "TEXT DEFAULT 'text'",
  file_url: 'TEXT',
  file_name: 'TEXT',
  file_size: 'INTEGER'
};
for (const [col, def] of Object.entries(requiredMessageColumns)) {
  if (!messageColumns.includes(col)) {
    db.exec(`ALTER TABLE messages ADD COLUMN ${col} ${def}`);
  }
}

// Tabel kontak: siapa saja yang sudah SENGAJA ditambahkan oleh siapa (relasi satu arah).
// Daftar kontak yang ditampilkan ke user = kontak di tabel ini DITAMBAH siapa pun yang
// sudah pernah bertukar pesan dengannya (lihat query di server.js) — supaya kalau ada
// yang menambahkan kita duluan lalu kirim pesan, kita tetap bisa lihat & balas.
db.exec(`
  CREATE TABLE IF NOT EXISTS contacts (
    owner_id TEXT NOT NULL,
    contact_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (owner_id, contact_id)
  )
`);

// ===== Chat Grup =====
db.exec(`
  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    avatar_url TEXT,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT DEFAULT 'member',
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (group_id, user_id)
  )
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS group_messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT NOT NULL,
    message_type TEXT DEFAULT 'text',
    file_url TEXT,
    file_name TEXT,
    file_size INTEGER,
    created_at INTEGER NOT NULL
  )
`);

// Menyimpan kapan terakhir kali seorang user "membuka" grup tertentu -> dasar hitung badge belum dibaca
db.exec(`
  CREATE TABLE IF NOT EXISTS group_reads (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    last_read_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (group_id, user_id)
  )
`);

db.generateChatkuId = generateChatkuId;
module.exports = db;

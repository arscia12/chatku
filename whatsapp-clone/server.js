const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');

const app = express();
const server = http.createServer(app);
// Naikkan timeout bawaan Node.js (default 2 menit) supaya upload file/video besar
// tidak keburu diputus server sebelum selesai terkirim.
server.timeout = 5 * 60 * 1000; // 5 menit
server.headersTimeout = 5 * 60 * 1000 + 5000;
server.requestTimeout = 5 * 60 * 1000;
const io = new Server(server);

// Pastikan folder uploads ada -- disimpan di Volume permanen (DATA_DIR) kalau ada,
// supaya file yang di-upload tidak ikut hilang saat server restart/redeploy.
const DATA_DIR = process.env.DATA_DIR || __dirname;
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.json());

// Konfigurasi upload: nama file diacak supaya tidak bentrok/ketebak,
// ekstensi asli dipertahankan agar tetap bisa dibuka dengan benar.
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB (dinaikkan supaya video pendek bisa terkirim)
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    // Blokir tipe file yang berpotensi berbahaya untuk dijalankan langsung dari browser
    const blockedExt = ['.exe', '.bat', '.cmd', '.sh', '.msi', '.js', '.html', '.php'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (blockedExt.includes(ext)) {
      return cb(new Error('Tipe file ini tidak diizinkan'));
    }
    cb(null, true);
  }
});

// PENTING (untuk production): pindahkan nilai ini ke environment variable,
// jangan biarkan tertulis langsung di kode saat aplikasi benar-benar dipakai publik.
const JWT_SECRET = process.env.JWT_SECRET || 'ganti-string-rahasia-ini-sebelum-deploy';
const TOKEN_EXPIRY = '7d';

// Menyimpan pemetaan userId -> socketId untuk user yang sedang online
const onlineUsers = new Map(); // userId -> socketId

// Username yang jadi Admin (bisa lihat semua user & kirim broadcast).
// Diset langsung di sini supaya simpel -- ganti sesuai kebutuhan.
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'Filagaming_Official';
function isAdminUser(username) {
  return username === ADMIN_USERNAME;
}

function generateToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
}

// Middleware: memastikan request membawa token yang valid sebelum lanjut
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Token tidak ditemukan, silakan login ulang' });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET); // { id, username }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesi sudah tidak valid, silakan login ulang' });
  }
}

// Middleware tambahan: hanya boleh lanjut kalau usernya Admin
function authenticateAdmin(req, res, next) {
  authenticate(req, res, () => {
    if (!isAdminUser(req.user.username)) {
      return res.status(403).json({ error: 'Khusus Admin' });
    }
    next();
  });
}

// ---------- REST API ----------

// Upload gambar/video/file — mengembalikan URL yang bisa dipakai saat mengirim pesan
app.post('/api/upload', authenticate, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE'
        ? 'Ukuran file maksimal 50MB'
        : (err.message || 'Gagal mengunggah file');
      return res.status(400).json({ error: message });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Tidak ada file yang dikirim' });
    }
    let type = 'file';
    if (req.file.mimetype.startsWith('image/')) type = 'image';
    else if (req.file.mimetype.startsWith('video/')) type = 'video';
    res.json({
      url: `/uploads/${req.file.filename}`,
      name: req.file.originalname,
      size: req.file.size,
      type
    });
  });
});

// Upload/ganti foto profil
app.post('/api/profile/avatar', authenticate, (req, res) => {
  upload.single('avatar')(req, res, (err) => {
    if (err) {
      const message = err.code === 'LIMIT_FILE_SIZE'
        ? 'Ukuran foto maksimal 10MB'
        : (err.message || 'Gagal mengunggah foto');
      return res.status(400).json({ error: message });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Tidak ada file yang dikirim' });
    }
    if (!req.file.mimetype.startsWith('image/')) {
      fs.unlink(req.file.path, () => {}); // buang file yang bukan gambar
      return res.status(400).json({ error: 'File harus berupa gambar' });
    }

    // Hapus foto lama dari disk (kalau ada) supaya tidak menumpuk file tak terpakai
    const oldUser = db.prepare('SELECT avatar_url FROM users WHERE id = ?').get(req.user.id);
    if (oldUser && oldUser.avatar_url) {
      const oldPath = path.join(UPLOADS_DIR, path.basename(oldUser.avatar_url));
      fs.unlink(oldPath, () => {}); // abaikan jika gagal/tidak ada
    }

    const avatarUrl = `/uploads/${req.file.filename}`;
    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(avatarUrl, req.user.id);

    // Beri tahu semua client yang online supaya foto ter-update real-time di daftar kontak mereka
    io.emit('avatar_updated', { userId: req.user.id, avatarUrl });

    res.json({ avatarUrl });
  });
});

// Daftar akun baru
app.post('/api/register', (req, res) => {
  const { username, password } = req.body;

  if (!username || !username.trim()) {
    return res.status(400).json({ error: 'Username wajib diisi' });
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Password minimal 6 karakter' });
  }
  const cleanUsername = username.trim();

  const existing = db.prepare('SELECT * FROM users WHERE username = ?').get(cleanUsername);

  if (existing && existing.password_hash) {
    // Sudah ada akun dengan password -> username benar-benar terpakai
    return res.status(409).json({ error: 'Username sudah dipakai, coba yang lain' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  let user;

  if (existing && !existing.password_hash) {
    // Akun lama (dari sebelum fitur password ada) -> pasangkan password sekarang
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, existing.id);
    const chatkuId = existing.chatku_id || db.generateChatkuId();
    if (!existing.chatku_id) {
      db.prepare('UPDATE users SET chatku_id = ? WHERE id = ?').run(chatkuId, existing.id);
    }
    user = { id: existing.id, username: existing.username, chatkuId, avatarUrl: existing.avatar_url || null };
  } else {
    const id = uuidv4();
    const chatkuId = db.generateChatkuId();
    db.prepare('INSERT INTO users (id, username, password_hash, chatku_id, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, cleanUsername, passwordHash, chatkuId, Date.now());
    user = { id, username: cleanUsername, chatkuId, avatarUrl: null };
  }

  const token = generateToken(user);
  res.json({ token, ...user, isAdmin: isAdminUser(user.username) });
});

// Masuk dengan akun yang sudah ada
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username dan password wajib diisi' });
  }
  const cleanUsername = username.trim();

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(cleanUsername);

  // Pesan error sengaja dibuat sama (tidak membedakan "username salah" vs
  // "password salah") supaya orang lain tidak bisa menebak username mana yang terdaftar.
  const genericError = { error: 'Username atau password salah' };

  if (!user || !user.password_hash) {
    return res.status(401).json(genericError);
  }
  const validPassword = bcrypt.compareSync(password, user.password_hash);
  if (!validPassword) {
    return res.status(401).json(genericError);
  }

  let chatkuId = user.chatku_id;
  if (!chatkuId) {
    chatkuId = db.generateChatkuId();
    db.prepare('UPDATE users SET chatku_id = ? WHERE id = ?').run(chatkuId, user.id);
  }

  const token = generateToken({ id: user.id, username: user.username });
  res.json({ token, id: user.id, username: user.username, chatkuId, avatarUrl: user.avatar_url || null, isAdmin: isAdminUser(user.username) });
});

// Ambil daftar kontak: yang sudah ditambahkan secara sengaja, DITAMBAH siapa pun
// yang sudah punya riwayat chat dengan kita (misal mereka duluan yang menambahkan kita).
// Tidak ada endpoint yang menampilkan SEMUA pengguna terdaftar -- harus tahu ID-nya dulu.
app.get('/api/contacts/:myId', authenticate, (req, res) => {
  if (req.user.id !== req.params.myId) {
    return res.status(403).json({ error: 'Tidak diizinkan' });
  }
  const myId = req.params.myId;
  const rows = db.prepare(`
    SELECT DISTINCT u.id, u.username, u.chatku_id, u.avatar_url,
      (SELECT m.content FROM messages m
        WHERE (m.sender_id = u.id AND m.receiver_id = @myId) OR (m.sender_id = @myId AND m.receiver_id = u.id)
        ORDER BY m.created_at DESC LIMIT 1) AS last_content,
      (SELECT m.message_type FROM messages m
        WHERE (m.sender_id = u.id AND m.receiver_id = @myId) OR (m.sender_id = @myId AND m.receiver_id = u.id)
        ORDER BY m.created_at DESC LIMIT 1) AS last_type,
      (SELECT m.created_at FROM messages m
        WHERE (m.sender_id = u.id AND m.receiver_id = @myId) OR (m.sender_id = @myId AND m.receiver_id = u.id)
        ORDER BY m.created_at DESC LIMIT 1) AS last_time,
      (SELECT m.sender_id FROM messages m
        WHERE (m.sender_id = u.id AND m.receiver_id = @myId) OR (m.sender_id = @myId AND m.receiver_id = u.id)
        ORDER BY m.created_at DESC LIMIT 1) AS last_sender,
      (SELECT COUNT(*) FROM messages m
        WHERE m.sender_id = u.id AND m.receiver_id = @myId AND m.is_read = 0) AS unread_count
    FROM users u
    WHERE u.id IN (
      SELECT contact_id FROM contacts WHERE owner_id = @myId
      UNION
      SELECT sender_id FROM messages WHERE receiver_id = @myId
      UNION
      SELECT receiver_id FROM messages WHERE sender_id = @myId
    ) AND u.id != @myId
    ORDER BY last_time DESC
  `).all({ myId });

  const withStatus = rows.map(u => ({
    id: u.id,
    username: u.username,
    chatkuId: u.chatku_id,
    avatarUrl: u.avatar_url,
    online: onlineUsers.has(u.id),
    unreadCount: u.unread_count,
    lastMessage: u.last_content !== null ? {
      content: u.last_content,
      type: u.last_type,
      createdAt: u.last_time,
      isMine: u.last_sender === myId
    } : null
  }));
  res.json(withStatus);
});

// Tambah kontak baru berdasarkan ChatKu ID milik orang lain
app.post('/api/contacts', authenticate, (req, res) => {
  const { chatkuId } = req.body;
  if (!chatkuId || !chatkuId.trim()) {
    return res.status(400).json({ error: 'ID wajib diisi' });
  }
  const cleanId = chatkuId.trim().toUpperCase();

  const target = db.prepare('SELECT id, username, chatku_id, avatar_url FROM users WHERE chatku_id = ?').get(cleanId);
  if (!target) {
    return res.status(404).json({ error: 'ID tidak ditemukan. Pastikan ID sudah benar.' });
  }
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'Tidak bisa menambahkan diri sendiri' });
  }

  db.prepare(`
    INSERT INTO contacts (owner_id, contact_id, created_at) VALUES (?, ?, ?)
    ON CONFLICT (owner_id, contact_id) DO NOTHING
  `).run(req.user.id, target.id, Date.now());

  res.json({
    id: target.id,
    username: target.username,
    chatkuId: target.chatku_id,
    avatarUrl: target.avatar_url,
    online: onlineUsers.has(target.id)
  });
});

// ===== Admin Panel =====

// Lihat semua user yang terdaftar (khusus Admin)
app.get('/api/admin/users', authenticateAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT id, username, chatku_id, avatar_url, created_at
    FROM users
    ORDER BY created_at DESC
  `).all();

  const result = users.map(u => ({
    id: u.id,
    username: u.username,
    chatkuId: u.chatku_id,
    avatarUrl: u.avatar_url,
    createdAt: u.created_at,
    online: onlineUsers.has(u.id),
    isAdmin: isAdminUser(u.username)
  }));
  res.json(result);
});

// Kirim pesan siaran (broadcast) ke SEMUA user terdaftar (khusus Admin)
app.post('/api/admin/broadcast', authenticateAdmin, (req, res) => {
  const { content } = req.body;
  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Isi pesan wajib diisi' });
  }
  const cleanContent = content.trim();
  const adminId = req.user.id;

  const targets = db.prepare('SELECT id FROM users WHERE id != ?').all(adminId);
  const now = Date.now();
  let sentCount = 0;

  for (const target of targets) {
    const message = {
      id: uuidv4(),
      sender_id: adminId,
      receiver_id: target.id,
      content: cleanContent,
      message_type: 'text',
      file_url: null,
      file_name: null,
      file_size: null,
      created_at: now,
      is_read: 0
    };
    db.prepare(`
      INSERT INTO messages (id, sender_id, receiver_id, content, message_type, file_url, file_name, file_size, created_at, is_read)
      VALUES (@id, @sender_id, @receiver_id, @content, @message_type, @file_url, @file_name, @file_size, @created_at, @is_read)
    `).run(message);

    const receiverSocketId = onlineUsers.get(target.id);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('receive_message', message);
    }
    sentCount++;
  }

  res.json({ success: true, sentCount });
});

// ===== Chat Grup =====

// Buat grup baru
app.post('/api/groups', authenticate, (req, res) => {
  const { name, memberChatkuIds } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Nama grup wajib diisi' });
  }
  if (!Array.isArray(memberChatkuIds) || memberChatkuIds.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal 1 anggota' });
  }

  const members = [];
  for (const cid of memberChatkuIds) {
    const u = db.prepare('SELECT id, username FROM users WHERE chatku_id = ?').get(String(cid).trim().toUpperCase());
    if (u && u.id !== req.user.id && !members.find(m => m.id === u.id)) members.push(u);
  }
  if (members.length === 0) {
    return res.status(400).json({ error: 'Tidak ada anggota valid yang ditemukan' });
  }

  const groupId = uuidv4();
  const now = Date.now();
  db.prepare('INSERT INTO groups (id, name, created_by, created_at) VALUES (?, ?, ?, ?)')
    .run(groupId, name.trim(), req.user.id, now);
  db.prepare('INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
    .run(groupId, req.user.id, 'admin', now);
  db.prepare('INSERT INTO group_reads (group_id, user_id, last_read_at) VALUES (?, ?, ?)')
    .run(groupId, req.user.id, now);
  for (const m of members) {
    db.prepare('INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)')
      .run(groupId, m.id, 'member', now);
  }

  // Kabari anggota yang sedang online supaya grup baru langsung muncul di layar mereka
  for (const m of members) {
    const sId = onlineUsers.get(m.id);
    if (sId) io.to(sId).emit('group_created', { groupId });
  }

  res.json({ id: groupId, name: name.trim() });
});

// Ambil daftar grup yang saya ikuti, lengkap dengan preview pesan terakhir & jumlah belum dibaca
app.get('/api/groups/:myId', authenticate, (req, res) => {
  if (req.user.id !== req.params.myId) {
    return res.status(403).json({ error: 'Tidak diizinkan' });
  }
  const myId = req.params.myId;

  const rows = db.prepare(`
    SELECT g.id, g.name, g.avatar_url,
      (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count,
      (SELECT gm.content FROM group_messages gm WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_content,
      (SELECT gm.message_type FROM group_messages gm WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_type,
      (SELECT gm.created_at FROM group_messages gm WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_time,
      (SELECT gm.sender_id FROM group_messages gm WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_sender_id,
      (SELECT u.username FROM group_messages gm JOIN users u ON u.id = gm.sender_id WHERE gm.group_id = g.id ORDER BY gm.created_at DESC LIMIT 1) AS last_sender_name,
      (SELECT COUNT(*) FROM group_messages gm
        WHERE gm.group_id = g.id AND gm.sender_id != @myId
        AND gm.created_at > COALESCE((SELECT last_read_at FROM group_reads gr WHERE gr.group_id = g.id AND gr.user_id = @myId), 0)
      ) AS unread_count
    FROM groups g
    WHERE g.id IN (SELECT group_id FROM group_members WHERE user_id = @myId)
    ORDER BY last_time DESC
  `).all({ myId });

  const result = rows.map(g => ({
    id: g.id,
    isGroup: true,
    name: g.name,
    avatarUrl: g.avatar_url,
    memberCount: g.member_count,
    unreadCount: g.unread_count,
    lastMessage: g.last_content !== null ? {
      content: g.last_content,
      type: g.last_type,
      createdAt: g.last_time,
      isMine: g.last_sender_id === myId,
      senderName: g.last_sender_name
    } : null
  }));
  res.json(result);
});

// Ambil riwayat pesan sebuah grup (harus jadi anggota)
app.get('/api/groups/:groupId/messages', authenticate, (req, res) => {
  const { groupId } = req.params;
  const isMember = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, req.user.id);
  if (!isMember) {
    return res.status(403).json({ error: 'Anda bukan anggota grup ini' });
  }
  const messages = db.prepare(`
    SELECT gm.*, u.username AS sender_name, u.avatar_url AS sender_avatar
    FROM group_messages gm
    JOIN users u ON u.id = gm.sender_id
    WHERE gm.group_id = ?
    ORDER BY gm.created_at ASC
  `).all(groupId);
  res.json(messages);
});

// Ambil daftar anggota sebuah grup (harus jadi anggota)
app.get('/api/groups/:groupId/members', authenticate, (req, res) => {
  const { groupId } = req.params;
  const isMember = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, req.user.id);
  if (!isMember) {
    return res.status(403).json({ error: 'Anda bukan anggota grup ini' });
  }
  const members = db.prepare(`
    SELECT u.id, u.username, u.avatar_url, u.chatku_id, gmem.role
    FROM group_members gmem
    JOIN users u ON u.id = gmem.user_id
    WHERE gmem.group_id = ?
    ORDER BY gmem.role ASC, u.username COLLATE NOCASE ASC
  `).all(groupId);
  res.json(members.map(m => ({
    id: m.id,
    username: m.username,
    avatarUrl: m.avatar_url,
    chatkuId: m.chatku_id,
    role: m.role
  })));
});

// Ganti nama grup (khusus admin)
app.patch('/api/groups/:groupId', authenticate, (req, res) => {
  const { groupId } = req.params;
  const { name } = req.body;

  const myMembership = db.prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, req.user.id);
  if (!myMembership) return res.status(403).json({ error: 'Anda bukan anggota grup ini' });
  if (myMembership.role !== 'admin') return res.status(403).json({ error: 'Hanya admin yang bisa mengubah nama grup' });
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nama grup wajib diisi' });

  db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(name.trim(), groupId);
  broadcastGroupUpdate(groupId);
  res.json({ name: name.trim() });
});

// Tambah anggota baru ke grup (khusus admin)
app.post('/api/groups/:groupId/members', authenticate, (req, res) => {
  const { groupId } = req.params;
  const { chatkuId } = req.body;

  const myMembership = db.prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, req.user.id);
  if (!myMembership) return res.status(403).json({ error: 'Anda bukan anggota grup ini' });
  if (myMembership.role !== 'admin') return res.status(403).json({ error: 'Hanya admin yang bisa menambah anggota' });
  if (!chatkuId || !chatkuId.trim()) return res.status(400).json({ error: 'ChatKu ID wajib diisi' });

  const target = db.prepare('SELECT id, username, avatar_url FROM users WHERE chatku_id = ?').get(chatkuId.trim().toUpperCase());
  if (!target) return res.status(404).json({ error: 'ID tidak ditemukan. Pastikan ID sudah benar.' });

  const already = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, target.id);
  if (already) return res.status(409).json({ error: 'Orang ini sudah jadi anggota grup' });

  const now = Date.now();
  db.prepare('INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(groupId, target.id, 'member', now);
  db.prepare('INSERT INTO group_reads (group_id, user_id, last_read_at) VALUES (?, ?, ?)').run(groupId, target.id, now);

  // Kabari anggota baru (kalau online) supaya grup langsung muncul di daftarnya
  const newMemberSocket = onlineUsers.get(target.id);
  if (newMemberSocket) io.to(newMemberSocket).emit('group_created', { groupId });
  broadcastGroupUpdate(groupId);

  res.json({ id: target.id, username: target.username, avatarUrl: target.avatar_url, role: 'member' });
});

// Keluarkan anggota (admin mengeluarkan orang lain) ATAU keluar sendiri dari grup
app.delete('/api/groups/:groupId/members/:userId', authenticate, (req, res) => {
  const { groupId, userId } = req.params;

  const myMembership = db.prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?').get(groupId, req.user.id);
  if (!myMembership) return res.status(403).json({ error: 'Anda bukan anggota grup ini' });

  const isSelfLeaving = userId === req.user.id;
  if (!isSelfLeaving && myMembership.role !== 'admin') {
    return res.status(403).json({ error: 'Hanya admin yang bisa mengeluarkan anggota' });
  }

  db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(groupId, userId);
  db.prepare('DELETE FROM group_reads WHERE group_id = ? AND user_id = ?').run(groupId, userId);

  const remaining = db.prepare('SELECT user_id, role FROM group_members WHERE group_id = ?').all(groupId);

  if (remaining.length === 0) {
    // Grup kosong -> hapus grup & semua pesannya
    db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
    db.prepare('DELETE FROM group_messages WHERE group_id = ?').run(groupId);
  } else if (!remaining.some(m => m.role === 'admin')) {
    // Admin terakhir keluar -> promosikan anggota paling lama jadi admin baru
    const promote = db.prepare('SELECT user_id FROM group_members WHERE group_id = ? ORDER BY joined_at ASC LIMIT 1').get(groupId);
    if (promote) db.prepare('UPDATE group_members SET role = ? WHERE group_id = ? AND user_id = ?').run('admin', groupId, promote.user_id);
  }

  broadcastGroupUpdate(groupId);
  if (!isSelfLeaving) {
    const removedSocket = onlineUsers.get(userId);
    if (removedSocket) io.to(removedSocket).emit('group_removed', { groupId });
  }

  res.json({ success: true });
});

function broadcastGroupUpdate(groupId) {
  const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId);
  for (const m of members) {
    const sId = onlineUsers.get(m.user_id);
    if (sId) io.to(sId).emit('group_updated', { groupId });
  }
}

// Ambil riwayat percakapan antara dua user (butuh login, dan harus salah satu pihaknya)
app.get('/api/messages/:userA/:userB', authenticate, (req, res) => {
  const { userA, userB } = req.params;
  if (req.user.id !== userA && req.user.id !== userB) {
    return res.status(403).json({ error: 'Tidak diizinkan' });
  }
  const messages = db.prepare(`
    SELECT * FROM messages
    WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
    ORDER BY created_at ASC
  `).all(userA, userB, userB, userA);
  res.json(messages);
});

// ---------- SOCKET.IO (real-time) ----------

io.on('connection', (socket) => {
  let currentUserId = null;

  // Client mengirim token (bukan sekadar userId mentah) untuk membuktikan identitasnya
  socket.on('identify', (token) => {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      currentUserId = payload.id;
      onlineUsers.set(currentUserId, socket.id);
      socket.broadcast.emit('user_online', currentUserId);
    } catch (err) {
      socket.emit('auth_error', 'Sesi tidak valid, silakan login ulang');
      socket.disconnect();
    }
  });

  // Mengirim pesan (teks, gambar, atau file) — ke user perorangan ATAU ke grup
  socket.on('send_message', ({ receiverId, groupId, content, messageType, fileUrl, fileName, fileSize }) => {
    if (!currentUserId) return; // belum ter-autentikasi

    const type = ['image', 'video', 'file'].includes(messageType) ? messageType : 'text';
    if (type === 'text' && (!content || !content.trim())) return;
    if (type !== 'text' && !fileUrl) return;
    const cleanContent = type === 'text' ? content.trim() : (content || '').trim();

    // ---- Pesan ke GRUP ----
    if (groupId) {
      const isMember = db.prepare('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?')
        .get(groupId, currentUserId);
      if (!isMember) return;

      const message = {
        id: uuidv4(),
        group_id: groupId,
        sender_id: currentUserId,
        content: cleanContent,
        message_type: type,
        file_url: fileUrl || null,
        file_name: fileName || null,
        file_size: fileSize || null,
        created_at: Date.now()
      };

      db.prepare(`
        INSERT INTO group_messages (id, group_id, sender_id, content, message_type, file_url, file_name, file_size, created_at)
        VALUES (@id, @group_id, @sender_id, @content, @message_type, @file_url, @file_name, @file_size, @created_at)
      `).run(message);

      const senderUser = db.prepare('SELECT username, avatar_url FROM users WHERE id = ?').get(currentUserId);
      const fullMessage = { ...message, sender_name: senderUser.username, sender_avatar: senderUser.avatar_url };

      const members = db.prepare('SELECT user_id FROM group_members WHERE group_id = ?').all(groupId);
      for (const m of members) {
        const sId = onlineUsers.get(m.user_id);
        if (sId) io.to(sId).emit('receive_group_message', fullMessage);
      }
      return;
    }

    // ---- Pesan ke USER PERORANGAN (seperti sebelumnya) ----
    const message = {
      id: uuidv4(),
      sender_id: currentUserId,
      receiver_id: receiverId,
      content: cleanContent,
      message_type: type,
      file_url: fileUrl || null,
      file_name: fileName || null,
      file_size: fileSize || null,
      created_at: Date.now(),
      is_read: 0
    };

    db.prepare(`
      INSERT INTO messages (id, sender_id, receiver_id, content, message_type, file_url, file_name, file_size, created_at, is_read)
      VALUES (@id, @sender_id, @receiver_id, @content, @message_type, @file_url, @file_name, @file_size, @created_at, @is_read)
    `).run(message);

    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('receive_message', message);
    }
    socket.emit('message_sent', message);
  });

  // Indikator "sedang mengetik..."
  socket.on('typing', ({ receiverId }) => {
    if (!currentUserId) return;
    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('user_typing', { senderId: currentUserId });
    }
  });

  socket.on('stop_typing', ({ receiverId }) => {
    if (!currentUserId) return;
    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('user_stop_typing', { senderId: currentUserId });
    }
  });

  // Penerima menandai pesan dari kontak tertentu sebagai sudah dibaca
  // (dipanggil saat membuka chat, atau saat pesan baru masuk ketika chat itu sedang terbuka)
  socket.on('mark_read', ({ contactId }) => {
    if (!currentUserId || !contactId) return;

    const result = db.prepare(`
      UPDATE messages SET is_read = 1
      WHERE sender_id = ? AND receiver_id = ? AND is_read = 0
    `).run(contactId, currentUserId);

    if (result.changes > 0) {
      // Beri tahu pengirim (kontak tsb) bahwa pesannya sudah dibaca, agar centang berubah biru
      const senderSocketId = onlineUsers.get(contactId);
      if (senderSocketId) {
        io.to(senderSocketId).emit('messages_read', { readerId: currentUserId });
      }
    }
  });

  // Menandai grup tertentu sebagai sudah dibaca (update waktu baca terakhir)
  socket.on('mark_group_read', ({ groupId }) => {
    if (!currentUserId || !groupId) return;
    db.prepare(`
      INSERT INTO group_reads (group_id, user_id, last_read_at) VALUES (?, ?, ?)
      ON CONFLICT (group_id, user_id) DO UPDATE SET last_read_at = excluded.last_read_at
    `).run(groupId, currentUserId, Date.now());
  });

  // ---------- Sinyal Panggilan Suara (WebRTC) ----------
  // Server di sini HANYA meneruskan pesan sinyal antar browser (siapa menelepon siapa,
  // data koneksi WebRTC). Suara aslinya mengalir langsung antar browser (peer-to-peer),
  // tidak lewat server sama sekali.

  socket.on('call_user', ({ receiverId, offer }) => {
    if (!currentUserId) return;
    const receiverSocketId = onlineUsers.get(receiverId);
    if (!receiverSocketId) {
      socket.emit('call_failed', { reason: 'offline' });
      return;
    }
    const caller = db.prepare('SELECT username, avatar_url FROM users WHERE id = ?').get(currentUserId);
    io.to(receiverSocketId).emit('incoming_call', {
      callerId: currentUserId,
      callerName: caller ? caller.username : 'Seseorang',
      callerAvatar: caller ? caller.avatar_url : null,
      offer
    });
  });

  socket.on('call_answer', ({ receiverId, answer }) => {
    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('call_answered', { answer });
    }
  });

  socket.on('ice_candidate', ({ receiverId, candidate }) => {
    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('ice_candidate', { candidate });
    }
  });

  socket.on('call_reject', ({ receiverId }) => {
    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('call_rejected');
    }
  });

  socket.on('call_end', ({ receiverId }) => {
    const receiverSocketId = onlineUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('call_ended');
    }
  });

  socket.on('disconnect', () => {
    if (currentUserId) {
      onlineUsers.delete(currentUserId);
      socket.broadcast.emit('user_offline', currentUserId);
    }
  });
});

const PORT = process.env.PORT || 3000; // ganti 3000 di sini jika port sudah dipakai program lain
server.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});

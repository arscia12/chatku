const socket = io();

// ===== State =====
let me = null; // { id, username, token }
let activeContact = null; // { id, username, online }
let contacts = [];
let typingTimeout = null;

// Setiap kali socket tersambung (pertama kali ATAU nyambung ulang setelah putus,
// misalnya karena server sempat restart/redeploy), kirim ulang identitas login.
// Tanpa ini, server jadi "lupa" siapa yang online walau tampilan di layar masih
// bilang online -- akibatnya pesan/panggilan yang dikirim ke/dari user itu gagal diam-diam.
socket.on('connect', () => {
  if (me) {
    socket.emit('identify', me.token);
    loadContacts(); // sinkronkan ulang status online & pesan yang mungkin terlewat saat putus
  }
});

// ===== Elemen DOM =====
const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');

const loginForm = document.getElementById('login-form');
const loginUsernameInput = document.getElementById('login-username');
const loginPasswordInput = document.getElementById('login-password');

const registerForm = document.getElementById('register-form');
const registerUsernameInput = document.getElementById('register-username');
const registerPasswordInput = document.getElementById('register-password');

const loginError = document.getElementById('login-error');
const authSubtitle = document.getElementById('auth-subtitle');
const toggleToRegister = document.getElementById('toggle-to-register');
const toggleToLogin = document.getElementById('toggle-to-login');

const myAvatar = document.getElementById('my-avatar');
const avatarInput = document.getElementById('avatar-input');
const myUsername = document.getElementById('my-username');
const myChatkuId = document.getElementById('my-chatku-id');
const logoutBtn = document.getElementById('logout-btn');
const searchInput = document.getElementById('search-contacts');
const contactsList = document.getElementById('contacts-list');
const addContactBtn = document.getElementById('add-contact-btn');
const addContactForm = document.getElementById('add-contact-form');
const addContactIdInput = document.getElementById('add-contact-id');
const addContactError = document.getElementById('add-contact-error');
const newGroupBtn = document.getElementById('new-group-btn');
const groupModal = document.getElementById('group-modal');
const groupModalClose = document.getElementById('group-modal-close');
const groupNameInput = document.getElementById('group-name-input');
const groupMemberList = document.getElementById('group-member-list');
const groupModalError = document.getElementById('group-modal-error');
const groupCreateBtn = document.getElementById('group-create-btn');

const chatHeaderClickable = document.getElementById('chat-header-clickable');
const groupInfoModal = document.getElementById('group-info-modal');
const groupInfoClose = document.getElementById('group-info-close');
const groupInfoAvatar = document.getElementById('group-info-avatar');
const groupInfoNameDisplay = document.getElementById('group-info-name-display');
const groupInfoNameInput = document.getElementById('group-info-name-input');
const groupInfoError = document.getElementById('group-info-error');
const groupInfoMemberCount = document.getElementById('group-info-member-count');
const groupInfoMemberList = document.getElementById('group-info-member-list');
const groupInfoAddBtn = document.getElementById('group-info-add-btn');
const groupInfoAddForm = document.getElementById('group-info-add-form');
const groupInfoAddId = document.getElementById('group-info-add-id');
const groupLeaveBtn = document.getElementById('group-leave-btn');

const adminPanelBtn = document.getElementById('admin-panel-btn');
const adminPanelModal = document.getElementById('admin-panel-modal');
const adminPanelClose = document.getElementById('admin-panel-close');
const adminUserCount = document.getElementById('admin-user-count');
const adminUserList = document.getElementById('admin-user-list');
const adminBroadcastText = document.getElementById('admin-broadcast-text');
const adminBroadcastStatus = document.getElementById('admin-broadcast-status');
const adminBroadcastSend = document.getElementById('admin-broadcast-send');

const callBtn = document.getElementById('call-btn');
const incomingCallModal = document.getElementById('incoming-call-modal');
const incomingCallAvatar = document.getElementById('incoming-call-avatar');
const incomingCallName = document.getElementById('incoming-call-name');
const acceptCallBtn = document.getElementById('accept-call-btn');
const rejectCallBtn = document.getElementById('reject-call-btn');
const activeCallBar = document.getElementById('active-call-bar');
const activeCallAvatar = document.getElementById('active-call-avatar');
const activeCallName = document.getElementById('active-call-name');
const activeCallTimer = document.getElementById('active-call-timer');
const muteCallBtn = document.getElementById('mute-call-btn');
const endCallBtn = document.getElementById('end-call-btn');
const remoteAudio = document.getElementById('remote-audio');

const chatEmpty = document.getElementById('chat-empty');
const chatActive = document.getElementById('chat-active');
const chatAvatar = document.getElementById('chat-avatar');
const chatUsername = document.getElementById('chat-username');
const chatStatus = document.getElementById('chat-status');
const backBtn = document.getElementById('back-btn');
const messagesContainer = document.getElementById('messages-container');
const messageForm = document.getElementById('message-form');
const messageInput = document.getElementById('message-input');
const attachBtn = document.getElementById('attach-btn');
const fileInput = document.getElementById('file-input');
const attachmentPreview = document.getElementById('attachment-preview');
const previewContent = document.getElementById('preview-content');
const previewForm = document.getElementById('preview-form');
const previewCaption = document.getElementById('preview-caption');
const previewSendBtn = document.getElementById('preview-send-btn');
const previewCloseBtn = document.getElementById('preview-close-btn');
const uploadProgressWrap = document.getElementById('upload-progress-wrap');
const uploadProgressBar = document.getElementById('upload-progress-bar');
const uploadProgressText = document.getElementById('upload-progress-text');

// ===== Helper =====
function initials(name) {
  return name.trim().charAt(0).toUpperCase();
}

function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function saveSession(user) {
  sessionStorage.setItem('chatku_user', JSON.stringify(user));
}
function loadSession() {
  const raw = sessionStorage.getItem('chatku_user');
  return raw ? JSON.parse(raw) : null;
}
function clearSession() {
  sessionStorage.removeItem('chatku_user');
}

// Header otorisasi untuk setiap request ke API yang butuh login
function authHeaders() {
  return { 'Authorization': `Bearer ${me.token}` };
}

// Menyetel avatar pada elemen tetap (my-avatar, chat-avatar): foto kalau ada, inisial kalau tidak
function setAvatarEl(el, item) {
  el.classList.toggle('group-avatar', !!item.isGroup);
  if (item.avatarUrl) {
    el.style.backgroundImage = `url('${item.avatarUrl}')`;
    el.textContent = '';
  } else if (item.isGroup) {
    el.style.backgroundImage = '';
    el.textContent = '👥';
  } else {
    el.style.backgroundImage = '';
    el.textContent = initials(item.username);
  }
}

// Membuat HTML avatar untuk elemen yang dirender ulang (daftar kontak/grup)
function avatarDivHtml(item) {
  if (item.avatarUrl) {
    return `<div class="avatar" style="background-image:url('${item.avatarUrl}')"></div>`;
  }
  if (item.isGroup) {
    return `<div class="avatar group-avatar">👥</div>`;
  }
  return `<div class="avatar">${initials(item.username)}</div>`;
}

// ===== Toggle antara form Masuk & Daftar =====
toggleToRegister.querySelector('a').addEventListener('click', (e) => {
  e.preventDefault();
  loginForm.classList.add('hidden');
  registerForm.classList.remove('hidden');
  toggleToRegister.classList.add('hidden');
  toggleToLogin.classList.remove('hidden');
  authSubtitle.textContent = 'Buat akun baru untuk mulai mengobrol';
  loginError.textContent = '';
});

toggleToLogin.querySelector('a').addEventListener('click', (e) => {
  e.preventDefault();
  registerForm.classList.add('hidden');
  loginForm.classList.remove('hidden');
  toggleToLogin.classList.add('hidden');
  toggleToRegister.classList.remove('hidden');
  authSubtitle.textContent = 'Masuk untuk mulai mengobrol';
  loginError.textContent = '';
});

// ===== Daftar =====
registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = registerUsernameInput.value.trim();
  const password = registerPasswordInput.value;
  loginError.textContent = '';

  try {
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) {
      loginError.textContent = data.error || 'Terjadi kesalahan';
      return;
    }
    me = data; // { token, id, username }
    saveSession(me);
    enterApp();
  } catch (err) {
    loginError.textContent = 'Tidak bisa terhubung ke server';
  }
});

// ===== Masuk =====
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = loginUsernameInput.value.trim();
  const password = loginPasswordInput.value;
  loginError.textContent = '';

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) {
      loginError.textContent = data.error || 'Terjadi kesalahan';
      return;
    }
    me = data; // { token, id, username }
    saveSession(me);
    enterApp();
  } catch (err) {
    loginError.textContent = 'Tidak bisa terhubung ke server';
  }
});

function enterApp() {
  loginScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  setAvatarEl(myAvatar, me);
  myUsername.textContent = me.username;
  myChatkuId.textContent = `ID: ${me.chatkuId}`;
  adminPanelBtn.classList.toggle('hidden', !me.isAdmin);
  socket.emit('identify', me.token);
  loadContacts();
}

myAvatar.addEventListener('click', () => avatarInput.click());

avatarInput.addEventListener('change', async () => {
  const file = avatarInput.files[0];
  avatarInput.value = '';
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    alert('File harus berupa gambar');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    alert('Ukuran foto maksimal 10MB');
    return;
  }

  try {
    const formData = new FormData();
    formData.append('avatar', file);
    const res = await fetch('/api/profile/avatar', {
      method: 'POST',
      headers: authHeaders(),
      body: formData
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Gagal mengunggah foto');
      return;
    }
    me.avatarUrl = data.avatarUrl;
    saveSession(me);
    setAvatarEl(myAvatar, me);
  } catch (err) {
    alert('Tidak bisa terhubung ke server saat mengunggah foto');
  }
});

myChatkuId.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(me.chatkuId);
    const original = myChatkuId.textContent;
    myChatkuId.textContent = 'Tersalin!';
    setTimeout(() => { myChatkuId.textContent = original; }, 1500);
  } catch (err) {
    // Clipboard API mungkin diblokir (mis. bukan https) -> abaikan saja, ID tetap terlihat
  }
});

logoutBtn.addEventListener('click', () => {
  clearSession();
  location.reload();
});

// ===== Kontak & Grup =====
async function loadContacts() {
  const [contactsRes, groupsRes] = await Promise.all([
    fetch(`/api/contacts/${me.id}`, { headers: authHeaders() }),
    fetch(`/api/groups/${me.id}`, { headers: authHeaders() })
  ]);
  if (contactsRes.status === 401 || contactsRes.status === 403 || groupsRes.status === 401 || groupsRes.status === 403) {
    return sessionExpired();
  }
  const users = await contactsRes.json();
  const groups = await groupsRes.json();
  const fresh = [...users, ...groups].sort((a, b) => {
    const at = a.lastMessage ? a.lastMessage.createdAt : 0;
    const bt = b.lastMessage ? b.lastMessage.createdAt : 0;
    return bt - at;
  });
  contacts = mergeContacts(fresh, contacts);
  renderContacts(contacts);
}

// Gabungkan hasil polling berkala dengan data yang sudah ada di layar.
// Kalau data di layar (hasil update real-time lewat socket) ternyata lebih baru
// daripada hasil polling ini, PERTAHANKAN data di layar -- supaya tidak "mundur"
// akibat race condition (polling dimulai sebelum pesan baru tersimpan di server,
// tapi baru selesai/tiba setelah notifikasi real-time-nya sudah tampil).
function mergeContacts(fresh, previous) {
  return fresh.map(freshContact => {
    const old = previous.find(p => p.id === freshContact.id);
    if (!old) return freshContact;

    const freshTime = freshContact.lastMessage ? freshContact.lastMessage.createdAt : 0;
    const oldTime = old.lastMessage ? old.lastMessage.createdAt : 0;

    if (oldTime > freshTime) {
      return { ...freshContact, lastMessage: old.lastMessage, unreadCount: old.unreadCount };
    }
    return freshContact;
  });
}

function sessionExpired() {
  clearSession();
  location.reload();
}

function renderContacts(list) {
  contactsList.innerHTML = '';
  if (list.length === 0) {
    contactsList.innerHTML = '<div class="empty-contacts">Belum ada kontak. Tambahkan teman dengan ChatKu ID mereka lewat tombol ＋ di atas.</div>';
    return;
  }
  list.forEach(c => {
    const item = document.createElement('div');
    item.className = 'contact-item' + (activeContact && activeContact.id === c.id ? ' active' : '');

    const isOpenNow = activeContact && activeContact.id === c.id;
    const unreadCount = isOpenNow ? 0 : (c.unreadCount || 0);
    const timeLabel = c.lastMessage ? formatTime(c.lastMessage.createdAt) : '';
    const displayName = c.isGroup ? c.name : c.username;
    const statusDot = c.isGroup ? '' : `<span class="status-dot ${c.online ? 'online' : ''}"></span>`;

    item.innerHTML = `
      <div class="avatar-wrap">
        ${avatarDivHtml(c)}
        ${statusDot}
      </div>
      <div class="contact-info">
        <div class="contact-top-row">
          <span class="contact-name">${escapeHtml(displayName)}</span>
          <span class="contact-time">${timeLabel}</span>
        </div>
        <div class="contact-bottom-row">
          <span class="contact-preview">${lastMessagePreviewHtml(c)}</span>
          ${unreadCount > 0 ? `<span class="unread-badge">${unreadCount > 99 ? '99+' : unreadCount}</span>` : ''}
        </div>
      </div>
    `;
    item.addEventListener('click', () => openChat(c));
    contactsList.appendChild(item);
  });
}

function lastMessagePreviewHtml(item) {
  const lastMessage = item.lastMessage;
  if (!lastMessage) return 'Belum ada pesan';
  let prefix = '';
  if (item.isGroup) {
    prefix = lastMessage.isMine ? 'Anda: ' : `${escapeHtml(lastMessage.senderName || '')}: `;
  } else {
    prefix = lastMessage.isMine ? 'Anda: ' : '';
  }
  if (lastMessage.type === 'image') {
    return lastMessage.content ? `${prefix}📷 ${escapeHtml(lastMessage.content)}` : `${prefix}📷 Foto`;
  }
  if (lastMessage.type === 'video') {
    return lastMessage.content ? `${prefix}🎥 ${escapeHtml(lastMessage.content)}` : `${prefix}🎥 Video`;
  }
  if (lastMessage.type === 'file') {
    return lastMessage.content ? `${prefix}📎 ${escapeHtml(lastMessage.content)}` : `${prefix}📎 File`;
  }
  return `${prefix}${escapeHtml(lastMessage.content)}`;
}

// Update preview & urutan kontak secara real-time saat ada pesan baru terkirim/masuk,
// tanpa perlu menunggu refresh berkala.
function updateContactLastMessage(msg) {
  const contactId = msg.sender_id === me.id ? msg.receiver_id : msg.sender_id;
  const c = contacts.find(x => x.id === contactId);
  if (!c) {
    loadContacts(); // pesan pertama dari/ke kontak yang belum ada di daftar lokal -> ambil ulang semua
    return;
  }
  c.lastMessage = {
    content: msg.content,
    type: msg.message_type,
    createdAt: msg.created_at,
    isMine: msg.sender_id === me.id
  };
  if (msg.sender_id !== me.id && !(activeContact && activeContact.id === contactId)) {
    c.unreadCount = (c.unreadCount || 0) + 1;
  }
  // Pindahkan kontak ini ke paling atas (chat terbaru)
  contacts = [c, ...contacts.filter(x => x.id !== c.id)];
  renderContacts(contacts);
}

// Versi khusus grup dari updateContactLastMessage di atas
function updateGroupLastMessage(msg) {
  const g = contacts.find(x => x.id === msg.group_id);
  if (!g) {
    loadContacts(); // grup baru yang belum ada di daftar lokal -> ambil ulang semua
    return;
  }
  g.lastMessage = {
    content: msg.content,
    type: msg.message_type,
    createdAt: msg.created_at,
    isMine: msg.sender_id === me.id,
    senderName: msg.sender_name
  };
  if (msg.sender_id !== me.id && !(activeContact && activeContact.id === g.id)) {
    g.unreadCount = (g.unreadCount || 0) + 1;
  }
  contacts = [g, ...contacts.filter(x => x.id !== g.id)];
  renderContacts(contacts);
}

// ===== Tambah kontak baru lewat ChatKu ID =====
addContactBtn.addEventListener('click', () => {
  addContactForm.classList.toggle('hidden');
  addContactError.textContent = '';
  if (!addContactForm.classList.contains('hidden')) {
    addContactIdInput.focus();
  }
});

addContactForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const chatkuId = addContactIdInput.value.trim().toUpperCase();
  addContactError.textContent = '';
  if (!chatkuId) return;

  try {
    const res = await fetch('/api/contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ chatkuId })
    });
    const data = await res.json();
    if (!res.ok) {
      addContactError.textContent = data.error || 'Gagal menambahkan kontak';
      return;
    }
    addContactIdInput.value = '';
    addContactForm.classList.add('hidden');
    await loadContacts();
    // Langsung buka chat dengan kontak yang baru ditambahkan
    const added = contacts.find(c => c.id === data.id);
    if (added) openChat(added);
  } catch (err) {
    addContactError.textContent = 'Tidak bisa terhubung ke server';
  }
});

searchInput.addEventListener('input', () => {
  const q = searchInput.value.toLowerCase();
  renderContacts(contacts.filter(c => c.username.toLowerCase().includes(q)));
});

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ===== Chat aktif =====
async function openChat(contact) {
  activeContact = contact;
  contact.unreadCount = 0;
  chatEmpty.classList.add('hidden');
  chatActive.classList.remove('hidden');
  setAvatarEl(chatAvatar, contact);
  chatUsername.textContent = contact.isGroup ? contact.name : contact.username;
  chatStatus.textContent = contact.isGroup
    ? `${contact.memberCount} anggota`
    : (contact.online ? 'online' : 'offline');
  document.body.classList.add('chat-open');
  callBtn.classList.toggle('hidden', !!contact.isGroup);

  renderContacts(contacts); // update highlight

  const url = contact.isGroup
    ? `/api/groups/${contact.id}/messages`
    : `/api/messages/${me.id}/${contact.id}`;
  const res = await fetch(url, { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) {
    return sessionExpired();
  }
  const messages = await res.json();
  messagesContainer.innerHTML = '';
  messages.forEach(m => renderMessage(m, contact.isGroup));
  scrollToBottom();
  messageInput.focus();

  if (contact.isGroup) {
    socket.emit('mark_group_read', { groupId: contact.id });
  } else {
    markChatRead(contact.id);
  }
}

function markChatRead(contactId) {
  socket.emit('mark_read', { contactId });
}

backBtn.addEventListener('click', () => {
  document.body.classList.remove('chat-open');
});

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIconFor(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (['pdf'].includes(ext)) return '📕';
  if (['doc', 'docx'].includes(ext)) return '📘';
  if (['xls', 'xlsx'].includes(ext)) return '📗';
  if (['zip', 'rar'].includes(ext)) return '🗜️';
  return '📄';
}

function renderTicksHtml(msg, isOut) {
  if (!isOut) return '';
  const readClass = msg.is_read ? 'read' : '';
  return `<span class="msg-ticks ${readClass}">✓✓</span>`;
}

function renderMessage(msg, isGroup) {
  const bubble = document.createElement('div');
  const isOut = msg.sender_id === me.id;
  const type = msg.message_type || 'text';

  bubble.className = 'msg-bubble ' + (isOut ? 'out' : 'in');
  bubble.dataset.sender = msg.sender_id;

  // Read receipt (centang biru) hanya untuk chat perorangan, bukan grup
  const ticks = isGroup ? '' : renderTicksHtml(msg, isOut);
  // Di grup, tampilkan nama pengirim di atas bubble pesan masuk (bukan pesan kita sendiri)
  const senderLabel = (isGroup && !isOut) ? `<div class="group-sender-name">${escapeHtml(msg.sender_name || '')}</div>` : '';

  if (type === 'image') {
    bubble.classList.add('has-image');
    const captionHtml = msg.content ? `<div class="image-caption">${escapeHtml(msg.content)}</div>` : '';
    bubble.innerHTML = `
      ${senderLabel}
      <a href="${msg.file_url}" target="_blank" rel="noopener">
        <img src="${msg.file_url}" alt="${escapeHtml(msg.file_name || 'gambar')}" loading="lazy">
      </a>
      ${captionHtml}
      <span class="msg-time">${formatTime(msg.created_at)} ${ticks}</span>
    `;
  } else if (type === 'video') {
    bubble.classList.add('has-image'); // pakai batas lebar yang sama seperti gambar
    const captionHtml = msg.content ? `<div class="image-caption">${escapeHtml(msg.content)}</div>` : '';
    bubble.innerHTML = `
      ${senderLabel}
      <video src="${msg.file_url}" controls preload="metadata"></video>
      ${captionHtml}
      <span class="msg-time">${formatTime(msg.created_at)} ${ticks}</span>
    `;
  } else if (type === 'file') {
    const captionHtml = msg.content ? `<div class="file-caption">${escapeHtml(msg.content)}</div>` : '';
    bubble.innerHTML = `
      ${senderLabel}
      <a class="file-card" href="${msg.file_url}" target="_blank" rel="noopener" download="${escapeHtml(msg.file_name || '')}">
        <div class="file-card-icon">${fileIconFor(msg.file_name || '')}</div>
        <div class="file-card-info">
          <div class="file-card-name">${escapeHtml(msg.file_name || 'File')}</div>
          <div class="file-card-size">${formatFileSize(msg.file_size)}</div>
        </div>
      </a>
      ${captionHtml}
      <span class="msg-time">${formatTime(msg.created_at)} ${ticks}</span>
    `;
  } else {
    bubble.innerHTML = `${senderLabel}<span class="msg-text">${escapeHtml(msg.content)}</span><span class="msg-time">${formatTime(msg.created_at)} ${ticks}</span>`;
  }

  messagesContainer.appendChild(bubble);
}

function scrollToBottom() {
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// ===== Kirim gambar/file (dengan pratinjau + keterangan, seperti WhatsApp) =====
let pendingFile = null;
let pendingPreviewUrl = null; // object URL untuk pratinjau gambar, perlu di-revoke setelah selesai

attachBtn.addEventListener('click', () => {
  if (!activeContact) return;
  fileInput.click();
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files[0];
  fileInput.value = ''; // reset agar file yang sama bisa dipilih lagi nanti
  if (!file || !activeContact) return;

  if (file.size > 50 * 1024 * 1024) {
    alert('Ukuran file maksimal 50MB');
    return;
  }

  pendingFile = file;
  openAttachmentPreview(file);
});

function openAttachmentPreview(file) {
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');

  if (isImage) {
    pendingPreviewUrl = URL.createObjectURL(file);
    previewContent.innerHTML = `<img src="${pendingPreviewUrl}" alt="Pratinjau gambar">`;
  } else if (isVideo) {
    pendingPreviewUrl = URL.createObjectURL(file);
    previewContent.innerHTML = `<video src="${pendingPreviewUrl}" controls style="max-width:100%; max-height:60vh;"></video>`;
  } else {
    previewContent.innerHTML = `
      <div class="preview-file-info">
        <div class="file-icon-big">${fileIconFor(file.name)}</div>
        <div class="file-name-big">${escapeHtml(file.name)}</div>
        <div class="file-size-big">${formatFileSize(file.size)}</div>
      </div>
    `;
  }

  previewCaption.value = '';
  attachmentPreview.classList.remove('hidden');
  previewCaption.focus();
}

function closeAttachmentPreview() {
  attachmentPreview.classList.add('hidden');
  if (pendingPreviewUrl) {
    URL.revokeObjectURL(pendingPreviewUrl);
    pendingPreviewUrl = null;
  }
  pendingFile = null;
  previewContent.innerHTML = '';
}

previewCloseBtn.addEventListener('click', closeAttachmentPreview);

// Upload file pakai XMLHttpRequest (bukan fetch) supaya bisa dapat progress %,
// plus percobaan ulang otomatis kalau gagal di tengah jalan (misal koneksi sempat putus).
function uploadFileOnce(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append('file', file);

    xhr.open('POST', '/api/upload');
    xhr.setRequestHeader('Authorization', `Bearer ${me.token}`);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      let data;
      try {
        data = JSON.parse(xhr.responseText);
      } catch (err) {
        return reject(new Error('Respons server tidak valid'));
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        reject(new Error(data.error || 'Gagal mengunggah file'));
      }
    };

    xhr.onerror = () => reject(new Error('NETWORK_ERROR'));
    xhr.ontimeout = () => reject(new Error('NETWORK_ERROR'));
    xhr.timeout = 4 * 60 * 1000; // 4 menit, di bawah batas timeout server

    xhr.send(formData);
  });
}

async function uploadFileWithRetry(file, onProgress, maxRetries = 2) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      if (attempt > 0 && onProgress) {
        onProgress(0, `Percobaan ke-${attempt + 1}...`);
      }
      return await uploadFileOnce(file, onProgress);
    } catch (err) {
      lastError = err;
      // Hanya coba ulang kalau ini masalah jaringan (bukan error dari server, mis. "file terlalu besar")
      if (err.message !== 'NETWORK_ERROR') throw err;
    }
  }
  throw new Error('Gagal mengunggah setelah beberapa kali percobaan. Coba cek koneksi internet atau kompres dulu file/videonya.');
}

previewForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pendingFile || !activeContact) return;

  const file = pendingFile;
  const caption = previewCaption.value.trim();

  previewSendBtn.disabled = true;
  uploadProgressWrap.classList.remove('hidden');
  uploadProgressBar.style.width = '0%';
  uploadProgressText.textContent = 'Mengunggah... 0%';

  try {
    const data = await uploadFileWithRetry(file, (percent, label) => {
      uploadProgressBar.style.width = `${percent}%`;
      uploadProgressText.textContent = label || `Mengunggah... ${percent}%`;
    });

    socket.emit('send_message', {
      ...(activeContact.isGroup ? { groupId: activeContact.id } : { receiverId: activeContact.id }),
      content: caption, // keterangan yang diketik user, boleh kosong
      messageType: data.type, // 'image', 'video', atau 'file'
      fileUrl: data.url,
      fileName: data.name,
      fileSize: data.size
    });

    closeAttachmentPreview();
  } catch (err) {
    alert(err.message || 'Tidak bisa terhubung ke server saat mengunggah file');
  } finally {
    previewSendBtn.disabled = false;
    uploadProgressWrap.classList.add('hidden');
  }
});

// ===== Kirim pesan =====
messageForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const content = messageInput.value.trim();
  if (!content || !activeContact) return;

  socket.emit('send_message', {
    ...(activeContact.isGroup ? { groupId: activeContact.id } : { receiverId: activeContact.id }),
    content
  });
  messageInput.value = '';
  resetMessageInputHeight();
  if (!activeContact.isGroup) {
    socket.emit('stop_typing', { receiverId: activeContact.id });
  }
});

// Enter = kirim pesan, Shift+Enter = pindah baris baru
messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    messageForm.requestSubmit();
  }
});

// Textarea tumbuh mengikuti jumlah baris (sampai batas tinggi tertentu, lalu bisa di-scroll)
function autoResizeMessageInput() {
  messageInput.style.height = 'auto';
  messageInput.style.height = `${messageInput.scrollHeight}px`;
}
function resetMessageInputHeight() {
  messageInput.style.height = 'auto';
}

// Indikator mengetik (hanya untuk chat perorangan, grup belum mendukung ini)
messageInput.addEventListener('input', () => {
  autoResizeMessageInput();
  if (!activeContact || activeContact.isGroup) return;
  socket.emit('typing', { receiverId: activeContact.id });
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => {
    socket.emit('stop_typing', { receiverId: activeContact.id });
  }, 1500);
});

// ===== Event dari server =====
socket.on('receive_message', (msg) => {
  if (activeContact && msg.sender_id === activeContact.id) {
    renderMessage(msg);
    scrollToBottom();
    markChatRead(activeContact.id); // chat sedang terbuka -> langsung dianggap terbaca
  }
  updateContactLastMessage(msg);
});

socket.on('message_sent', (msg) => {
  if (activeContact && msg.receiver_id === activeContact.id) {
    renderMessage(msg);
    scrollToBottom();
  }
  updateContactLastMessage(msg);
});

// Pesan grup masuk (termasuk pantulan dari pesan grup yang kita kirim sendiri)
socket.on('receive_group_message', (msg) => {
  if (activeContact && activeContact.isGroup && activeContact.id === msg.group_id) {
    renderMessage(msg, true);
    scrollToBottom();
    socket.emit('mark_group_read', { groupId: msg.group_id });
  }
  updateGroupLastMessage(msg);
});

// Baru saja ditambahkan ke grup baru -> refresh daftar supaya grup itu muncul
socket.on('group_created', () => {
  loadContacts();
});

// Lawan bicara baru saja membaca pesan-pesan yang kita kirim -> ubah centang jadi biru
socket.on('messages_read', ({ readerId }) => {
  if (activeContact && activeContact.id === readerId) {
    messagesContainer.querySelectorAll('.msg-bubble.out .msg-ticks').forEach(el => {
      el.classList.add('read');
    });
  }
});

socket.on('auth_error', () => {
  sessionExpired();
});

socket.on('user_typing', ({ senderId }) => {
  if (activeContact && senderId === activeContact.id) {
    chatStatus.textContent = 'sedang mengetik...';
  }
});
socket.on('user_stop_typing', ({ senderId }) => {
  if (activeContact && senderId === activeContact.id) {
    chatStatus.textContent = activeContact.online ? 'online' : 'offline';
  }
});

// Kontak baru saja mengganti foto profilnya -> update tampilan tanpa perlu refresh
socket.on('avatar_updated', ({ userId, avatarUrl }) => {
  const c = contacts.find(c => c.id === userId);
  if (c) {
    c.avatarUrl = avatarUrl;
    renderContacts(contacts);
  }
  if (activeContact && activeContact.id === userId) {
    activeContact.avatarUrl = avatarUrl;
    setAvatarEl(chatAvatar, activeContact);
  }
});

socket.on('user_online', (userId) => {
  const c = contacts.find(c => c.id === userId);
  if (c) c.online = true;
  renderContacts(contacts);
  if (activeContact && activeContact.id === userId) {
    activeContact.online = true;
    chatStatus.textContent = 'online';
  }
});

socket.on('user_offline', (userId) => {
  const c = contacts.find(c => c.id === userId);
  if (c) c.online = false;
  renderContacts(contacts);
  if (activeContact && activeContact.id === userId) {
    activeContact.online = false;
    chatStatus.textContent = 'offline';
  }
});

// Refresh daftar kontak secara berkala (agar user baru yang daftar muncul)
setInterval(() => { if (me) loadContacts(); }, 5000);

// ===== Buat Grup Baru =====
newGroupBtn.addEventListener('click', () => {
  groupNameInput.value = '';
  groupModalError.textContent = '';

  const userContacts = contacts.filter(c => !c.isGroup);
  if (userContacts.length === 0) {
    groupMemberList.innerHTML = '<div class="empty-contacts">Tambahkan kontak dulu sebelum membuat grup.</div>';
  } else {
    groupMemberList.innerHTML = '';
    userContacts.forEach(c => {
      const label = document.createElement('label');
      label.className = 'group-member-item';
      label.innerHTML = `
        <input type="checkbox" value="${c.chatkuId}">
        ${avatarDivHtml(c)}
        <span class="member-name">${escapeHtml(c.username)}</span>
      `;
      groupMemberList.appendChild(label);
    });
  }

  groupModal.classList.remove('hidden');
  groupNameInput.focus();
});

groupModalClose.addEventListener('click', () => {
  groupModal.classList.add('hidden');
});

groupCreateBtn.addEventListener('click', async () => {
  const name = groupNameInput.value.trim();
  const selectedIds = Array.from(groupMemberList.querySelectorAll('input[type="checkbox"]:checked')).map(el => el.value);

  groupModalError.textContent = '';
  if (!name) {
    groupModalError.textContent = 'Nama grup wajib diisi';
    return;
  }
  if (selectedIds.length === 0) {
    groupModalError.textContent = 'Pilih minimal 1 anggota';
    return;
  }

  groupCreateBtn.disabled = true;
  try {
    const res = await fetch('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ name, memberChatkuIds: selectedIds })
    });
    const data = await res.json();
    if (!res.ok) {
      groupModalError.textContent = data.error || 'Gagal membuat grup';
      return;
    }
    groupModal.classList.add('hidden');
    await loadContacts();
    const newGroup = contacts.find(c => c.id === data.id);
    if (newGroup) openChat(newGroup);
  } catch (err) {
    groupModalError.textContent = 'Tidak bisa terhubung ke server';
  } finally {
    groupCreateBtn.disabled = false;
  }
});

// ===== Info Grup (kelola anggota, ganti nama, keluar) =====
let currentGroupMembers = []; // cache anggota grup yang sedang dibuka di panel info

chatHeaderClickable.addEventListener('click', () => {
  if (activeContact && activeContact.isGroup) {
    openGroupInfo(activeContact.id);
  }
});

async function openGroupInfo(groupId) {
  groupInfoError.textContent = '';
  groupInfoNameInput.classList.add('hidden');
  groupInfoNameDisplay.classList.remove('hidden');
  groupInfoAddForm.classList.add('hidden');

  const group = contacts.find(c => c.id === groupId && c.isGroup);
  if (!group) return;

  setAvatarEl(groupInfoAvatar, group);
  groupInfoNameDisplay.textContent = group.name;

  const res = await fetch(`/api/groups/${groupId}/members`, { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return sessionExpired();
  currentGroupMembers = await res.json();

  const myMembership = currentGroupMembers.find(m => m.id === me.id);
  const isAdmin = myMembership && myMembership.role === 'admin';

  groupInfoAddBtn.classList.toggle('hidden', !isAdmin);
  groupInfoNameDisplay.style.cursor = isAdmin ? 'pointer' : 'default';

  renderGroupInfoMembers(isAdmin);
  groupInfoModal.dataset.groupId = groupId;
  groupInfoModal.classList.remove('hidden');
}

function renderGroupInfoMembers(isAdmin) {
  groupInfoMemberCount.textContent = currentGroupMembers.length;
  groupInfoMemberList.innerHTML = '';
  currentGroupMembers.forEach(m => {
    const row = document.createElement('div');
    row.className = 'group-member-item';
    const roleBadge = m.role === 'admin' ? '<span class="member-role-badge">Admin</span>' : '';
    const isSelf = m.id === me.id;
    const removeBtn = (isAdmin && !isSelf)
      ? `<button type="button" class="member-remove-btn" data-user-id="${m.id}">Keluarkan</button>`
      : '';
    row.innerHTML = `
      ${avatarDivHtml(m)}
      <span class="member-name">${escapeHtml(m.username)}${isSelf ? ' (Anda)' : ''}</span>
      ${roleBadge}
      ${removeBtn}
    `;
    groupInfoMemberList.appendChild(row);
  });

  groupInfoMemberList.querySelectorAll('.member-remove-btn').forEach(btn => {
    btn.addEventListener('click', () => removeGroupMember(btn.dataset.userId));
  });
}

groupInfoClose.addEventListener('click', () => {
  groupInfoModal.classList.add('hidden');
});

// Klik nama grup untuk mengganti (khusus admin)
groupInfoNameDisplay.addEventListener('click', () => {
  const myMembership = currentGroupMembers.find(m => m.id === me.id);
  if (!myMembership || myMembership.role !== 'admin') return;

  groupInfoNameInput.value = groupInfoNameDisplay.textContent;
  groupInfoNameDisplay.classList.add('hidden');
  groupInfoNameInput.classList.remove('hidden');
  groupInfoNameInput.focus();
});

async function saveGroupName() {
  const groupId = groupInfoModal.dataset.groupId;
  const newName = groupInfoNameInput.value.trim();
  groupInfoNameInput.classList.add('hidden');
  groupInfoNameDisplay.classList.remove('hidden');
  if (!newName || newName === groupInfoNameDisplay.textContent) return;

  try {
    const res = await fetch(`/api/groups/${groupId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ name: newName })
    });
    const data = await res.json();
    if (!res.ok) {
      groupInfoError.textContent = data.error || 'Gagal mengubah nama grup';
      return;
    }
    groupInfoNameDisplay.textContent = data.name;
    if (activeContact && activeContact.id === groupId) {
      activeContact.name = data.name;
      chatUsername.textContent = data.name;
    }
    loadContacts();
  } catch (err) {
    groupInfoError.textContent = 'Tidak bisa terhubung ke server';
  }
}
groupInfoNameInput.addEventListener('blur', saveGroupName);
groupInfoNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); groupInfoNameInput.blur(); }
});

// Tambah anggota baru
groupInfoAddBtn.addEventListener('click', () => {
  groupInfoAddForm.classList.toggle('hidden');
  groupInfoAddId.focus();
});

groupInfoAddForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const groupId = groupInfoModal.dataset.groupId;
  const chatkuId = groupInfoAddId.value.trim().toUpperCase();
  groupInfoError.textContent = '';
  if (!chatkuId) return;

  try {
    const res = await fetch(`/api/groups/${groupId}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ chatkuId })
    });
    const data = await res.json();
    if (!res.ok) {
      groupInfoError.textContent = data.error || 'Gagal menambah anggota';
      return;
    }
    groupInfoAddId.value = '';
    groupInfoAddForm.classList.add('hidden');
    await openGroupInfo(groupId); // refresh daftar anggota
    loadContacts();
  } catch (err) {
    groupInfoError.textContent = 'Tidak bisa terhubung ke server';
  }
});

// Keluarkan anggota lain (khusus admin)
async function removeGroupMember(userId) {
  const groupId = groupInfoModal.dataset.groupId;
  if (!confirm('Keluarkan anggota ini dari grup?')) return;

  try {
    const res = await fetch(`/api/groups/${groupId}/members/${userId}`, {
      method: 'DELETE',
      headers: authHeaders()
    });
    const data = await res.json();
    if (!res.ok) {
      groupInfoError.textContent = data.error || 'Gagal mengeluarkan anggota';
      return;
    }
    await openGroupInfo(groupId); // refresh daftar anggota
  } catch (err) {
    groupInfoError.textContent = 'Tidak bisa terhubung ke server';
  }
}

// Keluar dari grup sendiri
groupLeaveBtn.addEventListener('click', async () => {
  const groupId = groupInfoModal.dataset.groupId;
  if (!confirm('Yakin ingin keluar dari grup ini?')) return;

  try {
    const res = await fetch(`/api/groups/${groupId}/members/${me.id}`, {
      method: 'DELETE',
      headers: authHeaders()
    });
    if (!res.ok) {
      const data = await res.json();
      groupInfoError.textContent = data.error || 'Gagal keluar dari grup';
      return;
    }
    groupInfoModal.classList.add('hidden');
    contacts = contacts.filter(c => c.id !== groupId);
    if (activeContact && activeContact.id === groupId) {
      activeContact = null;
      chatActive.classList.add('hidden');
      chatEmpty.classList.remove('hidden');
      document.body.classList.remove('chat-open');
    }
    renderContacts(contacts);
  } catch (err) {
    groupInfoError.textContent = 'Tidak bisa terhubung ke server';
  }
});

// Info grup yang sedang dibuka ada perubahan (nama/anggota) dari admin lain -> refresh
socket.on('group_updated', ({ groupId }) => {
  loadContacts();
  if (!groupInfoModal.classList.contains('hidden') && groupInfoModal.dataset.groupId === groupId) {
    openGroupInfo(groupId);
  }
});

// Kita baru saja dikeluarkan dari sebuah grup oleh admin
socket.on('group_removed', ({ groupId }) => {
  contacts = contacts.filter(c => c.id !== groupId);
  if (activeContact && activeContact.id === groupId) {
    activeContact = null;
    chatActive.classList.add('hidden');
    chatEmpty.classList.remove('hidden');
    document.body.classList.remove('chat-open');
    alert('Anda telah dikeluarkan dari grup ini oleh admin.');
  }
  groupInfoModal.classList.add('hidden');
  renderContacts(contacts);
});

// ===== Panggilan Suara (WebRTC) =====
// Server hanya menyampaikan "pesan sinyal" (offer/answer/ice candidate) lewat Socket.IO.
// Suara aslinya mengalir langsung antar browser (peer-to-peer), tidak lewat server.
const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun.relay.metered.ca:80' },
    { urls: 'turn:global.relay.metered.ca:80', username: 'fa825b06343d56f03ae646ef', credential: 'MUUaQJC/jKpK8FM9' },
    { urls: 'turn:global.relay.metered.ca:80?transport=tcp', username: 'fa825b06343d56f03ae646ef', credential: 'MUUaQJC/jKpK8FM9' },
    { urls: 'turn:global.relay.metered.ca:443', username: 'fa825b06343d56f03ae646ef', credential: 'MUUaQJC/jKpK8FM9' },
    { urls: 'turns:global.relay.metered.ca:443?transport=tcp', username: 'fa825b06343d56f03ae646ef', credential: 'MUUaQJC/jKpK8FM9' }
  ]
};

let peerConnection = null;
let localStream = null;
let currentCallPeer = null; // { id, username, avatarUrl } lawan bicara saat ini
let callTimerInterval = null;
let callStartTime = null;
let isMuted = false;
let pendingCallerOffer = null; // menampung offer selama modal "panggilan masuk" tampil

function formatCallDuration(sec) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function createPeerConnection() {
  const pc = new RTCPeerConnection(ICE_SERVERS);

  pc.onicecandidate = (e) => {
    if (e.candidate && currentCallPeer) {
      socket.emit('ice_candidate', { receiverId: currentCallPeer.id, candidate: e.candidate });
    }
  };

  pc.ontrack = (e) => {
    remoteAudio.srcObject = e.streams[0];
  };

  pc.oniceconnectionstatechange = () => {
    if (['disconnected', 'failed', 'closed'].includes(pc.iceConnectionState)) {
      endCall(true); // kabari lawan bicara juga, jangan biarkan mereka "menggantung"
    }
  };

  return pc;
}

// Mulai panggilan keluar
async function startCall(contact) {
  if (peerConnection) return; // sudah ada panggilan berjalan

  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    alert('Tidak bisa mengakses mikrofon. Pastikan izin mikrofon sudah diberikan ke browser.');
    return;
  }

  currentCallPeer = contact;
  peerConnection = createPeerConnection();
  localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));

  showActiveCallBar(contact, 'Menghubungkan...');

  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  socket.emit('call_user', { receiverId: contact.id, offer });
}

callBtn.addEventListener('click', () => {
  if (!activeContact || activeContact.isGroup) return;
  startCall(activeContact);
});

// ---- Menerima panggilan masuk ----
socket.on('incoming_call', ({ callerId, callerName, callerAvatar, offer }) => {
  if (peerConnection) {
    // Sudah dalam panggilan lain -> otomatis tolak
    socket.emit('call_reject', { receiverId: callerId });
    return;
  }
  pendingCallerOffer = { callerId, callerName, callerAvatar, offer };
  incomingCallAvatar.style.backgroundImage = callerAvatar ? `url('${callerAvatar}')` : '';
  incomingCallAvatar.textContent = callerAvatar ? '' : initials(callerName);
  incomingCallName.textContent = callerName;
  incomingCallModal.classList.remove('hidden');
});

acceptCallBtn.addEventListener('click', async () => {
  if (!pendingCallerOffer) return;
  const { callerId, callerName, callerAvatar, offer } = pendingCallerOffer;
  incomingCallModal.classList.add('hidden');

  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    alert('Tidak bisa mengakses mikrofon. Pastikan izin mikrofon sudah diberikan ke browser.');
    socket.emit('call_reject', { receiverId: callerId });
    pendingCallerOffer = null;
    return;
  }

  currentCallPeer = { id: callerId, username: callerName, avatarUrl: callerAvatar };
  peerConnection = createPeerConnection();
  localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));

  await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  socket.emit('call_answer', { receiverId: callerId, answer });

  showActiveCallBar(currentCallPeer, '00:00');
  startCallTimer();
  pendingCallerOffer = null;
});

rejectCallBtn.addEventListener('click', () => {
  if (pendingCallerOffer) {
    socket.emit('call_reject', { receiverId: pendingCallerOffer.callerId });
  }
  pendingCallerOffer = null;
  incomingCallModal.classList.add('hidden');
});

// ---- Sisi penelepon: lawan bicara menjawab ----
socket.on('call_answered', async ({ answer }) => {
  if (!peerConnection) return;
  await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
  startCallTimer();
});

socket.on('ice_candidate', async ({ candidate }) => {
  if (!peerConnection || !candidate) return;
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (err) {
    // Kandidat basi/tidak valid -> abaikan saja
  }
});

socket.on('call_rejected', () => {
  alert(`${currentCallPeer ? currentCallPeer.username : 'Lawan bicara'} menolak panggilan.`);
  endCall(false);
});

socket.on('call_failed', ({ reason }) => {
  if (reason === 'offline') {
    alert('Tidak bisa menelepon, orang ini sedang tidak online.');
  }
  endCall(false);
});

socket.on('call_ended', () => {
  endCall(false);
});

// ---- Kontrol panggilan aktif ----
function showActiveCallBar(contact, statusText) {
  activeCallAvatar.style.backgroundImage = contact.avatarUrl ? `url('${contact.avatarUrl}')` : '';
  activeCallAvatar.textContent = contact.avatarUrl ? '' : initials(contact.username);
  activeCallName.textContent = contact.username;
  activeCallTimer.textContent = statusText;
  activeCallBar.classList.remove('hidden');
}

function startCallTimer() {
  callStartTime = Date.now();
  clearInterval(callTimerInterval);
  callTimerInterval = setInterval(() => {
    const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
    activeCallTimer.textContent = formatCallDuration(elapsed);
  }, 1000);
}

muteCallBtn.addEventListener('click', () => {
  if (!localStream) return;
  isMuted = !isMuted;
  localStream.getAudioTracks().forEach(track => { track.enabled = !isMuted; });
  muteCallBtn.classList.toggle('muted', isMuted);
  muteCallBtn.textContent = isMuted ? '🔇' : '🎤';
});

endCallBtn.addEventListener('click', () => endCall(true));

// notifyOther: true kalau kita yang mengakhiri (perlu kabari lawan bicara),
// false kalau ini reaksi dari sinyal yang sudah diterima (lawan bicara sudah tahu duluan)
function endCall(notifyOther) {
  if (notifyOther && currentCallPeer) {
    socket.emit('call_end', { receiverId: currentCallPeer.id });
  }
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }
  remoteAudio.srcObject = null;
  clearInterval(callTimerInterval);
  callTimerInterval = null;
  isMuted = false;
  muteCallBtn.classList.remove('muted');
  muteCallBtn.textContent = '🎤';
  activeCallBar.classList.add('hidden');
  currentCallPeer = null;
}

// ===== Admin Panel =====
adminPanelBtn.addEventListener('click', () => {
  adminPanelModal.classList.remove('hidden');
  loadAdminUsers();
});

adminPanelClose.addEventListener('click', () => {
  adminPanelModal.classList.add('hidden');
});

document.querySelectorAll('.admin-tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(`admin-tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

async function loadAdminUsers() {
  adminUserList.innerHTML = '<div class="empty-contacts">Memuat...</div>';
  try {
    const res = await fetch('/api/admin/users', { headers: authHeaders() });
    if (res.status === 401 || res.status === 403) {
      adminUserList.innerHTML = '<div class="empty-contacts">Tidak diizinkan.</div>';
      return;
    }
    const users = await res.json();
    adminUserCount.textContent = users.length;
    adminUserList.innerHTML = '';
    users.forEach(u => {
      const row = document.createElement('div');
      row.className = 'group-member-item';
      const joined = new Date(u.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
      row.innerHTML = `
        ${avatarDivHtml(u)}
        <div class="admin-user-item-info">
          <div class="admin-user-name">${escapeHtml(u.username)}${u.isAdmin ? ' 🛡️' : ''}</div>
          <div class="admin-user-meta">ID: ${u.chatkuId} · Gabung ${joined} · ${u.online ? 'Online' : 'Offline'}</div>
        </div>
      `;
      adminUserList.appendChild(row);
    });
  } catch (err) {
    adminUserList.innerHTML = '<div class="empty-contacts">Tidak bisa terhubung ke server.</div>';
  }
}

adminBroadcastSend.addEventListener('click', async () => {
  const content = adminBroadcastText.value.trim();
  adminBroadcastStatus.style.color = '';
  adminBroadcastStatus.textContent = '';
  if (!content) {
    adminBroadcastStatus.textContent = 'Isi pesan wajib diisi';
    return;
  }
  if (!confirm('Kirim pesan ini ke SEMUA user terdaftar?')) return;

  adminBroadcastSend.disabled = true;
  try {
    const res = await fetch('/api/admin/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ content })
    });
    const data = await res.json();
    if (!res.ok) {
      adminBroadcastStatus.textContent = data.error || 'Gagal mengirim broadcast';
      return;
    }
    adminBroadcastStatus.style.color = 'var(--wa-teal)';
    adminBroadcastStatus.textContent = `Berhasil terkirim ke ${data.sentCount} user!`;
    adminBroadcastText.value = '';
  } catch (err) {
    adminBroadcastStatus.textContent = 'Tidak bisa terhubung ke server';
  } finally {
    adminBroadcastSend.disabled = false;
  }
});

// ===== Auto-login jika sudah ada sesi tersimpan =====
const existing = loadSession();
if (existing) {
  me = existing;
  enterApp();
}

// server.js - 简易卡密生成与兑换服务
const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const crypto = require('crypto');
require('dotenv').config();

const PORT = process.env.PORT || 3000;
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin123';
const SESSION_SECRET = process.env.SESSION_SECRET || ADMIN_PASS;

const app = express();
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24*3600*1000 } // 1 day
}));

// 静态页面
app.use(express.static(path.join(__dirname, 'public')));

// 初始化 SQLite
const DB_PATH = path.join(__dirname, 'data.db');
const db = new sqlite3.Database(DB_PATH);
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    value TEXT,
    prefix TEXT,
    one_time INTEGER,
    used INTEGER DEFAULT 0,
    created_at INTEGER,
    expire_at INTEGER
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS redeems (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT,
    timestamp INTEGER,
    result TEXT
  )`);
});

// ====== Helper functions ======
function nowTs() { return Math.floor(Date.now() / 1000); }

function randChars(length) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 避易混淆字符
  let s = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    s += chars[bytes[i] % chars.length];
  }
  return s;
}

function generateCode(prefix, length) {
  return `${prefix || ''}${randChars(length || 8)}`;
}

function adminAuth(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  return res.status(401).json({ error: '未登录' });
}

// ====== Admin authentication endpoints ======
app.post('/api/admin/login', (req, res) => {
  const pass = req.body.password;
  if (!pass) return res.status(400).json({ error: '缺少密码' });
  if (pass === ADMIN_PASS) {
    req.session.isAdmin = true;
    return res.json({ ok: true });
  }
  return res.status(403).json({ error: '密码错误' });
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// ====== Generation API (admin only) ======
app.post('/api/generate', adminAuth, (req, res) => {
  const {
    count = 10,
    prefix = '',
    length = 8,
    value = '',
    expire_days = 0,
    one_time = true
  } = req.body;

  const expireAt = expire_days > 0 ? nowTs() + expire_days * 24 * 3600 : 0;

  const stm = db.prepare(`INSERT INTO codes (code, value, prefix, one_time, used, created_at, expire_at)
                          VALUES (?, ?, ?, ?, 0, ?, ?)`);
  const created = [];
  try {
    db.serialize(() => {
      for (let i = 0; i < count; i++) {
        let c;
        let attempts = 0;
        do {
          c = generateCode(prefix, length);
          attempts++;
          if (attempts > 10) break;
        } while (false); // uniqueness enforced by DB; simple approach
        stm.run(c, value, prefix, one_time ? 1 : 0, nowTs(), expireAt);
        created.push({ code: c, value, prefix, one_time, expire_at: expireAt });
      }
    });
    stm.finalize();
    res.json({ ok: true, created });
  } catch (err) {
    res.status(500).json({ error: '生成失败', details: String(err) });
  }
});

// ====== List codes (admin) ======
app.get('/api/codes', adminAuth, (req, res) => {
  const q = `SELECT id, code, value, prefix, one_time, used, created_at, expire_at FROM codes ORDER BY id DESC LIMIT 1000`;
  db.all(q, [], (err, rows) => {
    if (err) return res.status(500).json({ error: String(err) });
    res.json({ ok: true, codes: rows });
  });
});

// ====== Export (admin) - returns JSON of all codes ======
app.get('/api/export', adminAuth, (req, res) => {
  const q = `SELECT id, code, value, prefix, one_time, used, created_at, expire_at FROM codes ORDER BY id ASC`;
  db.all(q, [], (err, rows) => {
    if (err) return res.status(500).json({ error: String(err) });
    res.setHeader('Content-Disposition', 'attachment; filename="codes.json"');
    res.json(rows);
  });
});

// ====== Cleanup (admin) ======
app.post('/api/cleanup', adminAuth, (req, res) => {
  // accept action: remove_used / remove_expired / remove_all
  const action = req.body.action;
  if (action === 'remove_used') {
    db.run(`DELETE FROM codes WHERE used=1`, function(err) {
      if (err) return res.status(500).json({ error: String(err) });
      res.json({ ok: true, deleted: this.changes });
    });
  } else if (action === 'remove_expired') {
    const now = nowTs();
    db.run(`DELETE FROM codes WHERE expire_at>0 AND expire_at<?`, [now], function(err) {
      if (err) return res.status(500).json({ error: String(err) });
      res.json({ ok: true, deleted: this.changes });
    });
  } else if (action === 'remove_all') {
    db.run(`DELETE FROM codes`, function(err) {
      if (err) return res.status(500).json({ error: String(err) });
      res.json({ ok: true, deleted: this.changes });
    });
  } else {
    res.status(400).json({ error: '未知 action' });
  }
});

// ====== Redeem API (public) ======
app.post('/api/redeem', (req, res) => {
  const code = (req.body.code || '').trim();
  if (!code) return res.status(400).json({ error: '请输入卡密' });

  const q = `SELECT id, code, value, one_time, used, expire_at FROM codes WHERE code = ?`;
  db.get(q, [code], (err, row) => {
    if (err) {
      return res.status(500).json({ error: String(err) });
    }
    if (!row) {
      db.run(`INSERT INTO redeems (code, timestamp, result) VALUES (?, ?, ?)`, [code, nowTs(), 'not_found']);
      return res.status(404).json({ ok: false, error: '卡密不存在或已被使用' });
    }
    if (row.used) {
      db.run(`INSERT INTO redeems (code, timestamp, result) VALUES (?, ?, ?)`, [code, nowTs(), 'already_used']);
      return res.status(400).json({ ok: false, error: '该卡密已被使用' });
    }
    if (row.expire_at && row.expire_at > 0 && nowTs() > row.expire_at) {
      db.run(`INSERT INTO redeems (code, timestamp, result) VALUES (?, ?, ?)`, [code, nowTs(), 'expired']);
      return res.status(400).json({ ok: false, error: '该卡密已过期' });
    }
    // 兑换成功
    if (row.one_time) {
      db.run(`UPDATE codes SET used=1 WHERE id=?`, [row.id]);
    }
    db.run(`INSERT INTO redeems (code, timestamp, result) VALUES (?, ?, ?)`, [code, nowTs(), 'ok']);
    return res.json({ ok: true, value: row.value || null, message: '兑换成功' });
  });
});

// ====== Redeem logs (admin) ======
app.get('/api/redeem-logs', adminAuth, (req, res) => {
  db.all(`SELECT id, code, timestamp, result FROM redeems ORDER BY id DESC LIMIT 1000`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: String(err) });
    res.json({ ok: true, logs: rows });
  });
});

// Fallback to index
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT}/`);
});

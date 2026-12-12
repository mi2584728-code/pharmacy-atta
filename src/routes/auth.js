// مسارات الدخول والخروج والجلسة
const express = require('express');
const { now } = require('../util');
const { verifyPassword, hashPassword, createSession, findSessionUser, requireAuth } = require('../auth');
const { audit } = require('../audit');
const { fail } = require('../util');

module.exports = function authRoutes(db) {
  const router = express.Router();
  const attempts = new Map();

  function tooManyAttempts(ip) {
    const record = attempts.get(ip);
    if (!record) return false;
    const minutes = (Date.now() - record.first) / 60000;
    if (minutes > 10) {
      attempts.delete(ip);
      return false;
    }
    return record.count >= 10;
  }

  function rememberAttempt(ip, success) {
    if (success) {
      attempts.delete(ip);
      return;
    }
    const record = attempts.get(ip);
    if (!record) {
      attempts.set(ip, { count: 1, first: Date.now() });
      return;
    }
    record.count = record.count + 1;
  }

  router.post('/api/auth/login', function (req, res) {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
    if (tooManyAttempts(ip)) {
      res.status(429).json({ error: 'محاولات دخول كثيرة، انتظر عشر دقائق ثم حاول' });
      return;
    }
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');
    if (username === '' || password === '') {
      res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور' });
      return;
    }
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
      rememberAttempt(ip, false);
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
      return;
    }
    if (Number(user.active) !== 1) {
      res.status(403).json({ error: 'هذا الحساب موقوف، راجع مدير النظام' });
      return;
    }
    if (!verifyPassword(password, user.password_hash)) {
      rememberAttempt(ip, false);
      res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
      return;
    }
    rememberAttempt(ip, true);
    const session = createSession(db, user.id);
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), user.id);
    res.setHeader('Set-Cookie', 'sid=' + session.token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800');
    const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(user.role_id);
    const permissions = db.prepare('SELECT permission FROM role_permissions WHERE role_id = ?').all(user.role_id).map(function (row) {
      return row.permission;
    });
    req.user = { id: user.id, name: user.name };
    audit(db, req, 'login', 'user', user.id, 'تسجيل دخول');
    res.json({
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        role: role ? role.name : '',
        roleTitle: role ? role.title_ar : '',
        permissions: permissions
      }
    });
  });

  router.post('/api/auth/logout', function (req, res) {
    const header = req.headers.cookie || '';
    const match = header.match(/sid=([^;]+)/);
    if (match) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(match[1]);
    }
    res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    res.json({ ok: true });
  });

  router.get('/api/auth/me', function (req, res) {
    const user = findSessionUser(db, req);
    if (!user) {
      res.status(401).json({ error: 'غير مسجل الدخول' });
      return;
    }
    res.json({ user: user });
  });

  router.post('/api/auth/change-password', function (req, res) {
    const user = findSessionUser(db, req);
    if (!user) {
      res.status(401).json({ error: 'غير مسجل الدخول' });
      return;
    }
    const current = String(req.body.current_password || '');
    const next = String(req.body.new_password || '');
    if (next.length < 6) {
      res.status(400).json({ error: 'كلمة المرور الجديدة لازم تكون ٦ أحرف على الأقل' });
      return;
    }
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    if (!verifyPassword(current, row.password_hash)) {
      res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), user.id);
    req.user = user;
    audit(db, req, 'change_password', 'user', user.id, 'تغيير كلمة المرور');
    res.json({ ok: true, message: 'تم تغيير كلمة المرور' });
  });

  return router;
};

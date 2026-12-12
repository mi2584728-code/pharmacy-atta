// الصلاحيات والجلسات وكلمات المرور
const crypto = require('crypto');
const { now, addDays, fail } = require('./util');

const PERMISSIONS = [
  'products.read',
  'products.write',
  'inventory.read',
  'inventory.write',
  'suppliers.read',
  'suppliers.write',
  'purchases.read',
  'purchases.write',
  'sales.read',
  'sales.write',
  'sales.void',
  'returns.read',
  'returns.write',
  'customers.read',
  'customers.write',
  'reports.read',
  'users.read',
  'users.write',
  'settings.read',
  'settings.write',
  'audit.read'
];

const ROLE_PERMISSIONS = {
  admin: PERMISSIONS,
  pharmacist: [
    'products.read',
    'products.write',
    'inventory.read',
    'inventory.write',
    'suppliers.read',
    'purchases.read',
    'purchases.write',
    'sales.read',
    'sales.write',
    'returns.read',
    'returns.write',
    'customers.read',
    'customers.write',
    'reports.read'
  ],
  cashier: [
    'products.read',
    'inventory.read',
    'sales.read',
    'sales.write',
    'returns.read',
    'returns.write',
    'customers.read',
    'customers.write'
  ],
  storekeeper: [
    'products.read',
    'products.write',
    'inventory.read',
    'inventory.write',
    'suppliers.read',
    'suppliers.write',
    'purchases.read',
    'purchases.write',
    'reports.read'
  ]
};

// تشفير كلمة المرور بـ scrypt مع ملح خاص لكل مستخدم
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return salt + ':' + hash;
}

function verifyPassword(password, stored) {
  const parts = String(stored).split(':');
  if (parts.length !== 2) return false;
  const hash = crypto.scryptSync(password, parts[0], 32).toString('hex');
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(parts[1], 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createSession(db, userId) {
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = addDays(now().slice(0, 10), 7) + ' 23:59:59';
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, now(), expiresAt);
  return { token, expiresAt };
}

// قراءة الكوكيز من الهيدر يدويًا بدون مكتبة
function parseCookies(header) {
  const result = {};
  if (!header) return result;
  const parts = String(header).split(';');
  for (const part of parts) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    result[key] = decodeURIComponent(value);
  }
  return result;
}

function rolePermissions(db, roleId) {
  const rows = db.prepare('SELECT permission FROM role_permissions WHERE role_id = ?').all(roleId);
  return rows.map(function (row) {
    return row.permission;
  });
}

function findSessionUser(db, req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.sid;
  if (!token) return null;
  const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token);
  if (!session) return null;
  if (session.expires_at < now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
  if (!user) return null;
  if (Number(user.active) !== 1) return null;
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(user.role_id);
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    roleId: user.role_id,
    role: role ? role.name : '',
    roleTitle: role ? role.title_ar : '',
    permissions: rolePermissions(db, user.role_id)
  };
}

function requireAuth(db) {
  return function (req, res, next) {
    const user = findSessionUser(db, req);
    if (!user) {
      res.status(401).json({ error: 'انتهت الجلسة، سجّل الدخول من جديد' });
      return;
    }
    req.user = user;
    next();
  };
}

function requirePerm(db, permission) {
  return function (req, res, next) {
    const user = findSessionUser(db, req);
    if (!user) {
      res.status(401).json({ error: 'انتهت الجلسة، سجّل الدخول من جديد' });
      return;
    }
    if (user.permissions.indexOf(permission) < 0) {
      res.status(403).json({ error: 'لا تملك صلاحية لهذا الإجراء' });
      return;
    }
    req.user = user;
    next();
  };
}

function can(user, permission) {
  return user.permissions.indexOf(permission) >= 0;
}

module.exports = {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hashPassword,
  verifyPassword,
  createSession,
  parseCookies,
  rolePermissions,
  findSessionUser,
  requireAuth,
  requirePerm,
  can
};

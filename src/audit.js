// تسجيل العمليات الحساسة في سجل التدقيق
const { now } = require('./util');

function audit(db, req, action, entity, entityId, details) {
  const user = req.user || {};
  let ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
  ip = String(ip).split(',')[0].trim();
  db.prepare(
    'INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(user.id || null, user.name || 'غير معروف', action, entity || null, entityId || null, details || null, ip, now());
}

module.exports = { audit };

// منطق المخزون: الرصيد، الصرف بنظام الأقرب انتهاءً أولًا، وتسجيل الحركات
const { now, today, fail } = require('./util');

function productStock(db, productId) {
  const row = db.prepare('SELECT COALESCE(SUM(quantity), 0) AS total FROM product_batches WHERE product_id = ?').get(productId);
  return Number(row.total);
}

function recordMovement(db, data) {
  db.prepare(
    'INSERT INTO stock_movements (product_id, batch_id, type, quantity, balance_after, reason, ref_type, ref_id, user_id, user_name, created_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    data.productId,
    data.batchId || null,
    data.type,
    data.quantity,
    data.balanceAfter === undefined ? null : data.balanceAfter,
    data.reason || null,
    data.refType || null,
    data.refId || null,
    data.userId || null,
    data.userName || null,
    now()
  );
}

// يرجع التوزيع على التشغيلات: الأقرب انتهاءً أولًا، والمنتهي لا يُصرف
function planAllocation(db, productId, quantity) {
  const batches = db
    .prepare('SELECT * FROM product_batches WHERE product_id = ? AND quantity > 0 AND expiry_date >= ? ORDER BY expiry_date ASC, id ASC')
    .all(productId, today());
  const plan = [];
  let remaining = Number(quantity);
  for (const batch of batches) {
    if (remaining <= 0) break;
    const take = Math.min(Number(batch.quantity), remaining);
    plan.push({ batchId: batch.id, quantity: take, cost: Number(batch.cost), expiryDate: batch.expiry_date });
    remaining = remaining - take;
  }
  if (remaining > 0) {
    const product = db.prepare('SELECT name FROM products WHERE id = ?').get(productId);
    const name = product ? product.name : 'الصنف';
    fail('الرصيد غير كافٍ في ' + name + '، المطلوب ' + quantity + ' والمتاح ' + (quantity - remaining), 400);
  }
  return plan;
}

// خصم الكمية من التشغيلات وتسجيل حركة لكل تشغيلة
function deductStock(db, data) {
  const plan = planAllocation(db, data.productId, data.quantity);
  const result = [];
  for (const part of plan) {
    db.prepare('UPDATE product_batches SET quantity = quantity - ? WHERE id = ?').run(part.quantity, part.batchId);
    const balance = productStock(db, data.productId);
    recordMovement(db, {
      productId: data.productId,
      batchId: part.batchId,
      type: data.type,
      quantity: -part.quantity,
      balanceAfter: balance,
      reason: data.reason,
      refType: data.refType,
      refId: data.refId,
      userId: data.userId,
      userName: data.userName
    });
    result.push({ batchId: part.batchId, quantity: part.quantity, cost: part.cost });
  }
  return result;
}

// إضافة كمية لتشغيلة وتسجيل الحركة
function addStock(db, data) {
  db.prepare('UPDATE product_batches SET quantity = quantity + ? WHERE id = ?').run(data.quantity, data.batchId);
  const balance = productStock(db, data.productId);
  recordMovement(db, {
    productId: data.productId,
    batchId: data.batchId,
    type: data.type,
    quantity: data.quantity,
    balanceAfter: balance,
    reason: data.reason,
    refType: data.refType,
    refId: data.refId,
    userId: data.userId,
    userName: data.userName
  });
  return balance;
}

// إنشاء تشغيلة جديدة، أو زيادة تشغيلة موجودة بنفس الرقم والانتهاء
function ensureBatch(db, data) {
  let batch = null;
  if (data.batchNo) {
    batch = db
      .prepare('SELECT * FROM product_batches WHERE product_id = ? AND batch_no = ? AND expiry_date = ?')
      .get(data.productId, data.batchNo, data.expiryDate);
  }
  if (batch) return batch;
  const info = db
    .prepare('INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity, cost, supplier_id, purchase_id, created_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?)')
    .run(data.productId, data.batchNo || null, data.expiryDate, data.cost || 0, data.supplierId || null, data.purchaseId || null, now());
  return db.prepare('SELECT * FROM product_batches WHERE id = ?').get(info.lastInsertRowid);
}

module.exports = {
  productStock,
  recordMovement,
  planAllocation,
  deductStock,
  addStock,
  ensureBatch
};

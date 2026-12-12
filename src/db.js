// فتح قاعدة البيانات وتجهيز المخطط والبذر
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'pharmacy.db');

function openDatabase() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schema);
  return db;
}

// القاعدة فاضية لو مفيش مستخدمين، وده بيحصل بعد ما الاستضافة تمسح القرص
function isEmpty(db) {
  const row = db.prepare('SELECT COUNT(*) AS total FROM users').get();
  return Number(row.total) === 0;
}

module.exports = { openDatabase, isEmpty, DB_PATH };

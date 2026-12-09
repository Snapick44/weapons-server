const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// База будет храниться в файле прямо в папке проекта
const dbPath = path.join(__dirname, 'weapons.db');
const db = new sqlite3.Database(dbPath);

// Создаем таблицы при первом запуске
db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password TEXT
    )
  `);
  
  db.run(`
    CREATE TABLE IF NOT EXISTS weapons (
      id TEXT PRIMARY KEY,
      name TEXT,
      country TEXT,
      year TEXT,
      creator TEXT,
      specs TEXT,
      history TEXT,
      facts TEXT,
      photos TEXT
    )
  `);
  console.log('База данных SQLite готова к работе');
});

module.exports = db;

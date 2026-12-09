const express = require('express');
const multer = require('multer');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database'); // Подключаем нашу локальную базу

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

const SECRET_KEY = 'super_secret_key_123';

// --- РЕГИСТРАЦИЯ ---
app.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Введите логин и пароль' });
    const hashedPassword = await bcrypt.hash(password, 10);
    
    db.run('INSERT INTO users (username, password) VALUES (?, ?)', [username, hashedPassword], function(err) {
      if (err) {
        if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Пользователь уже существует' });
        return res.status(500).json({ error: 'Ошибка БД' });
      }
      res.json({ message: 'Регистрация успешна!' });
    });
  } catch (err) { res.status(500).json({ error: 'Ошибка сервера' }); }
});

// --- ВХОД ---
app.post('/login', (req, res) => {
  const { username, password } = req.body;
  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err || !user) return res.status(401).json({ error: 'Неверный логин или пароль' });
    if (!(await bcrypt.compare(password, user.password))) return res.status(401).json({ error: 'Неверный логин или пароль' });
    
    const token = jwt.sign({ username }, SECRET_KEY, { expiresIn: '24h' });
    res.json({ token });
  });
});

// --- ПРОВЕРКА ТОКЕНА ---
function checkAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Нет доступа' });
  jwt.verify(token, SECRET_KEY, (err, user) => {
    if (err) return res.status(403).json({ error: 'Неверный токен' });
    req.user = user;
    next();
  });
}

// --- ПОЛУЧИТЬ ВСЁ ОРУЖИЕ ---
app.get('/weapons', (req, res) => {
  db.all('SELECT * FROM weapons', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Ошибка БД' });
    const weapons = rows.map(w => ({
      ...w, 
      specs: JSON.parse(w.specs || '[]'), 
      facts: JSON.parse(w.facts || '[]'), 
      photos: JSON.parse(w.photos || '[]')
    }));
    res.json(weapons);
  });
});

// --- ДОБАВИТЬ НОВОЕ ОРУЖИЕ ---
app.post('/weapons', checkAuth, (req, res) => {
  const { id, name, country, year, creator, specs, history, facts } = req.body;
  if (!id || !name) return res.status(400).json({ error: 'ID и Название обязательны' });

  db.run(
    'INSERT INTO weapons (id, name, country, year, creator, specs, history, facts, photos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, name, country || '', year || '', creator || '', JSON.stringify(specs || []), history || '', JSON.stringify(facts || []), '[]'],
    function(err) {
      if (err) return res.status(500).json({ error: 'Ошибка (возможно, такой ID уже есть)' });
      res.json({ message: 'Оружие успешно добавлено!' });
    }
  );
});

// --- УДАЛИТЬ ОРУЖИЕ ---
app.delete('/weapons/:id', checkAuth, (req, res) => {
  db.run('DELETE FROM weapons WHERE id = ?', [req.params.id], function(err) {
    if (err) return res.status(500).json({ error: 'Ошибка удаления' });
    res.json({ message: 'Удалено' });
  });
});

// --- ОБНОВИТЬ ОРУЖИЕ ---
app.put('/weapons/:id', checkAuth, (req, res) => {
  const { name, country, year, creator, specs, history, facts } = req.body;
  db.run(
    'UPDATE weapons SET name=?, country=?, year=?, creator=?, specs=?, history=?, facts=? WHERE id=?',
    [name, country || '', year || '', creator || '', JSON.stringify(specs || []), history || '', JSON.stringify(facts || []), req.params.id],
    function(err) {
      if (err) return res.status(500).json({ error: 'Ошибка обновления' });
      res.json({ message: 'Обновлено' });
    }
  );
});

// --- ЗАГРУЗКА ФОТО ---
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/'),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage: storage });

app.post('/upload', checkAuth, upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });
  const fileUrl = `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;
  res.json({ url: fileUrl });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});

const express = require('express');
const multer = require('multer');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./database');

const app = express();
app.use(cors());
app.use(express.json());

const SECRET_KEY = 'super_secret_key_123';
// ТВОЙ КЛЮЧ ОТ IMGBB
const IMGBB_API_KEY = '1d3f43fadc184107527c9b2123ad11ee'; 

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

// --- ЗАГРУЗКА ФОТО (В IMGBB ЧЕРЕЗ ВСТРОЕННЫЙ FETCH) ---
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

app.post('/upload', checkAuth, upload.single('photo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });

  try {
    const base64Image = req.file.buffer.toString('base64');
    
    // Создаем FormData (встроен в Node.js 18+)
    const formData = new FormData();
    formData.append('image', base64Image);
    formData.append('key', IMGBB_API_KEY);

    // Отправляем запрос напрямую в ImgBB
    const response = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      body: formData
    });

    const data = await response.json();
    
    if (!data.success) throw new Error('ImgBB вернул ошибку');
    
    res.json({ url: data.data.url });
  } catch (error) {
    console.error('Ошибка ImgBB:', error);
    res.status(500).json({ error: 'Ошибка загрузки фото в облако' });
  }
});

// --- СОХРАНИТЬ ССЫЛКУ НА ФОТО В БАЗУ ---
app.post('/weapons/:id/photos', checkAuth, (req, res) => {
  const { photoUrl } = req.body;
  db.get('SELECT photos FROM weapons WHERE id = ?', [req.params.id], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'Оружие не найдено' });
    
    let photos = JSON.parse(row.photos || '[]');
    photos.push(photoUrl);
    
    db.run('UPDATE weapons SET photos = ? WHERE id = ?', [JSON.stringify(photos), req.params.id], (err) => {
      if (err) return res.status(500).json({ error: 'Ошибка сохранения' });
      res.json({ success: true });
    });
  });
});

// --- ЗАПУСК СЕРВЕРА ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});

const express = require('express');
const multer = require('multer');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());

const SECRET_KEY = 'super_secret_key_123';
const IMGBB_API_KEY = '1d3f43fadc184107527c9b2123ad11ee'; 

// ТВОИ КЛЮЧИ ОТ SUPABASE
const SUPABASE_URL = 'https://uppakmujadzowrzyneur.supabase.co';
const SUPABASE_KEY = 'sb_publishable_MZFJTbhiosQEAc8m0lw0Qg_Do4iUdF7';

// Универсальная функция для запросов к Supabase
async function supabaseRequest(endpoint, method = 'GET', body = null) {
  const headers = {
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    'Prefer': 'return=representation'
  };
  
  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, options);
  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Supabase Error: ${error}`);
  }
  return res.json();
}

// --- РЕГИСТРАЦИЯ ---
app.post('/register', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'Введите логин и пароль' });
    const hashedPassword = await bcrypt.hash(password, 10);
    
    const existing = await supabaseRequest(`users?username=eq.${username}`);
    if (existing.length > 0) return res.status(400).json({ error: 'Пользователь уже существует' });

    await supabaseRequest('users', 'POST', { username, password: hashedPassword });
    res.json({ message: 'Регистрация успешна!' });
  } catch (err) { 
    console.error(err);
    res.status(500).json({ error: 'Ошибка БД' }); 
  }
});

// --- ВХОД ---
app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const users = await supabaseRequest(`users?username=eq.${username}`);
    const user = users[0];
    
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: 'Неверный логин или пароль' });
    }
    
    const token = jwt.sign({ username }, SECRET_KEY, { expiresIn: '24h' });
    res.json({ token });
  } catch (err) { 
    res.status(500).json({ error: 'Ошибка сервера' }); 
  }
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
app.get('/weapons', async (req, res) => {
  try {
    const weapons = await supabaseRequest('weapons?select=*');
    const parsed = weapons.map(w => ({
      ...w, 
      specs: JSON.parse(w.specs || '[]'), 
      facts: JSON.parse(w.facts || '[]'), 
      photos: JSON.parse(w.photos || '[]')
    }));
    res.json(parsed);
  } catch (err) { 
    console.error(err);
    res.status(500).json({ error: 'Ошибка БД' }); 
  }
});

// --- ДОБАВИТЬ НОВОЕ ОРУЖИЕ ---
app.post('/weapons', checkAuth, async (req, res) => {
  try {
    const { id, name, country, year, creator, specs, history, facts } = req.body;
    if (!id || !name) return res.status(400).json({ error: 'ID и Название обязательны' });

    await supabaseRequest('weapons', 'POST', {
      id, name, 
      country: country || '', 
      year: year || '', 
      creator: creator || '', 
      specs: JSON.stringify(specs || []), 
      history: history || '', 
      facts: JSON.stringify(facts || []), 
      photos: '[]'
    });
    res.json({ message: 'Оружие успешно добавлено!' });
  } catch (err) { 
    res.status(500).json({ error: 'Ошибка (возможно, такой ID уже есть)' }); 
  }
});

// --- УДАЛИТЬ ОРУЖИЕ ---
app.delete('/weapons/:id', checkAuth, async (req, res) => {
  try {
    await supabaseRequest(`weapons?id=eq.${req.params.id}`, 'DELETE');
    res.json({ message: 'Удалено' });
  } catch (err) { 
    res.status(500).json({ error: 'Ошибка удаления' }); 
  }
});

// --- ОБНОВИТЬ ОРУЖИЕ ---
app.put('/weapons/:id', checkAuth, async (req, res) => {
  try {
    const { name, country, year, creator, specs, history, facts } = req.body;
    await supabaseRequest(`weapons?id=eq.${req.params.id}`, 'PATCH', {
      name, 
      country: country || '', 
      year: year || '', 
      creator: creator || '', 
      specs: JSON.stringify(specs || []), 
      history: history || '', 
      facts: JSON.stringify(facts || [])
    });
    res.json({ message: 'Обновлено' });
  } catch (err) { 
    res.status(500).json({ error: 'Ошибка обновления' }); 
  }
});

// --- ЗАГРУЗКА ФОТО (В IMGBB) ---
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

app.post('/upload', checkAuth, upload.single('photo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не загружен' });

  try {
    const base64Image = req.file.buffer.toString('base64');
    const formData = new FormData();
    formData.append('image', base64Image);
    formData.append('key', IMGBB_API_KEY);

    const response = await fetch('https://api.imgbb.com/1/upload', {
      method: 'POST',
      body: formData
    });

    const data = await response.json();
    if (!data.success) throw new Error('ImgBB вернул ошибку');
    
    res.json({ url: data.data.url });
  } catch (error) {
    console.error('Ошибка ImgBB:', error);
    res.status(500).json({ error: 'Ошибка загрузки фото' });
  }
});

// --- СОХРАНИТЬ ССЫЛКУ НА ФОТО В БАЗУ ---
app.post('/weapons/:id/photos', checkAuth, async (req, res) => {
  try {
    const { photoUrl } = req.body;
    const weapons = await supabaseRequest(`weapons?id=eq.${req.params.id}`);
    if (weapons.length === 0) return res.status(404).json({ error: 'Оружие не найдено' });
    
    let photos = JSON.parse(weapons[0].photos || '[]');
    photos.push(photoUrl);
    
    await supabaseRequest(`weapons?id=eq.${req.params.id}`, 'PATCH', { photos: JSON.stringify(photos) });
    res.json({ success: true });
  } catch (err) { 
    res.status(500).json({ error: 'Ошибка сохранения' }); 
  }
});

// --- ЗАПУСК ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});

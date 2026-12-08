import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { db, userCount } from './database.js';
import { hashPassword, hashSessionToken, readCookie, verifyPassword } from './security.js';

const app = express();
const port = Number(process.env.PORT) || 4102;
const distDirectory = resolve('dist');
const cookieName = 'haniel_session';
const sessionLifetimeSeconds = 7 * 24 * 60 * 60;
const isProduction = process.env.NODE_ENV === 'production';
const demoMode = process.env.DEMO_MODE === 'true';

app.disable('x-powered-by');
if (process.env.RENDER === 'true') app.set('trust proxy', 1);
app.use(helmet());
app.use(express.json({ limit: '24kb' }));
app.use((req, _res, next) => { if (req.body == null) req.body = {}; next(); });

if (demoMode && userCount() === 0) {
  const email = (process.env.DEMO_EMAIL || 'demo@hanielstores.dev').trim().toLowerCase();
  const password = process.env.DEMO_PASSWORD || 'DemoPass2026!';
  db.prepare('INSERT OR IGNORE INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run('Demo Store Owner', email, hashPassword(password));
}

if (demoMode && userCount() === 0) {
  const email = (process.env.DEMO_EMAIL || 'demo@hanielstores.dev').trim().toLowerCase();
  const password = process.env.DEMO_PASSWORD || 'DemoPass2026!';
  const passwordHash = hashPassword(password);
  db.prepare('INSERT OR IGNORE INTO users (name, email, password_hash) VALUES (?, ?, ?)')
    .run('Demo Store Owner', email, passwordHash);
}

function setSessionCookie(res, token) {
  const secure = isProduction ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${cookieName}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionLifetimeSeconds}${secure}`);
}

function clearSessionCookie(res) {
  const secure = isProduction ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

function createSession(userId, res) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + sessionLifetimeSeconds * 1000).toISOString().slice(0, 19).replace('T', ' ');
  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(tokenHash, userId, expiresAt);
  setSessionCookie(res, token);
}

app.use((req, _res, next) => {
  const token = readCookie(req.headers.cookie, cookieName);
  if (token) {
    req.user = db.prepare(`
      SELECT users.id, users.name, users.email
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > datetime('now')
    `).get(hashSessionToken(token));
  }
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { message: 'Too many sign-in attempts. Wait a few minutes and try again.' },
});

function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Sign in to continue.' });
  return next();
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/api/auth/state', (req, res) => res.json({
  user: req.user || null,
  needsSetup: userCount() === 0,
  demoMode,
}));

app.post('/api/auth/setup', authLimiter, (req, res, next) => {
  try {
    if (userCount() > 0) return res.status(409).json({ message: 'The store owner account has already been created.' });
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (name.length < 2 || name.length > 70) return res.status(400).json({ message: 'Enter a name between 2 and 70 characters.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ message: 'Enter a valid email address.' });
    if (password.length < 12 || password.length > 128) return res.status(400).json({ message: 'Use a password with at least 12 characters.' });
    db.exec('BEGIN IMMEDIATE');
    let userId;
    try {
      if (userCount() > 0) throw Object.assign(new Error('The store owner account has already been created.'), { status: 409 });
      userId = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run(name, email, hashPassword(password)).lastInsertRowid;
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    createSession(userId, res);
    return res.status(201).json({ user: db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(userId) });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ message: 'An account with that email already exists.' });
    return next(error);
  }
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ message: 'Email or password is incorrect.' });
  }
  createSession(user.id, res);
  return res.json({ user: { id: user.id, name: user.name, email: user.email } });
});

app.post('/api/auth/logout', (req, res) => {
  const token = readCookie(req.headers.cookie, cookieName);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
  clearSessionCookie(res);
  return res.status(204).end();
});

const cleanProduct = (body) => {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const price = body.price === '' || body.price === null || body.price === undefined ? NaN : Number(body.price);
  const stock = body.stock === '' || body.stock === null || body.stock === undefined ? NaN : Number(body.stock);
  const reorderLevel = body.reorderLevel === '' || body.reorderLevel === null || body.reorderLevel === undefined ? NaN : Number(body.reorderLevel);
  if (name.length < 2 || name.length > 80) throw Object.assign(new Error('Product name must be 2 to 80 characters.'), { status: 400 });
  if (!/^[A-Z0-9-]{2,30}$/.test(sku)) throw Object.assign(new Error('SKU must use 2 to 30 letters, numbers, or hyphens.'), { status: 400 });
  if (category.length < 2 || category.length > 50) throw Object.assign(new Error('Category must be 2 to 50 characters.'), { status: 400 });
  if (description.length > 200) throw Object.assign(new Error('Description must be 200 characters or fewer.'), { status: 400 });
  if (!Number.isSafeInteger(price) || price < 0 || price > 100000000) throw Object.assign(new Error('Price must be a whole number of naira.'), { status: 400 });
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) throw Object.assign(new Error('Stock must be a whole number from 0 to 1,000,000.'), { status: 400 });
  if (!Number.isInteger(reorderLevel) || reorderLevel < 0 || reorderLevel > 1000000) throw Object.assign(new Error('Reorder level must be a whole number from 0 to 1,000,000.'), { status: 400 });
  return { name, sku, category, description, price, stock, reorderLevel };
};

app.get('/api/dashboard/summary', requireUser, (_req, res) => {
  const summary = db.prepare(`
    SELECT COUNT(*) AS productCount, COALESCE(SUM(stock), 0) AS totalUnits,
      COALESCE(SUM(stock * price), 0) AS inventoryValue,
      COALESCE(SUM(CASE WHEN stock <= reorder_level THEN 1 ELSE 0 END), 0) AS lowStockCount
    FROM products
  `).get();
  return res.json({ summary });
});

app.get('/api/products', requireUser, (req, res) => {
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const lowStock = req.query.lowStock === 'true';
  const products = db.prepare(`
    SELECT id, name, sku, category, description, price, stock, reorder_level AS reorderLevel,
      stock <= reorder_level AS isLowStock, updated_at AS updatedAt
    FROM products
    WHERE (@search = '' OR name LIKE @term OR sku LIKE @term OR category LIKE @term)
      AND (@lowStock = 0 OR stock <= reorder_level)
    ORDER BY name COLLATE NOCASE
    LIMIT 200
  `).all({ search, term: `%${search}%`, lowStock: lowStock ? 1 : 0 });
  return res.json({ products });
});

app.post('/api/products', requireUser, (req, res) => {
  try {
    const product = cleanProduct(req.body);
    const result = db.prepare(`
      INSERT INTO products (name, sku, category, description, price, stock, reorder_level)
      VALUES (@name, @sku, @category, @description, @price, @stock, @reorderLevel)
    `).run(product);
    const created = db.prepare(`SELECT id, name, sku, category, description, price, stock,
      reorder_level AS reorderLevel, stock <= reorder_level AS isLowStock, updated_at AS updatedAt
      FROM products WHERE id = ?`).get(result.lastInsertRowid);
    return res.status(201).json({ product: created });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ message: 'That SKU is already in use.' });
    return res.status(500).json({ message: 'We could not save this product.' });
  }
});

app.put('/api/products/:id', requireUser, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Product ID is invalid.' });
    const product = cleanProduct(req.body);
    const result = db.prepare(`
      UPDATE products SET name=@name, sku=@sku, category=@category, description=@description,
        price=@price, stock=@stock, reorder_level=@reorderLevel, updated_at=CURRENT_TIMESTAMP
      WHERE id=@id
    `).run({ ...product, id });
    if (!result.changes) return res.status(404).json({ message: 'Product not found.' });
    const updated = db.prepare(`SELECT id, name, sku, category, description, price, stock,
      reorder_level AS reorderLevel, stock <= reorder_level AS isLowStock, updated_at AS updatedAt
      FROM products WHERE id = ?`).get(id);
    return res.json({ product: updated });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ message: 'That SKU is already in use.' });
    return res.status(500).json({ message: 'We could not update this product.' });
  }
});

app.delete('/api/products/:id', requireUser, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Product ID is invalid.' });
  const result = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (!result.changes) return res.status(404).json({ message: 'Product not found.' });
  return res.status(204).end();
});

app.use('/api', (_req, res) => res.status(404).json({ message: 'API route not found.' }));
app.use(express.static(distDirectory, { index: false, maxAge: '1h' }));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  return res.sendFile(resolve(distDirectory, 'index.html'), (error) => { if (error) next(error); });
});
app.use((error, _req, res, _next) => {
  console.error(error);
  if (res.headersSent) return;
  if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Request body must be valid JSON.' });
  return res.status(500).json({ message: 'Something went wrong on the server.' });
});

app.listen(port, '0.0.0.0', () => console.log(`Haniel Stores API ready on port ${port}`));

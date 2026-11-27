require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || '';
const production = process.env.NODE_ENV === 'production';
if (production && SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters in production.');
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'"],
  imgSrc: ["'self'", 'data:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"]
}}}));
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use('/api/auth/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(express.static(path.join(__dirname, '..', 'public')));

const enabled = key => process.env[key] === 'true';
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');
const randomToken = () => crypto.randomBytes(32).toString('base64url');
const cookieName = 'gb_session';
function setSessionCookie(res, token) {
  res.cookie(cookieName, token, { httpOnly: true, secure: production, sameSite: 'lax', path: '/', maxAge: 7 * 86400000 });
}
function clearSessionCookie(res) { res.clearCookie(cookieName, { httpOnly: true, secure: production, sameSite: 'lax', path: '/' }); }
function audit(actor, action, type, id, details = {}) {
  db.prepare('INSERT INTO audit_logs(actor_id,action,target_type,target_id,details) VALUES(?,?,?,?,?)')
    .run(actor || null, action, type, String(id), JSON.stringify(details));
}
function auth(req, res, next) {
  const token = req.cookies?.[cookieName] || parseCookies(req.headers.cookie || '')[cookieName];
  if (!token) return res.status(401).json({ error: 'Please sign in.' });
  const session = db.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?').get(hashToken(token), Date.now());
  if (!session) return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  req.user = db.prepare('SELECT id,email,country,role,kyc_status,created_at FROM users WHERE id=?').get(session.user_id);
  if (!req.user) return res.status(401).json({ error: 'Account not found.' });
  next();
}
function parseCookies(header) {
  return Object.fromEntries(header.split(';').map(v => v.trim()).filter(Boolean).map(v => {
    const i = v.indexOf('='); return [decodeURIComponent(v.slice(0, i)), decodeURIComponent(v.slice(i + 1))];
  }));
}
function admin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required.' });
  next();
}
function validEmail(v) { return typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254; }
function moneyToMinor(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || n > 1000000 || !/^\d+(\.\d{1,2})?$/.test(String(value))) return null;
  return Math.round(n * 100);
}

// Create the initial administrator once, from environment variables; never expose public admin registration.
if (process.env.INITIAL_ADMIN_EMAIL && process.env.INITIAL_ADMIN_PASSWORD) {
  const email = process.env.INITIAL_ADMIN_EMAIL.toLowerCase().trim();
  if (!validEmail(email) || process.env.INITIAL_ADMIN_PASSWORD.length < 14) throw new Error('Initial admin email is invalid or password is shorter than 14 characters.');
  if (!db.prepare('SELECT id FROM users WHERE email=?').get(email)) {
    const info = db.prepare("INSERT INTO users(email,password_hash,country,role,kyc_status) VALUES(?,?,?,'admin','verified')")
      .run(email, bcrypt.hashSync(process.env.INITIAL_ADMIN_PASSWORD, 12), 'KE');
    audit(info.lastInsertRowid, 'initial_admin_created', 'user', info.lastInsertRowid);
    console.log('Initial administrator account created. Remove INITIAL_ADMIN_PASSWORD from the environment after setup.');
  }
}

app.get('/api/status', (_req, res) => res.json({
  platform: 'GlobalBet', registration: true,
  bettingAvailable: enabled('BETTING_ENABLED'), depositsAvailable: enabled('DEPOSITS_ENABLED'),
  withdrawalsAvailable: enabled('WITHDRAWALS_ENABLED'), paymentProvider: 'Binance Pay',
  paymentIntegrationConfigured: false, sportsProviderConfigured: false,
  notice: 'Real-money services are unavailable until licensing, provider approval and production integrations are completed.'
}));

app.post('/api/auth/register', async (req, res) => {
  const { email, password, country } = req.body || {};
  if (!validEmail(email) || typeof password !== 'string' || password.length < 12 || password.length > 128 || typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))
    return res.status(400).json({ error: 'Enter a valid email, a password of at least 12 characters, and a two-letter country code.' });
  try {
    const info = db.prepare('INSERT INTO users(email,password_hash,country) VALUES(?,?,?)')
      .run(email.toLowerCase().trim(), await bcrypt.hash(password, 12), country);
    const token = randomToken();
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(hashToken(token), info.lastInsertRowid, Date.now() + 7 * 86400000);
    setSessionCookie(res, token);
    audit(info.lastInsertRowid, 'account_registered', 'user', info.lastInsertRowid);
    res.status(201).json({ user: { id: info.lastInsertRowid, email: email.toLowerCase().trim(), country, role: 'customer', kyc_status: 'not_submitted' } });
  } catch (e) {
    if (String(e.code).includes('SQLITE_CONSTRAINT_UNIQUE')) return res.status(409).json({ error: 'An account with this email already exists.' });
    res.status(500).json({ error: 'Could not create account.' });
  }
});
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!validEmail(email) || typeof password !== 'string') return res.status(400).json({ error: 'Enter your email and password.' });
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email.toLowerCase().trim());
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  const token = randomToken();
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(hashToken(token), user.id, Date.now() + 7 * 86400000);
  setSessionCookie(res, token);
  audit(user.id, 'login', 'user', user.id);
  res.json({ user: { id: user.id, email: user.email, country: user.country, role: user.role, kyc_status: user.kyc_status } });
});
app.post('/api/auth/logout', (req, res) => {
  const token = parseCookies(req.headers.cookie || '')[cookieName];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hashToken(token));
  clearSessionCookie(res); res.json({ ok: true });
});
app.get('/api/me', auth, (req, res) => res.json({ user: req.user }));
app.get('/api/wallet', auth, (req, res) => {
  const wallets = db.prepare('SELECT asset,available_minor,reserved_minor FROM wallets WHERE user_id=?').all(req.user.id);
  const transactions = db.prepare('SELECT asset,amount_minor,entry_type,status,description,created_at FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id);
  res.json({ wallets, transactions });
});
app.post('/api/kyc', auth, (req, res) => {
  const { legalName, country, dateOfBirth } = req.body || {};
  if (typeof legalName !== 'string' || legalName.trim().length < 3 || legalName.length > 120 || country !== req.user.country || typeof dateOfBirth !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth))
    return res.status(400).json({ error: 'Enter your legal name, account country and date of birth.' });
  const age = (Date.now() - new Date(dateOfBirth).getTime()) / 31557600000;
  if (!Number.isFinite(age) || age < 18) return res.status(403).json({ error: 'You must be at least 18. Age eligibility is subject to local law.' });
  const info = db.prepare('INSERT INTO kyc_submissions(user_id,legal_name,country,date_of_birth) VALUES(?,?,?,?)').run(req.user.id, legalName.trim(), country, dateOfBirth);
  db.prepare("UPDATE users SET kyc_status='pending' WHERE id=?").run(req.user.id);
  audit(req.user.id, 'kyc_submitted', 'kyc', info.lastInsertRowid);
  res.status(201).json({ status: 'pending', message: 'Your details have been submitted for review. Identity document verification is not yet connected.' });
});
app.post('/api/deposits', auth, (_req, res) => {
  if (!enabled('DEPOSITS_ENABLED')) return res.status(503).json({ error: 'Deposits are not available. Binance Pay merchant integration and approval are required.' });
  return res.status(503).json({ error: 'The Binance Pay merchant adapter has not been implemented or configured.' });
});
app.post('/api/withdrawals', auth, (req, res) => {
  if (!enabled('WITHDRAWALS_ENABLED')) return res.status(503).json({ error: 'Withdrawals are not available until the licensed payout process is configured.' });
  const { asset, amount, destination } = req.body || {};
  const minor = moneyToMinor(amount);
  if (!['USDT','BTC','ETH','BNB'].includes(asset) || !minor || typeof destination !== 'string' || destination.trim().length < 12 || destination.length > 200)
    return res.status(400).json({ error: 'Enter a supported asset, valid amount and destination.' });
  return res.status(503).json({ error: 'A verified custody/payout integration is required before withdrawals can be accepted.' });
});
app.post('/api/bets', auth, (_req, res) => {
  if (!enabled('BETTING_ENABLED')) return res.status(503).json({ error: 'Betting is unavailable until the required licence, approved control system and sports data integration are active.' });
  return res.status(503).json({ error: 'Betting engine and approved odds feed are not configured.' });
});
app.get('/api/admin/withdrawals', auth, admin, (req, res) => {
  const rows = db.prepare(`SELECT w.id,w.asset,w.amount_minor,w.destination,w.status,w.created_at,u.email
    FROM withdrawal_requests w JOIN users u ON u.id=w.user_id ORDER BY w.id DESC LIMIT 200`).all();
  res.json({ withdrawals: rows });
});
app.post('/api/admin/kyc/:id/review', auth, admin, (req, res) => {
  const { decision, note } = req.body || {};
  if (!['verified','rejected'].includes(decision)) return res.status(400).json({ error: 'Decision must be verified or rejected.' });
  const record = db.prepare('SELECT * FROM kyc_submissions WHERE id=?').get(Number(req.params.id));
  if (!record) return res.status(404).json({ error: 'KYC submission not found.' });
  db.transaction(() => {
    db.prepare('UPDATE kyc_submissions SET status=? WHERE id=?').run(decision, record.id);
    db.prepare('UPDATE users SET kyc_status=? WHERE id=?').run(decision, record.user_id);
    audit(req.user.id, 'kyc_reviewed', 'kyc', record.id, { decision, note: String(note || '').slice(0,500) });
  })();
  res.json({ ok: true, status: decision });
});
app.get('/api/admin/kyc', auth, admin, (_req, res) => {
  const submissions = db.prepare(`SELECT k.id,k.user_id,k.legal_name,k.country,k.date_of_birth,k.status,k.created_at,u.email FROM kyc_submissions k JOIN users u ON u.id=k.user_id ORDER BY k.id DESC LIMIT 200`).all();
  res.json({ submissions });
});
app.get('/api/admin/users', auth, admin, (_req, res) => {
  const users = db.prepare('SELECT id,email,country,role,kyc_status,created_at FROM users ORDER BY id DESC LIMIT 500').all();
  res.json({ users });
});
app.get('/api/admin/audit', auth, admin, (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all();
  res.json({ logs });
});
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'An unexpected server error occurred.' }); });
app.listen(PORT, () => console.log(`GlobalBet listening on port ${PORT}`));

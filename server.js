/*
 * ============================================================
 *  KLASEKO — Full Stack Server
 *  Node.js + Express + SQLite (better-sqlite3)
 * ============================================================
 *
 *  HOW TO RUN:
 *    1. npm install
 *    2. node server.js
 *    3. Open http://localhost:3000
 *
 *  DEFAULT ADMIN ACCOUNT (auto-created on first run):
 *    Email:    admin@klaseko.com
 *    Password: admin123
 * ============================================================
 */

const express  = require('express');
const Database = require('better-sqlite3');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');
const path     = require('path');

const app  = express();
const PORT = 3000;

/* ─── JWT Secret ───────────────────────────────────────────────
   In production: move this to a .env file, never commit to Git */
const JWT_SECRET = 'klaseko_super_secret_key_2025';

/* ─── Database ─────────────────────────────────────────────────
   SQLite stores everything in one file: klaseko.db
   It is created automatically the first time you run the server */
const db = new Database(path.join(__dirname, 'klaseko.db'));
db.pragma('journal_mode = WAL'); // Better concurrent read performance

/* ─── Create Tables ────────────────────────────────────────────
   IF NOT EXISTS means this is safe to run on every server start.
   Existing data is never erased. */
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    fullname   TEXT    NOT NULL,
    email      TEXT    UNIQUE NOT NULL,
    password   TEXT    NOT NULL,
    role       TEXT    NOT NULL CHECK(role IN ('student','teacher','admin')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS students (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    fullname    TEXT    NOT NULL,
    email       TEXT    NOT NULL,
    grade       TEXT    DEFAULT '',
    subject     TEXT    DEFAULT '',
    status      TEXT    DEFAULT 'active' CHECK(status IN ('active','inactive')),
    teacher_id  INTEGER NOT NULL,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS classes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    description TEXT    DEFAULT '',
    schedule    TEXT    DEFAULT '',
    teacher_id  INTEGER NOT NULL,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

/* ─── Seed Default Admin ───────────────────────────────────────
   Runs once. If no admin exists, creates admin@klaseko.com/admin123
   The register form blocks admin self-registration intentionally. */
(function seedAdmin() {
  const exists = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  if (!exists) {
    db.prepare("INSERT INTO users (fullname,email,password,role) VALUES (?,?,?,'admin')")
      .run('Administrator', 'admin@klaseko.com', bcrypt.hashSync('admin123', 10));
    console.log('✅  Admin created → admin@klaseko.com / admin123');
  }
})();

/* ─── Middleware ───────────────────────────────────────────────*/
app.use(cors());
app.use(express.json());
// Serve all HTML/CSS/JS files in the same folder as server.js
app.use(express.static(__dirname));

/* ─── Auth Middleware ──────────────────────────────────────────
   Reads the JWT from the Authorization header and verifies it.
   Attaches the decoded user (id, email, role) to req.user */
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
}

/* ─── Admin Middleware ─────────────────────────────────────────
   Stacked after auth(). Blocks anyone who is not an admin. */
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin')
    return res.status(403).json({ error: 'Admin access required.' });
  next();
}

/* ══════════════════════════════════════════════════════════════
   AUTH ROUTES
══════════════════════════════════════════════════════════════ */

// POST /api/auth/register
// Creates a new teacher or student account.
// Admin accounts can only be created by the seed or by another admin.
app.post('/api/auth/register', (req, res) => {
  const { fullname, email, password, role } = req.body;
  if (!fullname || !email || !password || !role)
    return res.status(400).json({ error: 'All fields are required.' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (role === 'admin')
    return res.status(403).json({ error: 'Cannot self-register as admin.' });
  if (!['teacher','student'].includes(role))
    return res.status(400).json({ error: 'Role must be teacher or student.' });

  try {
    const result = db.prepare(
      'INSERT INTO users (fullname,email,password,role) VALUES (?,?,?,?)'
    ).run(fullname, email, bcrypt.hashSync(password, 10), role);
    res.status(201).json({ message: 'Account created!', userId: result.lastInsertRowid });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed'))
      return res.status(400).json({ error: 'Email already registered.' });
    res.status(500).json({ error: 'Server error.' });
  }
});

// POST /api/auth/login
// Works for all roles: student, teacher, admin.
// Returns a signed JWT token valid for 24 hours.
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: 'Email and password required.' });

  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid email or password.' });

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, fullname: user.fullname },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
  res.json({ token, user: { id: user.id, fullname: user.fullname, email: user.email, role: user.role } });
});

/* ══════════════════════════════════════════════════════════════
   STUDENT ROUTES  (teacher-scoped — each teacher sees only theirs)
══════════════════════════════════════════════════════════════ */

app.get('/api/students', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT * FROM students WHERE teacher_id=? ORDER BY created_at DESC'
  ).all(req.user.id));
});

app.post('/api/students', auth, (req, res) => {
  const { fullname, email, grade, subject } = req.body;
  if (!fullname || !email)
    return res.status(400).json({ error: 'Name and email required.' });
  const r = db.prepare(
    'INSERT INTO students (fullname,email,grade,subject,teacher_id) VALUES (?,?,?,?,?)'
  ).run(fullname, email, grade||'', subject||'', req.user.id);
  res.status(201).json(db.prepare('SELECT * FROM students WHERE id=?').get(r.lastInsertRowid));
});

app.put('/api/students/:id', auth, (req, res) => {
  const { fullname, email, grade, subject, status } = req.body;
  const r = db.prepare(
    'UPDATE students SET fullname=?,email=?,grade=?,subject=?,status=? WHERE id=? AND teacher_id=?'
  ).run(fullname, email, grade||'', subject||'', status||'active', req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Student not found.' });
  res.json(db.prepare('SELECT * FROM students WHERE id=?').get(req.params.id));
});

app.delete('/api/students/:id', auth, (req, res) => {
  const r = db.prepare('DELETE FROM students WHERE id=? AND teacher_id=?')
    .run(req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Student not found.' });
  res.json({ message: 'Student deleted.' });
});

/* ══════════════════════════════════════════════════════════════
   CLASSES ROUTES
══════════════════════════════════════════════════════════════ */

app.get('/api/classes', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT * FROM classes WHERE teacher_id=? ORDER BY created_at DESC'
  ).all(req.user.id));
});

app.post('/api/classes', auth, (req, res) => {
  const { title, description, schedule } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required.' });
  const r = db.prepare(
    'INSERT INTO classes (title,description,schedule,teacher_id) VALUES (?,?,?,?)'
  ).run(title, description||'', schedule||'', req.user.id);
  res.status(201).json(db.prepare('SELECT * FROM classes WHERE id=?').get(r.lastInsertRowid));
});

app.delete('/api/classes/:id', auth, (req, res) => {
  db.prepare('DELETE FROM classes WHERE id=? AND teacher_id=?').run(req.params.id, req.user.id);
  res.json({ message: 'Class deleted.' });
});

/* ══════════════════════════════════════════════════════════════
   STATS
══════════════════════════════════════════════════════════════ */

app.get('/api/stats', auth, (req, res) => {
  const uid = req.user.id;
  res.json({
    total:    db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=?").get(uid).c,
    active:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND status='active'").get(uid).c,
    subjects: db.prepare("SELECT COUNT(DISTINCT subject) AS c FROM students WHERE teacher_id=? AND subject!=''").get(uid).c,
    recent:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND date(created_at)=date('now')").get(uid).c,
  });
});

/* ══════════════════════════════════════════════════════════════
   ADMIN ROUTES  (auth + adminOnly middleware)
══════════════════════════════════════════════════════════════ */

// Platform-wide stats card data
app.get('/api/admin/stats', auth, adminOnly, (req, res) => {
  res.json({
    totalUsers:    db.prepare("SELECT COUNT(*) AS c FROM users").get().c,
    totalTeachers: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='teacher'").get().c,
    totalStudentA: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='student'").get().c,
    totalAdmins:   db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin'").get().c,
    totalRecords:  db.prepare("SELECT COUNT(*) AS c FROM students").get().c,
    totalClasses:  db.prepare("SELECT COUNT(*) AS c FROM classes").get().c,
  });
});

// All users (password excluded)
app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  res.json(db.prepare(
    'SELECT id,fullname,email,role,created_at FROM users ORDER BY created_at DESC'
  ).all());
});

// Change a user's role
app.put('/api/admin/users/:id/role', auth, adminOnly, (req, res) => {
  const { role } = req.body;
  if (!['student','teacher','admin'].includes(role))
    return res.status(400).json({ error: 'Invalid role.' });
  if (parseInt(req.params.id) === req.user.id)
    return res.status(400).json({ error: 'Cannot change your own role.' });
  db.prepare('UPDATE users SET role=? WHERE id=?').run(role, req.params.id);
  res.json({ message: `Role updated to ${role}.` });
});

// Reset any user's password
app.put('/api/admin/users/:id/reset-password', auth, adminOnly, (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  db.prepare('UPDATE users SET password=? WHERE id=?')
    .run(bcrypt.hashSync(newPassword, 10), req.params.id);
  res.json({ message: 'Password reset successfully.' });
});

// Delete any user (cascades to their students/classes)
app.delete('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  if (parseInt(req.params.id) === req.user.id)
    return res.status(400).json({ error: 'Cannot delete your own account.' });
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);
  res.json({ message: 'User deleted.' });
});

// All student records across all teachers (with teacher name via JOIN)
app.get('/api/admin/students', auth, adminOnly, (req, res) => {
  res.json(db.prepare(`
    SELECT s.*, u.fullname AS teacher_name
    FROM   students s
    JOIN   users    u ON s.teacher_id = u.id
    ORDER  BY s.created_at DESC
  `).all());
});

// Admin can delete any student record
app.delete('/api/admin/students/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM students WHERE id=?').run(req.params.id);
  res.json({ message: 'Record deleted.' });
});

/* ─── Catch-all: serve index page for unknown routes ───────── */
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'landing.html'));
});

/* ─── Start server ─────────────────────────────────────────── */
app.listen(PORT, () => {
  console.log('\n========================================');
  console.log(`  KLASEKO running → http://localhost:${PORT}`);
  console.log('  Admin: admin@klaseko.com / admin123');
  console.log('========================================\n');
});

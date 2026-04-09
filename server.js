/*
 * ================================================================
 *  KLASEKO  v2.0  —  Full Stack School Management System
 *  Stack : Node.js + Express + SQLite (better-sqlite3)
 * ================================================================
 *
 *  QUICK START
 *    1.  npm install
 *    2.  node server.js
 *    3.  http://localhost:3000
 *
 *  DEFAULT ADMIN (auto-created on first run)
 *    Email    : admin@klaseko.com
 *    Password : admin123
 *
 *  CLASS CODE SYSTEM
 *    • Every class gets a unique 7-char code  e.g.  "KLA-7X2"
 *    • Teachers see the code on their class card (click to copy)
 *    • Teachers open "Members" to see who joined & regenerate code
 *    • Students go to "Join a Class", type the code, click Join
 *    • Students can Leave a class at any time
 * ================================================================
 */

const express  = require('express');
const Database = require('better-sqlite3');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');
const path     = require('path');

const app  = express();
const PORT = 3000;

// ── JWT secret ────────────────────────────────────────────────────
// Move this to a .env file in production — never commit to Git.
const JWT_SECRET = 'klaseko_super_secret_key_2025';

// ── SQLite ────────────────────────────────────────────────────────
// The database file is created automatically in the project folder.
const db = new Database(path.join(__dirname, 'klaseko.db'));
db.pragma('journal_mode = WAL');   // better concurrent-read performance

// ── Schema ────────────────────────────────────────────────────────
// All statements use  IF NOT EXISTS  so re-running the server never
// wipes existing data.
db.exec(`
  /* ── users ── */
  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    fullname   TEXT    NOT NULL,
    email      TEXT    UNIQUE NOT NULL,
    password   TEXT    NOT NULL,
    role       TEXT    NOT NULL CHECK(role IN ('student','teacher','admin')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  /* ── students ──
     Teacher-managed roster entries.
     Each row belongs to one teacher via teacher_id. */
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

  /* ── classes ──
     class_code  : unique 7-char token  e.g. "KLA-7X2"
                   Students enter this code to enroll. */
  CREATE TABLE IF NOT EXISTS classes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    description TEXT    DEFAULT '',
    schedule    TEXT    DEFAULT '',
    class_code  TEXT    UNIQUE NOT NULL DEFAULT '',
    teacher_id  INTEGER NOT NULL,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
  );

  /* ── class_enrollments ──
     Links student user accounts to classes they have joined.
     UNIQUE(class_id, student_id)  prevents duplicate enrollments.
     ON DELETE CASCADE removes enrollments when a class is deleted. */
  CREATE TABLE IF NOT EXISTS class_enrollments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id   INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    joined_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(class_id, student_id),
    FOREIGN KEY (class_id)   REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id)   ON DELETE CASCADE
  );
`);

// ── Migration : fill empty class_code on pre-existing rows ───────
// If the DB existed before v2, rows have class_code = ''.
// We generate a proper code for each one here.
(function migrateClassCodes() {
  const rows = db.prepare(
    "SELECT id FROM classes WHERE class_code = '' OR class_code IS NULL"
  ).all();
  for (const r of rows) {
    db.prepare("UPDATE classes SET class_code=? WHERE id=?")
      .run(generateCode(), r.id);
  }
  if (rows.length)
    console.log(`✅  Migrated ${rows.length} class(es) — new codes assigned`);
})();

// ── Seed default admin ────────────────────────────────────────────
(function seedAdmin() {
  const exists = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  if (!exists) {
    db.prepare("INSERT INTO users (fullname,email,password,role) VALUES (?,?,?,'admin')")
      .run('Administrator', 'admin@klaseko.com', bcrypt.hashSync('admin123', 10));
    console.log('✅  Admin created → admin@klaseko.com / admin123');
  }
})();

// ── Middleware ────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));   // serves all HTML/CSS/JS files

// ── Auth middleware ───────────────────────────────────────────────
// Reads "Authorization: Bearer <token>", verifies it, attaches
// the decoded payload to  req.user  for downstream handlers.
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

// ── Admin middleware ──────────────────────────────────────────────
// Must be stacked AFTER  auth().  Blocks anyone who isn't 'admin'.
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin')
    return res.status(403).json({ error: 'Admin access required.' });
  next();
}

// ── Class-code generator ──────────────────────────────────────────
/*
 * generateCode()
 * Produces a unique 7-character code in the format  "XXX-XXX".
 *
 * Character set: uppercase letters + digits, with
 *   0 / O / 1 / I  removed to avoid confusion when reading aloud.
 *
 * The loop retries until the code doesn't already exist in the DB,
 * guaranteeing global uniqueness.
 */
function generateCode() {
  const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function rnd(n) {
    let s = '';
    for (let i = 0; i < n; i++)
      s += CHARS[Math.floor(Math.random() * CHARS.length)];
    return s;
  }
  let code;
  do { code = rnd(3) + '-' + rnd(3); }
  while (db.prepare("SELECT id FROM classes WHERE class_code=?").get(code));
  return code;
}

/* ================================================================
   AUTH  ROUTES
================================================================ */

// POST /api/auth/register
app.post('/api/auth/register', (req, res) => {
  const { fullname, email, password, role } = req.body;
  if (!fullname || !email || !password || !role)
    return res.status(400).json({ error: 'All fields are required.' });
  if (password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (role === 'admin')
    return res.status(403).json({ error: 'Cannot self-register as admin.' });
  if (!['teacher', 'student'].includes(role))
    return res.status(400).json({ error: 'Role must be teacher or student.' });

  try {
    const r = db.prepare(
      'INSERT INTO users (fullname,email,password,role) VALUES (?,?,?,?)'
    ).run(fullname, email, bcrypt.hashSync(password, 10), role);
    res.status(201).json({ message: 'Account created!', userId: r.lastInsertRowid });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed'))
      return res.status(400).json({ error: 'Email already registered.' });
    res.status(500).json({ error: 'Server error.' });
  }
});

// POST /api/auth/login
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: 'Email and password required.' });

  const user = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid email or password.' });

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role, fullname: user.fullname },
    JWT_SECRET, { expiresIn: '24h' }
  );
  res.json({
    token,
    user: { id: user.id, fullname: user.fullname, email: user.email, role: user.role }
  });
});

/* ================================================================
   TEACHER — STUDENT ROSTER ROUTES
================================================================ */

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
  ).run(fullname, email, grade || '', subject || '', req.user.id);
  res.status(201).json(db.prepare('SELECT * FROM students WHERE id=?').get(r.lastInsertRowid));
});

app.put('/api/students/:id', auth, (req, res) => {
  const { fullname, email, grade, subject, status } = req.body;
  const r = db.prepare(
    'UPDATE students SET fullname=?,email=?,grade=?,subject=?,status=? WHERE id=? AND teacher_id=?'
  ).run(fullname, email, grade || '', subject || '', status || 'active',
        req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Student not found.' });
  res.json(db.prepare('SELECT * FROM students WHERE id=?').get(req.params.id));
});

app.delete('/api/students/:id', auth, (req, res) => {
  const r = db.prepare('DELETE FROM students WHERE id=? AND teacher_id=?')
    .run(req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Student not found.' });
  res.json({ message: 'Student deleted.' });
});

/* ================================================================
   CLASSES  ROUTES
================================================================ */

/*
 * GET /api/classes
 *   Teacher  → own classes, with enrolled member count
 *   Student  → classes they have joined (via class_enrollments)
 */
app.get('/api/classes', auth, (req, res) => {
  if (req.user.role === 'student') {
    return res.json(db.prepare(`
      SELECT c.*,
             u.fullname AS teacher_name,
             (SELECT COUNT(*) FROM class_enrollments WHERE class_id = c.id) AS member_count
      FROM   classes c
      JOIN   class_enrollments ce ON ce.class_id  = c.id
      JOIN   users u              ON u.id          = c.teacher_id
      WHERE  ce.student_id = ?
      ORDER  BY ce.joined_at DESC
    `).all(req.user.id));
  }
  res.json(db.prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM class_enrollments WHERE class_id = c.id) AS member_count
    FROM   classes c
    WHERE  c.teacher_id = ?
    ORDER  BY c.created_at DESC
  `).all(req.user.id));
});

/*
 * POST /api/classes
 * Creates a new class. A unique class_code is generated automatically.
 */
app.post('/api/classes', auth, (req, res) => {
  const { title, description, schedule } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required.' });

  const code = generateCode();
  const r = db.prepare(
    'INSERT INTO classes (title,description,schedule,class_code,teacher_id) VALUES (?,?,?,?,?)'
  ).run(title, description || '', schedule || '', code, req.user.id);

  const created = db.prepare(`
    SELECT c.*, 0 AS member_count FROM classes c WHERE c.id = ?
  `).get(r.lastInsertRowid);
  res.status(201).json(created);
});

// DELETE /api/classes/:id  — teacher deletes their own class
app.delete('/api/classes/:id', auth, (req, res) => {
  db.prepare('DELETE FROM classes WHERE id=? AND teacher_id=?')
    .run(req.params.id, req.user.id);
  res.json({ message: 'Class deleted.' });
});

/*
 * POST /api/classes/join
 * Student submits a class code to enroll.
 * Body: { code }
 *
 * Flow:
 *  1. Normalise the code to uppercase
 *  2. Look up the class
 *  3. Guard: teacher cannot join their own class
 *  4. INSERT OR IGNORE into class_enrollments (idempotent)
 *  5. Return full class object so the UI updates immediately
 */
app.post('/api/classes/join', auth, (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Class code is required.' });

  const clean = code.trim().toUpperCase();
  const cls   = db.prepare('SELECT * FROM classes WHERE class_code=?').get(clean);
  if (!cls)
    return res.status(404).json({ error: 'Invalid class code. Please check and try again.' });
  if (cls.teacher_id === req.user.id)
    return res.status(400).json({ error: 'You cannot join your own class.' });

  try {
    db.prepare(
      'INSERT OR IGNORE INTO class_enrollments (class_id,student_id) VALUES (?,?)'
    ).run(cls.id, req.user.id);

    const full = db.prepare(`
      SELECT c.*, u.fullname AS teacher_name,
             (SELECT COUNT(*) FROM class_enrollments WHERE class_id = c.id) AS member_count
      FROM   classes c
      JOIN   users u ON u.id = c.teacher_id
      WHERE  c.id = ?
    `).get(cls.id);

    res.json({ message: `Successfully joined "${cls.title}"!`, class: full });
  } catch {
    res.status(500).json({ error: 'Failed to join class.' });
  }
});

// DELETE /api/classes/leave/:id  — student leaves a class
app.delete('/api/classes/leave/:id', auth, (req, res) => {
  db.prepare('DELETE FROM class_enrollments WHERE class_id=? AND student_id=?')
    .run(req.params.id, req.user.id);
  res.json({ message: 'You have left the class.' });
});

/*
 * GET /api/classes/:id/members
 * Teacher fetches the enrolled student list for one of their classes.
 */
app.get('/api/classes/:id/members', auth, (req, res) => {
  const cls = db.prepare('SELECT * FROM classes WHERE id=? AND teacher_id=?')
    .get(req.params.id, req.user.id);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });

  const members = db.prepare(`
    SELECT u.id, u.fullname, u.email, ce.joined_at
    FROM   class_enrollments ce
    JOIN   users u ON u.id = ce.student_id
    WHERE  ce.class_id = ?
    ORDER  BY ce.joined_at ASC
  `).all(req.params.id);

  res.json({ class: cls, members });
});

/*
 * POST /api/classes/:id/regenerate-code
 * Teacher requests a fresh class code.  The old code immediately stops working.
 */
app.post('/api/classes/:id/regenerate-code', auth, (req, res) => {
  const cls = db.prepare('SELECT * FROM classes WHERE id=? AND teacher_id=?')
    .get(req.params.id, req.user.id);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });

  const newCode = generateCode();
  db.prepare('UPDATE classes SET class_code=? WHERE id=?').run(newCode, req.params.id);
  res.json({ message: 'Code regenerated.', class_code: newCode });
});

/* ================================================================
   STATS
================================================================ */

app.get('/api/stats', auth, (req, res) => {
  const uid = req.user.id;
  if (req.user.role === 'student') {
    return res.json({
      total:    db.prepare("SELECT COUNT(*) AS c FROM class_enrollments WHERE student_id=?").get(uid).c,
      active:   0, subjects: 0, recent: 0
    });
  }
  res.json({
    total:    db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=?").get(uid).c,
    active:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND status='active'").get(uid).c,
    subjects: db.prepare("SELECT COUNT(DISTINCT subject) AS c FROM students WHERE teacher_id=? AND subject!=''").get(uid).c,
    recent:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND date(created_at)=date('now')").get(uid).c,
  });
});

/* ================================================================
   ADMIN  ROUTES   (auth + adminOnly)
================================================================ */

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

app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  res.json(db.prepare(
    'SELECT id,fullname,email,role,created_at FROM users ORDER BY created_at DESC'
  ).all());
});

app.put('/api/admin/users/:id/role', auth, adminOnly, (req, res) => {
  const { role } = req.body;
  if (!['student', 'teacher', 'admin'].includes(role))
    return res.status(400).json({ error: 'Invalid role.' });
  if (parseInt(req.params.id) === req.user.id)
    return res.status(400).json({ error: 'Cannot change your own role.' });
  db.prepare('UPDATE users SET role=? WHERE id=?').run(role, req.params.id);
  res.json({ message: `Role updated to ${role}.` });
});

app.put('/api/admin/users/:id/reset-password', auth, adminOnly, (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  db.prepare('UPDATE users SET password=? WHERE id=?')
    .run(bcrypt.hashSync(newPassword, 10), req.params.id);
  res.json({ message: 'Password reset successfully.' });
});

app.delete('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  if (parseInt(req.params.id) === req.user.id)
    return res.status(400).json({ error: 'Cannot delete your own account.' });
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);
  res.json({ message: 'User deleted.' });
});

app.get('/api/admin/students', auth, adminOnly, (req, res) => {
  res.json(db.prepare(`
    SELECT s.*, u.fullname AS teacher_name
    FROM   students s
    JOIN   users    u ON s.teacher_id = u.id
    ORDER  BY s.created_at DESC
  `).all());
});

app.delete('/api/admin/students/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM students WHERE id=?').run(req.params.id);
  res.json({ message: 'Record deleted.' });
});

// ── Catch-all: serve landing page ─────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'landing.html'));
});

// ── Start ──────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('\n' + '='.repeat(42));
  console.log(`  KLASEKO v2  →  http://localhost:${PORT}`);
  console.log('  Admin : admin@klaseko.com / admin123');
  console.log('='.repeat(42) + '\n');
});

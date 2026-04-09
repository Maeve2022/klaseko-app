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
 *
 *  NEW: CLASS CODE SYSTEM
 *    - Every class gets a unique 6-character code (e.g. "KLA-7X2")
 *    - Teachers see the code on their class card
 *    - Students enter the code to join the class
 *    - Teachers can see who enrolled via the class members list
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

const JWT_SECRET = 'klaseko_super_secret_key_2025';

/* ─── Database ─────────────────────────────────────────────── */
const db = new Database(path.join(__dirname, 'klaseko.db'));
db.pragma('journal_mode = WAL');

/* ─── Tables ────────────────────────────────────────────────
   All CREATE TABLE statements use IF NOT EXISTS so they are
   safe to run on every server restart without losing data.    */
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

  /*
   * classes table now includes:
   *   class_code  — unique 6-char code generated on creation (e.g. "KLA-7X2")
   *                 Students enter this code to join the class.
   */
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

  /*
   * class_enrollments — tracks which student user joined which class.
   * UNIQUE(class_id, student_id) prevents a student from joining twice.
   * ON DELETE CASCADE means removing a class also removes its enrollments.
   */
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

/* ─── Migrate: add class_code to existing classes rows ────────
   If the database already existed before this update, existing
   class rows will have an empty class_code string. We fill them
   with a freshly generated code here.                          */
(function migrateClassCodes() {
  const rows = db.prepare("SELECT id FROM classes WHERE class_code = '' OR class_code IS NULL").all();
  for (const row of rows) {
    db.prepare("UPDATE classes SET class_code=? WHERE id=?")
      .run(generateCode(), row.id);
  }
  if (rows.length) console.log(`✅  Migrated ${rows.length} existing class(es) with new codes`);
})();

/* ─── Seed Default Admin ───────────────────────────────────── */
(function seedAdmin() {
  const exists = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  if (!exists) {
    db.prepare("INSERT INTO users (fullname,email,password,role) VALUES (?,?,?,'admin')")
      .run('Administrator', 'admin@klaseko.com', bcrypt.hashSync('admin123', 10));
    console.log('✅  Admin created → admin@klaseko.com / admin123');
  }
})();

/* ─── Middleware ───────────────────────────────────────────── */
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

/* ─── Auth Middleware ──────────────────────────────────────── */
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

/* ─── Admin Middleware ─────────────────────────────────────── */
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin')
    return res.status(403).json({ error: 'Admin access required.' });
  next();
}

/* ─── Code Generator ───────────────────────────────────────── */
/*
 * generateCode()
 * Creates a unique 6-character class code in the format "XXX-XXX"
 * using uppercase letters and digits.
 * Example output: "KLA-7X2", "BM3-9QA"
 *
 * It keeps regenerating until the code is not already in the DB,
 * ensuring every class code is truly unique.
 */
function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid confusion
  function rand(n) {
    let s = '';
    for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }
  let code;
  do {
    code = rand(3) + '-' + rand(3);
  } while (db.prepare("SELECT id FROM classes WHERE class_code=?").get(code));
  return code;
}

/* ══════════════════════════════════════════════════════════════
   AUTH ROUTES
══════════════════════════════════════════════════════════════ */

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
   TEACHER — STUDENT RECORDS
══════════════════════════════════════════════════════════════ */

app.get('/api/students', auth, (req, res) => {
  res.json(db.prepare(
    'SELECT * FROM students WHERE teacher_id=? ORDER BY created_at DESC'
  ).all(req.user.id));
});

app.post('/api/students', auth, (req, res) => {
  const { fullname, email, grade, subject } = req.body;
  if (!fullname || !email) return res.status(400).json({ error: 'Name and email required.' });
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

/*
 * GET /api/classes
 * For TEACHERS → returns their own classes with member count.
 * For STUDENTS → returns classes they have enrolled in.
 */
app.get('/api/classes', auth, (req, res) => {
  if (req.user.role === 'student') {
    // Student: show enrolled classes, joined via class_enrollments
    const rows = db.prepare(`
      SELECT c.*, u.fullname AS teacher_name,
             (SELECT COUNT(*) FROM class_enrollments WHERE class_id = c.id) AS member_count
      FROM   classes c
      JOIN   class_enrollments ce ON ce.class_id = c.id
      JOIN   users u ON u.id = c.teacher_id
      WHERE  ce.student_id = ?
      ORDER  BY ce.joined_at DESC
    `).all(req.user.id);
    return res.json(rows);
  }

  // Teacher: show their own classes with member count
  const rows = db.prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM class_enrollments WHERE class_id = c.id) AS member_count
    FROM   classes c
    WHERE  c.teacher_id = ?
    ORDER  BY c.created_at DESC
  `).all(req.user.id);
  res.json(rows);
});

/*
 * POST /api/classes
 * Creates a new class with an auto-generated unique class_code.
 */
app.post('/api/classes', auth, (req, res) => {
  const { title, description, schedule } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required.' });

  const code = generateCode(); // auto-generate a unique class code
  const r = db.prepare(
    'INSERT INTO classes (title,description,schedule,class_code,teacher_id) VALUES (?,?,?,?,?)'
  ).run(title, description||'', schedule||'', code, req.user.id);

  const created = db.prepare(`
    SELECT c.*, 0 AS member_count FROM classes c WHERE c.id=?
  `).get(r.lastInsertRowid);
  res.status(201).json(created);
});

/*
 * DELETE /api/classes/:id
 * Deletes a class (and all its enrollments via CASCADE).
 */
app.delete('/api/classes/:id', auth, (req, res) => {
  db.prepare('DELETE FROM classes WHERE id=? AND teacher_id=?')
    .run(req.params.id, req.user.id);
  res.json({ message: 'Class deleted.' });
});

/*
 * POST /api/classes/join
 * Student submits a class code to enroll in the class.
 * Body: { code }
 *
 * Steps:
 *   1. Find the class with that code
 *   2. Check the student isn't already enrolled
 *   3. Insert into class_enrollments
 */
app.post('/api/classes/join', auth, (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Class code is required.' });

  // Codes are case-insensitive — normalize to uppercase
  const normalizedCode = code.trim().toUpperCase();

  // Find the class
  const cls = db.prepare('SELECT * FROM classes WHERE class_code=?').get(normalizedCode);
  if (!cls) return res.status(404).json({ error: 'Invalid class code. Please check and try again.' });

  // Prevent a teacher from joining their own class as a student
  if (cls.teacher_id === req.user.id)
    return res.status(400).json({ error: 'You cannot join your own class.' });

  try {
    // INSERT OR IGNORE silently skips if the enrollment already exists
    db.prepare(
      'INSERT OR IGNORE INTO class_enrollments (class_id, student_id) VALUES (?, ?)'
    ).run(cls.id, req.user.id);

    // Return the full class details so the UI can add the card immediately
    const full = db.prepare(`
      SELECT c.*, u.fullname AS teacher_name,
             (SELECT COUNT(*) FROM class_enrollments WHERE class_id = c.id) AS member_count
      FROM   classes c
      JOIN   users u ON u.id = c.teacher_id
      WHERE  c.id = ?
    `).get(cls.id);

    res.json({ message: `Successfully joined "${cls.title}"!`, class: full });
  } catch (err) {
    res.status(500).json({ error: 'Failed to join class.' });
  }
});

/*
 * DELETE /api/classes/leave/:id
 * Student leaves (unenrolls from) a class.
 */
app.delete('/api/classes/leave/:id', auth, (req, res) => {
  db.prepare('DELETE FROM class_enrollments WHERE class_id=? AND student_id=?')
    .run(req.params.id, req.user.id);
  res.json({ message: 'You have left the class.' });
});

/*
 * GET /api/classes/:id/members
 * Teacher fetches the list of students enrolled in one of their classes.
 */
app.get('/api/classes/:id/members', auth, (req, res) => {
  // Verify the class belongs to this teacher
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
 * Teacher requests a fresh class code (e.g. after sharing by mistake).
 */
app.post('/api/classes/:id/regenerate-code', auth, (req, res) => {
  const cls = db.prepare('SELECT * FROM classes WHERE id=? AND teacher_id=?')
    .get(req.params.id, req.user.id);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });

  const newCode = generateCode();
  db.prepare('UPDATE classes SET class_code=? WHERE id=?').run(newCode, req.params.id);
  res.json({ message: 'Code regenerated.', class_code: newCode });
});

/* ══════════════════════════════════════════════════════════════
   STATS
══════════════════════════════════════════════════════════════ */

app.get('/api/stats', auth, (req, res) => {
  const uid = req.user.id;
  if (req.user.role === 'student') {
    // Student stats: classes joined + classmates
    return res.json({
      total:    db.prepare("SELECT COUNT(*) AS c FROM class_enrollments WHERE student_id=?").get(uid).c,
      active:   0,
      subjects: 0,
      recent:   0,
    });
  }
  res.json({
    total:    db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=?").get(uid).c,
    active:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND status='active'").get(uid).c,
    subjects: db.prepare("SELECT COUNT(DISTINCT subject) AS c FROM students WHERE teacher_id=? AND subject!=''").get(uid).c,
    recent:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND date(created_at)=date('now')").get(uid).c,
  });
});

/* ══════════════════════════════════════════════════════════════
   ADMIN ROUTES
══════════════════════════════════════════════════════════════ */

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
  if (!['student','teacher','admin'].includes(role))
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

/* ─── Catch-all ─────────────────────────────────────────────── */
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'landing.html'));
});

/* ─── Start ──────────────────────────────────────────────────── */
app.listen(PORT, () => {
  console.log('\n========================================');
  console.log(`  KLASEKO running → http://localhost:${PORT}`);
  console.log('  Admin: admin@klaseko.com / admin123');
  console.log('========================================\n');
});

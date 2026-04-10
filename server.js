/*
 * ================================================================
 *  KLASEKO v3  —  Full-Stack School Management System
 *  New in v3:  File Uploads · Quizzes + Autograding
 *              AI Essay Feedback · Real-time Class Chat
 *              Class Collaboration (classmates, shared files)
 * ================================================================
 *
 *  QUICK START
 *    1. npm install
 *    2. (optional) create .env with:  ANTHROPIC_API_KEY=sk-ant-...
 *    3. node server.js
 *    4. http://localhost:3000
 *
 *  DEFAULT ADMIN : admin@klaseko.com / admin123
 * ================================================================
 */

const express  = require('express');
const Database = require('better-sqlite3');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');
const path     = require('path');
const fs       = require('fs');
const multer   = require('multer');

const app  = express();
const PORT = 3000;

// ── Load .env if present (no extra package needed) ─────────────
if (fs.existsSync(path.join(__dirname, '.env'))) {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8')
    .split('\n')
    .filter(l => l.includes('='))
    .forEach(l => {
      const [k, ...v] = l.split('=');
      process.env[k.trim()] = v.join('=').trim();
    });
}

const JWT_SECRET = process.env.JWT_SECRET || 'klaseko_super_secret_key_2025';

// ── Ensure uploads folder exists ───────────────────────────────
const UPLOAD_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ── Multer — file upload configuration ────────────────────────
// Stores files as:  uploads/TIMESTAMP-RANDOM.EXT
// Max 20 MB per file
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename:    (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },  // 20 MB
  fileFilter: (req, file, cb) => {
    // Block executable files
    const blocked = ['.exe', '.bat', '.sh', '.cmd', '.msi', '.com'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (blocked.includes(ext)) return cb(new Error('File type not allowed.'));
    cb(null, true);
  }
});

// ── SQLite ─────────────────────────────────────────────────────
const db = new Database(path.join(__dirname, 'klaseko.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ── Schema ─────────────────────────────────────────────────────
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

  /* ── students ── teacher-managed roster */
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

  /* ── classes ── */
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

  /* ── class_enrollments ── */
  CREATE TABLE IF NOT EXISTS class_enrollments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id   INTEGER NOT NULL,
    student_id INTEGER NOT NULL,
    joined_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(class_id, student_id),
    FOREIGN KEY (class_id)   REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id)   ON DELETE CASCADE
  );

  /* ── class_files ── per-class file attachments */
  CREATE TABLE IF NOT EXISTS class_files (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id      INTEGER NOT NULL,
    uploader_id   INTEGER NOT NULL,
    filename      TEXT    NOT NULL,    -- stored filename (unique)
    original_name TEXT    NOT NULL,    -- display name
    mimetype      TEXT    DEFAULT '',
    size          INTEGER DEFAULT 0,
    created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (class_id)    REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (uploader_id) REFERENCES users(id)   ON DELETE CASCADE
  );

  /* ── quizzes ── */
  CREATE TABLE IF NOT EXISTS quizzes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id    INTEGER NOT NULL,
    teacher_id  INTEGER NOT NULL,
    title       TEXT    NOT NULL,
    description TEXT    DEFAULT '',
    time_limit  INTEGER DEFAULT 0,   -- minutes; 0 = no limit
    is_open     INTEGER DEFAULT 1,   -- 1 = students can submit
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (class_id)   REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (teacher_id) REFERENCES users(id)   ON DELETE CASCADE
  );

  /* ── quiz_questions ──
     type: 'multiple_choice' | 'true_false' | 'essay'
     options:        JSON array of strings (MC only)
     correct_answer: option index string (MC) | 'true'/'false' (TF) | '' (essay) */
  CREATE TABLE IF NOT EXISTS quiz_questions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id        INTEGER NOT NULL,
    question       TEXT    NOT NULL,
    type           TEXT    NOT NULL
                     CHECK(type IN ('multiple_choice','true_false','essay')),
    options        TEXT    DEFAULT '[]',
    correct_answer TEXT    DEFAULT '',
    points         INTEGER DEFAULT 1,
    order_num      INTEGER DEFAULT 0,
    FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
  );

  /* ── quiz_submissions ──
     answers: JSON object  { "<questionId>": "<answer>" }
     essay_feedback: JSON { "<questionId>": "<AI feedback text>" } */
  CREATE TABLE IF NOT EXISTS quiz_submissions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id         INTEGER NOT NULL,
    student_id      INTEGER NOT NULL,
    answers         TEXT    NOT NULL DEFAULT '{}',
    score           REAL    DEFAULT 0,
    max_score       REAL    DEFAULT 0,
    essay_feedback  TEXT    DEFAULT '{}',
    submitted_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(quiz_id, student_id),
    FOREIGN KEY (quiz_id)    REFERENCES quizzes(id) ON DELETE CASCADE,
    FOREIGN KEY (student_id) REFERENCES users(id)   ON DELETE CASCADE
  );

  /* ── messages ── class chat */
  CREATE TABLE IF NOT EXISTS messages (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id   INTEGER NOT NULL,
    sender_id  INTEGER NOT NULL,
    content    TEXT    NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (class_id)  REFERENCES classes(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id)   ON DELETE CASCADE
  );
`);

// ── Migrate: fill empty class_codes ────────────────────────────
(function migrateClassCodes() {
  const rows = db.prepare(
    "SELECT id FROM classes WHERE class_code = '' OR class_code IS NULL"
  ).all();
  for (const r of rows)
    db.prepare("UPDATE classes SET class_code=? WHERE id=?").run(genCode(), r.id);
  if (rows.length) console.log(`✅  Migrated ${rows.length} class(es) with new codes`);
})();

// ── Seed default admin ─────────────────────────────────────────
(function seedAdmin() {
  const e = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  if (!e) {
    db.prepare("INSERT INTO users (fullname,email,password,role) VALUES (?,?,?,'admin')")
      .run('Administrator', 'admin@klaseko.com', bcrypt.hashSync('admin123', 10));
    console.log('✅  Admin created → admin@klaseko.com / admin123');
  }
})();

// ── SSE chat clients ───────────────────────────────────────────
// Map<classId, Set<expressResponse>>
const chatClients = new Map();

// ── Middleware ─────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// ── Auth middleware ────────────────────────────────────────────
function auth(req, res, next) {
  // SSE clients cannot set custom headers — accept token via ?token= query param
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = "Bearer " + req.query.token;
  }
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided.' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Invalid or expired token.' }); }
}

// ── Admin middleware ───────────────────────────────────────────
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin')
    return res.status(403).json({ error: 'Admin access required.' });
  next();
}

// ── Class membership check (teacher OR enrolled student) ───────
function classAccess(req, res, next) {
  const cid = parseInt(req.params.classId || req.params.id);
  if (req.user.role === 'admin') return next();
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(cid);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });
  if (cls.teacher_id === req.user.id) return next();
  const enrolled = db.prepare(
    'SELECT id FROM class_enrollments WHERE class_id=? AND student_id=?'
  ).get(cid, req.user.id);
  if (!enrolled) return res.status(403).json({ error: 'Not a member of this class.' });
  req.classRow = cls;
  next();
}

// ── Class code generator ───────────────────────────────────────
function genCode() {
  const C = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rnd = n => Array.from({ length: n }, () => C[Math.floor(Math.random() * C.length)]).join('');
  let code;
  do { code = rnd(3) + '-' + rnd(3); }
  while (db.prepare("SELECT id FROM classes WHERE class_code=?").get(code));
  return code;
}

/* ================================================================
   AUTH ROUTES
================================================================ */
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
  res.json({ token, user: { id: user.id, fullname: user.fullname, email: user.email, role: user.role } });
});

/* ================================================================
   STUDENTS (teacher roster)
================================================================ */
app.get('/api/students', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM students WHERE teacher_id=? ORDER BY created_at DESC').all(req.user.id));
});
app.post('/api/students', auth, (req, res) => {
  const { fullname, email, grade, subject } = req.body;
  if (!fullname || !email) return res.status(400).json({ error: 'Name and email required.' });
  const r = db.prepare('INSERT INTO students (fullname,email,grade,subject,teacher_id) VALUES (?,?,?,?,?)')
    .run(fullname, email, grade||'', subject||'', req.user.id);
  res.status(201).json(db.prepare('SELECT * FROM students WHERE id=?').get(r.lastInsertRowid));
});
app.put('/api/students/:id', auth, (req, res) => {
  const { fullname, email, grade, subject, status } = req.body;
  const r = db.prepare('UPDATE students SET fullname=?,email=?,grade=?,subject=?,status=? WHERE id=? AND teacher_id=?')
    .run(fullname, email, grade||'', subject||'', status||'active', req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Student not found.' });
  res.json(db.prepare('SELECT * FROM students WHERE id=?').get(req.params.id));
});
app.delete('/api/students/:id', auth, (req, res) => {
  const r = db.prepare('DELETE FROM students WHERE id=? AND teacher_id=?').run(req.params.id, req.user.id);
  if (!r.changes) return res.status(404).json({ error: 'Student not found.' });
  res.json({ message: 'Student deleted.' });
});

/* ================================================================
   CLASSES
================================================================ */
app.get('/api/classes', auth, (req, res) => {
  if (req.user.role === 'student') {
    return res.json(db.prepare(`
      SELECT c.*, u.fullname AS teacher_name,
             (SELECT COUNT(*) FROM class_enrollments WHERE class_id=c.id) AS member_count
      FROM   classes c
      JOIN   class_enrollments ce ON ce.class_id=c.id
      JOIN   users u ON u.id=c.teacher_id
      WHERE  ce.student_id=?
      ORDER  BY ce.joined_at DESC
    `).all(req.user.id));
  }
  res.json(db.prepare(`
    SELECT c.*,
           (SELECT COUNT(*) FROM class_enrollments WHERE class_id=c.id) AS member_count
    FROM   classes c WHERE c.teacher_id=? ORDER BY c.created_at DESC
  `).all(req.user.id));
});

app.post('/api/classes', auth, (req, res) => {
  const { title, description, schedule } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required.' });
  const code = genCode();
  const r = db.prepare('INSERT INTO classes (title,description,schedule,class_code,teacher_id) VALUES (?,?,?,?,?)')
    .run(title, description||'', schedule||'', code, req.user.id);
  res.status(201).json(db.prepare('SELECT c.*,0 AS member_count FROM classes c WHERE c.id=?').get(r.lastInsertRowid));
});

app.delete('/api/classes/:id', auth, (req, res) => {
  db.prepare('DELETE FROM classes WHERE id=? AND teacher_id=?').run(req.params.id, req.user.id);
  res.json({ message: 'Class deleted.' });
});

app.post('/api/classes/join', auth, (req, res) => {
  const code = (req.body.code || '').trim().toUpperCase();
  if (!code) return res.status(400).json({ error: 'Class code required.' });
  const cls = db.prepare('SELECT * FROM classes WHERE class_code=?').get(code);
  if (!cls) return res.status(404).json({ error: 'Invalid class code. Please check and try again.' });
  if (cls.teacher_id === req.user.id)
    return res.status(400).json({ error: 'You cannot join your own class.' });
  try {
    db.prepare('INSERT OR IGNORE INTO class_enrollments (class_id,student_id) VALUES (?,?)').run(cls.id, req.user.id);
    const full = db.prepare(`
      SELECT c.*, u.fullname AS teacher_name,
             (SELECT COUNT(*) FROM class_enrollments WHERE class_id=c.id) AS member_count
      FROM   classes c JOIN users u ON u.id=c.teacher_id WHERE c.id=?
    `).get(cls.id);
    res.json({ message: `Successfully joined "${cls.title}"!`, class: full });
  } catch { res.status(500).json({ error: 'Failed to join.' }); }
});

app.delete('/api/classes/leave/:id', auth, (req, res) => {
  db.prepare('DELETE FROM class_enrollments WHERE class_id=? AND student_id=?').run(req.params.id, req.user.id);
  res.json({ message: 'Left class.' });
});

app.get('/api/classes/:id/members', auth, (req, res) => {
  const cls = db.prepare('SELECT * FROM classes WHERE id=? AND teacher_id=?').get(req.params.id, req.user.id);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });
  const members = db.prepare(`
    SELECT u.id,u.fullname,u.email,ce.joined_at
    FROM class_enrollments ce JOIN users u ON u.id=ce.student_id
    WHERE ce.class_id=? ORDER BY ce.joined_at ASC
  `).all(req.params.id);
  res.json({ class: cls, members });
});

app.post('/api/classes/:id/regenerate-code', auth, (req, res) => {
  const cls = db.prepare('SELECT * FROM classes WHERE id=? AND teacher_id=?').get(req.params.id, req.user.id);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });
  const newCode = genCode();
  db.prepare('UPDATE classes SET class_code=? WHERE id=?').run(newCode, req.params.id);
  res.json({ message: 'Code regenerated.', class_code: newCode });
});

/* ── Classmates (student sees other enrolled members) ── */
app.get('/api/classes/:classId/classmates', auth, (req, res) => {
  const cid = req.params.classId;
  // Verify requester is enrolled
  const enrolled = db.prepare(
    'SELECT id FROM class_enrollments WHERE class_id=? AND student_id=?'
  ).get(cid, req.user.id);
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(cid);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });
  if (!enrolled && cls.teacher_id !== req.user.id && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Not a member.' });

  const teacher = db.prepare('SELECT id,fullname,email FROM users WHERE id=?').get(cls.teacher_id);
  const students = db.prepare(`
    SELECT u.id,u.fullname,u.email,ce.joined_at
    FROM class_enrollments ce JOIN users u ON u.id=ce.student_id
    WHERE ce.class_id=? ORDER BY u.fullname ASC
  `).all(cid);
  res.json({ teacher, students, class: cls });
});

/* ================================================================
   FILES
================================================================ */
/* GET /api/classes/:classId/files — list files for a class */
app.get('/api/classes/:classId/files', auth, classAccess, (req, res) => {
  const files = db.prepare(`
    SELECT f.*, u.fullname AS uploader_name
    FROM class_files f JOIN users u ON u.id=f.uploader_id
    WHERE f.class_id=? ORDER BY f.created_at DESC
  `).all(req.params.classId);
  res.json(files);
});

/* POST /api/classes/:classId/files — upload a file */
app.post('/api/classes/:classId/files', auth, classAccess,
  upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
  const r = db.prepare(
    'INSERT INTO class_files (class_id,uploader_id,filename,original_name,mimetype,size) VALUES (?,?,?,?,?,?)'
  ).run(
    req.params.classId, req.user.id,
    req.file.filename, req.file.originalname,
    req.file.mimetype, req.file.size
  );
  const newFile = db.prepare(`
    SELECT f.*, u.fullname AS uploader_name
    FROM class_files f JOIN users u ON u.id=f.uploader_id
    WHERE f.id=?
  `).get(r.lastInsertRowid);
  res.status(201).json(newFile);
});

/* GET /api/files/:id/download — serve file (auth-protected) */
app.get('/api/files/:id/download', auth, (req, res) => {
  const file = db.prepare('SELECT * FROM class_files WHERE id=?').get(req.params.id);
  if (!file) return res.status(404).json({ error: 'File not found.' });
  // Check access — enrolled student or teacher or admin
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(file.class_id);
  const isTeacher = cls.teacher_id === req.user.id;
  const isEnrolled = !!db.prepare(
    'SELECT id FROM class_enrollments WHERE class_id=? AND student_id=?'
  ).get(file.class_id, req.user.id);
  if (!isTeacher && !isEnrolled && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Access denied.' });
  const filePath = path.join(UPLOAD_DIR, file.filename);
  if (!fs.existsSync(filePath))
    return res.status(404).json({ error: 'File no longer exists on disk.' });
  res.download(filePath, file.original_name);
});

/* DELETE /api/files/:id — teacher or uploader can delete */
app.delete('/api/files/:id', auth, (req, res) => {
  const file = db.prepare('SELECT * FROM class_files WHERE id=?').get(req.params.id);
  if (!file) return res.status(404).json({ error: 'File not found.' });
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(file.class_id);
  const canDelete = file.uploader_id === req.user.id ||
                    cls.teacher_id   === req.user.id ||
                    req.user.role    === 'admin';
  if (!canDelete) return res.status(403).json({ error: 'Cannot delete this file.' });
  // Remove from disk
  const filePath = path.join(UPLOAD_DIR, file.filename);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  db.prepare('DELETE FROM class_files WHERE id=?').run(req.params.id);
  res.json({ message: 'File deleted.' });
});

/* ================================================================
   QUIZZES
================================================================ */
/* GET all quizzes for a class */
app.get('/api/classes/:classId/quizzes', auth, classAccess, (req, res) => {
  const quizzes = db.prepare(`
    SELECT q.*,
      (SELECT COUNT(*) FROM quiz_questions WHERE quiz_id=q.id) AS question_count,
      (SELECT COUNT(*) FROM quiz_submissions WHERE quiz_id=q.id) AS submission_count
    FROM quizzes q WHERE q.class_id=? ORDER BY q.created_at DESC
  `).all(req.params.classId);

  // For students also attach their submission status
  if (req.user.role === 'student') {
    for (const q of quizzes) {
      const sub = db.prepare(
        'SELECT id,score,max_score,submitted_at FROM quiz_submissions WHERE quiz_id=? AND student_id=?'
      ).get(q.id, req.user.id);
      q.my_submission = sub || null;
    }
  }
  res.json(quizzes);
});

/* POST create quiz (teacher) */
app.post('/api/quizzes', auth, (req, res) => {
  const { class_id, title, description, time_limit } = req.body;
  if (!class_id || !title) return res.status(400).json({ error: 'class_id and title required.' });
  // Verify teacher owns class
  const cls = db.prepare('SELECT * FROM classes WHERE id=? AND teacher_id=?').get(class_id, req.user.id);
  if (!cls) return res.status(403).json({ error: 'Not your class.' });
  const r = db.prepare(
    'INSERT INTO quizzes (class_id,teacher_id,title,description,time_limit) VALUES (?,?,?,?,?)'
  ).run(class_id, req.user.id, title, description||'', time_limit||0);
  res.status(201).json(db.prepare('SELECT * FROM quizzes WHERE id=?').get(r.lastInsertRowid));
});

/* GET single quiz + questions */
app.get('/api/quizzes/:id', auth, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id=?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });

  const questions = db.prepare(
    'SELECT * FROM quiz_questions WHERE quiz_id=? ORDER BY order_num ASC,id ASC'
  ).all(req.params.id).map(q => ({ ...q, options: JSON.parse(q.options || '[]') }));

  // Students don't get the correct answers
  if (req.user.role === 'student') {
    questions.forEach(q => { delete q.correct_answer; });
  }
  res.json({ ...quiz, questions });
});

/* PUT toggle quiz open/closed */
app.put('/api/quizzes/:id', auth, (req, res) => {
  const { is_open, title, description, time_limit } = req.body;
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id=? AND teacher_id=?').get(req.params.id, req.user.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });
  db.prepare('UPDATE quizzes SET is_open=?,title=?,description=?,time_limit=? WHERE id=?')
    .run(is_open ?? quiz.is_open, title||quiz.title, description??quiz.description, time_limit??quiz.time_limit, req.params.id);
  res.json(db.prepare('SELECT * FROM quizzes WHERE id=?').get(req.params.id));
});

/* DELETE quiz */
app.delete('/api/quizzes/:id', auth, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id=? AND teacher_id=?').get(req.params.id, req.user.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });
  db.prepare('DELETE FROM quizzes WHERE id=?').run(req.params.id);
  res.json({ message: 'Quiz deleted.' });
});

/* POST add question to quiz */
app.post('/api/quizzes/:id/questions', auth, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id=? AND teacher_id=?').get(req.params.id, req.user.id);
  if (!quiz) return res.status(403).json({ error: 'Not your quiz.' });
  const { question, type, options, correct_answer, points, order_num } = req.body;
  if (!question || !type) return res.status(400).json({ error: 'question and type required.' });
  const r = db.prepare(
    'INSERT INTO quiz_questions (quiz_id,question,type,options,correct_answer,points,order_num) VALUES (?,?,?,?,?,?,?)'
  ).run(req.params.id, question, type, JSON.stringify(options||[]), correct_answer||'', points||1, order_num||0);
  const q = db.prepare('SELECT * FROM quiz_questions WHERE id=?').get(r.lastInsertRowid);
  res.status(201).json({ ...q, options: JSON.parse(q.options) });
});

/* DELETE question */
app.delete('/api/quiz-questions/:id', auth, (req, res) => {
  const q = db.prepare(`
    SELECT qq.* FROM quiz_questions qq
    JOIN quizzes qz ON qz.id=qq.quiz_id
    WHERE qq.id=? AND qz.teacher_id=?
  `).get(req.params.id, req.user.id);
  if (!q) return res.status(404).json({ error: 'Question not found.' });
  db.prepare('DELETE FROM quiz_questions WHERE id=?').run(req.params.id);
  res.json({ message: 'Question deleted.' });
});

/* POST student submits quiz — auto-grade MC + TF */
app.post('/api/quizzes/:id/submit', auth, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id=?').get(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found.' });
  if (!quiz.is_open) return res.status(400).json({ error: 'This quiz is closed.' });

  const existing = db.prepare('SELECT id FROM quiz_submissions WHERE quiz_id=? AND student_id=?')
    .get(req.params.id, req.user.id);
  if (existing) return res.status(400).json({ error: 'You have already submitted this quiz.' });

  const { answers } = req.body;   // { "questionId": "answer" }
  if (!answers) return res.status(400).json({ error: 'Answers required.' });

  const questions = db.prepare('SELECT * FROM quiz_questions WHERE quiz_id=?').all(req.params.id);

  let score = 0;
  let maxScore = 0;

  for (const q of questions) {
    maxScore += q.points;
    if (q.type === 'multiple_choice' || q.type === 'true_false') {
      const studentAns = String(answers[q.id] || '').trim().toLowerCase();
      const correctAns = String(q.correct_answer || '').trim().toLowerCase();
      if (studentAns === correctAns) score += q.points;
    }
    // Essay questions are not auto-graded here (AI feedback done separately)
  }

  const r = db.prepare(
    'INSERT INTO quiz_submissions (quiz_id,student_id,answers,score,max_score) VALUES (?,?,?,?,?)'
  ).run(req.params.id, req.user.id, JSON.stringify(answers), score, maxScore);

  const submission = db.prepare('SELECT * FROM quiz_submissions WHERE id=?').get(r.lastInsertRowid);
  res.status(201).json({ ...submission, answers: JSON.parse(submission.answers) });
});

/* GET student's own submission */
app.get('/api/quizzes/:id/my-submission', auth, (req, res) => {
  const sub = db.prepare('SELECT * FROM quiz_submissions WHERE quiz_id=? AND student_id=?')
    .get(req.params.id, req.user.id);
  if (!sub) return res.status(404).json({ error: 'No submission found.' });
  const questions = db.prepare(
    'SELECT * FROM quiz_questions WHERE quiz_id=? ORDER BY order_num ASC,id ASC'
  ).all(req.params.id).map(q => ({ ...q, options: JSON.parse(q.options||'[]') }));
  res.json({ ...sub, answers: JSON.parse(sub.answers), essay_feedback: JSON.parse(sub.essay_feedback||'{}'), questions });
});

/* GET teacher sees all submissions */
app.get('/api/quizzes/:id/submissions', auth, (req, res) => {
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id=? AND teacher_id=?').get(req.params.id, req.user.id);
  if (!quiz) return res.status(403).json({ error: 'Not your quiz.' });
  const subs = db.prepare(`
    SELECT qs.*, u.fullname AS student_name, u.email AS student_email
    FROM quiz_submissions qs JOIN users u ON u.id=qs.student_id
    WHERE qs.quiz_id=? ORDER BY qs.submitted_at DESC
  `).all(req.params.id).map(s => ({ ...s, answers: JSON.parse(s.answers), essay_feedback: JSON.parse(s.essay_feedback||'{}') }));
  res.json(subs);
});

/* POST update essay score (teacher manual grading) */
app.put('/api/quiz-submissions/:subId/essay-score', auth, (req, res) => {
  const { question_id, score, feedback } = req.body;
  const sub = db.prepare('SELECT * FROM quiz_submissions WHERE id=?').get(req.params.subId);
  if (!sub) return res.status(404).json({ error: 'Submission not found.' });
  // Update essay_feedback field
  const ef = JSON.parse(sub.essay_feedback || '{}');
  ef[question_id] = { score: score||0, feedback: feedback||'' };
  db.prepare('UPDATE quiz_submissions SET essay_feedback=? WHERE id=?')
    .run(JSON.stringify(ef), req.params.subId);
  res.json({ message: 'Essay score saved.' });
});

/* ================================================================
   AI ESSAY FEEDBACK
   Requires ANTHROPIC_API_KEY in .env
================================================================ */
app.post('/api/essay-feedback', auth, async (req, res) => {
  const { question, answer } = req.body;
  if (!question || !answer)
    return res.status(400).json({ error: 'question and answer required.' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'AI feedback not configured.',
      hint:  'Create a .env file with:  ANTHROPIC_API_KEY=your-key-here'
    });
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':     'application/json',
        'x-api-key':        apiKey,
        'anthropic-version':'2023-06-01'
      },
      body: JSON.stringify({
        model:      'claude-sonnet-4-20250514',
        max_tokens: 1024,
        messages: [{
          role: 'user',
          content: `You are a helpful, encouraging teacher grading an essay answer.\n\nQuestion: ${question}\n\nStudent Answer: ${answer}\n\nPlease provide:\n1. **Overall Assessment** (2-3 sentences)\n2. **Strengths** (bullet points)\n3. **Areas for Improvement** (bullet points)\n4. **Suggested Score**: X / 10\n\nKeep feedback positive and constructive.`
        }]
      })
    });
    const data = await response.json();
    const feedback = data.content?.[0]?.text || 'Could not generate feedback.';
    res.json({ feedback });
  } catch (err) {
    console.error('AI feedback error:', err);
    res.status(500).json({ error: 'Failed to get AI feedback. Check your ANTHROPIC_API_KEY.' });
  }
});

/* ================================================================
   CHAT  (Server-Sent Events + POST)
================================================================ */

/* GET /api/chat/:classId/stream — SSE real-time stream */
app.get('/api/chat/:classId/stream', auth, (req, res) => {
  const cid = req.params.classId;

  // Verify membership
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(cid);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });
  const isMember = cls.teacher_id === req.user.id ||
    !!db.prepare('SELECT id FROM class_enrollments WHERE class_id=? AND student_id=?').get(cid, req.user.id) ||
    req.user.role === 'admin';
  if (!isMember) return res.status(403).json({ error: 'Not a member.' });

  res.writeHead(200, {
    'Content-Type':  'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection':    'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();

  // Register client
  if (!chatClients.has(cid)) chatClients.set(cid, new Set());
  chatClients.get(cid).add(res);

  // Send last 100 messages as history
  const history = db.prepare(`
    SELECT m.*, u.fullname AS sender_name, u.role AS sender_role
    FROM messages m JOIN users u ON u.id=m.sender_id
    WHERE m.class_id=? ORDER BY m.created_at ASC LIMIT 100
  `).all(cid);
  res.write(`data: ${JSON.stringify({ type: 'history', messages: history })}\n\n`);

  // Heartbeat every 25s to keep connection alive
  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    chatClients.get(cid)?.delete(res);
  });
});

/* POST /api/chat/:classId — send a message */
app.post('/api/chat/:classId', auth, (req, res) => {
  const cid = req.params.classId;
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'Message cannot be empty.' });

  // Verify membership
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(cid);
  if (!cls) return res.status(404).json({ error: 'Class not found.' });
  const isMember = cls.teacher_id === req.user.id ||
    !!db.prepare('SELECT id FROM class_enrollments WHERE class_id=? AND student_id=?').get(cid, req.user.id);
  if (!isMember && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Not a member.' });

  const r = db.prepare(
    'INSERT INTO messages (class_id,sender_id,content) VALUES (?,?,?)'
  ).run(cid, req.user.id, content.trim());

  const msg = db.prepare(`
    SELECT m.*, u.fullname AS sender_name, u.role AS sender_role
    FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.id=?
  `).get(r.lastInsertRowid);

  // Broadcast to all SSE clients in this class
  const payload = `data: ${JSON.stringify({ type: 'message', message: msg })}\n\n`;
  chatClients.get(cid)?.forEach(client => {
    try { client.write(payload); } catch {}
  });

  res.status(201).json(msg);
});

/* GET chat history (non-SSE fallback) */
app.get('/api/chat/:classId/messages', auth, (req, res) => {
  const cid = req.params.classId;
  const messages = db.prepare(`
    SELECT m.*, u.fullname AS sender_name, u.role AS sender_role
    FROM messages m JOIN users u ON u.id=m.sender_id
    WHERE m.class_id=? ORDER BY m.created_at ASC LIMIT 200
  `).all(cid);
  res.json(messages);
});

/* DELETE a chat message (sender or teacher) */
app.delete('/api/chat/messages/:id', auth, (req, res) => {
  const msg = db.prepare('SELECT * FROM messages WHERE id=?').get(req.params.id);
  if (!msg) return res.status(404).json({ error: 'Message not found.' });
  const cls = db.prepare('SELECT * FROM classes WHERE id=?').get(msg.class_id);
  if (msg.sender_id !== req.user.id && cls.teacher_id !== req.user.id && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Cannot delete this message.' });
  db.prepare('DELETE FROM messages WHERE id=?').run(req.params.id);
  // Broadcast deletion
  const payload = `data: ${JSON.stringify({ type: 'delete', messageId: req.params.id })}\n\n`;
  chatClients.get(String(msg.class_id))?.forEach(c => { try { c.write(payload); } catch {} });
  res.json({ message: 'Deleted.' });
});

/* ================================================================
   STATS
================================================================ */
app.get('/api/stats', auth, (req, res) => {
  const uid = req.user.id;
  if (req.user.role === 'student') {
    return res.json({
      total:    db.prepare("SELECT COUNT(*) AS c FROM class_enrollments WHERE student_id=?").get(uid).c,
      quizzes:  db.prepare("SELECT COUNT(*) AS c FROM quiz_submissions WHERE student_id=?").get(uid).c,
      files:    0,
      messages: db.prepare("SELECT COUNT(*) AS c FROM messages WHERE sender_id=?").get(uid).c,
    });
  }
  res.json({
    total:    db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=?").get(uid).c,
    active:   db.prepare("SELECT COUNT(*) AS c FROM students WHERE teacher_id=? AND status='active'").get(uid).c,
    quizzes:  db.prepare("SELECT COUNT(*) AS c FROM quizzes WHERE teacher_id=?").get(uid).c,
    files:    db.prepare("SELECT COUNT(*) AS c FROM class_files WHERE uploader_id=?").get(uid).c,
  });
});

/* ================================================================
   ADMIN ROUTES
================================================================ */
app.get('/api/admin/stats', auth, adminOnly, (req, res) => {
  res.json({
    totalUsers:    db.prepare("SELECT COUNT(*) AS c FROM users").get().c,
    totalTeachers: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='teacher'").get().c,
    totalStudentA: db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='student'").get().c,
    totalAdmins:   db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin'").get().c,
    totalRecords:  db.prepare("SELECT COUNT(*) AS c FROM students").get().c,
    totalClasses:  db.prepare("SELECT COUNT(*) AS c FROM classes").get().c,
    totalQuizzes:  db.prepare("SELECT COUNT(*) AS c FROM quizzes").get().c,
    totalFiles:    db.prepare("SELECT COUNT(*) AS c FROM class_files").get().c,
    totalMessages: db.prepare("SELECT COUNT(*) AS c FROM messages").get().c,
  });
});
app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  res.json(db.prepare('SELECT id,fullname,email,role,created_at FROM users ORDER BY created_at DESC').all());
});
app.put('/api/admin/users/:id/role', auth, adminOnly, (req, res) => {
  const { role } = req.body;
  if (!['student','teacher','admin'].includes(role)) return res.status(400).json({ error: 'Invalid role.' });
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: 'Cannot change your own role.' });
  db.prepare('UPDATE users SET role=? WHERE id=?').run(role, req.params.id);
  res.json({ message: `Role updated to ${role}.` });
});
app.put('/api/admin/users/:id/reset-password', auth, adminOnly, (req, res) => {
  const { newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'Min 6 chars.' });
  db.prepare('UPDATE users SET password=? WHERE id=?').run(bcrypt.hashSync(newPassword, 10), req.params.id);
  res.json({ message: 'Password reset.' });
});
app.delete('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself.' });
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);
  res.json({ message: 'User deleted.' });
});
app.get('/api/admin/students', auth, adminOnly, (req, res) => {
  res.json(db.prepare(`
    SELECT s.*, u.fullname AS teacher_name FROM students s
    JOIN users u ON s.teacher_id=u.id ORDER BY s.created_at DESC
  `).all());
});
app.delete('/api/admin/students/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM students WHERE id=?').run(req.params.id);
  res.json({ message: 'Deleted.' });
});

/* ── Serve landing page for all unmatched ── */
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'landing.html'));
});

app.listen(PORT, () => {
  console.log('\n' + '='.repeat(44));
  console.log(`  KLASEKO v3  →  http://localhost:${PORT}`);
  console.log('  Admin : admin@klaseko.com / admin123');
  console.log('  AI Essay: add ANTHROPIC_API_KEY to .env');
  console.log('='.repeat(44) + '\n');
});

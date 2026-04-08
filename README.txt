╔══════════════════════════════════════════════════════════╗
║          KLASEKO — School Management System              ║
║          Full Stack: Node.js + Express + SQLite          ║
╚══════════════════════════════════════════════════════════╝

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 FILES IN THIS PACKAGE
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  landing.html   → Public-facing marketing / home page
  index.html     → Login page
  register.html  → Registration page
  dashboard.html → Main app (students, classes, admin panel)
  style.css      → All CSS styles for every page
  script.js      → Shared JavaScript utilities
  server.js      → Express backend + all API routes
  package.json   → npm dependencies

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 REQUIREMENTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  • Node.js LTS (v20 or v22) — https://nodejs.org
    ⚠ Do NOT use Node v25 — better-sqlite3 requires LTS

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 HOW TO RUN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  Step 1 — Open a terminal/command prompt in this folder

  Step 2 — Install dependencies:
    npm install

  Step 3 — Start the server:
    node server.js

  Step 4 — Open your browser:
    http://localhost:3000

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 DEFAULT ADMIN ACCOUNT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  Email:    admin@klaseko.com
  Password: admin123

  The admin account is created automatically on first run.
  ⚠ Change the password after first login!

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 USER ROLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  STUDENT  → Can log in and view their profile
  TEACHER  → Can add/edit/delete their own students & classes
  ADMIN    → Full access: manage all users, view all data

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 API ENDPOINTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  POST   /api/auth/register
  POST   /api/auth/login
  GET    /api/stats                    (auth)
  GET    /api/students                 (auth)
  POST   /api/students                 (auth)
  PUT    /api/students/:id             (auth)
  DELETE /api/students/:id             (auth)
  GET    /api/classes                  (auth)
  POST   /api/classes                  (auth)
  DELETE /api/classes/:id              (auth)
  GET    /api/admin/stats              (admin)
  GET    /api/admin/users              (admin)
  PUT    /api/admin/users/:id/role     (admin)
  PUT    /api/admin/users/:id/reset-password (admin)
  DELETE /api/admin/users/:id          (admin)
  GET    /api/admin/students           (admin)
  DELETE /api/admin/students/:id       (admin)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

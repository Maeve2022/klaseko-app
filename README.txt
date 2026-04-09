╔══════════════════════════════════════════════════════════════╗
║         KLASEKO v2 — School Management System               ║
║         Full Stack: Node.js + Express + SQLite              ║
╚══════════════════════════════════════════════════════════════╝

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 FILES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  landing.html   Marketing homepage
  index.html     Login page
  register.html  Registration page
  dashboard.html Main app (all roles)
  style.css      All CSS styles
  script.js      Shared JS utilities
  server.js      Express backend + API
  package.json   npm dependencies
  README.txt     This file

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 REQUIREMENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Node.js LTS v20 or v22  →  https://nodejs.org
  ⚠ Do NOT use Node v25 (better-sqlite3 requires LTS)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 HOW TO RUN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  1. Open terminal in this folder
  2. npm install
  3. node server.js
  4. http://localhost:3000

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 DEFAULT ADMIN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Email:    admin@klaseko.com
  Password: admin123
  ⚠ Change this after first login!

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 CLASS CODE SYSTEM
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  TEACHER:
    1. Create a class → code is auto-generated (e.g. KLA-7X2)
    2. Click the green code badge on the class card to copy it
    3. Click "Members" to see enrolled students + regenerate code

  STUDENT:
    1. Go to "Join a Class" in the sidebar
    2. Type the code your teacher gave you
    3. Click "Join Class"
    4. The class appears in "My Classes" and "Classes" section

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 USER ROLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  STUDENT  → Join classes via code, view enrolled classes
  TEACHER  → Add student records, create classes, see members
  ADMIN    → Manage all users, roles, passwords, platform stats

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 API ENDPOINTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  POST   /api/auth/register
  POST   /api/auth/login
  GET    /api/stats                              (auth)
  GET    /api/students                           (auth)
  POST   /api/students                           (auth)
  PUT    /api/students/:id                       (auth)
  DELETE /api/students/:id                       (auth)
  GET    /api/classes                            (auth)
  POST   /api/classes                            (auth)
  DELETE /api/classes/:id                        (auth)
  POST   /api/classes/join           { code }    (auth - student)
  DELETE /api/classes/leave/:id                  (auth - student)
  GET    /api/classes/:id/members                (auth - teacher)
  POST   /api/classes/:id/regenerate-code        (auth - teacher)
  GET    /api/admin/stats                        (admin)
  GET    /api/admin/users                        (admin)
  PUT    /api/admin/users/:id/role               (admin)
  PUT    /api/admin/users/:id/reset-password     (admin)
  DELETE /api/admin/users/:id                    (admin)
  GET    /api/admin/students                     (admin)
  DELETE /api/admin/students/:id                 (admin)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

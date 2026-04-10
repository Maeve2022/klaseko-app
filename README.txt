╔══════════════════════════════════════════════════════════════╗
║      KLASEKO v3 — Full-Stack School Management System        ║
║      File Uploads · Quizzes · AI Essays · Chat · Collab      ║
╚══════════════════════════════════════════════════════════════╝

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 FILES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  landing.html   Marketing homepage
  index.html     Login page
  register.html  Registration page
  dashboard.html Full app (all features)
  style.css      All CSS styles
  script.js      Shared utilities
  server.js      Express backend + all APIs
  package.json   npm dependencies
  uploads/       Auto-created on first run
  README.txt     This file

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 REQUIREMENT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Node.js LTS v20 or v22  →  https://nodejs.org
  ⚠ Do NOT use Node v25 (better-sqlite3 needs LTS)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 HOW TO RUN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  1. Open terminal in this folder
  2. npm install
  3. node server.js
  4. Open  http://localhost:3000

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 DEFAULT ADMIN
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Email:    admin@klaseko.com
  Password: admin123
  ⚠ Change this after first login!

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 AI ESSAY FEEDBACK (optional)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  To enable AI feedback on essay answers:
  1. Create a file called  .env  in this folder
  2. Add this line:  ANTHROPIC_API_KEY=sk-ant-your-key-here
  3. Get your key at:  https://console.anthropic.com
  4. Restart the server

  Without the key, the AI feedback button shows
  an error explaining how to configure it.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 CLASS CODE SYSTEM
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  TEACHER:
    1. Create a class  →  code is auto-generated (e.g. KLA-7X2)
    2. Click the green badge on the class card to copy
    3. Click "Members" to see who joined + regenerate code

  STUDENT:
    1. Go to "Join a Class" in the sidebar
    2. Enter the code from your teacher
    3. Click "Join Class"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 FILE UPLOADS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  - Go to "Files" section
  - Select the class using the filter buttons
  - Click the upload zone or drag & drop a file
  - Max 20 MB per file
  - Files are stored in the  uploads/  folder
  - Download link is authenticated (only class members)

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 QUIZZES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  TEACHER:
    1. Go to "Quizzes", select a class
    2. Click "+ Create Quiz"
    3. Add questions (MC, T/F, Essay)
    4. Save — students can take it immediately
    5. Toggle Open/Close to control access
    6. Click "Results" to see all submissions

  STUDENT:
    1. Go to "Quizzes", select a class
    2. Click "Take Quiz"
    3. Answer all questions and click "Submit"
    4. See your score instantly
    5. For essay answers, click "Get AI Feedback"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 CHAT
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  - Go to "Chat" section
  - Select a class from the left panel
  - Messages appear in real time (SSE)
  - Press Enter to send, Shift+Enter for new line
  - Teacher messages are labeled with 🎓
  - Hover a message to see the delete button

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 USER ROLES
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  STUDENT  → Join classes, take quizzes, upload/download
             files, chat, see classmates
  TEACHER  → All of the above + create classes, manage
             student roster, create quizzes, view results
  ADMIN    → Full platform: manage all users, roles,
             passwords, see all stats

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 API ENDPOINTS
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  AUTH
    POST /api/auth/register
    POST /api/auth/login

  STUDENTS (teacher roster)
    GET/POST          /api/students
    PUT/DELETE        /api/students/:id

  CLASSES
    GET/POST          /api/classes
    DELETE            /api/classes/:id
    POST              /api/classes/join
    DELETE            /api/classes/leave/:id
    GET               /api/classes/:id/members
    POST              /api/classes/:id/regenerate-code
    GET               /api/classes/:classId/classmates

  FILES
    GET               /api/classes/:classId/files
    POST              /api/classes/:classId/files (multipart)
    GET               /api/files/:id/download
    DELETE            /api/files/:id

  QUIZZES
    GET               /api/classes/:classId/quizzes
    POST              /api/quizzes
    GET/PUT/DELETE    /api/quizzes/:id
    POST              /api/quizzes/:id/questions
    DELETE            /api/quiz-questions/:id
    POST              /api/quizzes/:id/submit
    GET               /api/quizzes/:id/my-submission
    GET               /api/quizzes/:id/submissions
    PUT               /api/quiz-submissions/:subId/essay-score

  AI ESSAY
    POST              /api/essay-feedback

  CHAT (SSE)
    GET               /api/chat/:classId/stream   (SSE)
    POST              /api/chat/:classId
    GET               /api/chat/:classId/messages
    DELETE            /api/chat/messages/:id

  STATS
    GET               /api/stats

  ADMIN
    GET               /api/admin/stats
    GET               /api/admin/users
    PUT               /api/admin/users/:id/role
    PUT               /api/admin/users/:id/reset-password
    DELETE            /api/admin/users/:id
    GET/DELETE        /api/admin/students/:id
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/*
 * ================================================================
 *  KLASEKO v2  —  Shared JavaScript Utilities
 *  Loaded by every HTML page via  <script src="script.js">
 * ================================================================
 */

/**
 * showMsg(message, type, targetId)
 * Displays a coloured alert box inside the page.
 *
 * @param {string} message  — text to display
 * @param {string} type     — 'error' (red)  |  'success' (green)
 * @param {string} targetId — id of the <div> element (default: 'msg-box')
 */
function showMsg(message, type = 'error', targetId = 'msg-box') {
  const box = document.getElementById(targetId);
  if (!box) return;
  box.textContent = message;                         // safe — no innerHTML
  box.className   = `msg-box msg-box--${type}`;      // sets both classes at once
}

/**
 * hideMsg(targetId)
 * Hides the message box.
 */
function hideMsg(targetId = 'msg-box') {
  const box = document.getElementById(targetId);
  if (box) box.className = 'msg-box hidden';
}

/**
 * togglePassword(inputId, btn)
 * Switches a password <input> between hidden and visible text.
 */
function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type      = 'text';
    btn.textContent = '🙈';
  } else {
    input.type      = 'password';
    btn.textContent = '👁';
  }
}

/**
 * formatDate(dateStr)
 * Converts a SQLite datetime string to a human-readable date.
 * e.g.  "2025-01-15 08:30:00"  →  "Jan 15, 2025"
 */
function formatDate(dateStr) {
  if (!dateStr) return '–';
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  });
}

console.log('%c📚 Klaseko v2 ready', 'color:#2563EB;font-weight:bold;font-size:13px;');

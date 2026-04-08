/*
 * ============================================================
 *  KLASEKO — Shared JavaScript Utilities
 *  Loaded by every HTML page via <script src="script.js">
 * ============================================================
 */

/**
 * showMsg(message, type, targetId)
 * Displays a colored alert box on the page.
 *
 * @param {string} message  - Text to show
 * @param {string} type     - 'error' (red) | 'success' (green)
 * @param {string} targetId - ID of the <div> to fill (default: 'msg-box')
 *
 * How it works:
 *   1. Finds the element by ID
 *   2. Sets its text safely via textContent (prevents XSS)
 *   3. Applies the CSS class for color
 *   4. Removes the 'hidden' class so it becomes visible
 */
function showMsg(message, type = 'error', targetId = 'msg-box') {
  const box = document.getElementById(targetId);
  if (!box) return;
  box.textContent = message;
  box.className = `msg-box msg-box--${type}`;  // replaces all classes at once
}

/**
 * hideMsg(targetId)
 * Hides the message box by adding the 'hidden' class.
 */
function hideMsg(targetId = 'msg-box') {
  const box = document.getElementById(targetId);
  if (box) box.className = 'msg-box hidden';
}

/**
 * togglePassword(inputId, btn)
 * Toggles a password input between hidden (type="password")
 * and visible (type="text") when the eye icon is clicked.
 *
 * @param {string}      inputId - The <input> element's ID
 * @param {HTMLElement} btn     - The button element to update its icon
 */
function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    btn.textContent = '🙈';
  } else {
    input.type = 'password';
    btn.textContent = '👁';
  }
}

/**
 * formatDate(dateStr)
 * Converts a raw SQLite datetime string to a readable date.
 * Example: "2025-01-15 08:30:00" → "Jan 15, 2025"
 *
 * @param  {string} dateStr
 * @returns {string}
 */
function formatDate(dateStr) {
  if (!dateStr) return '–';
  return new Date(dateStr).toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  });
}

// Developer console confirmation
console.log('%c📚 Klaseko script loaded', 'color:#2563EB;font-weight:bold;font-size:13px;');

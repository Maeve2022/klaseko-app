/*
 * KLASEKO v3 — Shared JavaScript Utilities
 * Loaded by every page via  <script src="script.js">
 */

function showMsg(message, type = 'error', targetId = 'msg-box') {
  const box = document.getElementById(targetId);
  if (!box) return;
  box.textContent = message;
  box.className   = `msg-box msg-box--${type}`;
}

function hideMsg(targetId = 'msg-box') {
  const box = document.getElementById(targetId);
  if (box) box.className = 'msg-box hidden';
}

function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') { input.type = 'text';     btn.textContent = '🙈'; }
  else                           { input.type = 'password'; btn.textContent = '👁'; }
}

function formatDate(dateStr) {
  if (!dateStr) return '–';
  return new Date(dateStr).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' });
}

function formatDateTime(dateStr) {
  if (!dateStr) return '–';
  return new Date(dateStr).toLocaleString('en-US', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' });
}

function formatFileSize(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024)         return bytes + ' B';
  if (bytes < 1024*1024)    return (bytes/1024).toFixed(1) + ' KB';
  return (bytes/1024/1024).toFixed(1) + ' MB';
}

function fileIcon(mime) {
  if (!mime) return { icon:'📄', cls:'other' };
  if (mime.startsWith('image/'))       return { icon:'🖼️',  cls:'image' };
  if (mime === 'application/pdf')      return { icon:'📕',  cls:'pdf' };
  if (mime.startsWith('video/'))       return { icon:'🎬',  cls:'video' };
  if (mime.startsWith('audio/'))       return { icon:'🎵',  cls:'other' };
  if (mime.includes('word'))           return { icon:'📝',  cls:'doc' };
  if (mime.includes('spreadsheet') || mime.includes('excel')) return { icon:'📊', cls:'doc' };
  if (mime.includes('presentation') || mime.includes('powerpoint')) return { icon:'📊', cls:'doc' };
  if (mime.includes('zip') || mime.includes('rar')) return { icon:'🗜️', cls:'other' };
  return { icon:'📄', cls:'other' };
}

console.log('%c📚 Klaseko v3 ready', 'color:#2563EB;font-weight:bold;font-size:13px;');

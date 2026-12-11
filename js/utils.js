export const $ = (id) => document.getElementById(id);

export const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

// ---------- E-mail ----------
export const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email) {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

// O Realtime Database não aceita "." em chaves; trocamos por ",".
export function emailKey(email) {
  return normalizeEmail(email).replace(/\./g, ',');
}

// ---------- Texto / datas ----------
export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Data local (YYYY-MM-DD) — evita erro de fuso horário do toISOString()
export function todayLocal() {
  return dateToLocalStr(new Date());
}

export function dateToLocalStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatMonthLabel(monthKey) {
  if (!monthKey || monthKey.length < 7) return monthKey || '';
  const [yr, mo] = monthKey.split('-');
  const idx = parseInt(mo, 10) - 1;
  return `${MONTH_NAMES_PT[idx] || mo}/${yr}`;
}

export function formatDateBr(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [yr, mo, dy] = dateStr.split('-');
  return `${dy}/${mo}/${yr}`;
}

export function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

export function formatDateTime(ts) {
  try {
    return new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  } catch (e) {
    return '';
  }
}

// ---------- UI ----------
export function refreshIcons() {
  if (window.lucide) window.lucide.createIcons();
}

const SCREENS = {
  loading: 'loading-screen',
  auth: 'auth-screen',
  verify: 'verify-screen',
  denied: 'denied-screen',
  resume: 'resume-screen',
  idle: 'idle-screen',
  app: 'app-root'
};

export function showScreen(name) {
  Object.entries(SCREENS).forEach(([key, id]) => {
    $(id).classList.toggle('hidden', key !== name);
  });
  refreshIcons();
}

let toastTimer = null;
export function showToast(msg, isError = false) {
  const el = $('toast');
  $('toast-message').textContent = msg;
  el.classList.toggle('bg-red-700', isError);
  el.classList.toggle('bg-slate-900', !isError);
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3800);
}

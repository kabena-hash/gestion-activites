// Outils communs : DOM, dates françaises, nombres en lettres, fenêtres, messages.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (crypto.getRandomValues(new Uint8Array(1))[0] & 15);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); return fn(...a); };
  return d;
}

export function tc(sec, withHours = true) {
  sec = Math.max(0, Math.floor(sec || 0));
  const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return withHours || hh ? `${p(hh)}:${p(mm)}:${p(ss)}` : `${p(mm)}:${p(ss)}`;
}

export function dureeTexte(sec) {
  sec = Math.round(sec || 0);
  const hh = Math.floor(sec / 3600), mm = Math.round((sec % 3600) / 60);
  if (hh) return `${hh} h ${String(mm).padStart(2, '0')}`;
  if (mm) return `${mm} min`;
  return `${sec} s`;
}

export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function parseDate(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function dateLongue(iso) {
  const d = parseDate(iso);
  if (!d) return '';
  return `${JOURS[d.getDay()]} ${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`;
}

export function dateCourte(iso) {
  const d = parseDate(iso);
  if (!d) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`;
}

export function todayIso() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function nowHm() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const UNITES = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const DIZAINES = { 2: 'vingt', 3: 'trente', 4: 'quarante', 5: 'cinquante', 6: 'soixante' };

function sous100(n) {
  if (n <= 16) return UNITES[n];
  if (n < 20) return 'dix-' + UNITES[n - 10];
  const d = Math.floor(n / 10), u = n % 10;
  if (d === 7) return 'soixante' + (u === 1 ? ' et ' : '-') + sous100(10 + u);
  if (d === 8) return 'quatre-vingt' + (u === 0 ? 's' : '-' + UNITES[u]);
  if (d === 9) return 'quatre-vingt-' + sous100(10 + u);
  return DIZAINES[d] + (u === 0 ? '' : u === 1 ? ' et un' : '-' + UNITES[u]);
}

function sous1000(n) {
  const c = Math.floor(n / 100), r = n % 100;
  if (!c) return sous100(r);
  const cent = c === 1 ? 'cent' : UNITES[c] + ' cent' + (r === 0 ? 's' : '');
  return r ? cent + ' ' + sous100(r) : cent;
}

/** Nombre en lettres, orthographe traditionnelle des actes. */
export function enLettres(n) {
  n = Math.floor(n);
  if (n < 1000) return sous1000(n);
  const m = Math.floor(n / 1000), r = n % 1000;
  const mille = m === 1 ? 'mille' : sous1000(m).replace(/cents$/, 'cent').replace(/vingts$/, 'vingt') + ' mille';
  return r ? mille + ' ' + sous1000(r) : mille;
}

/** « L'an deux mille vingt-six, le trente novembre » */
export function dateEnLettres(iso) {
  const d = parseDate(iso);
  if (!d) return '';
  const j = d.getDate() === 1 ? 'premier' : enLettres(d.getDate());
  return `L'an ${enLettres(d.getFullYear())}, le ${j} ${MOIS[d.getMonth()]}`;
}

/** « dix heures trente minutes » */
export function heureEnLettres(hm) {
  if (!hm) return '';
  const [hh, mm] = hm.split(':').map(Number);
  let s = hh === 0 ? 'minuit' : hh === 12 ? 'midi' : `${enLettres(hh)} heure${hh > 1 ? 's' : ''}`;
  if (mm) s += ` ${enLettres(mm)} minute${mm > 1 ? 's' : ''}`;
  return s.replace(/^un heure/, 'une heure').replace(/ et un heures/, ' et une heures').replace(/(^| )un minute/, '$1une minute').replace(/ et un minutes/, ' et une minutes');
}

export function heureTexte(hm) {
  if (!hm) return '';
  const [hh, mm] = hm.split(':');
  return `${Number(hh)} h ${mm}`;
}

// ---------- Messages ----------

export function toast(msg, kind = 'info', ms = 3600) {
  const root = document.getElementById('toasts');
  const t = h('div', { class: `toast toast-${kind}`, role: 'status' }, msg);
  root.append(t);
  while (root.children.length > 3) root.firstChild.remove();
  requestAnimationFrame(() => t.classList.add('visible'));
  setTimeout(() => { t.classList.remove('visible'); setTimeout(() => t.remove(), 400); }, ms);
}

// Fenêtres ouvertes, pour le bouton Retour (Android) et l'historique du navigateur.
const PILE = [];
let retoursAttendus = 0;
window.addEventListener('popstate', () => {
  if (retoursAttendus > 0) { retoursAttendus--; return; }
  const top = PILE[PILE.length - 1];
  if (top) top(null, true);
  else if (window.__retour) window.__retour();
});

export function fermerTout() { while (PILE.length) PILE[PILE.length - 1](null); }

/** Fenêtre modale. Retourne { el, close, done } ; done est une promesse résolue à la fermeture. */
export function modal({ title, body, actions = [], wide = false, onClose, className = '' }) {
  const root = document.getElementById('modal-root');
  let resolve;
  const done = new Promise((r) => (resolve = r));
  const prev = document.activeElement;
  const box = h('div', { class: `modal ${wide ? 'modal-large' : ''} ${className}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  let closed = false;
  const close = (val, parRetour = false) => {
    if (closed) return;
    closed = true;
    PILE.splice(PILE.indexOf(close), 1);
    if (!parRetour) { retoursAttendus++; try { history.back(); } catch { retoursAttendus--; } }
    overlay.classList.remove('visible');
    setTimeout(() => overlay.remove(), 220);
    document.removeEventListener('keydown', onKey, true);
    onClose && onClose(val);
    resolve(val);
    prev && prev.focus && prev.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(null); }
  };
  const head = h('header', { class: 'modal-tete' }, h('h2', {}, title), h('button', { class: 'btn-icone', 'aria-label': 'Fermer', onclick: () => close(null), html: ICON.x }));
  const content = h('div', { class: 'modal-corps' });
  if (typeof body === 'string') content.innerHTML = body; else if (body) content.append(body);
  const foot = actions.length ? h('footer', { class: 'modal-pied' }, actions.map((a) => h('button', {
    class: `btn ${a.primary ? 'btn-plein' : a.danger ? 'btn-danger' : 'btn-trait'}`,
    onclick: async () => { const v = a.onclick ? await a.onclick(close) : a.value; if (v !== false && a.close !== false) close(v ?? a.value); },
  }, a.label))) : null;
  box.append(head, content, foot || '');
  const overlay = h('div', { class: 'voile', onmousedown: (e) => { if (e.target === overlay) close(null); } }, box);
  root.append(overlay);
  // Le bouton Retour du téléphone ferme d'abord la fenêtre ouverte.
  try { history.pushState({ greffier: 'fenetre' }, ''); } catch {}
  PILE.push(close);
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => overlay.classList.add('visible'));
  setTimeout(() => { const f = box.querySelector('[autofocus], input, textarea, select, .btn-plein'); f && f.focus(); }, 60);
  return { el: box, body: content, close, done };
}

export function confirmer(title, text, { ok = 'Confirmer', danger = false } = {}) {
  return modal({
    title,
    body: h('p', { class: 'texte-modal' }, text),
    actions: [{ label: 'Annuler', value: false }, { label: ok, value: true, primary: !danger, danger }],
  }).done.then((v) => v === true);
}

export async function copier(text, html) {
  try {
    if (html && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([text], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
      return true;
    }
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { style: 'position:fixed;left:-9999px;top:0' });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

export function slug(s) {
  return String(s || 'document').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'document';
}

// Icônes au trait, dessinées pour Greffier.
const svg = (p, vb = '0 0 24 24') => `<svg viewBox="${vb}" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
export const ICON = {
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  micro: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>'),
  fichier: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 14.5c1-2 2-2 3 0s2 2 3 0"/>'),
  reglages: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>'),
  livre: svg('<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20M8 7h8M8 10.5h6"/>'),
  cadenas: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
  lecture: svg('<path d="M8 5.5v13l11-6.5z"/>'),
  pause: svg('<path d="M8.5 5.5v13M15.5 5.5v13"/>'),
  stop: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>'),
  corbeille: svg('<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>'),
  word: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 12l1.5 5 2-4 2 4 1.5-5"/>'),
  pdf: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M8.5 17v-4.5h1.5a1.3 1.3 0 0 1 0 2.6H8.5"/>'),
  copie: svg('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
  plume: svg('<path d="M20 4c-6 0-11 4.5-12.5 11L6 20"/><path d="M20 4c0 6-4 10.5-10.5 11.5M10 10.5l4 4"/>'),
  fleche: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  gauche: svg('<path d="M15 6l-6 6 6 6"/>'),
  droite: svg('<path d="M9 6l6 6-6 6"/>'),
  haut: svg('<path d="M6 15l6-6 6 6"/>'),
  bas: svg('<path d="M6 9l6 6 6-6"/>'),
  externe: svg('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  recherche: svg('<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>'),
  sceau: svg('<circle cx="12" cy="12" r="8.5"/><path d="M7 13c1.2-3 2.4-3 3.6 0s2.4 3 3.6 0 2.4-3 3.6 0" />'),
  telecharger: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
  imprimer: svg('<path d="M7 9V3.5h10V9M7 17H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9h14a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 19 17h-2"/><rect x="7" y="14" width="10" height="6.5"/>'),
  soleil: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  lune: svg('<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>'),
};

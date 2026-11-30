// Greffier : contrôleur de l'interface.
import { $, $$, h, uid, esc, debounce, tc, dureeTexte, dateCourte, dateLongue, todayIso, nowHm, toast, modal, confirmer, copier, ICON } from './util.js';
import { api, IS_TAURI, wavHeader } from './backend.js';
import { Recorder, i16ToF32, f32ToI16, cutPoint } from './recorder.js';
import { moteur, MODELES, webSpeechDisponible, EcouteNavigateur } from './asr.js';
import * as R from './report.js';
import { htmlVersDocx } from './docx.js';
import { GUIDE } from './guide.js';

const VERSION = '1.0.0';
const STATUTS = [['present', 'Présent'], ['excuse', 'Excusé'], ['absent', 'Absent'], ['invite', 'Invité']];
const MARQUES = [
  { type: 'decision', nom: 'Décision', touche: 'D', court: 'DÉC' },
  { type: 'action', nom: 'Action', touche: 'A', court: 'ACT' },
  { type: 'vote', nom: 'Vote', touche: 'V', court: 'VOTE' },
  { type: 'note', nom: 'À retenir', touche: 'N', court: 'NOTE' },
];
const INSTANCES = ['le Conseil pastoral paroissial', 'le Conseil paroissial pour les affaires économiques', 'le Conseil presbytéral', 'le Collège des consulteurs', 'le Conseil diocésain pour les affaires économiques', 'le Conseil d\'administration', 'l\'Assemblée générale', 'le Bureau', 'le Comité de direction', 'le Comité d\'éthique', 'la Commission', 'la Réunion de service', 'la Réunion du personnel'];

const S = {
  settings: {},
  list: [],
  cur: null,
  vue: 'fiche',
  type: 'pv',
  rec: null,
  ecoute: null,
  pcmChain: Promise.resolve(),
  levels: [],
  job: null,
  orateur: null,
  pointIdx: -1,
  lastActivity: Date.now(),
  audioUrl: null,
};

// ---------- Démarrage et verrouillage ----------

async function init() {
  $('#btn-nouvelle-rec').innerHTML = ICON.micro + 'Enregistrer';
  $('#btn-nouvelle-imp').innerHTML = ICON.fichier + 'Importer';
  $('#ico-cherche').innerHTML = ICON.recherche;
  $('#btn-reglages').innerHTML = ICON.reglages;
  $('#btn-guide').innerHTML = ICON.livre;
  $('#btn-verrou').innerHTML = ICON.cadenas;
  $('#btn-suppr-seance').innerHTML = ICON.corbeille;
  $('#ico-porte-rec').innerHTML = ICON.micro;
  $('#ico-porte-imp').innerHTML = ICON.fichier;
  majIconeTheme();
  bindGlobal();
  await ecranVerrou();
}

let tentative = null;
async function ecranVerrou() {
  const st = await api.status();
  const creation = !st.initialized;
  $('#verrou').hidden = false;
  $('#app').hidden = true;
  $('#code').value = '';
  $('#code2').value = '';
  $('#code2').hidden = !creation;
  $('#btn-creer').hidden = !creation;
  $('#verrou-aide').hidden = !creation;
  $('#verrou-devise').textContent = creation ? 'Première ouverture : choisissez votre code d\'accès' : 'Tapez votre code d\'accès';
  msgVerrou('');
  setTimeout(() => $('#code').focus(), 50);
  $('#form-verrou').dataset.mode = creation ? 'creation' : 'ouverture';
}

function msgVerrou(t, erreur = false) {
  const m = $('#verrou-msg');
  m.textContent = t;
  m.classList.toggle('erreur', erreur);
}

async function essaiOuverture(montrerErreur) {
  const code = $('#code').value;
  if (code.length < 4) { if (montrerErreur) msgVerrou('Le code compte au moins quatre caractères.', true); return; }
  if (tentative) return;
  tentative = code;
  msgVerrou('Vérification…');
  try {
    await api.unlock(code);
    tentative = null;
    await entrer();
  } catch (e) {
    tentative = null;
    if ($('#code').value !== code) return essaiOuverture(montrerErreur);
    msgVerrou(montrerErreur ? 'Code incorrect.' : '', montrerErreur);
  }
}
const essaiDiffere = debounce(() => essaiOuverture(false), 280);
const erreurDifferee = debounce(() => { if (!tentative && $('#code').value.length >= 4 && !$('#verrou').hidden) msgVerrou('Code incorrect.', true); }, 1600);

async function creerCoffre() {
  const a = $('#code').value, b = $('#code2').value;
  if (a.length < 4) return msgVerrou('Choisissez un code d\'au moins quatre caractères.', true);
  if (a !== b) return msgVerrou('Les deux codes diffèrent.', true);
  msgVerrou('Création du coffre chiffré…');
  try {
    await api.create(a);
    await entrer();
    toast('Coffre créé. Renseignez maintenant votre organisation.', 'ok');
    setTimeout(() => ouvrirReglages('organisation'), 500);
  } catch (e) { msgVerrou('Création impossible : ' + e.code, true); }
}

async function entrer() {
  $('#verrou').hidden = true;
  $('#app').hidden = false;
  S.settings = (await api.settingsGet()) || {};
  appliquerTheme();
  await chargerListe();
  majBandeau();
  S.lastActivity = Date.now();
  if (S.list.length && !S.cur) afficherAccueil();
}

async function verrouiller() {
  if (S.rec) return toast('Un enregistrement est en cours : terminez-le avant de verrouiller.', 'erreur');
  await sauver.flush();
  S.cur = null;
  S.job && (S.job.cancel = true);
  moteur.vider();
  await api.lock();
  $('#seance').hidden = true;
  $('#accueil').hidden = false;
  $('#modal-root').innerHTML = '';
  await ecranVerrou();
}

setInterval(() => {
  const min = Number(S.settings.verrouMin ?? 15);
  if (!min || $('#app').hidden || S.rec || S.job) return;
  if (Date.now() - S.lastActivity > min * 60000) verrouiller();
}, 20000);

// ---------- Liste des séances ----------

async function chargerListe() {
  S.list = await api.list();
  rendreListe();
}

function rendreListe() {
  const q = $('#filtre').value.trim().toLowerCase();
  const ul = $('#liste-seances');
  ul.innerHTML = '';
  const items = S.list.filter((s) => !q || `${s.titre} ${s.instance} ${s.date}`.toLowerCase().includes(q));
  $('#nb-seances').textContent = S.list.length || '';
  if (!items.length) {
    ul.append(h('li', { class: 'liste-vide' }, q ? 'Aucune séance ne correspond.' : 'Aucune séance pour le moment. Commencez par enregistrer ou importer une réunion.'));
    return;
  }
  for (const s of items) {
    const docs = (s.docs || []).map((d) => h('span', { class: 'puce-doc' }, d.toUpperCase()));
    ul.append(h('li', {}, h('button', {
      class: S.cur && S.cur.id === s.id ? 'actif' : '',
      onclick: () => ouvrirSeance(s.id),
    },
    h('span', { class: 'date' }, dateCourte(s.date) || '·'),
    h('span', { class: 'nom' }, s.titre || R.sansArticle(s.instance) || 'Séance sans titre'),
    h('span', { class: 'sous' }, s.duree ? dureeTexte(s.duree) : '', ...docs))));
  }
}

function majBandeau() {
  $('#bandeau-org').hidden = !!(S.settings.organisation && S.settings.organisation.trim());
}

function afficherAccueil() {
  $('#accueil').hidden = false;
  $('#seance').hidden = true;
}

// ---------- Séance courante ----------

function nouvelleSeance() {
  const prev = S.list[0] ? S.list[0].id : null;
  const s = {
    id: uid(), titre: '', instance: '', nature: 'ordinaire', date: todayIso(), debut: nowHm(), fin: '', lieu: '',
    president: '', secretaire: '', participants: [], odj: [{ id: uid(), titre: '' }], notes: '',
    segments: [], marqueurs: [], tours: [], pointsT: [], documents: {}, audio: null, orateursLibres: [], cree: new Date().toISOString(),
  };
  return { s, prev };
}

async function creerSeance(mode) {
  if (S.rec) return toast('Terminez d\'abord l\'enregistrement en cours.', 'erreur');
  await sauver.flush();
  const { s, prev } = nouvelleSeance();
  if (prev) {
    try {
      const p = await api.get(prev);
      Object.assign(s, { instance: p.instance || '', lieu: p.lieu || '', president: p.president || '', secretaire: p.secretaire || '' });
      s.participants = (p.participants || []).map((x) => ({ ...x, id: uid(), statut: x.statut === 'invite' ? 'invite' : 'present' })).filter((x) => x.statut !== 'invite');
    } catch {}
  }
  await api.save(s);
  await chargerListe();
  await ouvrirSeance(s.id, mode === 'imp' ? 'captation' : mode === 'rec' ? 'captation' : 'fiche');
  if (mode === 'imp') importerAudio();
}

async function ouvrirSeance(id, vue) {
  if (S.rec && S.cur && S.cur.id !== id) return toast('Un enregistrement est en cours sur une autre séance.', 'erreur');
  if (S.job && S.cur && S.cur.id !== id) return toast('Une transcription est en cours : attendez la fin ou annulez-la.', 'erreur');
  await sauver.flush();
  S.cur = await api.get(id);
  normaliser(S.cur);
  S.orateur = null;
  S.pointIdx = -1;
  $('#accueil').hidden = true;
  $('#seance').hidden = false;
  $('#s-titre').value = S.cur.titre || '';
  majMeta();
  rendreListe();
  await chargerAudio();
  allerVue(vue || (S.cur.segments.length ? (Object.keys(S.cur.documents).length ? 'redaction' : 'transcription') : 'fiche'));
}

function normaliser(s) {
  for (const k of ['participants', 'odj', 'segments', 'marqueurs', 'tours', 'pointsT', 'orateursLibres']) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.documents || typeof s.documents !== 'object') s.documents = {};
  for (const g of s.segments) if (!g.id) g.id = uid();
}

const etatSauve = (t, encours) => { const e = $('#etat-sauve'); e.textContent = t; e.classList.toggle('encours', !!encours); };

const sauver = debounce(async () => {
  if (!S.cur) return;
  try {
    const cur = S.cur;
    const r = await api.save(cur);
    cur.updated = r.updated;
    etatSauve('Enregistré à ' + nowHm());
    const i = S.list.findIndex((x) => x.id === cur.id);
    const row = { id: cur.id, titre: cur.titre, instance: cur.instance, date: cur.date, updated: r.updated, docs: Object.keys(cur.documents || {}), duree: cur.audio?.duree ?? null };
    if (i >= 0) S.list[i] = row; else S.list.unshift(row);
    S.list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updated || '').localeCompare(a.updated || ''));
    rendreListe();
  } catch (e) { etatSauve('Échec de l\'enregistrement'); toast('Enregistrement impossible : ' + e.code, 'erreur'); }
}, 700);

function toucher() {
  etatSauve('Modifications…', true);
  sauver();
}

function majMeta() {
  const s = S.cur;
  const m = $('#meta-seance');
  m.innerHTML = '';
  const items = [
    s.instance && h('span', {}, h('b', {}, R.sansArticle(s.instance))),
    s.date && h('span', {}, dateLongue(s.date)),
    (s.debut || s.fin) && h('span', {}, `${s.debut || '?'} à ${s.fin || '?'}`),
    s.lieu && h('span', {}, s.lieu),
    s.audio?.duree && h('span', {}, 'Audio ' + dureeTexte(s.audio.duree)),
  ].filter(Boolean);
  m.append(...(items.length ? items : [h('span', {}, 'Complétez la fiche de la séance.')]));
  $('#compte-seg').textContent = s.segments.length ? s.segments.length : '';
}

function allerVue(v) {
  S.vue = v;
  $$('#etapes button').forEach((b) => b.classList.toggle('actif', b.dataset.vue === v));
  $$('.vues .vue').forEach((el) => { el.hidden = el.dataset.vue !== v; });
  ({ fiche: rendreFiche, captation: rendreCaptation, transcription: rendreTranscription, redaction: rendreRedaction })[v]();
}

// ---------- I. Fiche de la séance ----------

function champ(label, input, cls = '', aide) {
  return h('label', { class: `champ ${cls}` }, h('span', {}, label), input, aide ? h('small', {}, aide) : null);
}

function lier(input, key, after) {
  input.value = S.cur[key] ?? '';
  input.addEventListener('input', () => { S.cur[key] = input.value; toucher(); majMeta(); after && after(); });
  return input;
}

function rendreFiche() {
  const s = S.cur;
  const root = $('#vue-fiche');
  root.innerHTML = '';
  const dl = h('datalist', { id: 'dl-instances' }, INSTANCES.map((i) => h('option', { value: i })));
  const nature = h('div', { class: 'segmente', role: 'group' }, ['ordinaire', 'extraordinaire'].map((n) => h('button', {
    type: 'button', class: s.nature === n ? 'actif' : '', onclick: (e) => { s.nature = n; $$('button', e.target.parentElement).forEach((b) => b.classList.toggle('actif', b === e.target)); toucher(); },
  }, n[0].toUpperCase() + n.slice(1))));

  const general = h('div', { class: 'bloc' },
    h('h3', {}, 'La séance', h('small', {}, 'Ces informations alimentent l\'en-tête et les formules du document')),
    h('div', { class: 'grille' },
      champ('Instance', lier(h('input', { list: 'dl-instances', placeholder: 'le Conseil pastoral paroissial' }), 'instance'), 'c4', 'Avec l\'article : « le Conseil », « la Commission ».'),
      h('div', { class: 'champ c2' }, h('span', {}, 'Nature'), nature),
      champ('Date', lier(h('input', { type: 'date' }), 'date'), 'c2'),
      champ('Ouverture', lier(h('input', { type: 'time' }), 'debut'), 'c2'),
      champ('Clôture', lier(h('input', { type: 'time' }), 'fin'), 'c2'),
      champ('Lieu', lier(h('input', { placeholder: 'Salle paroissiale, presbytère…' }), 'lieu'), 'c6'),
      champ('Président de séance', lier(h('input', { placeholder: 'Nom et qualité' }), 'president'), 'c3'),
      champ('Secrétaire de séance', lier(h('input', { placeholder: 'Nom et qualité' }), 'secretaire'), 'c3'),
      champ('Notes du secrétaire', lier(h('textarea', { rows: 4, placeholder: 'Contexte, documents remis, éléments à rappeler dans le document…' }), 'notes'), 'c6'),
    ), dl);

  const odjList = h('ol', { class: 'odj' });
  const rendreOdj = () => {
    odjList.innerHTML = '';
    s.odj.forEach((p, i) => {
      const inp = h('input', { value: p.titre, placeholder: `Intitulé du point ${i + 1}`, 'aria-label': `Point ${i + 1}` });
      inp.addEventListener('input', () => { p.titre = inp.value; toucher(); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); s.odj.splice(i + 1, 0, { id: uid(), titre: '' }); toucher(); rendreOdj(); odjList.children[i + 1]?.querySelector('input').focus(); } });
      odjList.append(h('li', {}, inp, h('span', { class: 'outils' },
        h('button', { class: 'btn-icone', title: 'Monter', html: ICON.haut, onclick: () => { if (i) { [s.odj[i - 1], s.odj[i]] = [s.odj[i], s.odj[i - 1]]; toucher(); rendreOdj(); } } }),
        h('button', { class: 'btn-icone', title: 'Descendre', html: ICON.bas, onclick: () => { if (i < s.odj.length - 1) { [s.odj[i + 1], s.odj[i]] = [s.odj[i], s.odj[i + 1]]; toucher(); rendreOdj(); } } }),
        h('button', { class: 'btn-icone', title: 'Retirer', html: ICON.x, onclick: () => { s.odj.splice(i, 1); toucher(); rendreOdj(); } }))));
    });
  };
  rendreOdj();
  const odj = h('div', { class: 'bloc' }, h('h3', {}, 'Ordre du jour', h('small', {}, 'Entrée : point suivant')), odjList,
    h('div', { class: 'sous-actions' },
      h('button', { class: 'btn btn-trait btn-petit', html: ICON.plus + 'Ajouter un point', onclick: () => { s.odj.push({ id: uid(), titre: '' }); toucher(); rendreOdj(); odjList.lastChild.querySelector('input').focus(); } }),
      h('button', { class: 'btn btn-nu btn-petit', onclick: () => collerListe('Coller l\'ordre du jour', 'Un point par ligne.', (lignes) => { s.odj = s.odj.filter((p) => p.titre.trim()).concat(lignes.map((t) => ({ id: uid(), titre: t.replace(/^\s*\d+[.)-]?\s*/, '') }))); toucher(); rendreOdj(); }) }, 'Coller une liste')));

  const plist = h('div', { class: 'participants' });
  const rendreP = () => {
    plist.innerHTML = '';
    plist.append(h('div', { class: 'participant entete-p' }, h('span', {}, 'Nom'), h('span', {}, 'Qualité'), h('span', {}, 'Statut'), h('span', {})));
    s.participants.forEach((p, i) => {
      const nom = h('input', { value: p.nom || '', placeholder: 'Nom', 'aria-label': 'Nom' });
      const qual = h('input', { value: p.qualite || '', placeholder: 'Fonction', 'aria-label': 'Qualité' });
      const sel = h('select', { class: 'statut-' + p.statut, 'aria-label': 'Statut' }, STATUTS.map(([v, l]) => h('option', { value: v, selected: p.statut === v }, l)));
      nom.addEventListener('input', () => { p.nom = nom.value; toucher(); });
      qual.addEventListener('input', () => { p.qualite = qual.value; toucher(); });
      sel.addEventListener('change', () => { p.statut = sel.value; sel.className = 'statut-' + p.statut; toucher(); });
      nom.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ajouterP(); } });
      plist.append(h('div', { class: 'participant' }, nom, qual, sel, h('button', { class: 'btn-icone', title: 'Retirer', html: ICON.x, onclick: () => { s.participants.splice(i, 1); toucher(); rendreP(); } })));
    });
  };
  const ajouterP = () => { s.participants.push({ id: uid(), nom: '', qualite: '', statut: 'present' }); toucher(); rendreP(); plist.lastChild.querySelector('input').focus(); };
  rendreP();
  const nbP = () => s.participants.filter((p) => p.statut === 'present').length;
  const part = h('div', { class: 'bloc' }, h('h3', {}, 'Participants', h('small', {}, `${nbP()} présent(s)`)), plist,
    h('div', { class: 'sous-actions' },
      h('button', { class: 'btn btn-trait btn-petit', html: ICON.plus + 'Ajouter', onclick: ajouterP }),
      h('button', { class: 'btn btn-nu btn-petit', onclick: () => collerListe('Coller une liste de participants', 'Un participant par ligne. Pour la qualité, séparez par une virgule : « Abbé Jean Kouadio, curé ».', (lignes) => { for (const l of lignes) { const [n, ...q] = l.split(/[,;\t]/); s.participants.push({ id: uid(), nom: n.trim(), qualite: q.join(',').trim(), statut: 'present' }); } toucher(); rendreP(); }) }, 'Coller une liste'),
      h('button', { class: 'btn btn-nu btn-petit', onclick: reprendreParticipants }, 'Reprendre d\'une séance')));

  root.append(h('div', { class: 'fiche' }, h('div', {}, general, h('div', { style: 'height:26px' }), odj), part));
}

function collerListe(titre, aide, fn) {
  const ta = h('textarea', { rows: 9, autofocus: true });
  modal({
    title: titre, body: h('div', {}, h('p', { class: 'texte-modal' }, aide), ta),
    actions: [{ label: 'Annuler' }, { label: 'Ajouter', primary: true, onclick: () => { const l = ta.value.split('\n').map((x) => x.trim()).filter(Boolean); if (l.length) fn(l); } }],
  });
}

async function reprendreParticipants() {
  const autres = S.list.filter((x) => x.id !== S.cur.id);
  if (!autres.length) return toast('Aucune autre séance enregistrée.');
  const sel = h('select', {}, autres.map((x) => h('option', { value: x.id }, `${dateCourte(x.date)}  ${x.titre || R.sansArticle(x.instance) || 'Séance'}`)));
  const m = modal({
    title: 'Reprendre les participants', body: h('div', {}, h('p', { class: 'texte-modal' }, 'Les participants de la séance choisie s\'ajoutent à la liste, tous marqués présents.'), sel),
    actions: [{ label: 'Annuler' }, { label: 'Reprendre', primary: true, onclick: async () => {
      const p = await api.get(sel.value);
      const deja = new Set(S.cur.participants.map((x) => (x.nom || '').toLowerCase()));
      for (const x of p.participants || []) if (x.nom && !deja.has(x.nom.toLowerCase())) S.cur.participants.push({ ...x, id: uid(), statut: 'present' });
      toucher(); rendreFiche();
    } }],
  });
  return m.done;
}

// ---------- II. Captation ----------

function nomsOrateurs() {
  const n = S.cur.participants.filter((p) => p.nom && (p.statut === 'present' || p.statut === 'invite')).map((p) => p.nom.trim());
  for (const x of S.cur.orateursLibres) if (!n.includes(x)) n.push(x);
  return n;
}

const odjValide = () => S.cur.odj.filter((p) => p.titre && p.titre.trim());

function rendreCaptation() {
  const root = $('#vue-captation');
  root.innerHTML = '';
  const live = S.rec != null;
  const st = S.rec?.state;
  const etat = h('div', { class: `te-etat ${st === 'enregistrement' ? 'rec' : st === 'pause' ? 'pause' : ''}`, id: 'te-etat' }, h('span', { class: 'voyant' }), h('span', {}, st === 'enregistrement' ? 'Enregistrement' : st === 'pause' ? 'En pause' : 'Prêt'));
  const modeDirect = moteurDirect();
  const moteurInfo = h('div', { class: 'te-moteur', id: 'te-moteur' },
    modeDirect === 'navigateur' ? h('span', {}, 'Transcription en direct : ', h('b', {}, 'reconnaissance du navigateur')) : h('span', {}, 'Transcription hors ligne : ', h('b', {}, nomModele()), moteur.device ? ` · ${moteur.device === 'webgpu' ? 'carte graphique' : 'processeur'}` : ''),
    h('span', { class: 'retard', id: 'retard' }));
  const duree0 = S.cur.audio?.duree || 0;
  const chrono = h('div', { class: 'chrono', id: 'chrono' }, tc(live ? S.rec.elapsed : duree0), h('small', {}, live ? '' : duree0 ? 'déjà enregistré' : ''));
  const canvas = h('canvas', { class: 'sismo', id: 'sismo' });
  const btnRec = h('button', { class: `btn-rec ${live ? 'encours' : ''}`, id: 'btn-rec', title: live ? 'Terminer l\'enregistrement' : 'Commencer l\'enregistrement', 'aria-label': live ? 'Terminer' : 'Enregistrer', onclick: () => (live ? arreterEnregistrement() : demarrerEnregistrement()) }, h('span'));
  const btnPause = h('button', { class: 'btn btn-trait', id: 'btn-pause', disabled: !live, html: (st === 'pause' ? ICON.lecture + 'Reprendre' : ICON.pause + 'Pause'), onclick: basculerPause });
  const micro = h('select', { class: 'micro-choix', id: 'micro', 'aria-label': 'Micro', disabled: live }, h('option', { value: '' }, 'Micro par défaut'));
  Recorder.devices().then((ds) => { for (const d of ds) if (d.deviceId && d.deviceId !== 'default') micro.append(h('option', { value: d.deviceId, selected: d.deviceId === S.settings.micro }, d.label || 'Micro')); });
  micro.addEventListener('change', () => { S.settings.micro = micro.value; api.settingsSet({ micro: micro.value }); });

  const table = h('div', { class: 'table-ecoute' },
    h('div', { class: 'te-haut' }, etat, moteurInfo), chrono, canvas,
    h('div', { class: 'te-bas' }, btnRec, h('div', {}, h('div', { style: 'font-weight:500' }, live ? 'Terminer' : (duree0 ? 'Reprendre l\'enregistrement' : 'Enregistrer')), h('div', { style: 'font-size:12px;color:var(--encre-3)' }, live ? 'L\'audio est conservé au fur et à mesure.' : 'Le micro capte la salle ; posez l\'ordinateur au centre.')), btnPause, micro));

  const imp = h('div', { class: 'import-zone', id: 'import-zone', role: 'button', tabindex: 0, onclick: () => !S.rec && importerAudio(), onkeydown: (e) => { if (e.key === 'Enter') importerAudio(); } },
    h('span', { class: 'ico', html: ICON.fichier }),
    h('div', {}, h('b', {}, 'Importer un fichier audio'), h('span', {}, 'MP3, M4A, WAV, OGG, OPUS, FLAC ou note vocale WhatsApp. La transcription se fait sur l\'ordinateur.')));
  imp.hidden = live;

  const prog = h('div', { class: 'progression', id: 'progression', hidden: true });
  const flux = h('div', { class: 'flux' }, h('h4', {}, h('span', {}, 'Transcription au fil de la séance'), h('a', { href: '#', onclick: (e) => { e.preventDefault(); allerVue('transcription'); }, style: 'color:var(--laterite-f);text-transform:none;letter-spacing:0' }, 'Tout relire')), h('div', { class: 'flux-texte', id: 'flux' }));

  const reprise = S.cur.audio?.duree && S.cur.transcription && S.cur.transcription.jusqua < S.cur.audio.duree - 1 && !S.job && !live
    ? h('div', { class: 'progression' }, h('div', { class: 'ligne' }, h('span', {}, `Transcription interrompue à ${tc(S.cur.transcription.jusqua)} sur ${tc(S.cur.audio.duree)}.`), h('button', { class: 'btn btn-plein btn-petit', onclick: () => transcrireAudio(S.cur.transcription.jusqua) }, 'Reprendre')))
    : null;

  const ecoute = h('div', { class: 'ecoute' }, table, reprise, imp, prog, flux);

  // Colonne : orateurs, points, marques
  const orateurs = h('div', { class: 'orateurs', id: 'orateurs' });
  const rendreOrateurs = () => {
    orateurs.innerHTML = '';
    nomsOrateurs().forEach((n, i) => orateurs.append(h('button', { class: `orateur ${S.orateur === n ? 'actif' : ''}`, onclick: () => choisirOrateur(n) }, i < 9 ? h('kbd', {}, String(i + 1)) : null, n)));
    orateurs.append(h('button', { class: 'orateur', onclick: autreOrateur }, h('kbd', {}, '+'), 'Autre'));
  };
  rendreOrateurs();
  S.rendreOrateurs = rendreOrateurs;

  const pc = h('div', { class: 'point-courant', id: 'point-courant' });
  const rendrePoint = () => {
    const odj = odjValide();
    pc.innerHTML = '';
    if (!odj.length) { pc.append(h('div', { class: 'note-col' }, 'Aucun ordre du jour. Ajoutez des points dans la fiche pour classer les échanges.')); return; }
    const i = S.pointIdx;
    pc.append(h('div', { class: 'num' }, i < 0 ? 'Avant le premier point' : `Point ${i + 1} sur ${odj.length}`),
      h('div', { class: 'tit' }, i < 0 ? 'Ouverture de la séance' : odj[i].titre),
      h('div', { class: 'nav' },
        h('button', { class: 'btn btn-trait btn-petit', html: ICON.gauche, title: 'Point précédent', disabled: i < 0, onclick: () => changerPoint(i - 1) }),
        h('button', { class: 'btn btn-plein btn-petit', disabled: i >= odj.length - 1, onclick: () => changerPoint(i + 1) }, 'Point suivant ', h('kbd', { style: 'margin-left:6px;color:inherit;background:transparent' }, '→'))));
  };
  rendrePoint();
  S.rendrePoint = rendrePoint;

  const marques = h('div', { class: 'marques' }, MARQUES.map((m) => h('button', { class: `marque-btn m-${m.type}`, id: 'mq-' + m.type, onclick: () => marquer(m.type) }, h('span', {}, m.nom), h('kbd', {}, m.touche))));
  const compteurs = h('div', { class: 'compteur-m', id: 'compteur-m' });

  const col = h('aside', { class: 'colonne' },
    h('div', {}, h('h4', {}, h('span', {}, 'Qui parle ?')), orateurs),
    h('div', {}, h('h4', {}, h('span', {}, 'Ordre du jour')), pc),
    h('div', {}, h('h4', {}, h('span', {}, 'Marquer l\'instant'), compteurs), marques),
    h('p', { class: 'note-col' }, 'Touchez le nom de la personne qui prend la parole, passez au point suivant quand l\'ordre du jour avance, marquez les décisions au moment où elles tombent. Greffier rattache chaque passage à son orateur et à son point. Raccourcis actifs pendant l\'enregistrement.'));

  root.append(h('div', { class: 'captation' }, ecoute, col));
  majCompteurs();
  majFlux();
  dessinerSismo();
  if (S.job) majProgression();
}

function nomModele() {
  const m = MODELES.find((x) => x.id === (S.settings.modele || MODELES[1].id));
  return m ? m.nom : 'Équilibré';
}

function moteurDirect() {
  if (webSpeechDisponible() && S.settings.moteurDirect === 'navigateur') return 'navigateur';
  return 'whisper';
}

function choisirOrateur(n) {
  S.orateur = S.orateur === n ? null : n;
  if (S.rec) S.cur.tours.push({ t: S.rec.elapsed, nom: S.orateur || '' });
  S.rendreOrateurs && S.rendreOrateurs();
  toucher();
}

function autreOrateur() {
  const inp = h('input', { placeholder: 'Nom de l\'intervenant', autofocus: true });
  const m = modal({
    title: 'Autre intervenant', body: inp,
    actions: [{ label: 'Annuler' }, { label: 'Ajouter', primary: true, onclick: () => {
      const n = inp.value.trim();
      if (!n) return false;
      if (!nomsOrateurs().includes(n)) S.cur.orateursLibres.push(n);
      choisirOrateur(n);
      S.rendreOrateurs && S.rendreOrateurs();
    } }],
  });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') m.el.querySelector('.btn-plein').click(); });
}

function changerPoint(i) {
  const odj = odjValide();
  if (i < -1 || i >= odj.length) return;
  S.pointIdx = i;
  if (S.rec) S.cur.pointsT.push({ t: S.rec.elapsed, index: i });
  S.rendrePoint && S.rendrePoint();
  toucher();
}

function marquer(type) {
  if (!S.rec) return toast('Les marques se posent pendant l\'enregistrement. Après coup, utilisez les étiquettes de la transcription.');
  S.cur.marqueurs.push({ id: uid(), t: S.rec.elapsed, type, seg: null });
  const b = $('#mq-' + type);
  if (b) { b.classList.remove('eclair'); void b.offsetWidth; b.classList.add('eclair'); }
  majCompteurs();
  rattacherMarques();
  toucher();
}

function majCompteurs() {
  const c = $('#compteur-m');
  if (!c || !S.cur) return;
  const n = (t) => S.cur.marqueurs.filter((m) => m.type === t).length + S.cur.segments.filter((g) => g.tag === t && !S.cur.marqueurs.some((m) => m.seg === g.id)).length;
  const tot = MARQUES.map((m) => n(m.type)).reduce((a, b) => a + b, 0);
  c.textContent = tot ? `${n('decision')} déc. · ${n('action')} act. · ${n('vote')} votes` : '';
}

function aT(list, t, key, def) {
  let v = def;
  for (const x of list) { if (x.t <= t + 0.01) v = x[key]; else break; }
  return v;
}

function recalculerPoints() {
  const pts = [...S.cur.pointsT].sort((a, b) => a.t - b.t);
  for (const g of S.cur.segments) g.point = aT(pts, g.t0 + 0.2, 'index', -1);
}

function ajouterSegments(chunks) {
  if (!S.cur || !chunks.length) return;
  const tours = [...S.cur.tours].sort((a, b) => a.t - b.t);
  const pts = [...S.cur.pointsT].sort((a, b) => a.t - b.t);
  for (const c of chunks) {
    const texte = (c.texte || '').replace(/\s+/g, ' ').replace(/\u2014/g, ',').trim();
    if (!texte) continue;
    const mid = (c.t0 + c.t1) / 2;
    const seg = { id: uid(), t0: c.t0, t1: Math.max(c.t1, c.t0 + 0.5), texte, orateur: aT(tours, mid, 'nom', '') || '', point: aT(pts, c.t0 + 0.2, 'index', -1), tag: null };
    const segs = S.cur.segments;
    let i = segs.length;
    while (i > 0 && segs[i - 1].t0 > seg.t0) i--;
    segs.splice(i, 0, seg);
  }
  rattacherMarques();
  toucher();
  majMeta();
  majFlux();
  if (S.vue === 'transcription' && !S.job) rendreTranscription();
}

function rattacherMarques() {
  const segs = S.cur.segments;
  if (!segs.length) return;
  const fin = segs[segs.length - 1].t1;
  for (const m of S.cur.marqueurs) {
    if (m.seg) continue;
    let g = segs.find((x) => x.t0 - 0.3 <= m.t && m.t <= x.t1 + 0.3);
    if (!g && fin > m.t + 2) g = [...segs].reverse().find((x) => x.t1 <= m.t) || segs.find((x) => x.t0 >= m.t);
    if (g) { if (!g.tag) g.tag = m.type; m.seg = g.id; }
  }
  majCompteurs();
}

function majFlux(interim) {
  const f = $('#flux');
  if (!f || !S.cur) return;
  const segs = S.cur.segments.slice(-14);
  f.innerHTML = '';
  if (!segs.length && !interim) {
    f.append(h('p', { class: 'flux-vide' }, S.rec ? 'Le texte apparaît ici quelques secondes après chaque prise de parole.' : 'Aucun texte pour le moment.'));
    return;
  }
  for (const g of segs) f.append(h('p', {}, g.orateur ? h('span', { class: 'qui' }, g.orateur) : null, g.texte));
  if (interim) f.append(h('p', { class: 'provisoire' }, interim));
  f.scrollTop = f.scrollHeight;
}

// Sismographe : l'encre suit la voix sur papier réglé.
let sismoRaf = 0;
function dessinerSismo() {
  cancelAnimationFrame(sismoRaf);
  const c = $('#sismo');
  if (!c) return;
  const draw = () => {
    if (!c.isConnected) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, hh = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, hh);
    const cs = getComputedStyle(document.documentElement);
    x.strokeStyle = cs.getPropertyValue('--filet').trim();
    x.lineWidth = 1;
    for (let y = 16; y < hh; y += 16) { x.beginPath(); x.moveTo(0, y + 0.5); x.lineTo(w, y + 0.5); x.stroke(); }
    const lv = S.levels, step = 3, n = Math.floor(w / step);
    const mid = hh / 2;
    x.fillStyle = cs.getPropertyValue('--encre').trim();
    const start = Math.max(0, lv.length - n);
    for (let i = start; i < lv.length; i++) {
      const a = Math.min(1, Math.sqrt(lv[i]) * 3.2);
      const bh = Math.max(1, a * (hh * 0.44));
      const px = w - (lv.length - i) * step;
      x.fillRect(px, mid - bh, 2, bh * 2);
    }
    if (S.rec && S.rec.state === 'enregistrement') {
      x.fillStyle = cs.getPropertyValue('--laterite').trim();
      x.fillRect(w - 2, 6, 2, hh - 12);
    }
    const ch = $('#chrono');
    if (ch && S.rec) ch.firstChild.nodeValue = tc(S.rec.elapsed);
    sismoRaf = requestAnimationFrame(draw);
  };
  draw();
}

async function preparerMoteur({ silencieux = false } = {}) {
  const model = S.settings.modele || MODELES[1].id;
  const device = S.settings.acceleration || 'auto';
  const deja = await moteur.installe(model);
  const prog = $('#progression');
  const show = (t, pct) => {
    if (!prog || silencieux) return;
    prog.hidden = false;
    prog.innerHTML = '';
    prog.append(h('div', { class: 'ligne' }, h('span', {}, t), h('span', {}, pct != null ? Math.round(pct) + ' %' : '')), h('div', { class: 'barre' }, h('i', { style: `width:${pct ?? 8}%` })));
  };
  show(deja ? 'Chargement du moteur de transcription…' : `Premier usage : téléchargement du modèle « ${nomModele()} » (${MODELES.find((m) => m.id === model)?.taille}). Une seule fois.`, deja ? null : 0);
  const onP = (e) => { const p = e.detail; if (p.status === 'progress_total') show(deja ? 'Chargement du moteur…' : `Téléchargement du modèle « ${nomModele()} »`, p.progress); };
  moteur.addEventListener('progression', onP);
  try {
    await moteur.load(model, device);
    if (prog && !S.job) prog.hidden = true;
    const mi = $('#te-moteur b');
    if (mi) mi.parentElement.innerHTML = `Transcription hors ligne : <b>${esc(nomModele())}</b> · ${moteur.device === 'webgpu' ? 'carte graphique' : 'processeur'}`;
    return true;
  } catch (e) {
    console.warn('Moteur :', e);
    if (prog) prog.hidden = true;
    return false;
  } finally {
    moteur.removeEventListener('progression', onP);
  }
}

async function demarrerEnregistrement() {
  if (S.rec) return;
  if (S.job) return toast('Une transcription de fichier est en cours.', 'erreur');
  const s = S.cur;
  let append = false;
  if (s.audio?.duree) {
    const choix = await modal({
      title: 'Un enregistrement existe déjà',
      body: h('p', { class: 'texte-modal' }, `Cette séance compte déjà ${dureeTexte(s.audio.duree)} d'audio. Poursuivez l'enregistrement à la suite, ou remplacez-le.`),
      actions: [{ label: 'Annuler', value: null }, { label: 'Remplacer', value: 'remplacer', danger: true }, { label: 'Poursuivre à la suite', value: 'suite', primary: true }],
    }).done;
    if (!choix) return;
    append = choix === 'suite';
    if (!append) { s.segments = []; s.marqueurs = []; s.tours = []; s.pointsT = []; s.transcription = null; }
  }
  const mode = moteurDirect();
  let transcrireDirect = true;
  if (mode === 'whisper') {
    const ok = await preparerMoteur();
    if (!ok) {
      transcrireDirect = await confirmer('Moteur de transcription indisponible', 'Le modèle de transcription n\'a pas pu se charger (connexion absente lors du premier usage ?). L\'enregistrement fonctionne : la transcription se fera ensuite, depuis l\'onglet Transcription.', { ok: 'Enregistrer sans transcrire' }) ? false : null;
      if (transcrireDirect === null) return;
    }
  }
  try {
    const offset = await api.recBegin(s.id, append);
    const rec = new Recorder({
      onPcm: (i16) => { S.pcmChain = S.pcmChain.then(() => api.recAppend(s.id, new Uint8Array(i16.buffer))).catch((e) => toast('Écriture audio : ' + e.code, 'erreur')); },
      onLevel: (r) => { S.levels.push(r); if (S.levels.length > 1200) S.levels.splice(0, 400); },
      onWindow: (f32, t0, parole) => {
        if (mode !== 'whisper' || !transcrireDirect || !parole) return;
        moteur.transcrire(f32, t0).then((chunks) => ajouterSegments(chunks)).catch((e) => { if (e.message !== 'ANNULE') console.warn(e); });
      },
    });
    await rec.start(S.settings.micro || undefined, offset);
    S.rec = rec;
    S.recSeance = s.id;
    if (!append || !s.debut) s.debut = s.debut || nowHm();
    s.audio = { ...(s.audio || {}), source: 'enregistrement', duree: offset };
    if (S.orateur) s.tours.push({ t: offset, nom: S.orateur });
    if (S.pointIdx >= 0) s.pointsT.push({ t: offset, index: S.pointIdx });
    if (mode === 'navigateur') {
      S.ecoute = new EcouteNavigateur({ now: () => rec.elapsed, onFinal: (c) => ajouterSegments([c]), onInterim: (t) => majFlux(t) });
      S.ecoute.start();
    }
    toucher();
    rendreCaptation();
    S.timerRetard = setInterval(() => {
      const r = $('#retard');
      const d = moteur.retard();
      if (r) r.textContent = d > 20 ? `retard ${dureeTexte(d)}` : '';
    }, 1000);
  } catch (e) {
    try { await api.recEnd(s.id); } catch {}
    const msg = /Permission|NotAllowed/i.test(e.name || e.message) ? 'Le micro est refusé. Autorisez l\'accès au micro pour Greffier dans les paramètres de confidentialité de Windows.' : /NotFound/i.test(e.name || e.message) ? 'Aucun micro détecté. Branchez un micro puis réessayez.' : 'Démarrage impossible : ' + (e.message || e.code);
    toast(msg, 'erreur', 7000);
  }
}

function basculerPause() {
  if (!S.rec) return;
  if (S.rec.state === 'enregistrement') { S.rec.pause(); S.ecoute && S.ecoute.pause(); }
  else { S.rec.resume(); S.ecoute && S.ecoute.resume(); }
  rendreCaptation();
}

async function arreterEnregistrement() {
  if (!S.rec) return;
  const rec = S.rec, id = S.recSeance;
  S.ecoute && S.ecoute.stop();
  S.ecoute = null;
  await rec.stop();
  await S.pcmChain;
  clearInterval(S.timerRetard);
  S.rec = null;
  let duree = rec.elapsed;
  try { duree = await api.recEnd(id); } catch (e) { toast('Finalisation audio : ' + e.code, 'erreur'); }
  if (S.cur && S.cur.id === id) {
    S.cur.audio = { ...(S.cur.audio || {}), source: 'enregistrement', duree };
    S.cur.fin = nowHm();
    S.cur.transcription = { jusqua: duree, modele: S.settings.modele || MODELES[1].id };
    toucher();
    await chargerAudio();
    rendreCaptation();
    majMeta();
  }
  const reste = moteur.retard();
  if (reste > 1) {
    toast(`Enregistrement terminé. La transcription des ${dureeTexte(reste)} restantes se poursuit.`, 'ok', 6000);
    attendreFile();
  } else toast('Enregistrement terminé et conservé.', 'ok');
}

function attendreFile() {
  const t = setInterval(() => {
    const d = moteur.retard();
    const r = $('#retard');
    if (r) r.textContent = d > 1 ? `reste ${dureeTexte(d)}` : '';
    if (d < 0.5 && !moteur.busy) { clearInterval(t); toast('Transcription terminée.', 'ok'); }
  }, 1000);
}

// Import d'un fichier audio
async function importerAudio() {
  if (S.rec || S.job) return toast('Une opération audio est déjà en cours.', 'erreur');
  if (!S.cur) return creerSeance('imp');
  const s = S.cur;
  let info;
  try { info = await api.pickAudio(); } catch (e) { return toast('Sélection impossible : ' + e.code, 'erreur'); }
  if (!info) return;
  if (s.audio?.duree || s.segments.length) {
    const ok = await confirmer('Remplacer l\'audio de la séance', 'Cette séance a déjà un audio ou une transcription. Le nouveau fichier les remplace.', { ok: 'Remplacer', danger: true });
    if (!ok) return;
    s.segments = []; s.marqueurs = []; s.tours = []; s.pointsT = [];
  }
  if (S.vue !== 'captation') allerVue('captation');
  const prog = $('#progression');
  const show = (t) => { prog.hidden = false; prog.innerHTML = ''; prog.append(h('div', { class: 'ligne' }, h('span', {}, t)), h('div', { class: 'barre' }, h('i', { style: 'width:100%;opacity:.35' }))); };
  show(`Préparation de « ${info.name} » (${(info.size / 1048576).toFixed(1)} Mo)…`);
  let duree;
  try {
    duree = await api.importAudio(s.id);
  } catch (e) {
    if (e.code !== 'UNSUPPORTED') { prog.hidden = true; return toast('Import impossible : ' + e.code, 'erreur'); }
    try {
      if (info.size > 600 * 1048576) throw new Error('Fichier trop lourd pour ce format. Convertissez-le en MP3.');
      show(`Décodage de « ${info.name} »…`);
      const bytes = await api.readPicked();
      const wav = await decoderEnWav(bytes);
      duree = await api.writeWav(s.id, wav);
    } catch (e2) {
      prog.hidden = true;
      return toast('Ce format audio n\'est pas lisible. Convertissez-le en MP3 ou WAV. ' + (e2.message || ''), 'erreur', 8000);
    }
  }
  s.audio = { source: 'import', nom: info.name, duree };
  if (!s.titre) { s.titre = info.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(); $('#s-titre').value = s.titre; }
  s.transcription = { jusqua: 0, modele: S.settings.modele || MODELES[1].id };
  toucher();
  majMeta();
  await chargerAudio();
  prog.hidden = true;
  rendreCaptation();
  transcrireAudio(0);
}

async function decoderEnWav(bytes) {
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 16000, 16000);
  const buf = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const len = Math.ceil(buf.duration * 16000);
  const off = new OfflineAudioContext(1, len, 16000);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  const i16 = f32ToI16(out.getChannelData(0));
  const wav = new Uint8Array(44 + i16.byteLength);
  wav.set(wavHeader(i16.byteLength), 0);
  wav.set(new Uint8Array(i16.buffer), 44);
  return wav;
}

/** Transcrit l'audio enregistré de la séance, à partir de `from` secondes. */
async function transcrireAudio(from = 0) {
  const s = S.cur;
  if (!s?.audio?.duree) return toast('Cette séance n\'a pas d\'audio.', 'erreur');
  if (S.job) return;
  if (S.vue !== 'captation' && S.vue !== 'transcription') allerVue('captation');
  S.job = { from, done: from, total: s.audio.duree, cancel: false, debut: Date.now(), seance: s.id };
  if (S.vue === 'captation') rendreCaptation();
  majProgression('Préparation du moteur…');
  const ok = await preparerMoteur({ silencieux: true });
  if (!ok) {
    S.job = null;
    majProgression();
    return modal({ title: 'Moteur de transcription indisponible', body: h('p', { class: 'texte-modal' }, 'Le modèle de transcription n\'a pas pu se charger. Au premier usage, il se télécharge une seule fois depuis Internet : vérifiez la connexion, puis relancez. Ensuite, Greffier transcrit sans connexion.'), actions: [{ label: 'Fermer', primary: true }] });
  }
  const BLOC = 120;
  let t = from;
  try {
    while (t < s.audio.duree - 0.3 && !S.job.cancel) {
      const i16 = await api.audioChunk(s.id, t, BLOC + 6);
      if (!i16.length) break;
      let f = i16ToF32(i16);
      let len = f.length;
      if (t + BLOC + 6 < s.audio.duree) len = cutPoint(f.subarray(0, Math.min(f.length, (BLOC + 6) * 16000)), 8);
      f = f.slice(0, Math.max(len, 16000));
      const t0 = t;
      const duree = f.length / 16000; // lu avant le transfert du tampon au moteur
      const chunks = await moteur.transcrire(f, t0);
      if (S.job.cancel) break;
      if (S.cur && S.cur.id === s.id) ajouterSegments(chunks);
      t = t0 + duree;
      s.transcription = { jusqua: t, modele: moteur.model };
      S.job.done = t;
      majProgression();
      toucher();
    }
  } catch (e) {
    if (e.message !== 'ANNULE') toast('Transcription interrompue : ' + e.message, 'erreur', 7000);
  }
  const fini = t >= s.audio.duree - 0.5;
  S.job = null;
  majProgression();
  toucher();
  if (S.vue === 'captation') rendreCaptation();
  if (S.vue === 'transcription') rendreTranscription();
  if (fini) toast(`Transcription terminée : ${s.segments.length} passages.`, 'ok', 5000);
}

function majProgression(msg) {
  const prog = $('#progression') || $('#progression-t');
  if (!prog) return;
  const j = S.job;
  if (!j) { prog.hidden = true; return; }
  prog.hidden = false;
  prog.innerHTML = '';
  const pct = Math.min(100, (j.done / j.total) * 100);
  let eta = '';
  if (moteur.speed && j.done > j.from) {
    const reste = (j.total - j.done) / moteur.speed;
    eta = ` · environ ${dureeTexte(reste)} restantes`;
  }
  prog.append(
    h('div', { class: 'ligne' }, h('span', {}, msg || `Transcription : ${tc(j.done)} sur ${tc(j.total)}${eta}`), h('button', { class: 'btn btn-nu btn-petit', onclick: () => { j.cancel = true; moteur.vider(); toast('Transcription arrêtée. Elle se reprend plus tard.'); } }, 'Arrêter')),
    h('div', { class: 'barre' }, h('i', { style: `width:${pct}%` })));
}

// ---------- III. Transcription ----------

async function chargerAudio() {
  const a = $('#lecteur-audio');
  a.pause();
  S.audioUrl && S.audioUrl.startsWith('blob:') && URL.revokeObjectURL(S.audioUrl);
  S.audioUrl = null;
  if (!S.cur) return;
  try {
    const i = await api.audioInfo(S.cur.id);
    if (i.exists) { S.audioUrl = i.url; a.src = i.url; if (S.cur.audio) S.cur.audio.duree = i.duree; }
    else a.removeAttribute('src');
  } catch {}
}

function lire(t) {
  const a = $('#lecteur-audio');
  if (!S.audioUrl) return toast('Aucun audio pour cette séance.');
  a.currentTime = Math.max(0, t - 0.3);
  a.play().catch(() => {});
}

function rendreTranscription() {
  const s = S.cur;
  const root = $('#vue-transcription');
  const scroll = root.scrollTop;
  root.innerHTML = '';
  const a = $('#lecteur-audio');
  const wrap = h('div', { class: 'transcription' });

  const btnLire = h('button', { class: 'btn btn-trait btn-petit', html: a.paused ? ICON.lecture + 'Écouter' : ICON.pause + 'Pause', disabled: !S.audioUrl, onclick: () => { a.paused ? a.play() : a.pause(); } });
  const temps = h('span', { class: 'temps' }, `${tc(a.currentTime || 0)} / ${tc(s.audio?.duree || 0)}`);
  const range = h('input', { type: 'range', min: 0, max: Math.max(1, Math.round(s.audio?.duree || 1)), value: Math.round(a.currentTime || 0), step: 1, 'aria-label': 'Position', disabled: !S.audioUrl });
  range.addEventListener('input', () => { a.currentTime = Number(range.value); });
  const cherche = h('input', { type: 'search', class: 'cherche-t', placeholder: 'Rechercher dans le texte', value: S.rechercheT || '' });
  cherche.addEventListener('input', debounce(() => { S.rechercheT = cherche.value; rendreTranscription(); setTimeout(() => { const c = $('.cherche-t'); c.focus(); c.setSelectionRange(c.value.length, c.value.length); }, 0); }, 300));
  const outils = h('div', { class: 'lecteur' }, btnLire, temps, range, cherche,
    h('button', { class: 'btn btn-nu btn-petit', onclick: menuRetranscrire, disabled: !s.audio?.duree || !!S.job }, 'Retranscrire'),
    h('button', { class: 'btn btn-nu btn-petit', html: ICON.telecharger + 'Exporter', onclick: exporterTranscription, disabled: !s.segments.length }),
    h('button', { class: 'btn btn-nu btn-petit', html: ICON.plus + 'Passage', title: 'Ajouter un passage écrit à la main', onclick: ajouterPassage }));
  wrap.append(outils);
  const progT = h('div', { class: 'progression', id: 'progression-t', hidden: !S.job, style: 'margin:14px 28px 0' });
  wrap.append(progT);

  if (!s.segments.length) {
    wrap.append(h('div', { class: 'vide-grand' },
      h('h3', {}, 'Aucune transcription'),
      h('p', {}, s.audio?.duree ? 'L\'audio de la séance est prêt. Lancez la transcription : elle se fait sur cet ordinateur.' : 'Enregistrez la réunion ou importez un fichier audio depuis l\'onglet Captation. Vous pouvez aussi saisir les passages à la main.'),
      s.audio?.duree ? h('button', { class: 'btn btn-plein', disabled: !!S.job, onclick: () => transcrireAudio(0) }, 'Transcrire l\'audio') : h('button', { class: 'btn btn-plein', onclick: () => allerVue('captation') }, 'Aller à la captation')));
    root.append(wrap);
    if (S.job) majProgression();
    return;
  }

  const odj = odjValide();
  const noms = nomsOrateurs();
  const q = (S.rechercheT || '').trim().toLowerCase();
  const list = h('div', { class: 'segments' });
  let pt = null;
  const segs = q ? s.segments.filter((g) => g.texte.toLowerCase().includes(q) || (g.orateur || '').toLowerCase().includes(q)) : s.segments;
  for (const g of segs) {
    const p = Number.isInteger(g.point) && g.point < odj.length ? g.point : -1;
    if (odj.length && p !== pt) {
      list.append(h('div', { class: 'sep-point' }, p >= 0 ? `Point ${p + 1} · ${odj[p].titre}` : 'Ouverture de la séance', h('small', {}, tc(g.t0))));
      pt = p;
    }
    const sel = h('select', { 'aria-label': 'Orateur' }, h('option', { value: '' }, '·'), [...new Set([...noms, g.orateur].filter(Boolean))].map((n) => h('option', { value: n, selected: n === g.orateur }, n)), h('option', { value: '__autre' }, 'Autre…'));
    sel.addEventListener('change', () => {
      if (sel.value === '__autre') {
        sel.value = g.orateur || '';
        const inp = h('input', { placeholder: 'Nom de l\'intervenant', autofocus: true });
        const m = modal({ title: 'Autre intervenant', body: inp, actions: [{ label: 'Annuler' }, { label: 'Attribuer', primary: true, onclick: () => {
          const n = inp.value.trim();
          if (!n) return false;
          if (!nomsOrateurs().includes(n)) s.orateursLibres.push(n);
          g.orateur = n; toucher(); rendreTranscription();
        } }] });
        inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') m.el.querySelector('.btn-plein').click(); });
        return;
      } else g.orateur = sel.value;
      toucher();
    });
    const txt = h('div', { class: 'txt', contenteditable: 'true', spellcheck: 'true' });
    if (q) txt.innerHTML = esc(g.texte).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`);
    else txt.textContent = g.texte;
    txt.addEventListener('input', () => { g.texte = txt.innerText.replace(/\s+/g, ' ').trim(); toucher(); });
    const tags = h('div', { class: 'tags' }, MARQUES.map((m) => h('button', { class: `tag t-${m.type} ${g.tag === m.type ? 'actif' : ''}`, title: m.nom, onclick: (e) => { g.tag = g.tag === m.type ? null : m.type; e.target.parentElement.querySelectorAll('.tag').forEach((b) => b.classList.remove('actif')); if (g.tag) e.target.classList.add('actif'); toucher(); } }, m.court)),
      odj.length ? h('button', { class: 'tag', title: 'Faire commencer un point ici', onclick: (e) => menuPoint(e, g) }, '¶') : null,
      h('button', { class: 'tag suppr', title: 'Supprimer ce passage', onclick: () => { s.segments.splice(s.segments.indexOf(g), 1); toucher(); majMeta(); rendreTranscription(); } }, '×'));
    list.append(h('div', { class: 'seg', dataset: { t0: g.t0, t1: g.t1 } }, h('button', { class: 'tc', onclick: () => lire(g.t0), title: 'Écouter depuis ce passage' }, tc(g.t0)), sel, txt, tags));
  }
  wrap.append(list);
  root.append(wrap);
  root.scrollTop = scroll;
  if (S.job) majProgression();

  a.ontimeupdate = () => {
    const t = a.currentTime;
    temps.textContent = `${tc(t)} / ${tc(s.audio?.duree || 0)}`;
    range.value = Math.round(t);
    let cur = null;
    for (const row of list.children) {
      if (!row.dataset.t0) continue;
      const on = t >= Number(row.dataset.t0) && t < Number(row.dataset.t1) + 0.2;
      row.classList.toggle('lu', on);
      if (on) cur = row;
    }
    if (cur && !a.paused && S.suivreLecture !== false) {
      const r = cur.getBoundingClientRect(), rr = root.getBoundingClientRect();
      if (r.top < rr.top + 60 || r.bottom > rr.bottom - 20) root.scrollTop += r.top - rr.top - rr.height / 3;
    }
  };
  a.onplay = a.onpause = () => { btnLire.innerHTML = a.paused ? ICON.lecture + 'Écouter' : ICON.pause + 'Pause'; };
}

function menuPoint(e, g) {
  const odj = odjValide();
  const body = h('div', { class: 'pile' },
    h('button', { class: 'btn btn-trait', onclick: () => fixer(-1) }, 'Ouverture de la séance'),
    odj.map((p, i) => h('button', { class: 'btn btn-trait', onclick: () => fixer(i) }, `Point ${i + 1} · ${p.titre}`)));
  const m = modal({ title: `À partir de ${tc(g.t0)}`, body });
  function fixer(i) {
    S.cur.pointsT = S.cur.pointsT.filter((x) => Math.abs(x.t - g.t0) > 0.05);
    S.cur.pointsT.push({ t: g.t0 - 0.1, index: i });
    S.cur.pointsT.sort((a, b) => a.t - b.t);
    recalculerPoints();
    toucher();
    m.close();
    rendreTranscription();
  }
}

function ajouterPassage() {
  const s = S.cur;
  const a = $('#lecteur-audio');
  const t = S.audioUrl ? a.currentTime : (s.segments.length ? s.segments[s.segments.length - 1].t1 + 1 : 0);
  const seg = { id: uid(), t0: t, t1: t + 5, texte: 'Nouveau passage', orateur: '', point: aT([...s.pointsT].sort((x, y) => x.t - y.t), t, 'index', -1), tag: null };
  let i = s.segments.length;
  while (i > 0 && s.segments[i - 1].t0 > t) i--;
  s.segments.splice(i, 0, seg);
  toucher();
  majMeta();
  rendreTranscription();
  setTimeout(() => {
    const row = $$('.seg').find((r) => Number(r.dataset.t0) === t);
    if (row) { const tx = row.querySelector('.txt'); tx.focus(); document.getSelection().selectAllChildren(tx); }
  }, 30);
}

function menuRetranscrire() {
  const cur = S.settings.modele || MODELES[1].id;
  let choix = cur;
  const box = h('div', { class: 'modeles' });
  for (const m of MODELES) {
    const r = h('input', { type: 'radio', name: 'mod-re', value: m.id, checked: m.id === cur });
    r.addEventListener('change', () => (choix = m.id));
    box.append(h('label', { class: 'modele' }, r, h('b', {}, m.nom), h('em', {}, m.taille), h('span', {}, m.note)));
  }
  modal({
    title: 'Retranscrire l\'audio',
    body: h('div', {}, h('p', { class: 'texte-modal' }, 'La transcription actuelle est remplacée. Les tours de parole et les points marqués pendant l\'enregistrement sont réappliqués. Les corrections faites à la main sont perdues.'), box),
    actions: [{ label: 'Annuler' }, { label: 'Retranscrire', primary: true, onclick: async () => {
      if (choix !== cur) { S.settings.modele = choix; await api.settingsSet({ modele: choix }); }
      S.cur.segments = [];
      for (const m of S.cur.marqueurs) m.seg = null;
      toucher();
      transcrireAudio(0);
      rendreTranscription();
    } }],
  });
}

function nomFichier(base, ext) {
  const s = S.cur;
  const n = [base, s.titre || R.sansArticle(s.instance), s.date].filter(Boolean).join(' - ');
  return n.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.' + ext;
}

function exporterTranscription() {
  modal({
    title: 'Exporter la transcription',
    body: h('div', { class: 'pile' },
      h('button', { class: 'btn btn-trait', html: ICON.word + 'Document Word, transcription intégrale', onclick: async (e) => { e.target.closest('.voile').querySelector('.btn-icone').click(); const html = transcriptionHtml(); await enregistrer(nomFichier('Transcription', 'docx'), 'Document Word', 'docx', htmlVersDocx(html, { police: S.settings.police || 'Cambria', titre: 'Transcription', organisation: S.settings.organisation || '' })); } }),
      h('button', { class: 'btn btn-trait', html: ICON.fichier + 'Fichier texte (.txt), pour Claude ou ChatGPT', onclick: async (e) => { e.target.closest('.voile').querySelector('.btn-icone').click(); await enregistrer(nomFichier('Transcription', 'txt'), 'Texte', 'txt', new TextEncoder().encode(R.transcriptionTexte(S.cur))); } }),
      S.audioUrl ? h('button', { class: 'btn btn-trait', html: ICON.telecharger + 'Audio de la séance (.wav)', onclick: async (e) => { e.target.closest('.voile').querySelector('.btn-icone').click(); const r = await api.audioExport(S.cur.id, nomFichier('Audio', 'wav')); if (r) toast('Audio enregistré.', 'ok'); } }) : null),
  });
}

function transcriptionHtml() {
  const s = S.cur;
  const odj = odjValide();
  let body = '';
  let pt = null;
  for (const g of s.segments) {
    const p = Number.isInteger(g.point) && g.point < odj.length ? g.point : -1;
    if (odj.length && p !== pt) { body += `<h3>${p >= 0 ? `Point ${p + 1} : ${esc(odj[p].titre)}` : 'Ouverture de la séance'}</h3>`; pt = p; }
    const tag = g.tag ? ` <strong>[${MARQUES.find((m) => m.type === g.tag).nom}]</strong>` : '';
    body += `<p><strong>${tc(g.t0)}</strong>  ${g.orateur ? `<strong>${esc(g.orateur)}</strong> : ` : ''}${esc(g.texte)}${tag}</p>`;
  }
  return `${R.entete(S.settings)}<h1 class="doc-titre">TRANSCRIPTION</h1><p class="doc-sous-titre">${esc(s.titre || '')}${s.date ? ', ' + esc(dateLongue(s.date)) : ''}</p>${body}`;
}

async function enregistrer(nom, label, ext, bytes) {
  try {
    const r = await api.saveFile(nom, label, ext, bytes);
    if (r) toast(IS_TAURI ? `Enregistré : ${r}` : `Téléchargé : ${r}`, 'ok', 5000);
  } catch (e) { toast('Enregistrement impossible : ' + e.code, 'erreur'); }
}

// ---------- IV. Rédaction ----------

function docCourant() { return S.cur.documents[S.type] || null; }

function rendreRedaction() {
  const s = S.cur;
  const root = $('#vue-redaction');
  root.innerHTML = '';
  const types = h('div', { class: 'types' }, Object.entries(R.TYPES).map(([k, t]) => h('button', {
    class: `type-doc ${S.type === k ? 'actif' : ''}`, onclick: () => { S.type = k; rendreRedaction(); },
  }, h('b', {}, t.nom), s.documents[k] ? h('em', {}, 'RÉDIGÉ') : h('span', { style: 'display:none' }), h('span', {}, t.resume))));

  const doc = docCourant();
  const rediger = h('div', { class: 'pile' },
    h('button', { class: 'btn btn-plein', html: ICON.plume + 'Rédaction avec Claude', onclick: () => flux('claude') }),
    h('button', { class: 'btn btn-trait', html: ICON.plume + 'Rédaction avec ChatGPT', onclick: () => flux('chatgpt') }),
    h('button', { class: 'btn btn-trait', html: ICON.fichier + 'Rédaction locale', title: 'Sans Internet : structure complète et paroles fidèles', onclick: redactionLocale }));
  const exporter = h('div', { class: 'pile' },
    h('button', { class: 'btn btn-trait', html: ICON.word + 'Word (.docx)', disabled: !doc, onclick: exporterWord }),
    h('button', { class: 'btn btn-trait', html: ICON.pdf + 'PDF ou impression', disabled: !doc, onclick: imprimer }),
    h('button', { class: 'btn btn-trait', html: ICON.copie + 'Copier le texte', disabled: !doc, onclick: copierDoc }),
    h('button', { class: 'btn btn-nu', html: ICON.externe + 'Relecture par Claude', disabled: !doc, onclick: () => flux('claude', true) }),
    h('button', { class: 'btn btn-nu', html: ICON.externe + 'Relecture par ChatGPT', disabled: !doc, onclick: () => flux('chatgpt', true) }));
  const nbSeg = s.segments.length;
  const pupitre = h('aside', { class: 'pupitre' },
    h('div', {}, h('div', { class: 'etiquette', style: 'margin-bottom:8px' }, 'Document'), types),
    h('div', {}, h('div', { class: 'etiquette', style: 'margin-bottom:8px' }, 'Rédiger'), rediger),
    h('p', { class: 'note-col' }, nbSeg ? `${nbSeg} passages transcrits servent de matière. Claude et ChatGPT produisent une rédaction soignée et synthétique ; la rédaction locale pose la structure et cite fidèlement les paroles.` : 'La transcription est vide : le document se rédige à partir de la fiche et des notes, à compléter à la main.'),
    h('div', {}, h('div', { class: 'etiquette', style: 'margin-bottom:8px' }, 'Exporter'), exporter));

  const atelier = h('section', { class: 'atelier' });
  if (!doc) {
    atelier.append(h('div', { class: 'table-travail' }, h('div', { class: 'page page-vide' }, h('div', {},
      h('h3', {}, `${R.TYPES[S.type].nom} à rédiger`),
      h('p', {}, 'Choisissez un mode de rédaction dans la colonne de gauche. Le document s\'affiche ici, sur une page A4 modifiable.'),
      h('div', { class: 'sous-actions', style: 'justify-content:center' },
        h('button', { class: 'btn btn-plein', onclick: () => flux('claude') }, 'Avec Claude'),
        h('button', { class: 'btn btn-trait', onclick: redactionLocale }, 'Rédaction locale'))))));
  } else {
    const page = h('article', { class: 'page', id: 'page', contenteditable: 'true', spellcheck: 'true', lang: 'fr', html: doc.html });
    const maj = debounce(() => { doc.html = page.innerHTML; doc.updated = new Date().toISOString(); $('#infos-doc').textContent = 'Modifié à ' + nowHm(); toucher(); }, 500);
    page.addEventListener('input', maj);
    page.addEventListener('paste', (e) => {
      const html = e.clipboardData.getData('text/html');
      const txt = e.clipboardData.getData('text/plain');
      e.preventDefault();
      const ins = html ? R.nettoyerHtml(html) : (/(^|\n)(#{1,4} |\s*[-*] |\|)/.test(txt) ? R.mdVersHtml(txt) : esc(txt).replace(/\n/g, '<br>'));
      document.execCommand('insertHTML', false, ins);
    });
    atelier.append(barreOutils(page, doc), h('div', { class: 'table-travail' }, page));
  }
  root.append(h('div', { class: 'redaction' }, pupitre, atelier));
}

function barreOutils(page, doc) {
  const cmd = (c, v) => { page.focus(); document.execCommand(c, false, v); };
  const bloc = h('select', { 'aria-label': 'Style du paragraphe' },
    [['p', 'Paragraphe'], ['h2', 'Titre de section'], ['h3', 'Sous-titre'], ['h4', 'Intertitre']].map(([v, l]) => h('option', { value: v }, l)));
  bloc.addEventListener('change', () => { cmd('formatBlock', '<' + bloc.value + '>'); bloc.value = 'p'; });
  const b = (label, title, fn, html) => h('button', { class: 'btn-icone', title, onmousedown: (e) => e.preventDefault(), onclick: fn, html: html || label });
  const src = { local: 'rédaction locale', claude: 'rédigé avec Claude', chatgpt: 'rédigé avec ChatGPT' }[doc.source] || '';
  return h('div', { class: 'barre-outils' },
    b('', 'Annuler (Ctrl+Z)', () => cmd('undo'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>'),
    b('', 'Rétablir (Ctrl+Y)', () => cmd('redo'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/></svg>'),
    h('span', { class: 'sep' }), bloc, h('span', { class: 'sep' }),
    b('<b>G</b>', 'Gras (Ctrl+B)', () => cmd('bold')),
    b('<i>I</i>', 'Italique (Ctrl+I)', () => cmd('italic')),
    b('<u>S</u>', 'Souligné (Ctrl+U)', () => cmd('underline')),
    h('span', { class: 'sep' }),
    b('', 'Liste à puces', () => cmd('insertUnorderedList'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>'),
    b('', 'Liste numérotée', () => cmd('insertOrderedList'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M10 6h10M10 12h10M10 18h10M4 4.5h1.5V9M4 9h3M4 14.5c.5-.8 2.5-.8 2.5.5S4 17 4 18.5h3"/></svg>'),
    h('span', { class: 'sep' }),
    b('', 'Aligner à gauche', () => cmd('justifyLeft'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg>'),
    b('', 'Centrer', () => cmd('justifyCenter'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg>'),
    b('', 'Justifier', () => cmd('justifyFull'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 6h16M4 10h16M4 14h16M4 18h16"/></svg>'),
    h('span', { class: 'sep' }),
    b('', 'Insérer un tableau', () => insererTableau(page), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M10 4.5v15"/></svg>'),
    b('', 'Surligner « à compléter »', () => cmd('insertHTML', '<span class="a-completer">[à compléter]</span>&nbsp;'), '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 20h16"/><path d="M7 16l9.5-9.5a2 2 0 0 0-3-3L4 13v3z"/></svg>'),
    b('', 'Actualiser l\'en-tête et les signatures', () => actualiserCadre(page, doc), ICON.sceau),
    h('span', { class: 'infos-doc', id: 'infos-doc' }, src));
}

function insererTableau(page) {
  const l = h('input', { type: 'text', value: '4', inputmode: 'numeric' });
  const c = h('input', { type: 'text', value: '3', inputmode: 'numeric' });
  const sel = document.getSelection();
  const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  modal({
    title: 'Insérer un tableau',
    body: h('div', { class: 'grille' }, champ('Lignes', l, 'c3'), champ('Colonnes', c, 'c3')),
    actions: [{ label: 'Annuler' }, { label: 'Insérer', primary: true, onclick: () => {
      const nl = Math.min(40, Math.max(1, Number(l.value) || 3)), nc = Math.min(8, Math.max(1, Number(c.value) || 3));
      const html = `<table class="tableau"><thead><tr>${'<th>Titre</th>'.repeat(nc)}</tr></thead><tbody>${`<tr>${'<td><br></td>'.repeat(nc)}</tr>`.repeat(nl - 1)}</tbody></table><p><br></p>`;
      page.focus();
      if (range) { sel.removeAllRanges(); sel.addRange(range); }
      document.execCommand('insertHTML', false, html);
    } }],
  });
}

function actualiserCadre(page, doc) {
  const st = S.settings, s = S.cur;
  const tmp = h('div', { html: R.entete(st) + R.blocTitre(S.type, s) + R.blocFin(S.type, s, st) });
  const oldEnt = page.querySelector('table.entete');
  if (oldEnt) oldEnt.replaceWith(tmp.querySelector('table.entete'));
  else page.prepend(tmp.querySelector('table.entete'));
  const oldSig = page.querySelector('table.signatures');
  const oldFait = page.querySelector('p.fait-a');
  if (oldSig) oldSig.replaceWith(tmp.querySelector('table.signatures')); else page.append(tmp.querySelector('table.signatures'));
  if (oldFait) oldFait.replaceWith(tmp.querySelector('p.fait-a'));
  doc.html = page.innerHTML;
  toucher();
  toast('En-tête et signatures actualisés depuis les paramètres et la fiche.');
}

async function redactionLocale() {
  const s = S.cur;
  if (s.documents[S.type] && !(await confirmer('Remplacer le document', `Le ${R.TYPES[S.type].nom.toLowerCase()} existant est remplacé par une nouvelle rédaction locale.`, { ok: 'Remplacer', danger: true }))) return;
  s.documents[S.type] = { html: R.redactionLocale(S.type, s, S.settings), source: 'local', updated: new Date().toISOString() };
  toucher();
  rendreRedaction();
  toast('Document rédigé. Les zones surlignées restent à compléter.', 'ok', 5000);
}

const SITES = { claude: { nom: 'Claude', url: 'https://claude.ai/new' }, chatgpt: { nom: 'ChatGPT', url: 'https://chatgpt.com/' } };

async function flux(site, relecture = false) {
  const s = S.cur, type = S.type, nom = SITES[site].nom;
  const doc = docCourant();
  if (!relecture && !s.segments.length && !s.notes) {
    if (!(await confirmer('Transcription vide', 'La séance n\'a ni transcription ni notes. Le document reposera sur la seule fiche. Continuer ?', { ok: 'Continuer' }))) return;
  }
  const demande = relecture ? R.demandeRelecture(type, R.htmlVersTexte(doc.html)) : R.demande(type, s, S.settings);
  const copie = await copier(demande);
  const long = demande.length > 60000;
  const zone = h('div', { class: 'zone-collage', contenteditable: 'true', 'data-vide': `Collez ici la réponse de ${nom} (Ctrl+V). Utilisez de préférence son bouton « Copier ».` });
  zone.addEventListener('paste', (e) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const txt = e.clipboardData.getData('text/plain');
    zone.dataset.md = '';
    if (txt && /(^|\n)(#{1,4} |\*\*|\|)/.test(txt) && (!html || !/<h[1-4]|<table|<li/i.test(html))) {
      zone.dataset.md = txt;
      zone.innerHTML = R.mdVersHtml(txt);
    } else if (html) zone.innerHTML = R.nettoyerHtml(html);
    else { zone.dataset.md = txt; zone.innerHTML = R.mdVersHtml(txt); }
  });
  const body = h('ol', { class: 'etapes-ia' },
    h('li', {}, h('div', {},
      h('b', {}, copie ? 'La demande est copiée' : 'Copiez la demande'),
      h('p', {}, `${relecture ? 'Demande de relecture' : `Demande de rédaction du ${R.TYPES[type].nom.toLowerCase()}`} : ${demande.length.toLocaleString('fr-FR')} caractères, fiche et transcription comprises.${long ? ' La réunion est longue : si le site refuse le collage, enregistrez la demande en fichier et joignez-le à la conversation.' : ''}`),
      h('div', { class: 'rangee' },
        h('button', { class: 'btn btn-trait btn-petit', html: ICON.copie + 'Copier à nouveau', onclick: async () => { await copier(demande); toast('Demande copiée.', 'ok'); } }),
        h('button', { class: 'btn btn-nu btn-petit', html: ICON.telecharger + 'Enregistrer en fichier', onclick: () => enregistrer(nomFichier('Demande', 'txt'), 'Texte', 'txt', new TextEncoder().encode(demande)) })))),
    h('li', {}, h('div', {},
      h('b', {}, `Ouvrez ${nom} et collez`),
      h('p', {}, `Dans ${nom}, collez la demande avec Ctrl+V puis envoyez. Attendez la réponse complète.`),
      h('div', { class: 'rangee' }, h('button', { class: 'btn btn-plein btn-petit', html: ICON.externe + `Ouvrir ${nom}`, onclick: () => api.openUrl(SITES[site].url).catch((e) => toast('Ouverture impossible : ' + e.code, 'erreur')) })))),
    h('li', {}, h('div', {},
      h('b', {}, 'Rapportez la réponse'),
      h('p', {}, 'Copiez la réponse et collez-la ci-dessous. Greffier pose l\'en-tête, le titre, la formule finale et les signatures.'),
      zone)));
  modal({
    title: relecture ? `Relecture par ${nom}` : `${R.TYPES[type].nom} avec ${nom}`,
    body, wide: true,
    actions: [{ label: 'Fermer' }, { label: 'Insérer dans le document', primary: true, onclick: async () => {
      const corps = zone.dataset.md ? R.mdVersHtml(zone.dataset.md) : R.nettoyerHtml(zone.innerHTML);
      if (!corps.replace(/<[^>]+>/g, '').trim()) { toast('Collez d\'abord la réponse.', 'erreur'); return false; }
      if (s.documents[type] && !relecture && !(await confirmer('Remplacer le document', `Le ${R.TYPES[type].nom.toLowerCase()} existant est remplacé.`, { ok: 'Remplacer', danger: true }))) return false;
      s.documents[type] = { html: R.assembler(type, s, S.settings, corps), source: site, updated: new Date().toISOString() };
      toucher();
      rendreRedaction();
      toast('Document inséré. Relisez-le et complétez les zones surlignées.', 'ok', 5000);
    } }],
  });
}

async function exporterWord() {
  const doc = docCourant();
  if (!doc) return;
  const page = $('#page');
  if (page) doc.html = page.innerHTML;
  const bytes = htmlVersDocx(doc.html, { police: S.settings.police || 'Cambria', titre: R.TYPES[S.type].nom, organisation: S.settings.organisation || '' });
  await enregistrer(nomFichier(R.TYPES[S.type].nom, 'docx'), 'Document Word', 'docx', bytes);
}

function imprimer() {
  if (S.vue !== 'redaction' || !docCourant()) {
    if (S.cur && S.cur.documents[S.type]) allerVue('redaction');
    else return toast('Ouvrez un document rédigé pour l\'imprimer.');
  }
  $('#vue-redaction').classList.add('vue-imprimee');
  toast('Choisissez « Enregistrer au format PDF » ou « Microsoft Print to PDF » pour obtenir un PDF.', 'info', 6000);
  setTimeout(() => { window.print(); $('#vue-redaction').classList.remove('vue-imprimee'); }, 250);
}

async function copierDoc() {
  const page = $('#page');
  if (!page) return;
  const ok = await copier(R.htmlVersTexte(page.innerHTML), page.innerHTML);
  toast(ok ? 'Document copié : collez-le dans Word, un courriel ou WhatsApp.' : 'Copie impossible.', ok ? 'ok' : 'erreur');
}

// ---------- Paramètres ----------

function ouvrirReglages(onglet = 'organisation') {
  const st = { ...S.settings };
  const nav = h('nav');
  const panneau = h('div', { class: 'panneau' });
  const ONGLETS = [['organisation', 'Organisation'], ['documents', 'Documents'], ['transcription', 'Transcription'], ['securite', 'Sécurité et sauvegarde'], ['apropos', 'À propos']];
  const inp = (k, ph = '') => { const i = h('input', { value: st[k] || '', placeholder: ph }); i.addEventListener('input', () => (st[k] = i.value)); return i; };
  const rendre = (o) => {
    $$('button', nav).forEach((b) => b.classList.toggle('actif', b.dataset.o === o));
    panneau.innerHTML = '';
    if (o === 'organisation') {
      const apercu = h('div', { class: 'logo-apercu' }, st.logo ? h('img', { src: st.logo, alt: 'Logo' }) : h('span', { style: 'font-size:12px;color:var(--encre-3)' }, 'Aucun logo'));
      panneau.append(
        champ('Nom de l\'organisation', inp('organisation', 'Paroisse Saint-Augustin de Yamoussoukro'), '', 'En tête de chaque document.'),
        champ('Ligne secondaire', inp('sousTitre', 'Diocèse de Yamoussoukro'), ''),
        champ('Adresse', inp('adresse', 'BP 000 Yamoussoukro'), ''),
        champ('Contact', inp('contact', 'Téléphone, courriel'), ''),
        champ('Ville (formule « Fait à »)', inp('ville', 'Yamoussoukro'), ''),
        h('div', { class: 'champ' }, h('span', {}, 'Logo'), h('div', { style: 'display:flex;gap:12px;align-items:center' }, apercu,
          h('button', { class: 'btn btn-trait btn-petit', onclick: async () => {
            try {
              const b = await api.pickImage();
              if (!b) return;
              const type = b[0] === 0x89 ? 'image/png' : 'image/jpeg';
              const url = await reduireImage(new Blob([b], { type }));
              st.logo = url.data; st.logoW = url.w; st.logoH = url.h;
              rendre('organisation');
            } catch (e) { toast('Image refusée : ' + (e.code || e.message), 'erreur'); }
          } }, 'Choisir une image'),
          st.logo ? h('button', { class: 'btn btn-nu btn-petit', onclick: () => { st.logo = ''; rendre('organisation'); } }, 'Retirer') : null)));
    } else if (o === 'documents') {
      const pol = h('select', {}, ['Cambria', 'Garamond', 'Book Antiqua', 'Times New Roman', 'Georgia', 'Calibri'].map((p) => h('option', { value: p, selected: (st.police || 'Cambria') === p }, p)));
      pol.addEventListener('change', () => (st.police = pol.value));
      panneau.append(
        champ('Police des documents Word', pol, '', 'Police installée sur tous les ordinateurs Windows avec Office.'),
        champ('Qualité du président', inp('titrePresident', 'Le Président de séance'), '', 'Exemple : « Le Curé, Président du Conseil ».'),
        champ('Qualité du secrétaire', inp('titreSecretaire', 'Le Secrétaire de séance'), ''));
    } else if (o === 'transcription') {
      const box = h('div', { class: 'modeles' });
      for (const m of MODELES) {
        const r = h('input', { type: 'radio', name: 'mod', value: m.id, checked: (st.modele || MODELES[1].id) === m.id });
        r.addEventListener('change', () => (st.modele = m.id));
        const em = h('em', {}, m.taille);
        const lab = h('label', { class: 'modele' }, r, h('b', {}, m.nom), em, h('span', {}, m.note));
        moteur.installe(m.id).then((ok) => { if (ok) { lab.classList.add('installe'); em.textContent = 'installé'; } });
        box.append(lab);
      }
      const acc = h('select', {}, [['auto', 'Automatique (carte graphique si possible)'], ['webgpu', 'Carte graphique'], ['wasm', 'Processeur seul']].map(([v, l]) => h('option', { value: v, selected: (st.acceleration || 'auto') === v }, l)));
      acc.addEventListener('change', () => (st.acceleration = acc.value));
      panneau.append(h('div', { class: 'champ' }, h('span', {}, 'Modèle de transcription'), box, h('small', {}, 'Le modèle se télécharge une seule fois, au premier usage, puis Greffier transcrit sans Internet. L\'audio ne quitte jamais l\'ordinateur.')),
        champ('Calcul', acc, ''));
      if (webSpeechDisponible()) {
        const md = h('select', {}, [['whisper', 'Whisper, hors ligne'], ['navigateur', 'Reconnaissance du navigateur, en ligne']].map(([v, l]) => h('option', { value: v, selected: (st.moteurDirect || 'whisper') === v }, l)));
        md.addEventListener('change', () => (st.moteurDirect = md.value));
        panneau.append(champ('Transcription en direct', md, '', 'La reconnaissance du navigateur envoie le son à un service en ligne.'));
      }
    } else if (o === 'securite') {
      const vm = h('select', {}, [[0, 'Jamais'], [5, 'Après 5 minutes'], [15, 'Après 15 minutes'], [30, 'Après 30 minutes'], [60, 'Après 1 heure']].map(([v, l]) => h('option', { value: v, selected: Number(st.verrouMin ?? 15) === v }, l)));
      vm.addEventListener('change', () => (st.verrouMin = Number(vm.value)));
      panneau.append(
        champ('Verrouillage automatique', vm, '', 'Jamais pendant un enregistrement ou une transcription.'),
        h('div', { class: 'champ' }, h('span', {}, 'Code d\'accès'), h('div', {}, h('button', { class: 'btn btn-trait btn-petit', onclick: changerCode }, 'Changer le code'))),
        h('div', { class: 'champ' }, h('span', {}, 'Sauvegardes'),
          h('small', {}, IS_TAURI ? 'Une copie chiffrée de la base se fait chaque jour à l\'ouverture ; les 60 dernières sont gardées. Les fichiers audio restent dans le dossier de Greffier.' : 'Version navigateur : la sauvegarde produit un fichier JSON.'),
          h('div', { class: 'sous-actions' },
            h('button', { class: 'btn btn-trait btn-petit', onclick: sauvegarderBase }, 'Sauvegarder sur une clé USB'),
            h('button', { class: 'btn btn-trait btn-petit', onclick: restaurerBase }, 'Restaurer'),
            IS_TAURI ? h('button', { class: 'btn btn-nu btn-petit', onclick: () => api.openBackups() }, 'Dossier des sauvegardes') : null)));
    } else {
      panneau.append(blocApropos());
    }
  };
  for (const [k, l] of ONGLETS) nav.append(h('button', { dataset: { o: k }, onclick: () => rendre(k) }, l));
  rendre(onglet);
  modal({
    title: 'Paramètres', wide: true, body: h('div', { class: 'reglages' }, nav, panneau),
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', primary: true, onclick: async () => {
      try {
        await api.settingsSet(st);
        S.settings = st;
        majBandeau();
        toast('Paramètres enregistrés.', 'ok');
      } catch (e) { toast('Enregistrement impossible : ' + e.code, 'erreur'); return false; }
    } }],
  });
}

function reduireImage(blob) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const max = 360, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      res({ data: c.toDataURL('image/png'), w: c.width, h: c.height });
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error('image illisible'));
    img.src = URL.createObjectURL(blob);
  });
}

function changerCode() {
  const a = h('input', { type: 'password', placeholder: 'Code actuel', autofocus: true });
  const b = h('input', { type: 'password', placeholder: 'Nouveau code (4 caractères au moins)' });
  const c = h('input', { type: 'password', placeholder: 'Confirmer le nouveau code' });
  modal({
    title: 'Changer le code d\'accès', body: h('div', { style: 'display:flex;flex-direction:column;gap:10px' }, a, b, c),
    actions: [{ label: 'Annuler' }, { label: 'Changer', primary: true, onclick: async () => {
      if (b.value.length < 4) { toast('Le nouveau code compte au moins quatre caractères.', 'erreur'); return false; }
      if (b.value !== c.value) { toast('Les deux nouveaux codes diffèrent.', 'erreur'); return false; }
      try { await api.changeCode(a.value, b.value); toast('Code changé. La base est rechiffrée.', 'ok'); }
      catch (e) { toast(e.code === 'CODE' ? 'Code actuel incorrect.' : 'Changement impossible : ' + e.code, 'erreur'); return false; }
    } }],
  });
}

async function sauvegarderBase() {
  try { await sauver.flush(); const r = await api.backupTo(); if (r) toast('Sauvegarde enregistrée : ' + r, 'ok', 6000); }
  catch (e) { toast('Sauvegarde impossible : ' + e.code, 'erreur'); }
}

async function restaurerBase() {
  if (S.rec || S.job) return toast('Terminez d\'abord l\'opération audio en cours.', 'erreur');
  if (!(await confirmer('Restaurer une sauvegarde', 'La base actuelle est remplacée par la sauvegarde choisie. Une copie de la base actuelle est faite avant le remplacement. Votre code actuel reste valable après la restauration.', { ok: 'Choisir la sauvegarde', danger: true }))) return;
  const fin = async (r) => {
    if (!r) return;
    S.cur = null;
    S.settings = await api.settingsGet();
    await chargerListe();
    afficherAccueil();
    $('#modal-root').innerHTML = '';
    toast('Sauvegarde restaurée.', 'ok');
  };
  try {
    await fin(await api.restoreFrom());
  } catch (e) {
    if (e.code !== 'CODE_SAUVEGARDE') return toast('Restauration impossible : ' + e.code, 'erreur', 7000);
    const inp = h('input', { type: 'password', placeholder: 'Code de la sauvegarde', autofocus: true });
    modal({
      title: 'Code de la sauvegarde',
      body: h('div', {}, h('p', { class: 'texte-modal' }, 'Cette sauvegarde a été faite avec un autre code, ou sur un autre ordinateur. Tapez le code en vigueur au moment de la sauvegarde. Après restauration, votre code actuel reste valable.'), inp),
      actions: [{ label: 'Annuler' }, { label: 'Restaurer', primary: true, onclick: async () => {
        try { await fin(await api.restoreFrom(inp.value, true)); }
        catch (e2) { toast(e2.code === 'CODE_SAUVEGARDE' ? 'Code incorrect pour cette sauvegarde.' : 'Restauration impossible : ' + e2.code, 'erreur', 6000); return false; }
      } }],
    });
  }
}

function blocApropos() {
  return h('div', { class: 'apropos' },
    h('svg', { html: '<use href="#sceau"/>' }),
    h('h3', {}, 'Greffier'),
    h('p', {}, `Version ${VERSION}`),
    h('p', {}, 'Enregistrement de réunion, transcription hors ligne, comptes rendus, procès-verbaux et rapports.'),
    h('p', { style: 'margin-top:16px' }, 'Conception et maintenance : P. Bendé André'),
    h('p', {}, 'netweb@gmail.com'),
    h('p', { style: 'margin-top:16px;font-size:12px;color:var(--encre-3)' }, 'Transcription : modèles Whisper (OpenAI, licence MIT) exécutés par Transformers.js et ONNX Runtime. Polices : Newsreader et IBM Plex (licence OFL).'));
}

function ouvrirApropos() { modal({ title: 'À propos', body: blocApropos(), actions: [{ label: 'Fermer', primary: true }] }); }

function ouvrirGuide() {
  const doc = new DOMParser().parseFromString(`<article>${GUIDE}</article>`, 'text/html').body.firstChild;
  const nav = h('nav', {}, [...doc.querySelectorAll('h3')].map((t, i) => { t.id = 'g' + i; return h('a', { href: '#g' + i, onclick: (e) => { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); } }, t.textContent); }));
  modal({ title: 'Guide d\'utilisation', wide: true, body: h('div', { class: 'guide' }, nav, doc) });
}

// ---------- Thème ----------

function appliquerTheme() {}
function majIconeTheme() {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  $('#btn-theme').innerHTML = dark ? ICON.soleil : ICON.lune;
}
function basculerTheme() {
  const dark = document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('greffier-theme', document.documentElement.dataset.theme); } catch {}
  majIconeTheme();
}

// ---------- Quitter ----------

async function quitter() {
  if (S.rec) {
    if (!(await confirmer('Enregistrement en cours', 'Arrêter l\'enregistrement, le conserver et quitter Greffier ?', { ok: 'Arrêter et quitter', danger: true }))) return;
    await arreterEnregistrement();
  } else if (S.job) {
    if (!(await confirmer('Transcription en cours', 'La transcription s\'arrête ; elle se reprend à la prochaine ouverture. Quitter ?', { ok: 'Quitter', danger: true }))) return;
    S.job.cancel = true;
  }
  await sauver.flush();
  api.quit();
}

// ---------- Événements globaux ----------

function bindGlobal() {
  $('#form-verrou').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('#form-verrou').dataset.mode === 'creation') creerCoffre(); else essaiOuverture(true);
  });
  $('#code').addEventListener('input', () => {
    if ($('#form-verrou').dataset.mode !== 'ouverture') return;
    msgVerrou('');
    if ($('#code').value.length >= 4) { essaiDiffere(); erreurDifferee(); }
  });
  $('#btn-nouvelle-rec').onclick = () => creerSeance('rec');
  $('#btn-nouvelle-imp').onclick = () => creerSeance('imp');
  $('#porte-rec').onclick = () => creerSeance('rec');
  $('#porte-imp').onclick = () => creerSeance('imp');
  $('#btn-reglages').onclick = () => ouvrirReglages();
  $('#btn-bandeau-org').onclick = () => ouvrirReglages('organisation');
  $('#btn-guide').onclick = ouvrirGuide;
  $('#btn-theme').onclick = basculerTheme;
  $('#btn-verrou').onclick = verrouiller;
  $('#filtre').addEventListener('input', rendreListe);
  $('#s-titre').addEventListener('input', (e) => { S.cur.titre = e.target.value; toucher(); });
  $('#btn-suppr-seance').onclick = async () => {
    if (S.rec || S.job) return toast('Une opération audio est en cours.', 'erreur');
    if (!(await confirmer('Supprimer la séance', `« ${S.cur.titre || 'Séance sans titre'} » est supprimée avec son audio, sa transcription et ses documents. Cette action est définitive.`, { ok: 'Supprimer', danger: true }))) return;
    await api.remove(S.cur.id);
    S.cur = null;
    await chargerListe();
    afficherAccueil();
    toast('Séance supprimée.');
  };
  $$('#etapes button').forEach((b) => (b.onclick = () => allerVue(b.dataset.vue)));

  ['mousemove', 'keydown', 'mousedown', 'wheel'].forEach((ev) => document.addEventListener(ev, () => (S.lastActivity = Date.now()), { passive: true }));

  document.addEventListener('keydown', (e) => {
    const inField = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    if (e.key === 'F1') { e.preventDefault(); ouvrirGuide(); return; }
    if (!IS_TAURI && (e.ctrlKey || e.metaKey)) {
      const k = e.key.toLowerCase();
      if (k === 'n' && !$('#app').hidden) { e.preventDefault(); creerSeance('rec'); }
      else if (k === 'o' && !$('#app').hidden) { e.preventDefault(); creerSeance('imp'); }
      else if (k === 'l' && !$('#app').hidden) { e.preventDefault(); verrouiller(); }
      else if (k === 'p' && S.cur && docCourant()) { e.preventDefault(); imprimer(); }
    }
    if (inField || e.ctrlKey || e.metaKey || e.altKey || !S.rec || $('#modal-root').children.length) return;
    if (/^[1-9]$/.test(e.key)) { const n = nomsOrateurs()[Number(e.key) - 1]; if (n) { e.preventDefault(); choisirOrateur(n); } }
    else if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); changerPoint(S.pointIdx + 1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); changerPoint(S.pointIdx - 1); }
    else {
      const m = MARQUES.find((x) => x.touche.toLowerCase() === e.key.toLowerCase());
      if (m) { e.preventDefault(); marquer(m.type); }
      else if (e.key === ' ') { e.preventDefault(); basculerPause(); }
    }
  });

  window.addEventListener('beforeunload', () => { sauver.flush(); });

  window.__greffierMenu = (id) => {
    const ouvert = !$('#app').hidden;
    if (id === 'quitter') return quitter();
    if (!ouvert && !['guide', 'apropos', 'theme'].includes(id)) return;
    ({
      nouvelle: () => creerSeance('rec'),
      importer: () => (S.cur && !S.cur.audio && !S.cur.segments.length ? importerAudio() : creerSeance('imp')),
      sauvegarder: sauvegarderBase,
      restaurer: restaurerBase,
      'dossier-sauvegardes': () => api.openBackups(),
      imprimer,
      verrouiller,
      parametres: () => ouvrirReglages(),
      theme: basculerTheme,
      guide: ouvrirGuide,
      apropos: ouvrirApropos,
    }[id] || (() => {}))();
  };
}

init().catch((e) => {
  console.error(e);
  document.body.innerHTML = `<p style="padding:40px;font-family:sans-serif">Greffier n'a pas pu démarrer : ${esc(e.message || e)}</p>`;
});

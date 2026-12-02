// Rédaction des documents : en-tête, rédaction locale, demandes pour Claude ou ChatGPT, Markdown.
import { esc, dateLongue, dateEnLettres, heureEnLettres, heureTexte, tc, todayIso } from './util.js';

export const TYPES = {
  cr: { nom: 'Compte rendu', titre: 'COMPTE RENDU', resume: 'Synthèse des échanges, décisions et actions à mener.' },
  pv: { nom: 'Procès-verbal', titre: 'PROCÈS-VERBAL', resume: 'Acte officiel : formules d\'usage, décisions numérotées, signatures.' },
  rapport: { nom: 'Rapport', titre: 'RAPPORT', resume: 'Analyse détaillée, constats et recommandations.' },
};

const AC = '<span class="a-completer">[à compléter]</span>';
const v = (x) => (x && String(x).trim() ? esc(x) : AC);

/** « le Conseil » → « du Conseil » ; « la Commission » → « de la Commission ». */
export function deLInstance(inst) {
  const s = (inst || '').trim();
  if (!s) return '';
  if (/^le /i.test(s)) return 'du ' + s.slice(3);
  if (/^les /i.test(s)) return 'des ' + s.slice(4);
  if (/^la /i.test(s)) return 'de la ' + s.slice(3);
  if (/^l['’]/i.test(s)) return 'de l’' + s.slice(2);
  return 'de ' + s;
}

/** « la salle paroissiale » → « à la salle paroissiale » ; « le presbytère » → « au presbytère ». */
export function aLieu(lieu) {
  const s = (lieu || '').trim();
  if (!s) return '';
  if (/^(à|au|aux|dans|en|chez|sur)\s/i.test(s)) return s;
  if (/^le /i.test(s)) return 'au ' + s.slice(3);
  if (/^les /i.test(s)) return 'aux ' + s.slice(4);
  return 'à ' + s;
}

export function sansArticle(inst) {
  return (inst || '').trim().replace(/^(le|la|les) /i, '').replace(/^l['’]/i, '');
}

export function participantsPar(s, statut) {
  return (s.participants || []).filter((p) => p.nom && p.statut === statut);
}

const nomQualite = (p) => esc(p.nom) + (p.qualite ? `, ${esc(p.qualite)}` : '');

/** Segments regroupés en interventions (même orateur, même point, à la suite). */
export function interventions(segs) {
  const out = [];
  for (const g of segs) {
    if (!g.texte || !g.texte.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.orateur === (g.orateur || '') && last.point === g.point && !g.tag && !last.tag) {
      last.texte += ' ' + g.texte.trim();
      last.t1 = g.t1;
    } else out.push({ orateur: g.orateur || '', point: g.point, texte: g.texte.trim(), t0: g.t0, t1: g.t1, tag: g.tag || null });
  }
  return out;
}

/** Points de l'ordre du jour avec leurs segments ; index -1 pour ce qui précède le premier point. */
export function parPoint(s) {
  const odj = (s.odj || []).filter((p) => p.titre && p.titre.trim());
  const groups = new Map();
  for (const g of s.segments || []) {
    const k = Number.isInteger(g.point) && g.point >= 0 && g.point < odj.length ? g.point : -1;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(g);
  }
  return { odj, groups };
}

export function entete(st) {
  const logo = st.logo ? `<td class="entete-logo"><img src="${st.logo}" alt="" data-w="${st.logoW || 0}" data-h="${st.logoH || 0}"></td>` : '';
  const lignes = [
    st.organisation ? `<p class="entete-org">${esc(st.organisation)}</p>` : `<p class="entete-org">${AC}</p>`,
    st.sousTitre ? `<p class="entete-sous">${esc(st.sousTitre)}</p>` : '',
    st.adresse || st.contact ? `<p class="entete-adr">${esc([st.adresse, st.contact].filter(Boolean).join('  ·  '))}</p>` : '',
  ].join('');
  return `<table class="entete"><tbody><tr>${logo}<td class="entete-texte">${lignes}</td></tr></tbody></table>`;
}

export function blocTitre(type, s) {
  const nature = s.nature ? ` ${esc(s.nature)}` : '';
  const inst = s.instance ? ` ${esc(deLInstance(s.instance))}` : '';
  const date = s.date ? ` du ${esc(dateLongue(s.date))}` : '';
  const sous = type === 'rapport'
    ? `${esc(s.titre || 'Réunion')}${inst ? ',' + inst : ''}${date}`
    : `de la séance${nature}${inst}${date}`;
  return `<h1 class="doc-titre">${TYPES[type].titre}</h1><p class="doc-sous-titre">${sous}</p>${s.titre && type !== 'rapport' ? `<p class="doc-objet">${esc(s.titre)}</p>` : ''}`;
}

export function blocFin(type, s, st) {
  const ville = st.ville ? esc(st.ville) : AC;
  const fait = `<p class="fait-a">Fait à ${ville}, le ${esc(dateLongue(todayIso()).replace(/^\S+ /, ''))}</p>`;
  const sec = st.titreSecretaire || 'Le Secrétaire de séance';
  const pres = st.titrePresident || 'Le Président de séance';
  if (type === 'rapport') {
    return fait + `<table class="signatures"><tbody><tr><td></td><td><p class="sig-qualite">Le Rapporteur</p><p class="sig-espace"></p><p class="sig-nom">${v(s.secretaire)}</p></td></tr></tbody></table>`;
  }
  return fait + `<table class="signatures"><tbody><tr><td><p class="sig-qualite">${esc(sec)}</p><p class="sig-espace"></p><p class="sig-nom">${v(s.secretaire)}</p></td><td><p class="sig-qualite">${esc(pres)}</p><p class="sig-espace"></p><p class="sig-nom">${v(s.president)}</p></td></tr></tbody></table>`;
}

function listeNoms(arr) {
  return arr.length ? `<ul>${arr.map((p) => `<li>${nomQualite(p)}</li>`).join('')}</ul>` : '';
}

function blocPresences(s, formel) {
  const pr = participantsPar(s, 'present'), ex = participantsPar(s, 'excuse'), ab = participantsPar(s, 'absent'), inv = participantsPar(s, 'invite');
  let h = '';
  if (formel) {
    h += pr.length ? `<p><strong>Étaient présents :</strong></p>${listeNoms(pr)}` : `<p><strong>Étaient présents :</strong> ${AC}</p>`;
    if (ex.length) h += `<p><strong>Étaient excusés :</strong></p>${listeNoms(ex)}`;
    if (ab.length) h += `<p><strong>Étaient absents :</strong></p>${listeNoms(ab)}`;
    if (inv.length) h += `<p><strong>Assistaient également à la séance :</strong></p>${listeNoms(inv)}`;
    const membres = pr.length + ex.length + ab.length;
    if (membres) h += `<p>Membres présents : ${pr.length} sur ${membres}.</p>`;
  } else {
    const ligne = (lbl, arr) => (arr.length ? `<p><strong>${lbl} :</strong> ${arr.map(nomQualite).join(' ; ')}.</p>` : '');
    h += ligne('Présents', pr) || `<p><strong>Présents :</strong> ${AC}</p>`;
    h += ligne('Excusés', ex) + ligne('Absents', ab) + ligne('Invités', inv);
  }
  return h;
}

function blocOdj(odj) {
  return odj.length ? `<ol>${odj.map((p) => `<li>${esc(p.titre)}</li>`).join('')}</ol>` : `<p>${AC}</p>`;
}

function texteIntervention(it) {
  const qui = it.orateur ? `<strong>${esc(it.orateur)}</strong> : ` : '';
  return `${qui}${esc(it.texte)}`;
}

/** Rédaction locale, sans Internet : structure complète et paroles fidèles, à reprendre à la main. */
export function redactionLocale(type, s, st) {
  const { odj, groups } = parPoint(s);
  const segsAll = s.segments || [];
  const decisions = segsAll.filter((g) => g.tag === 'decision');
  const actions = segsAll.filter((g) => g.tag === 'action');
  const votes = segsAll.filter((g) => g.tag === 'vote');
  const notes = segsAll.filter((g) => g.tag === 'note');
  let nDec = 0;
  const numDec = new Map(decisions.map((d) => [d.id, ++nDec]));
  const parts = [entete(st), blocTitre(type, s)];

  const sectionPoint = (titre, segs, niveau = 'h3') => {
    const its = interventions(segs);
    let h = `<${niveau}>${titre}</${niveau}>`;
    if (!its.length) return h + `<p>${AC}</p>`;
    if (type === 'cr') h += `<ul>${its.filter((i) => !i.tag).map((i) => `<li>${texteIntervention(i)}</li>`).join('')}</ul>`;
    else h += its.filter((i) => !i.tag).map((i) => `<p>${texteIntervention(i)}</p>`).join('');
    for (const i of its.filter((x) => x.tag)) {
      const seg = segs.find((g) => g.t0 === i.t0);
      if (i.tag === 'decision') h += `<p class="decision"><strong>Décision n° ${numDec.get(seg?.id) || ''} :</strong> ${esc(i.texte)}</p>`;
      else if (i.tag === 'vote') h += `<p class="vote"><strong>Vote :</strong> ${esc(i.texte)}</p>`;
      else if (i.tag === 'action') h += `<p class="action"><strong>Action :</strong> ${esc(i.texte)}${i.orateur ? ` (${esc(i.orateur)})` : ''}</p>`;
      else h += `<p><strong>À retenir :</strong> ${esc(i.texte)}</p>`;
    }
    return h;
  };

  const deroulement = () => {
    let h = '';
    if (groups.has(-1)) h += sectionPoint(odj.length ? 'Ouverture de la séance' : 'Délibérations', groups.get(-1));
    odj.forEach((p, i) => { h += sectionPoint(`Point ${i + 1} : ${esc(p.titre)}`, groups.get(i) || []); });
    if (!segsAll.length) h += `<p>${AC}</p>`;
    return h;
  };

  const tableActions = () => (actions.length
    ? `<table class="tableau"><thead><tr><th>N°</th><th>Action</th><th>Responsable</th><th>Échéance</th></tr></thead><tbody>${actions.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.texte)}</td><td>${a.orateur ? esc(a.orateur) : AC}</td><td>${AC}</td></tr>`).join('')}</tbody></table>`
    : '<p>Aucune action marquée pendant la séance.</p>');

  if (type === 'pv') {
    const lieu = s.lieu ? `, ${esc(aLieu(s.lieu))},` : '';
    const inst = s.instance ? esc(deLInstance(s.instance)) : AC;
    parts.push(`<p class="ouverture">${s.date ? esc(dateEnLettres(s.date)) : AC}, à ${s.debut ? esc(heureEnLettres(s.debut)) : AC}${lieu} s'est tenue la séance${s.nature ? ' ' + esc(s.nature) : ''} ${inst}, sous la présidence de ${v(s.president)}.</p>`);
    parts.push(blocPresences(s, true));
    parts.push(`<p><strong>Secrétaire de séance :</strong> ${v(s.secretaire)}.</p>`);
    parts.push('<h2>Ordre du jour</h2>', blocOdj(odj));
    parts.push('<h2>Délibérations</h2>', deroulement());
    if (decisions.length) {
      parts.push('<h2>Récapitulatif des décisions</h2>');
      parts.push(`<table class="tableau"><thead><tr><th>N°</th><th>Décision</th></tr></thead><tbody>${decisions.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.texte)}</td></tr>`).join('')}</tbody></table>`);
    }
    if (votes.length && !decisions.length) parts.push('<h2>Votes</h2>', `<ul>${votes.map((x) => `<li>${esc(x.texte)}</li>`).join('')}</ul>`);
    parts.push(`<p class="cloture">L'ordre du jour étant épuisé, la séance est levée à ${s.fin ? esc(heureEnLettres(s.fin)) : AC}.</p>`);
  } else if (type === 'cr') {
    const pr = participantsPar(s, 'present'), ex = participantsPar(s, 'excuse'), ab = participantsPar(s, 'absent'), inv = participantsPar(s, 'invite');
    const corps = [];
    corps.push('<h2>Informations sur la réunion</h2>');
    corps.push('<h3>Date, lieu et horaires</h3>');
    corps.push(`<table class="tableau tableau-infos"><tbody>
      <tr><th>Date</th><td>${s.date ? esc(dateLongue(s.date)) : AC}</td></tr>
      <tr><th>Lieu</th><td>${v(s.lieu)}</td></tr>
      <tr><th>Horaires</th><td>${s.debut ? esc(heureTexte(s.debut)) : AC} à ${s.fin ? esc(heureTexte(s.fin)) : AC}</td></tr></tbody></table>`);
    corps.push('<h3>Présidence et secrétariat</h3>', `<p>Présidence : ${v(s.president)}. Secrétariat : ${v(s.secretaire)}.</p>`);
    corps.push('<h2>Participants</h2>');
    corps.push('<h3>Membres présents</h3>', pr.length ? listeNoms(pr) : `<p>${AC}</p>`);
    if (ex.length || ab.length) corps.push('<h3>Membres excusés ou absents</h3>', listeNoms([...ex.map((p) => ({ ...p, qualite: [p.qualite, 'excusé'].filter(Boolean).join(', ') })), ...ab.map((p) => ({ ...p, qualite: [p.qualite, 'absent'].filter(Boolean).join(', ') }))]));
    if (inv.length) corps.push('<h3>Invités</h3>', listeNoms(inv));
    corps.push('<h2>Ordre du jour</h2>', blocOdj(odj));
    corps.push('<h2>Déroulement des échanges</h2>', deroulement());
    corps.push('<h2>Décisions prises</h2>', decisions.length ? `<ol>${decisions.map((d) => `<li>${esc(d.texte)}</li>`).join('')}</ol>` : `<p>${AC}</p>`);
    corps.push('<h2>Actions à mener</h2>', tableActions());
    if (notes.length) corps.push('<h2>Points à retenir</h2>', `<ul>${notes.map((n) => `<li>${esc(n.texte)}</li>`).join('')}</ul>`);
    parts.push(numeroter(corps.join('\n')));
  } else {
    parts.push('<h2>1. Contexte et objet</h2>');
    parts.push(`<p>La réunion ${s.instance ? esc(deLInstance(s.instance)) : ''} s'est tenue ${s.date ? 'le ' + esc(dateLongue(s.date)) : AC}${s.lieu ? ' ' + esc(aLieu(s.lieu)) : ''}, de ${s.debut ? esc(heureTexte(s.debut)) : AC} à ${s.fin ? esc(heureTexte(s.fin)) : AC}, sous la présidence de ${v(s.president)}.</p>`);
    parts.push(s.notes ? `<p>${esc(s.notes).replace(/\n+/g, '</p><p>')}</p>` : `<p>${AC}</p>`);
    parts.push('<h2>2. Participants</h2>', blocPresences(s, false));
    parts.push('<h2>3. Déroulement</h2>', deroulement().replace(/<h3>/g, '<h3>').replace(/Point (\d+) :/g, '3.$1. '));
    parts.push('<h2>4. Constats et décisions</h2>');
    parts.push(decisions.length || notes.length ? `<ul>${[...decisions, ...notes].sort((a, b) => a.t0 - b.t0).map((d) => `<li>${esc(d.texte)}</li>`).join('')}</ul>` : `<p>${AC}</p>`);
    parts.push('<h2>5. Recommandations</h2>', actions.length ? `<ol>${actions.map((a) => `<li>${esc(a.texte)}${a.orateur ? ` (${esc(a.orateur)})` : ''}</li>`).join('')}</ol>` : `<p>${AC}</p>`);
    parts.push('<h2>6. Conclusion</h2>', `<p>${AC}</p>`);
    const debut = 2;
    parts.splice(debut, parts.length - debut, numeroter(parts.slice(debut).join('\n')));
  }
  parts.push(blocFin(type, s, st));
  return parts.join('\n');
}

/** Assemble un document à partir d'un corps rédigé ailleurs (Claude, ChatGPT). */
export function assembler(type, s, st, corpsHtml) {
  const corps = type === 'pv' ? corpsHtml : numeroter(corpsHtml);
  return [entete(st), blocTitre(type, s), corps, blocFin(type, s, st)].join('\n');
}

// Préfixes déjà présents : « 1. », « 2.3 », « IV. », « A) », « Point 2 : ».
const PREFIXE = /^\s*(?:\d+(?:[.)]\d*)+|[IVXLC]+[.)]|[A-Z][.)])\s+|^\s*point\s+\d+\s*[:.\-]\s*/i;

/** Numérote les titres (1.), sous-titres (1.1) et intertitres (1.1.1) d'un corps de document. */
export function numeroter(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const n = [0, 0, 0];
  for (const el of doc.body.querySelectorAll('h2, h3, h4')) {
    const lvl = { H2: 0, H3: 1, H4: 2 }[el.tagName];
    n[lvl]++;
    for (let k = lvl + 1; k < 3; k++) n[k] = 0;
    for (let k = 0; k < lvl; k++) if (!n[k]) n[k] = 1;
    let t = el.textContent.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 3 && PREFIXE.test(t); i++) t = t.replace(PREFIXE, '').trim();
    const num = lvl === 0 ? `${n[0]}.` : n.slice(0, lvl + 1).join('.');
    el.textContent = `${num} ${t}`;
  }
  return doc.body.innerHTML;
}

// ---------- Demandes pour Claude ou ChatGPT ----------

export function transcriptionTexte(s, { tags = true } = {}) {
  const { odj } = parPoint(s);
  const lignes = [];
  let pt = null;
  for (const g of s.segments || []) {
    if (!g.texte || !g.texte.trim()) continue;
    const p = Number.isInteger(g.point) && g.point >= 0 && g.point < odj.length ? g.point : -1;
    if (p !== pt && odj.length) {
      lignes.push('', p >= 0 ? `=== Point ${p + 1} : ${odj[p].titre} ===` : '=== Avant le premier point de l\'ordre du jour ===');
      pt = p;
    }
    const tag = tags && g.tag ? `[${{ decision: 'DÉCISION', action: 'ACTION', vote: 'VOTE', note: 'À RETENIR' }[g.tag]}] ` : '';
    lignes.push(`[${tc(g.t0)}] ${g.orateur ? g.orateur + ' : ' : ''}${tag}${g.texte.trim()}`);
  }
  return lignes.join('\n').trim();
}

function fiche(s, st) {
  const L = [];
  const add = (k, val) => val && String(val).trim() && L.push(`${k} : ${String(val).trim()}`);
  add('Organisation', [st.organisation, st.sousTitre].filter(Boolean).join(', '));
  add('Intitulé de la réunion', s.titre);
  add('Instance', s.instance);
  add('Nature de la séance', s.nature);
  add('Date', s.date ? dateLongue(s.date) + ` (${s.date})` : '');
  add('Heure d\'ouverture', s.debut ? heureTexte(s.debut) : '');
  add('Heure de clôture', s.fin ? heureTexte(s.fin) : '');
  add('Lieu', s.lieu);
  add('Président de séance', s.president);
  add('Secrétaire de séance', s.secretaire);
  const liste = (stt) => participantsPar(s, stt).map((p) => p.nom + (p.qualite ? ` (${p.qualite})` : '')).join(' ; ');
  add('Présents', liste('present'));
  add('Excusés', liste('excuse'));
  add('Absents', liste('absent'));
  add('Invités', liste('invite'));
  const odj = (s.odj || []).filter((p) => p.titre && p.titre.trim());
  if (odj.length) L.push('Ordre du jour :\n' + odj.map((p, i) => `  ${i + 1}. ${p.titre}`).join('\n'));
  if (s.notes && s.notes.trim()) L.push('Notes du secrétaire :\n' + s.notes.trim());
  return L.join('\n');
}

const REGLES = `Règles impératives :
1. Fidélité totale à la transcription. N'invente aucun fait, chiffre, nom, date ni décision. Ce qui manque reste signalé par [à compléter] ; un passage douteux porte la mention [à vérifier].
2. La transcription est automatique : corrige les erreurs évidentes de reconnaissance (homophones, noms propres déformés, ponctuation) sans changer le sens.
3. Couvre toute la réunion, du début à la fin, sans omettre aucun point, aucune intervention significative, aucune décision, aucun vote, aucun chiffre.
4. Les lignes marquées [DÉCISION], [ACTION], [VOTE] et [À RETENIR] ont été signalées par le secrétaire pendant la séance : elles figurent toutes dans le document.
5. Style administratif soutenu, clair et précis, en français. Discours indirect. Voix active. Phrases complètes. Aucun tiret cadratin.
6. Nomme les intervenants avec leur qualité quand elle est connue.
7. Format de sortie : Markdown uniquement. Titres de section en « ## », sous-sections en « ### », listes, tableaux Markdown. Aucun préambule, aucun commentaire avant ou après le document.
8. Le logiciel ajoute lui-même l'en-tête, le titre du document, la formule « Fait à » et les signatures : commence directement par la première section et termine par la dernière section du corps.`;

const STRUCTURES = {
  pv: `Rédige le PROCÈS-VERBAL officiel de cette séance. Structure attendue :
## Ouverture de la séance
Formule d'usage en toutes lettres : « L'an deux mille ..., le ..., à ... heures, s'est tenue à ... la séance ... de ..., sous la présidence de ... ». Puis les présents, excusés, absents et invités, la constatation du quorum si l'information existe, le secrétaire de séance.
## Adoption de l'ordre du jour
## Adoption du procès-verbal de la séance précédente (seulement si la transcription l'évoque)
## Délibérations
### Point 1 : intitulé (une sous-section par point de l'ordre du jour)
Pour chaque point : exposé du rapporteur, synthèse fidèle des débats avec les positions de chacun, puis la résolution sous la forme « Décision n° X : ... » (numérotation continue sur tout le procès-verbal) et le résultat du vote s'il est mentionné (pour, contre, abstentions).
## Questions diverses (si abordées)
## Récapitulatif des décisions
Tableau Markdown : N° | Décision | Responsable de l'exécution.
## Clôture
« L'ordre du jour étant épuisé, la séance est levée à ... heures ... ».`,
  cr: `Rédige le COMPTE RENDU détaillé et professionnel de cette réunion, structuré par titres et sous-titres numérotés. Structure attendue :
## 1. Informations sur la réunion
### 1.1 Date, lieu et horaires
Tableau Markdown : Date, Lieu, Horaires.
### 1.2 Présidence et secrétariat
## 2. Participants
### 2.1 Membres présents
### 2.2 Membres excusés ou absents (si besoin)
### 2.3 Invités (si besoin)
## 3. Ordre du jour
## 4. Synthèse générale
Un paragraphe de huit à douze lignes qui donne l'essentiel de la réunion.
## 5. Déroulement des échanges
### 5.1, 5.2, ... intitulé de chaque point de l'ordre du jour (une sous-section par point)
Pour chaque point : #### 5.1.1 Exposé, #### 5.1.2 Échanges (positions exprimées par chaque intervenant), #### 5.1.3 Conclusions retenues.
## 6. Décisions prises
Liste numérotée.
## 7. Actions à mener
Tableau Markdown : N° | Action | Responsable | Échéance.
## 8. Points en suspens
Questions restées sans réponse ou renvoyées à plus tard.
Numérote chaque titre et chaque sous-titre comme ci-dessus, sans sauter de numéro.`,
  rapport: `Rédige le RAPPORT complet et analytique de cette réunion. Structure attendue :
## 1. Introduction
Contexte, objet de la réunion, participants, méthode de travail.
## 2. Déroulement des travaux
### 2.1, 2.2, ... (une sous-section par point de l'ordre du jour) : exposés, débats, conclusions.
## 3. Analyse
Les enjeux, les convergences et les divergences relevés, les chiffres cités.
## 4. Constats et décisions
## 5. Difficultés relevées
## 6. Recommandations
Liste numérotée, chaque recommandation avec son responsable et son délai quand ils sont connus.
## 7. Conclusion`,
};

export function demande(type, s, st) {
  const tx = transcriptionTexte(s);
  return `Tu es secrétaire de séance expérimenté et rédacteur administratif.
${STRUCTURES[type]}

${REGLES}

FICHE DE LA SÉANCE
${fiche(s, st)}

TRANSCRIPTION HORODATÉE
${tx || '(aucune transcription : rédige à partir de la fiche et des notes, et signale les manques)'}
`;
}

export function demandeRelecture(type, texte) {
  return `Tu es relecteur administratif. Voici un ${TYPES[type].nom.toLowerCase()} de réunion. Relis-le et améliore-le :
corrige l'orthographe, la grammaire, la ponctuation et la typographie française ; harmonise le style administratif ; vérifie la cohérence des noms, des dates, des heures et des numéros de décision.
Conserve la structure, tous les faits, toutes les décisions et toutes les actions. N'ajoute aucune information. Aucun tiret cadratin.
Renvoie le document complet en Markdown, sans commentaire avant ni après.

DOCUMENT
${texte}`;
}

// ---------- Markdown et nettoyage ----------

function inline(t) {
  let s = esc(t);
  s = s.replace(/\[(à compléter|à vérifier|inaudible)\]/gi, (m) => `<span class="a-completer">${m}</span>`);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/__(.+?)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^_\w])_(?!\s)(.+?)_(?!\w)/g, '$1<em>$2</em>');
  s = s.replace(/`([^`]+)`/g, '$1');
  return s.replace(/\u2014/g, ',');
}

export function mdVersHtml(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) { i++; while (i < lines.length && !/^```/.test(lines[i])) i++; i++; continue; }
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      const lvl = Math.min(4, Math.max(2, m[1].length === 1 ? 2 : m[1].length));
      out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`);
      i++; continue;
    }
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { i++; continue; }
    if (l.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const head = cells(l);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
      out.push(`<table class="tableau"><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*([-*+•])\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l)) {
      const ordered = /^\s*\d+[.)]\s+/.test(l);
      const items = [];
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*+•])\s+/).test(lines[i])) {
        let it = lines[i].replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, '');
        i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*(?:[-*+•]|\d+[.)])\s+/.test(lines[i])) { it += ' ' + lines[i].trim(); i++; }
        items.push(`<li>${inline(it)}</li>`);
      }
      out.push(ordered ? `<ol>${items.join('')}</ol>` : `<ul>${items.join('')}</ul>`);
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
      out.push(`<blockquote><p>${inline(q.join(' '))}</p></blockquote>`);
      continue;
    }
    const para = [l.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*[-*+•]\s|\s*\d+[.)]\s|\s*>|```)/.test(lines[i]) && !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))) {
      para.push(lines[i].trim()); i++;
    }
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return epurer(out).join('\n');
}

/** Retire les phrases d'accompagnement de l'assistant et le titre redondant (le logiciel pose le sien). */
function epurer(out) {
  const intro = /^<p>(voici|bien sûr|bien entendu|ci-dessous|je vous propose|voilà)[^<]{0,200}<\/p>$/i;
  const titre = /^<h2>[^<]{0,40}(procès|compte|rapport)[^<]{0,120}<\/h2>$/i;
  while (out.length && (intro.test(out[0]) || titre.test(out[0]))) out.shift();
  const fin = /^<p>[^<]{0,40}(n'hésitez|souhaitez-vous|si vous (le )?souhaitez|je reste à|je peux (aussi|également)|dites-moi)/i;
  while (out.length && fin.test(out[out.length - 1])) out.pop();
  return out;
}

const PERMIS = new Set(['H1', 'H2', 'H3', 'H4', 'P', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'BR', 'BLOCKQUOTE', 'SPAN']);

/** Nettoie un HTML collé (depuis Claude, ChatGPT, Word) : balises de structure seulement. */
export function nettoyerHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) { ch.nodeValue = ch.nodeValue.replace(/\u2014/g, ',').replace(/[\u200b-\u200d\ufeff]/g, ''); continue; }
      if (ch.nodeType !== 1) { ch.remove(); continue; }
      walk(ch);
      if (/^(SCRIPT|STYLE|BUTTON|SVG|IMG|IFRAME|OBJECT|NOSCRIPT|TEMPLATE)$/.test(ch.tagName)) { ch.remove(); continue; }
      if (ch.tagName === 'H1') { const n = doc.createElement('h2'); n.append(...ch.childNodes); ch.replaceWith(n); continue; }
      if (ch.tagName === 'H5' || ch.tagName === 'H6') { const n = doc.createElement('h4'); n.append(...ch.childNodes); ch.replaceWith(n); continue; }
      if (ch.tagName === 'CODE' || ch.tagName === 'PRE') { const n = doc.createElement('p'); n.textContent = ch.textContent; ch.replaceWith(n); continue; }
      if (!PERMIS.has(ch.tagName)) { ch.replaceWith(...ch.childNodes); continue; }
      const cls = ch.classList.contains('a-completer') ? 'a-completer' : null;
      for (const a of [...ch.attributes]) ch.removeAttribute(a.name);
      if (cls) ch.className = cls;
      if (ch.tagName === 'TABLE') ch.className = 'tableau';
      if (ch.tagName === 'SPAN' && !cls) ch.replaceWith(...ch.childNodes);
    }
  };
  walk(doc.body);
  let out = doc.body.innerHTML.replace(/<p>\s*<\/p>/g, '');
  out = out.replace(/\[(à compléter|à vérifier|inaudible)\]/gi, (m) => `<span class="a-completer">${m}</span>`);
  return out;
}

/** Texte brut lisible (pour copier ou faire relire). */
export function htmlVersTexte(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const out = [];
  const txt = (n) => n.textContent.replace(/\s+/g, ' ').trim();
  const walk = (n, depth = 0) => {
    for (const el of n.children) {
      const t = el.tagName;
      if (t === 'H1') out.push('# ' + txt(el), '');
      else if (t === 'H2') out.push('## ' + txt(el), '');
      else if (t === 'H3') out.push('### ' + txt(el), '');
      else if (t === 'H4') out.push('#### ' + txt(el), '');
      else if (t === 'P') { const x = txt(el); if (x) out.push(x, ''); }
      else if (t === 'UL' || t === 'OL') { [...el.children].forEach((li, k) => out.push((t === 'OL' ? `${k + 1}. ` : '- ') + txt(li))); out.push(''); }
      else if (t === 'TABLE') {
        if (el.classList.contains('entete') || el.classList.contains('signatures')) {
          [...el.querySelectorAll('td')].forEach((td) => { const x = [...td.querySelectorAll('p')].map(txt).filter(Boolean).join('\n'); if (x) out.push(x, ''); });
        } else {
          const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map(txt));
          if (rows.length) {
            out.push('| ' + rows[0].join(' | ') + ' |', '|' + rows[0].map(() => ' --- |').join(''));
            rows.slice(1).forEach((r) => out.push('| ' + r.join(' | ') + ' |'));
            out.push('');
          }
        }
      } else if (t === 'BLOCKQUOTE') out.push('> ' + txt(el), '');
      else walk(el, depth + 1);
    }
  };
  walk(doc.body);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

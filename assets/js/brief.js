// Logique métier partagée (navigateur et serveur) : palier, dates, contrôles, exports.
// Script classique sans dépendance (fonctionne en ouvrant la page depuis le disque).
// Expose l'objet global BriefMoodle. Ne contient aucun tarif ni montant calculé.

(function () {
'use strict';

const SECTEURS = [
  'CFA et organismes de formation',
  'Établissements supérieurs et grandes écoles',
  'Santé et médico-social',
  'Industrie et agroalimentaire',
  'Technologie, aéronautique et énergie',
  'Droit, conseil et services aux entreprises',
  'Institutions, fédérations et réseaux',
];
const SECTEUR_AUTRE = 'Autre (hors des 7 cartes)';
const HEBERGEURS = ['Aucun', 'AWS', 'Scaleway'];
const CHOIX_SLIDE = ['À trancher', 'Conserver', 'Retirer'];

/** Les 8 informations clés, dans l'ordre du compteur. */
const CLES = [
  { id: 'client', label: 'Nom du client' },
  { id: 'secteur', label: 'Secteur' },
  { id: 'intitule', label: 'Intitulé slide 1' },
  { id: 'users', label: 'Utilisateurs actifs par an' },
  { id: 'dateOffre', label: "Date de l'offre" },
  { id: 'dateLancement', label: 'Réunion de lancement' },
  { id: 'contexte', label: 'Contexte' },
  { id: 'enjeux', label: 'Enjeux' },
];

/**
 * Schéma des champs : type et longueur maximale. Sert à la validation serveur
 * et à l'état vide côté navigateur.
 */
const CHAMPS = {
  client: { type: 'ligne', max: 200 },
  secteur: { type: 'enum', values: ['', ...SECTEURS, SECTEUR_AUTRE] },
  intitule: { type: 'ligne', max: 200 },
  interloc: { type: 'ligne', max: 500 },
  users: { type: 'entier', min: 0, max: 10000000 },
  pics: { type: 'ligne', max: 300 },
  dateOffre: { type: 'date' },
  dateLancement: { type: 'date' },
  contexte: { type: 'texte', max: 5000 },
  enjeux: { type: 'texte', max: 5000 },
  ctxS: { type: 'texte', max: 1000 },
  enjS: { type: 'texte', max: 1000 },
  oAnalytics: { type: 'bool' },
  oFormation: { type: 'bool' },
  oFormationN: { type: 'entier', min: 1, max: 1000 },
  oTokens: { type: 'bool' },
  oTokensN: { type: 'entier', min: 0, max: 10000000 },
  oAutres: { type: 'ligne', max: 300 },
  eAccomp: { type: 'entier', min: 0, max: 100000 },
  eForm: { type: 'entier', min: 0, max: 100000 },
  eMesure: { type: 'entier', min: 0, max: 100000 },
  eDisque: { type: 'entier', min: 0, max: 100000 },
  heberg: { type: 'enum', values: HEBERGEURS },
  s66: { type: 'enum', values: CHOIX_SLIDE },
  s69: { type: 'enum', values: CHOIX_SLIDE },
  remarques: { type: 'texte', max: 3000 },
};

function etatVide() {
  const e = {};
  for (const [k, def] of Object.entries(CHAMPS)) {
    if (def.type === 'bool') e[k] = false;
    else if (def.type === 'enum') e[k] = def.values[0];
    else e[k] = '';
  }
  e.nc = {};
  for (const c of CLES) e.nc[c.id] = false;
  return e;
}

const NC = 'non communiqué';

// ---------- Palier ----------

/**
 * Palier indicatif selon le nombre d'utilisateurs actifs par an.
 * Retourne null si la valeur est absente.
 * code : '0-1000' | '1000-4000' | '4000-10000' | 'limite' | 'hors-grille'
 */
function palier(users) {
  if (users === '' || users === null || users === undefined) return null;
  const n = Number(users);
  if (!Number.isInteger(n) || n < 0) return null;
  if (n === 1000 || n === 4000 || n === 10000) {
    return {
      code: 'limite', alerte: true,
      affichage: 'Valeur limite : à confirmer avec la grille tarifaire',
      export: 'valeur limite, à confirmer avec la grille',
    };
  }
  if (n < 1000) return { code: '0-1000', alerte: false, affichage: 'Palier indicatif : 0 à 1 000', export: '0 à 1 000 (indicatif)' };
  if (n < 4000) return { code: '1000-4000', alerte: false, affichage: 'Palier indicatif : 1 000 à 4 000', export: '1 000 à 4 000 (indicatif)' };
  if (n < 10000) {
    return {
      code: '4000-10000', alerte: false,
      affichage: 'Palier indicatif : 4 000 à 10 000 (6 pods)',
      export: '4 000 à 10 000 (indicatif, 6 pods : slides 71-72 à adapter)',
    };
  }
  return { code: 'hors-grille', alerte: true, affichage: 'Plus de 10 000 : hors grille, à arbitrer', export: 'hors grille (> 10 000), à arbitrer' };
}

// ---------- Dates (calculs en UTC sur des chaînes AAAA-MM-JJ) ----------

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

function parseDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [a, m, j] = s.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== m - 1 || d.getUTCDate() !== j) return null;
  return d;
}

const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const fmtJM = (d) => `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
const jourSemaine = (d) => JOURS[d.getUTCDay()];

/** Planning de 8 semaines : S1 = date de lancement, S8 = S1 + 49 jours. */
function planning(s) {
  const d = parseDate(s);
  if (!d) return null;
  const s8 = new Date(d.getTime() + 49 * 86400000);
  return { s1: d, s8, texte: `S1 ${fmtJM(d)} → S8 ${fmtJM(s8)}` };
}

function lancementAvantOffre(dateOffre, dateLancement) {
  const o = parseDate(dateOffre);
  const l = parseDate(dateLancement);
  return Boolean(o && l && l.getTime() < o.getTime());
}

// ---------- Aides à la saisie ----------

const RE_NOM_COMPLET = /(^|[\s;,])[A-ZÉÈ][a-zéèêàçï]{2,}\s+[A-ZÉÈ][a-zéèêàçï]{2,}(?=$|[\s;,])/;
const ressembleNomComplet = (s) => typeof s === 'string' && RE_NOM_COMPLET.test(s);

/** Contrôle de la version slide : 4 lignes maximum, 100 caractères maximum chacune. */
function controleVersionSlide(s) {
  const lignes = lignesDe(s);
  return {
    tropDeLignes: lignes.length > 4,
    lignesTropLongues: lignes.filter((l) => l.length > 100).length,
  };
}

/** Découpe un texte en points : une idée par ligne, puces et espaces retirés. */
function lignesDe(s) {
  if (typeof s !== 'string') return [];
  return s
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-–—•*·]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}

// ---------- Compteur ----------

const estVide = (v) => v === '' || v === null || v === undefined;

/** Valeur d'un champ clé, ou null si non communiqué ou vide. */
function cle(e, id) {
  if (e.nc && e.nc[id]) return null;
  const v = e[id];
  if (estVide(v)) return null;
  if (typeof v === 'string' && !v.trim()) return null;
  return v;
}

function compteur(e) {
  const manquants = [];
  for (const c of CLES) {
    if (cle(e, c.id) === null) manquants.push({ ...c, nc: Boolean(e.nc && e.nc[c.id]) });
  }
  return { renseignes: CLES.length - manquants.length, total: CLES.length, manquants };
}

// ---------- Exports ----------

const uneLigne = (s) => String(s).replace(/\s*\r?\n\s*/g, ' / ').trim();
const opt = (s) => (typeof s === 'string' ? s.trim() : '');

function dateEtJour(s) {
  const d = parseDate(s);
  return d ? `${fmtDate(d)} (${jourSemaine(d)})` : null;
}

function usersTexte(e) {
  const u = cle(e, 'users');
  if (u === null) return NC;
  const p = palier(u);
  return `${Number(u)} → palier ${p ? p.export : NC}`;
}

function options(e) {
  const l = [];
  if (e.oAnalytics) l.push('m-analytics');
  if (e.oFormation) {
    l.push(estVide(e.oFormationN)
      ? 'formation complémentaire (nombre de journées à préciser)'
      : `formation complémentaire : ${Number(e.oFormationN)} journée${Number(e.oFormationN) > 1 ? 's' : ''}`);
  }
  if (e.oTokens) {
    l.push(estVide(e.oTokensN)
      ? 'crédit de tokens IA (montant à préciser)'
      : `crédit de tokens IA : ${Number(e.oTokensN)} €`);
  }
  if (opt(e.oAutres)) l.push(`autres options évoquées (à qualifier) : ${uneLigne(opt(e.oAutres))}`);
  return l;
}

function ecarts(e) {
  const l = [];
  if (!estVide(e.eAccomp)) l.push(`accompagnement projet : ${Number(e.eAccomp)} h`);
  if (!estVide(e.eForm)) l.push(`formation gestionnaires : ${Number(e.eForm)} h`);
  if (!estVide(e.eMesure)) l.push(`heures sur mesure : ${Number(e.eMesure)} h`);
  if (!estVide(e.eDisque) && Number(e.eDisque) > 0) l.push(`disque supplémentaire : ${Number(e.eDisque)} × 10 Go`);
  return l;
}

const hebergTexte = (e) => (e.heberg && e.heberg !== 'Aucun' ? e.heberg : 'aucun');
const choixTexte = (v) => (v || 'À trancher').toLowerCase();

function puces(lignes) {
  return lignes.length ? lignes.map((l) => `- ${l}`) : [`- ${NC}`];
}

/** 5.6.1 Brief pour l'offre. */
function exportBrief(e) {
  const L = [];
  L.push("Prépare une offre Moodle Full Service d'après ce brief (PPTX modèle joint).", '');
  L.push(`CLIENT : ${cle(e, 'client') === null ? NC : uneLigne(e.client.trim())}`);

  const sect = cle(e, 'secteur');
  L.push(`SECTEUR : ${sect === null ? NC : sect === SECTEUR_AUTRE ? 'AUTRE (aucune des 7 cartes de la slide 27 : à arbitrer)' : sect}`);
  L.push(`INTITULÉ SLIDE 1 : ${cle(e, 'intitule') === null ? NC : uneLigne(e.intitule.trim())}`);
  if (opt(e.interloc)) L.push(`INTERLOCUTEURS : ${uneLigne(opt(e.interloc))}`);
  L.push(`UTILISATEURS ACTIFS PAR AN : ${usersTexte(e)}`);
  if (opt(e.pics)) L.push(`PICS D'ACTIVITÉ : ${uneLigne(opt(e.pics))}`);

  const dO = cle(e, 'dateOffre') && parseDate(e.dateOffre);
  L.push(`DATE DE L'OFFRE (slide 1) : ${dO ? fmtDate(dO) : NC}`);
  const dL = cle(e, 'dateLancement') && dateEtJour(e.dateLancement);
  L.push(`DATE DE LANCEMENT (slides 32-33) : ${dL || NC}`);

  for (const [titre, brut, slide] of [['CONTEXTE', 'contexte', 'ctxS'], ['ENJEUX', 'enjeux', 'enjS']]) {
    const s = lignesDe(e[slide]);
    if (s.length) {
      L.push(`${titre} (slide 29, version reformulée, à valider) :`, ...puces(s));
    } else {
      const b = cle(e, brut) === null ? [] : lignesDe(e[brut]);
      L.push(`${titre} (slide 29, notes brutes, à reformuler) :`, ...puces(b));
    }
  }

  const o = options(e);
  L.push(`OPTIONS : ${o.length ? o.join(' ; ') : 'aucune'}`);
  const ec = ecarts(e);
  L.push(`ÉCARTS AU STANDARD : ${ec.length ? ec.join(' ; ') : 'aucun (standard de la grille)'}`);
  L.push(`HÉBERGEUR IMPOSÉ : ${hebergTexte(e)}`);
  L.push(`SLIDES CONDITIONNELLES : 66 → ${choixTexte(e.s66)} ; 69 → ${choixTexte(e.s69)} ; 28 → aligner sur les options`);
  if (opt(e.remarques)) L.push(`REMARQUES : ${uneLigne(opt(e.remarques))}`);

  const m = compteur(e).manquants;
  if (m.length) L.push(`POINTS NON COMMUNIQUÉS (à signaler en [À COMPLÉTER PAR LE COMMERCIAL]) : ${m.map((x) => x.label).join(', ')}`);
  return L.join('\n');
}

/** 5.6.2 Fiche pour Odoo. */
function exportOdoo(e) {
  const L = [];
  L.push('FICHE PRÉ-VENTE MOODLE');
  L.push(`Client : ${cle(e, 'client') === null ? NC : uneLigne(e.client.trim())}`);
  L.push(`Secteur : ${cle(e, 'secteur') === null ? NC : e.secteur}`);
  L.push(`Intitulé : ${cle(e, 'intitule') === null ? NC : uneLigne(e.intitule.trim())}`);
  if (opt(e.interloc)) L.push(`Interlocuteurs : ${uneLigne(opt(e.interloc))}`);
  L.push(`Utilisateurs actifs par an : ${usersTexte(e)}`);
  if (opt(e.pics)) L.push(`Pics d'activité : ${uneLigne(opt(e.pics))}`);
  const dO = cle(e, 'dateOffre') && parseDate(e.dateOffre);
  L.push(`Date de l'offre : ${dO ? fmtDate(dO) : NC}`);
  const dL = cle(e, 'dateLancement') && dateEtJour(e.dateLancement);
  L.push(`Réunion de lancement souhaitée : ${dL || NC}`);

  for (const [titre, brut, slide] of [['Contexte', 'contexte', 'ctxS'], ['Enjeux', 'enjeux', 'enjS']]) {
    L.push('');
    const b = cle(e, brut) === null ? [] : lignesDe(e[brut]);
    L.push(`${titre} (notes de l'entretien) :`, ...puces(b));
    const s = lignesDe(e[slide]);
    if (s.length) L.push(`${titre} retenu${titre === 'Enjeux' ? 's' : ''} pour la slide 29 :`, ...puces(s));
  }

  L.push('');
  const o = options(e);
  L.push(`Options : ${o.length ? o.join(' ; ') : 'aucune'}`);
  const ec = ecarts(e);
  L.push(`Écarts au standard : ${ec.length ? ec.join(' ; ') : 'aucun (standard de la grille)'}`);
  L.push(`Hébergeur imposé : ${hebergTexte(e)}`);
  if (opt(e.remarques)) L.push(`Remarques : ${uneLigne(opt(e.remarques))}`);
  L.push('');

  const m = compteur(e).manquants;
  L.push(`Non communiqué ou non renseigné : ${m.length ? m.map((x) => `${x.label} (${x.nc ? 'non communiqué' : 'non renseigné'})`).join(', ') : 'rien'}`);
  return L.join('\n');
}

globalThis.BriefMoodle = Object.freeze({
  SECTEURS,
  SECTEUR_AUTRE,
  HEBERGEURS,
  CHOIX_SLIDE,
  CLES,
  CHAMPS,
  etatVide,
  palier,
  parseDate,
  fmtDate,
  jourSemaine,
  planning,
  lancementAvantOffre,
  ressembleNomComplet,
  controleVersionSlide,
  lignesDe,
  compteur,
  exportBrief,
  exportOdoo,
});
})();

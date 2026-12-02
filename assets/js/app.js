// Interface du formulaire. Script classique : fonctionne en ouvrant index.html depuis le disque.
// Aucune requête réseau : la saisie ne quitte jamais le navigateur.
// Aucun contenu saisi n'est inséré comme du HTML (textContent et value uniquement).
(function () {
  'use strict';

  const {
    CHAMPS, CLES, etatVide, palier, parseDate, fmtDate, jourSemaine, planning,
    lancementAvantOffre, ressembleNomComplet, controleVersionSlide, compteur,
    exportBrief, exportOdoo,
  } = globalThis.BriefMoodle;

  const CLE_BROUILLON = 'briefMoodle.brouillon.v1';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  // ---------- Stockage local tolérant aux erreurs ----------
  const stockage = {
    lire(cle) { try { return window.localStorage.getItem(cle); } catch { return null; } },
    ecrire(cle, v) { try { window.localStorage.setItem(cle, v); return true; } catch { return false; } },
    supprimer(cle) { try { window.localStorage.removeItem(cle); } catch { /* indisponible */ } },
  };

  let etat = etatVide();

  function charger() {
    const brut = stockage.lire(CLE_BROUILLON);
    if (!brut) return;
    try {
      const d = JSON.parse(brut);
      const base = etatVide();
      for (const k of Object.keys(CHAMPS)) {
        if (d.etat && k in d.etat && typeof d.etat[k] === typeof base[k]) base[k] = d.etat[k];
      }
      for (const c of CLES) base.nc[c.id] = Boolean(d.etat && d.etat.nc && d.etat.nc[c.id]);
      etat = base;
    } catch { /* brouillon illisible : ignoré */ }
  }

  function enregistrer() {
    stockage.ecrire(CLE_BROUILLON, JSON.stringify({ etat }));
  }

  // ---------- Synchronisation formulaire <-> état ----------
  function versFormulaire() {
    for (const el of $$('[data-champ]')) {
      const k = el.dataset.champ;
      if (el.type === 'checkbox') el.checked = Boolean(etat[k]);
      else el.value = etat[k] ?? '';
    }
    for (const el of $$('[data-nc]')) el.checked = Boolean(etat.nc[el.dataset.nc]);
  }

  function lireChamp(el) {
    const def = CHAMPS[el.dataset.champ];
    if (def.type === 'bool') return el.checked;
    if (def.type === 'entier') {
      if (el.value === '') return '';
      const n = Number(el.value);
      return Number.isInteger(n) && n >= def.min ? n : '';
    }
    return el.value;
  }

  const texte = (el, t) => { el.textContent = t; };
  function montrer(el, t) {
    if (t) { el.textContent = t; el.hidden = false; } else { el.textContent = ''; el.hidden = true; }
  }

  // ---------- Rendu ----------
  function rendre() {
    for (const c of CLES) {
      const bloc = document.querySelector(`[data-cle="${c.id}"]`);
      bloc.querySelector('[data-champ]').disabled = Boolean(etat.nc[c.id]);
      bloc.classList.toggle('non-communique', Boolean(etat.nc[c.id]));
    }
    for (const el of $$('[data-depend]')) el.disabled = !etat[el.dataset.depend];

    const info = $('#users-info');
    const p = etat.nc.users ? null : palier(etat.users);
    texte(info, p ? p.affichage : '');
    info.classList.toggle('alerte', Boolean(p && p.alerte));

    const dO = etat.nc.dateOffre ? null : parseDate(etat.dateOffre);
    texte($('#date-offre-info'), dO ? `${jourSemaine(dO)} ${fmtDate(dO)}` : '');
    const pl = etat.nc.dateLancement ? null : planning(etat.dateLancement);
    texte($('#date-lancement-info'), pl ? `${jourSemaine(pl.s1)} — ${pl.texte} (planning de 8 semaines)` : '');
    $('#date-lancement-alerte').hidden = !(dO && pl && lancementAvantOffre(etat.dateOffre, etat.dateLancement));

    montrer($('#interloc-alerte'), ressembleNomComplet(etat.interloc)
      ? 'À vérifier : cela ressemble à un nom complet. Utilisez les initiales (ex. M.D.)' : '');

    for (const [k, id] of [['ctxS', '#ctx-s-alerte'], ['enjS', '#enj-s-alerte']]) {
      const c = controleVersionSlide(etat[k]);
      const msgs = [];
      if (c.tropDeLignes) msgs.push('plus de 4 lignes');
      if (c.lignesTropLongues) msgs.push(`${c.lignesTropLongues} ligne${c.lignesTropLongues > 1 ? 's' : ''} de plus de 100 caractères`);
      montrer($(id), msgs.length ? `Version slide : ${msgs.join(' et ')}.` : '');
    }

    const cp = compteur(etat);
    texte($('#compteur-total'), `${cp.renseignes} / ${cp.total} informations clés renseignées`);
    texte($('#compteur-manque'), cp.manquants.length ? `Non renseigné : ${cp.manquants.map((m) => m.label).join(', ')}` : 'Toutes les informations clés sont renseignées.');
    $('#compteur-phrase').hidden = cp.manquants.length === 0;

    $('#export-offre').value = exportBrief(etat);
    $('#export-odoo').value = exportOdoo(etat);
  }

  function surSaisie(ev) {
    const el = ev.target;
    if (el.dataset.champ) etat[el.dataset.champ] = lireChamp(el);
    else if (el.dataset.nc) etat.nc[el.dataset.nc] = el.checked;
    else return;
    enregistrer();
    rendre();
  }

  // ---------- Onglets ----------
  function activerOnglet(onglet, focus) {
    for (const t of $$('[role="tab"]')) {
      const actif = t === onglet;
      t.setAttribute('aria-selected', String(actif));
      t.tabIndex = actif ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !actif;
    }
    if (focus) onglet.focus();
    texte($('#copier-statut'), '');
  }

  function initOnglets() {
    const onglets = $$('[role="tab"]');
    for (const t of onglets) {
      t.addEventListener('click', () => activerOnglet(t, false));
      t.addEventListener('keydown', (e) => {
        const i = onglets.indexOf(t);
        let cible = null;
        if (e.key === 'ArrowRight') cible = onglets[(i + 1) % onglets.length];
        else if (e.key === 'ArrowLeft') cible = onglets[(i - 1 + onglets.length) % onglets.length];
        else if (e.key === 'Home') cible = onglets[0];
        else if (e.key === 'End') cible = onglets[onglets.length - 1];
        if (cible) { e.preventDefault(); activerOnglet(cible, true); }
      });
    }
  }

  // ---------- Copie ----------
  async function copier() {
    const actif = $('[role="tab"][aria-selected="true"]');
    const zone = actif.id === 'onglet-odoo' ? $('#export-odoo') : $('#export-offre');
    const statut = $('#copier-statut');
    statut.className = 'statut';
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error('indisponible');
      await navigator.clipboard.writeText(zone.value);
      statut.classList.add('ok');
      texte(statut, 'Texte copié.');
    } catch {
      zone.focus();
      zone.select();
      texte(statut, 'Texte sélectionné : copiez avec Ctrl+C (ou Cmd+C).');
    }
  }

  // ---------- Effacement en deux temps ----------
  let minuteurEffacer = null;
  function reinitialiserBoutonEffacer() {
    const b = $('#btn-effacer');
    b.textContent = 'Tout effacer';
    b.classList.remove('confirmer');
    minuteurEffacer = null;
  }
  function surEffacer() {
    const b = $('#btn-effacer');
    if (!minuteurEffacer) {
      b.textContent = "Confirmer l'effacement";
      b.classList.add('confirmer');
      minuteurEffacer = setTimeout(reinitialiserBoutonEffacer, 4000);
      return;
    }
    clearTimeout(minuteurEffacer);
    reinitialiserBoutonEffacer();
    etat = etatVide();
    stockage.supprimer(CLE_BROUILLON);
    versFormulaire();
    rendre();
    const s = $('#effacer-statut');
    s.className = 'statut ok';
    texte(s, 'Formulaire et brouillon effacés de ce navigateur.');
  }

  // ---------- Démarrage ----------
  charger();
  versFormulaire();
  rendre();
  $('#formulaire').addEventListener('input', surSaisie);
  $('#formulaire').addEventListener('change', surSaisie);
  $('#formulaire').addEventListener('submit', (e) => e.preventDefault());
  initOnglets();
  $('#btn-copier').addEventListener('click', copier);
  $('#btn-effacer').addEventListener('click', surEffacer);
})();

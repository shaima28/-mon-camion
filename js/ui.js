/*
 * ui.js — Éléments d'interface réutilisables : messages et fenêtres.
 *
 * On n'utilise pas alert() / confirm() du navigateur : leurs boutons sont
 * petits, en anglais sur certaines tablettes, et on ne peut pas les styler.
 */
import { esc, lireNombre } from './utils.js';

/** Petit message en bas de l'écran qui disparaît tout seul. */
export function toast(message, type = 'ok') {
  const zone = document.getElementById('toasts');
  zone.replaceChildren(); // un seul message à la fois
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  zone.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/**
 * Ouvre une fenêtre (élément <dialog>) et attend le bouton choisi.
 * @param {object} options
 *   titre   : texte du titre
 *   contenu : HTML du corps (déjà échappé par l'appelant)
 *   boutons : [{ libelle, valeur, style }] ; style = 'principal' | 'danger' | ''
 *   avantFermeture : fonction(valeur, dialog) ; renvoie false pour garder la
 *                    fenêtre ouverte (ex. : champ invalide)
 *   apresOuverture : fonction(dialog) appelée une fois la fenêtre affichée
 * @returns Promise<{ valeur, dialog }>
 */
export function fenetre({ titre, contenu = '', boutons = [], avantFermeture, apresOuverture }) {
  return new Promise((resoudre) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'fenetre';
    dialog.innerHTML = `
      <form method="dialog" novalidate>
        <h2>${esc(titre)}</h2>
        <div class="fenetre-corps">${contenu}</div>
        <div class="fenetre-boutons">
          ${boutons.map((b, i) => `
            <button type="submit" value="${i}" class="bouton ${b.style ? `bouton-${b.style}` : 'bouton-secondaire'}">
              ${esc(b.libelle)}
            </button>`).join('')}
        </div>
      </form>`;
    document.body.appendChild(dialog);

    const formulaire = dialog.querySelector('form');
    formulaire.addEventListener('submit', async (e) => {
      e.preventDefault();
      const index = e.submitter ? Number(e.submitter.value) : boutons.length - 1;
      const valeur = boutons[index]?.valeur;
      if (avantFermeture && (await avantFermeture(valeur, dialog)) === false) return;
      dialog.close();
      dialog.remove();
      resoudre({ valeur, dialog });
    });
    // Touche « retour » d'Android ou Échap : équivaut à Annuler
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      dialog.close();
      dialog.remove();
      resoudre({ valeur: null, dialog });
    });

    dialog.showModal();
    apresOuverture?.(dialog);
    dialog.querySelector('input, select')?.focus();
  });
}

/** Demande une confirmation « Oui / Non ». Renvoie true si confirmé. */
export async function confirmer(message, { libelleOui = 'Confirmer', danger = false } = {}) {
  const { valeur } = await fenetre({
    titre: 'Confirmation',
    contenu: `<p>${esc(message)}</p>`,
    boutons: [
      { libelle: 'Annuler', valeur: false },
      { libelle: libelleOui, valeur: true, style: danger ? 'danger' : 'principal' },
    ],
  });
  return valeur === true;
}

/** Affiche un message d'information avec un seul bouton « OK ». */
export async function informer(titre, message) {
  await fenetre({ titre, contenu: `<p>${esc(message)}</p>`, boutons: [{ libelle: 'OK', valeur: true, style: 'principal' }] });
}

/**
 * Demande une valeur dans un champ.
 * @returns la valeur saisie (texte), ou null si annulé
 */
export async function demander({ titre, libelle, valeur = '', type = 'text', inputmode = '', placeholder = '', verifier }) {
  const { valeur: ok, dialog } = await fenetre({
    titre,
    contenu: `
      <label class="champ">
        <span>${esc(libelle)}</span>
        <input name="saisie" type="${type}" value="${esc(valeur)}" ${inputmode ? `inputmode="${inputmode}"` : ''}
               placeholder="${esc(placeholder)}" autocomplete="off">
        <small class="erreur" hidden></small>
      </label>`,
    boutons: [
      { libelle: 'Annuler', valeur: false },
      { libelle: 'Valider', valeur: true, style: 'principal' },
    ],
    // Vérifie la saisie avant de fermer ; affiche l'erreur sous le champ
    avantFermeture: async (choix, dlg) => {
      if (!choix || !verifier) return true;
      const erreur = await verifier(dlg.querySelector('input').value);
      const zone = dlg.querySelector('.erreur');
      zone.hidden = !erreur;
      zone.textContent = erreur || '';
      return !erreur;
    },
  });
  return ok ? dialog.querySelector('input').value.trim() : null;
}

/* ======================================================================
 * Formulaire dans une fenêtre
 * ----------------------------------------------------------------------
 * Décrit les champs une fois ; la fonction dessine le formulaire, lit les
 * valeurs, vérifie les champs obligatoires et les nombres, puis appelle
 * `valider` pour les règles propres à chaque écran.
 *
 * Types de champ :
 *   texte  : texte libre (+ `suggestions` : liste proposée sous le champ)
 *   nombre : nombre (virgule acceptée) ; `entier: true` refuse les décimales
 *   date   : sélecteur de date
 *   choix  : liste déroulante, `options: [{ valeur, libelle }]`
 *   cases  : cases à cocher, `options: [{ valeur, libelle }]` → tableau
 *   zone   : texte sur plusieurs lignes
 * `demi: true` place le champ sur une demi-largeur (deux champs côte à côte).
 * `visibleSi(valeurs)` : le champ n'apparaît que si la fonction renvoie true
 *                       (ex. les litres, seulement pour le carburant).
 * Option `apercu(valeurs)` du formulaire : texte recalculé à chaque frappe
 *                       (ex. « 12 t × 15,00 € = 180,00 € »).
 * ====================================================================== */

function htmlChamp(c, index) {
  const commun = `name="${c.nom}" ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ''} autocomplete="off"`;
  const listeId = c.suggestions ? `suggestions-${c.nom}-${index}` : '';
  let saisie;
  switch (c.type) {
    case 'nombre':
      saisie = `<input ${commun} inputmode="${c.entier ? 'numeric' : 'decimal'}" value="${esc(c.valeur ?? '')}">`;
      break;
    case 'date':
      saisie = `<input ${commun} type="date" value="${esc(c.valeur ?? '')}">`;
      break;
    case 'choix':
      saisie = `<select name="${c.nom}">${c.options.map((o) =>
        `<option value="${esc(o.valeur)}" ${o.valeur === c.valeur ? 'selected' : ''}>${esc(o.libelle)}</option>`).join('')}</select>`;
      break;
    case 'cases':
      saisie = c.options.length
        ? `<div class="cases">${c.options.map((o) => `
            <label class="case"><input type="checkbox" name="${c.nom}" value="${esc(o.valeur)}"
              ${(c.valeur || []).includes(o.valeur) ? 'checked' : ''}><span>${esc(o.libelle)}</span></label>`).join('')}</div>`
        : `<p class="discret">${esc(c.vide || 'Aucun choix disponible.')}</p>`;
      break;
    case 'zone':
      saisie = `<textarea ${commun} rows="3">${esc(c.valeur ?? '')}</textarea>`;
      break;
    default:
      saisie = `<input ${commun} value="${esc(c.valeur ?? '')}" ${listeId ? `list="${listeId}"` : ''}>
        ${listeId ? `<datalist id="${listeId}">${c.suggestions.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>` : ''}`;
  }
  // Les cases à cocher ne sont pas dans un <label> global (sinon un clic cocherait la 1re case)
  const balise = c.type === 'cases' ? 'div' : 'label';
  return `
    <${balise} class="champ ${c.demi ? 'demi' : ''}" data-champ="${c.nom}">
      <span>${esc(c.libelle)}${c.requis ? ' *' : ''}</span>
      ${saisie}
      ${c.aide ? `<small class="aide">${esc(c.aide)}</small>` : ''}
      <small class="erreur" hidden></small>
    </${balise}>`;
}

function lireChamps(dialog, champs) {
  const valeurs = {};
  const brut = {};
  const caches = new Set();
  for (const c of champs) {
    if (dialog.querySelector(`[data-champ="${c.nom}"]`)?.hidden) {
      caches.add(c.nom);
      valeurs[c.nom] = c.type === 'cases' ? [] : null;
      continue;
    }
    if (c.type === 'cases') {
      valeurs[c.nom] = [...dialog.querySelectorAll(`[name="${c.nom}"]:checked`)].map((el) => el.value);
      continue;
    }
    const texte = dialog.querySelector(`[name="${c.nom}"]`).value.trim();
    brut[c.nom] = texte;
    valeurs[c.nom] = c.type === 'nombre' ? lireNombre(texte) : texte || null;
  }
  return { valeurs, brut, caches };
}

/** Vérifications communes : champs obligatoires et nombres mal écrits. */
function erreursDeBase(champs, valeurs, brut, caches) {
  const erreurs = {};
  for (const c of champs) {
    if (caches.has(c.nom)) continue;
    const v = valeurs[c.nom];
    if (c.type === 'nombre' && brut[c.nom] && v === null) erreurs[c.nom] = 'Nombre invalide.';
    else if (c.type === 'nombre' && v !== null && c.entier && !Number.isInteger(v)) erreurs[c.nom] = 'Nombre entier, sans virgule.';
    else if (c.type === 'nombre' && v !== null && c.min !== undefined && v < c.min) erreurs[c.nom] = `Minimum : ${c.min}.`;
    else if (c.requis && (v === null || v === '' || (Array.isArray(v) && !v.length))) erreurs[c.nom] = 'Champ obligatoire.';
  }
  return erreurs;
}

/**
 * @returns les valeurs saisies ({ nom: valeur }), ou null si annulé
 */
export async function formulaire({ titre, champs, valider, libelleOk = 'Enregistrer', intro = '', apercu }) {
  let resultat = null;

  // Recalcule les champs visibles et l'aperçu à partir des valeurs saisies
  const actualiser = (dialog) => {
    for (const c of champs.filter((ch) => ch.visibleSi)) {
      // Lecture de toutes les valeurs, y compris celles des champs encore cachés
      const tout = Object.fromEntries(champs.map((ch) => [ch.nom, dialog.querySelector(`[name="${ch.nom}"]`)?.value]));
      dialog.querySelector(`[data-champ="${c.nom}"]`).hidden = !c.visibleSi(tout);
    }
    if (apercu) dialog.querySelector('.apercu').innerHTML = apercu(lireChamps(dialog, champs).valeurs) || '';
  };

  const { valeur } = await fenetre({
    titre,
    contenu: `${intro ? `<p class="discret plein">${esc(intro)}</p>` : ''}${champs.map(htmlChamp).join('')}
      ${apercu ? '<div class="apercu" aria-live="polite"></div>' : ''}`,
    apresOuverture: (dialog) => {
      actualiser(dialog);
      dialog.addEventListener('input', (e) => {
        const erreur = e.target.closest('[data-champ]')?.querySelector('.erreur');
        if (erreur) erreur.hidden = true;
        actualiser(dialog);
      });
      dialog.addEventListener('change', () => actualiser(dialog));
    },
    boutons: [
      { libelle: 'Annuler', valeur: false },
      { libelle: libelleOk, valeur: true, style: 'principal' },
    ],
    avantFermeture: async (ok, dialog) => {
      if (!ok) return true;
      const { valeurs, brut, caches } = lireChamps(dialog, champs);
      const erreurs = { ...((await valider?.(valeurs)) || {}), ...erreursDeBase(champs, valeurs, brut, caches) };
      dialog.querySelectorAll('[data-champ]').forEach((zone) => {
        const message = erreurs[zone.dataset.champ];
        const el = zone.querySelector('.erreur');
        el.hidden = !message;
        el.textContent = message || '';
      });
      if (Object.values(erreurs).some(Boolean)) {
        dialog.querySelector('.erreur:not([hidden])')?.scrollIntoView({ block: 'center' });
        return false;
      }
      resultat = valeurs;
      return true;
    },
  });
  return valeur ? resultat : null;
}

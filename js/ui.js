/*
 * ui.js — Éléments d'interface réutilisables : messages et fenêtres.
 *
 * On n'utilise pas alert() / confirm() du navigateur : leurs boutons sont
 * petits, en anglais sur certaines tablettes, et on ne peut pas les styler.
 */
import { esc } from './utils.js';

/** Petit message en bas de l'écran qui disparaît tout seul. */
export function toast(message, type = 'ok') {
  const zone = document.getElementById('toasts');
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
 * @returns Promise<{ valeur, dialog }>
 */
export function fenetre({ titre, contenu = '', boutons = [], avantFermeture }) {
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

/*
 * fiche-camion.js — Formulaire de la fiche du camion.
 * Deux usages :
 *  - « creation » : au premier lancement, le propriétaire décrit son camion ;
 *  - « modification » : depuis Réglages, pour corriger une information.
 */
import { lireCamion, enregistrerCamion, mettreAJourKm } from '../camion.js';
import { esc, lireNombre, aujourdhui } from '../utils.js';
import { toast } from '../ui.js';

const CARBURANTS = ['Diesel', 'Essence', 'GNC / gaz', 'Électrique', 'Hybride', 'Autre'];

export async function afficher(zone, { mode = 'modification', apresEnregistrement } = {}) {
  const camion = (await lireCamion()) || {};
  const creation = mode === 'creation';
  const anneeMax = new Date().getFullYear() + 1;

  zone.innerHTML = `
    ${creation ? `
      <div class="carte carte-accueil">
        <div class="grand-icone">🚚</div>
        <h2>Bienvenue dans Mon Camion</h2>
        <p>Commencez par décrire votre camion. Seuls les champs marqués <strong>*</strong> sont obligatoires,
        le reste pourra être complété plus tard dans Réglages.</p>
      </div>` : ''}

    <form class="carte formulaire" id="form-camion" novalidate>
      <label class="champ">
        <span>Immatriculation *</span>
        <input name="immatriculation" required autocapitalize="characters" autocomplete="off"
               placeholder="ex. 1-ABC-123" value="${esc(camion.immatriculation)}">
        <small class="erreur" hidden></small>
      </label>

      <div class="deux-colonnes">
        <label class="champ">
          <span>Marque</span>
          <input name="marque" autocomplete="off" placeholder="ex. Volvo" value="${esc(camion.marque)}">
        </label>
        <label class="champ">
          <span>Modèle</span>
          <input name="modele" autocomplete="off" placeholder="ex. FH 460" value="${esc(camion.modele)}">
        </label>
      </div>

      <div class="deux-colonnes">
        <label class="champ">
          <span>Année</span>
          <input name="annee" inputmode="numeric" placeholder="ex. 2019" value="${esc(camion.annee ?? '')}">
          <small class="erreur" hidden></small>
        </label>
        <label class="champ">
          <span>Carburant</span>
          <select name="carburant">
            ${CARBURANTS.map((c) => `<option ${c === (camion.carburant || 'Diesel') ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </label>
      </div>

      <label class="champ">
        <span>Masse maximale autorisée (tonnes)</span>
        <input name="mma" inputmode="decimal" placeholder="ex. 19" value="${esc(camion.mma ?? '')}">
        <small class="aide">Inscrite sur le certificat d'immatriculation. Au-delà de 3,5 t, le prélèvement kilométrique s'applique.</small>
        <small class="erreur" hidden></small>
      </label>

      <label class="champ">
        <span>Kilométrage actuel au compteur *</span>
        <input name="kmActuel" inputmode="numeric" required placeholder="ex. 245000" value="${esc(camion.kmActuel ?? '')}">
        <small class="erreur" hidden></small>
      </label>

      <button type="submit" class="bouton bouton-principal bouton-large">
        ${creation ? 'Enregistrer et commencer' : 'Enregistrer'}
      </button>
      ${creation ? '' : '<a href="#/reglages" class="bouton bouton-secondaire bouton-large">Annuler</a>'}
    </form>`;

  const formulaire = zone.querySelector('#form-camion');
  formulaire.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fiche = lireEtVerifier(formulaire, anneeMax);
    if (!fiche) return;

    // Le km passe par la règle commune (le compteur ne recule pas sans confirmation)
    const kmSaisi = fiche.kmActuel;
    delete fiche.kmActuel;
    if (creation) {
      await enregistrerCamion({ ...fiche, kmActuel: kmSaisi, kmDate: aujourdhui(), creeLe: aujourdhui() });
    } else {
      await enregistrerCamion({ ...camion, ...fiche });
      if (kmSaisi !== camion.kmActuel && !(await mettreAJourKm(kmSaisi))) return;
    }

    toast('Fiche du camion enregistrée');
    if (apresEnregistrement) apresEnregistrement();
    else location.hash = '#/reglages';
  });
}

/**
 * Lit le formulaire, affiche les erreurs sous les champs concernés.
 * @returns la fiche, ou null s'il y a une erreur
 */
function lireEtVerifier(formulaire, anneeMax) {
  const valeur = (nom) => formulaire.elements[nom].value.trim();
  const erreurs = {};

  const immatriculation = valeur('immatriculation').toUpperCase();
  if (!immatriculation) erreurs.immatriculation = "L'immatriculation est obligatoire.";

  const annee = lireNombre(valeur('annee'));
  if (annee !== null && (!Number.isInteger(annee) || annee < 1970 || annee > anneeMax)) {
    erreurs.annee = `Année entre 1970 et ${anneeMax}.`;
  }

  const mma = lireNombre(valeur('mma'));
  if (mma !== null && (mma <= 0 || mma > 60)) erreurs.mma = 'Valeur entre 0 et 60 tonnes.';

  const kmActuel = lireNombre(valeur('kmActuel'));
  if (kmActuel === null) erreurs.kmActuel = 'Le kilométrage est obligatoire.';
  else if (kmActuel < 0 || !Number.isInteger(kmActuel)) erreurs.kmActuel = 'Un nombre entier de km, sans virgule.';

  // Affiche ou cache chaque message d'erreur
  formulaire.querySelectorAll('.champ').forEach((champ) => {
    const nom = champ.querySelector('input, select')?.name;
    const zoneErreur = champ.querySelector('.erreur');
    if (!zoneErreur) return;
    zoneErreur.hidden = !erreurs[nom];
    zoneErreur.textContent = erreurs[nom] || '';
  });

  if (Object.keys(erreurs).length) {
    formulaire.querySelector('.erreur:not([hidden])')?.closest('.champ').querySelector('input')?.focus();
    return null;
  }
  return {
    immatriculation,
    marque: valeur('marque'),
    modele: valeur('modele'),
    annee,
    carburant: valeur('carburant'),
    mma,
    kmActuel,
  };
}

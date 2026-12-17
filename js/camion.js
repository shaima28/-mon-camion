/*
 * camion.js — Règles sur la fiche du camion et son kilométrage.
 * Séparé de l'affichage pour être réutilisé par les voyages, les pleins
 * et les entretiens aux étapes suivantes.
 */
import { lire, enregistrer } from './db.js';
import { aujourdhui, km } from './utils.js';
import { confirmer } from './ui.js';

const ID_CAMION = 'principal'; // un seul camion dans l'app

export const lireCamion = () => lire('camion', ID_CAMION);

export async function enregistrerCamion(fiche) {
  return enregistrer('camion', { ...fiche, id: ID_CAMION });
}

/**
 * Met à jour le kilométrage du camion.
 * Règle : le compteur ne recule jamais. Un km plus petit que le précédent
 * est presque toujours une faute de frappe, on demande donc confirmation.
 * @returns true si le km a été enregistré
 */
export async function mettreAJourKm(nouveauKm, { date = aujourdhui() } = {}) {
  const camion = await lireCamion();
  if (!camion) return false;

  if (nouveauKm < camion.kmActuel) {
    const ok = await confirmer(
      `Le kilométrage saisi (${km(nouveauKm)}) est plus petit que le dernier connu (${km(camion.kmActuel)}). ` +
      'Est-ce bien correct ?',
      { libelleOui: 'Oui, enregistrer' }
    );
    if (!ok) return false;
  }
  await enregistrerCamion({ ...camion, kmActuel: nouveauKm, kmDate: date });
  return true;
}

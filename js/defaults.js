/*
 * defaults.js — Valeurs proposées au premier lancement.
 * Le propriétaire peut ensuite les renommer, les masquer ou en ajouter.
 *
 * « parDefaut: true » marque les éléments fournis par l'app : on peut les
 * masquer mais pas les supprimer, pour ne jamais casser d'anciennes saisies.
 */
import { tout, enregistrer, lireReglage, ecrireReglage } from './db.js';

export const CATEGORIES_DEFAUT = [
  { id: 'carburant', nom: 'Carburant', icone: '⛽' },
  { id: 'adblue', nom: 'AdBlue', icone: '💧' },
  { id: 'peage', nom: 'Péage et prélèvement kilométrique', icone: '🛣️' },
  { id: 'entretien', nom: 'Entretien', icone: '🔧' },
  { id: 'reparation', nom: 'Réparation', icone: '🛠️' },
  { id: 'pneus', nom: 'Pneus', icone: '🛞' },
  { id: 'assurance', nom: 'Assurance', icone: '🛡️' },
  { id: 'taxe-circulation', nom: 'Taxe de circulation', icone: '🏛️' },
  { id: 'controle-technique', nom: 'Contrôle technique', icone: '✅' },
  { id: 'salaire', nom: 'Salaire chauffeur', icone: '👤' },
  { id: 'credit-leasing', nom: 'Crédit ou leasing', icone: '🏦' },
  { id: 'parking', nom: 'Parking', icone: '🅿️' },
  { id: 'divers', nom: 'Divers', icone: '📦' },
];

// unite = ce que l'on multiplie par le tarif (ex. : 12 tonnes × 15 €)
export const MODES_DEFAUT = [
  { id: 'voyage', nom: 'Au voyage', unite: 'voyage' },
  { id: 'tonne', nom: 'À la tonne', unite: 't' },
  { id: 'km', nom: 'Au kilomètre', unite: 'km' },
  { id: 'heure', nom: "À l'heure", unite: 'h' },
  { id: 'journee', nom: 'À la journée', unite: 'jour' },
  { id: 'forfait', nom: 'Au forfait', unite: 'forfait' },
];

// Seuils d'alerte réglables dans Réglages
export const REGLAGES_DEFAUT = {
  alerteJours: 30,           // orange quand une échéance arrive dans moins de 30 jours
  alerteKm: 1000,            // orange quand un entretien arrive dans moins de 1 000 km
  rappelSauvegardeJours: 7,  // rappel de sauvegarde après 7 jours
};

/** Remplit les listes par défaut si elles sont vides (premier lancement). */
export async function initialiserValeursParDefaut() {
  if ((await tout('categories')).length === 0) {
    for (const [ordre, c] of CATEGORIES_DEFAUT.entries()) {
      await enregistrer('categories', { ...c, ordre, parDefaut: true, masquee: false });
    }
  }
  if ((await tout('modesFacturation')).length === 0) {
    for (const [ordre, m] of MODES_DEFAUT.entries()) {
      await enregistrer('modesFacturation', { ...m, ordre, parDefaut: true, masquee: false });
    }
  }
  for (const [cle, valeur] of Object.entries(REGLAGES_DEFAUT)) {
    if ((await lireReglage(cle)) === null) await ecrireReglage(cle, valeur);
  }
}

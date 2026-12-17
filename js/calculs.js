/*
 * calculs.js — Calculs d'argent, de kilomètres et de périodes.
 * Regroupés ici pour être utilisés à la fois par les écrans de saisie
 * (étape 3) et par les statistiques (étape 4) : un seul endroit à vérifier.
 *
 * Les montants sont ceux saisis par le propriétaire (tels que facturés ou
 * payés). L'app ne calcule pas la TVA.
 */

/** Arrondi au centime, pour éviter les 0,1 + 0,2 = 0,30000000000000004. */
export const auCentime = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Somme d'une liste de montants. */
export const somme = (liste, champ = 'montant') => auCentime(liste.reduce((t, x) => t + (Number(x[champ]) || 0), 0));

/** Distance d'un voyage, ou null si un des deux km manque. */
export function distanceVoyage(v) {
  if (v.kmDepart === null || v.kmDepart === undefined || v.kmArrivee === null || v.kmArrivee === undefined) return null;
  return v.kmArrivee - v.kmDepart;
}

/**
 * Quantité facturée : celle saisie, sinon la distance pour un mode « au km »,
 * sinon 1 (voyage, forfait…).
 */
export function quantiteFacturee({ quantite, unite, distance }) {
  if (quantite !== null && quantite !== undefined) return quantite;
  if (unite === 'km' && distance !== null) return distance;
  return 1;
}

/* ------------------------------ Périodes ------------------------------ */

/** « 2026-12 » pour le mois en cours. */
export function moisActuel() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** « 2026-12 » + (-1) → « 2026-11 ». */
export function decalerMois(mois, decalage) {
  const [a, m] = mois.split('-').map(Number);
  const d = new Date(a, m - 1 + decalage, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** « 2026-12 » → « décembre 2026 ». */
export function moisLisible(mois) {
  const [a, m] = mois.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-BE', { month: 'long', year: 'numeric' }).format(new Date(a, m - 1, 1));
}

export const duMois = (liste, mois) => liste.filter((x) => x.date?.startsWith(mois));

/* ---------------------------- Résumés d'argent ---------------------------- */

/** Ce qui a été gagné, dépensé et le bénéfice sur un mois. */
export function resumeMois(voyages, depenses, mois) {
  const voyagesMois = duMois(voyages, mois);
  const gagne = somme(voyagesMois);
  const depense = somme(duMois(depenses, mois));
  return {
    gagne,
    depense,
    benefice: auCentime(gagne - depense),
    nbVoyages: voyagesMois.length,
    km: voyagesMois.reduce((t, v) => t + (distanceVoyage(v) || 0), 0),
  };
}

/** Total de tous les voyages non payés, quelle que soit leur date. */
export const totalImpayes = (voyages) => somme(voyages.filter((v) => !v.paye));

/* ------------------------- Consommation de carburant ------------------------- */

/**
 * Consommation (L/100 km) de chaque plein, par la méthode « du plein au plein » :
 * les litres d'un plein ont servi à rouler depuis le plein précédent.
 * Nécessite des pleins complets avec le km au compteur.
 * @returns Map(idDépense → litres aux 100 km)
 */
export function consommationParPlein(depenses) {
  const pleins = depenses
    .filter((d) => d.categorieId === 'carburant' && d.litres > 0 && d.km !== null && d.km !== undefined)
    .sort((a, b) => a.km - b.km);
  const resultat = new Map();
  for (let i = 1; i < pleins.length; i += 1) {
    const parcourus = pleins[i].km - pleins[i - 1].km;
    if (parcourus > 0) resultat.set(pleins[i].id, Math.round((pleins[i].litres / parcourus) * 1000) / 10);
  }
  return resultat;
}

/** Consommation moyenne sur une liste de pleins (litres totaux / km totaux). */
export function consommationMoyenne(depenses) {
  const pleins = depenses
    .filter((d) => d.categorieId === 'carburant' && d.litres > 0 && d.km !== null && d.km !== undefined)
    .sort((a, b) => a.km - b.km);
  if (pleins.length < 2) return null;
  const litres = pleins.slice(1).reduce((t, d) => t + d.litres, 0); // le 1er plein ne compte pas
  const parcourus = pleins.at(-1).km - pleins[0].km;
  return parcourus > 0 ? Math.round((litres / parcourus) * 1000) / 10 : null;
}

/*
 * stats.js — Calculs des statistiques (onglet Stats).
 *
 * Une « période » est un intervalle de dates [debut ; fin[ (fin exclue) :
 * un mois, un trimestre ou une année. Tous les chiffres d'une période sont
 * calculés à partir des mêmes données, pour qu'ils se recoupent toujours.
 */
import { auCentime, somme } from './calculs.js';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/* =============================== Périodes =============================== */

/**
 * Construit une période.
 * @param type     'mois' | 'trimestre' | 'annee'
 * @param decalage 0 = la période en cours, -1 = la précédente, etc.
 */
export function periode(type, decalage = 0, reference = new Date()) {
  const a = reference.getFullYear();
  const m = reference.getMonth(); // 0 à 11
  let debut;
  let nbMois;
  if (type === 'mois') { debut = new Date(a, m + decalage, 1); nbMois = 1; }
  else if (type === 'trimestre') { debut = new Date(a, Math.floor(m / 3) * 3 + decalage * 3, 1); nbMois = 3; }
  else { debut = new Date(a + decalage, 0, 1); nbMois = 12; }
  const fin = new Date(debut.getFullYear(), debut.getMonth() + nbMois, 1);

  let libelle;
  if (type === 'mois') libelle = `${MOIS_LONGS[debut.getMonth()]} ${debut.getFullYear()}`;
  else if (type === 'trimestre') {
    const t = Math.floor(debut.getMonth() / 3) + 1;
    libelle = `${t}${t === 1 ? 'er' : 'e'} trimestre ${debut.getFullYear()} (${MOIS_COURTS[debut.getMonth()]} – ${MOIS_COURTS[debut.getMonth() + 2]})`;
  } else libelle = String(debut.getFullYear());

  return { type, decalage, debut: iso(debut), fin: iso(fin), libelle, nbMois };
}

/** La même période, un an plus tôt (pour la comparaison). */
export function memePeriodeAnPasse(p) {
  const [a, m] = p.debut.split('-').map(Number);
  const debut = new Date(a - 1, m - 1, 1);
  const fin = new Date(a - 1, m - 1 + p.nbMois, 1);
  const libelle = p.type === 'annee' ? String(a - 1) : p.libelle.replace(String(a), String(a - 1));
  return { ...p, debut: iso(debut), fin: iso(fin), libelle };
}

export const dansPeriode = (date, p) => Boolean(date) && date >= p.debut && date < p.fin;
const filtrer = (liste, p) => liste.filter((x) => dansPeriode(x.date, p));

/* ====================== Kilomètres réellement roulés ====================== */

/**
 * Toutes les lectures du compteur connues (voyages, pleins, entretiens,
 * fiche du camion). Elles servent à savoir combien de km le camion a roulé,
 * trajets à vide compris, et pas seulement les km des voyages facturés.
 */
export function lecturesCompteur({ camion, voyages, depenses, interventions }) {
  const lectures = [];
  const ajouter = (date, km) => { if (date && km !== null && km !== undefined) lectures.push({ date, km }); };
  voyages.forEach((v) => { ajouter(v.date, v.kmDepart); ajouter(v.date, v.kmArrivee); });
  depenses.forEach((d) => ajouter(d.date, d.km));
  interventions.forEach((i) => ajouter(i.date, i.km));
  if (camion) ajouter(camion.kmDate, camion.kmActuel);
  return lectures;
}

/**
 * Km roulés pendant la période = plus grande lecture de la période
 * − plus grande lecture d'avant la période (ou, à défaut, la plus petite
 * de la période). null si on n'a pas assez de lectures pour le savoir.
 */
export function kmRoules(lectures, p) {
  const pendant = lectures.filter((l) => dansPeriode(l.date, p)).map((l) => l.km);
  if (!pendant.length) return null;
  const avant = lectures.filter((l) => l.date < p.debut).map((l) => l.km);
  const depart = avant.length ? Math.max(...avant) : Math.min(...pendant);
  const roules = Math.max(...pendant) - depart;
  return roules > 0 ? roules : null;
}

/* ============================ Consommation ============================ */

/**
 * Consommation moyenne (L/100 km) des pleins de la période.
 * Le dernier plein AVANT la période sert de point de départ, pour que le
 * premier plein de la période compte aussi.
 */
export function consommationPeriode(depenses, p) {
  const pleins = depenses
    .filter((d) => d.categorieId === 'carburant' && d.litres > 0 && d.km !== null && d.km !== undefined)
    .sort((a, b) => a.km - b.km);
  const pendant = pleins.filter((d) => dansPeriode(d.date, p));
  const avant = pleins.filter((d) => d.date < p.debut);
  const serie = avant.length ? [avant.at(-1), ...pendant] : pendant;
  if (serie.length < 2) return null;
  const litres = serie.slice(1).reduce((t, d) => t + d.litres, 0);
  const parcourus = serie.at(-1).km - serie[0].km;
  return parcourus > 0 ? Math.round((litres / parcourus) * 1000) / 10 : null;
}

/* ============================ Indicateurs ============================ */

/** Tous les indicateurs d'une période. Les divisions par zéro donnent null. */
export function indicateurs(donnees, p) {
  const voyages = filtrer(donnees.voyages, p);
  const depenses = filtrer(donnees.depenses, p);
  const gagne = somme(voyages);
  const depense = somme(depenses);
  const benefice = auCentime(gagne - depense);
  const km = kmRoules(lecturesCompteur(donnees), p);
  const diviser = (a, b) => (b ? Math.round((a / b) * 100) / 100 : null);
  return {
    gagne,
    depense,
    benefice,
    nbVoyages: voyages.length,
    km,
    coutKm: diviser(depense, km),
    revenuKm: diviser(gagne, km),
    beneficeParVoyage: diviser(benefice, voyages.length),
    consommation: consommationPeriode(donnees.depenses, p),
    nonPayes: somme(voyages.filter((v) => !v.paye)),
  };
}

/** Évolution en % par rapport à une valeur précédente (null si non comparable). */
export function evolution(actuel, precedent) {
  if (actuel === null || precedent === null || precedent === undefined || precedent === 0) return null;
  return Math.round(((actuel - precedent) / Math.abs(precedent)) * 100);
}

/* ============================ Détails ============================ */

/** Bénéfice, gains et dépenses de chacun des 12 mois qui finissent avec la période. */
export function douzeMois(donnees, p) {
  const [a, m] = p.fin.split('-').map(Number); // fin exclue : le dernier mois est m - 1
  return Array.from({ length: 12 }, (_, i) => {
    const debut = new Date(a, m - 1 - 12 + i, 1);
    const mois = { debut: iso(debut), fin: iso(new Date(debut.getFullYear(), debut.getMonth() + 1, 1)) };
    const gagne = somme(filtrer(donnees.voyages, mois));
    const depense = somme(filtrer(donnees.depenses, mois));
    return {
      cle: mois.debut.slice(0, 7),
      court: MOIS_COURTS[debut.getMonth()],
      long: `${MOIS_LONGS[debut.getMonth()]} ${debut.getFullYear()}`,
      gagne,
      depense,
      benefice: auCentime(gagne - depense),
    };
  });
}

/** Dépenses de la période regroupées par catégorie, de la plus grosse à la plus petite. */
export function parCategorie(donnees, p) {
  const groupes = new Map();
  for (const d of filtrer(donnees.depenses, p)) groupes.set(d.categorieId, (groupes.get(d.categorieId) || 0) + d.montant);
  return [...groupes.entries()]
    .map(([id, montant]) => {
      const c = donnees.categories.find((cat) => cat.id === id);
      return { id, nom: c?.nom || 'Sans catégorie', icone: c?.icone || '🏷️', montant: auCentime(montant) };
    })
    .sort((a, b) => b.montant - a.montant);
}

/** Voyages de la période regroupés par client, du plus gros au plus petit. */
export function parClient(donnees, p) {
  const groupes = new Map();
  for (const v of filtrer(donnees.voyages, p)) {
    const g = groupes.get(v.clientId) || { nom: v.clientNom, total: 0, nb: 0, nonPaye: 0, km: 0 };
    g.total += v.montant;
    g.nb += 1;
    if (!v.paye) g.nonPaye += v.montant;
    if (v.kmArrivee !== null && v.kmArrivee !== undefined && v.kmDepart !== null && v.kmDepart !== undefined) g.km += v.kmArrivee - v.kmDepart;
    groupes.set(v.clientId, g);
  }
  return [...groupes.values()]
    .map((g) => ({ ...g, total: auCentime(g.total), nonPaye: auCentime(g.nonPaye) }))
    .sort((a, b) => b.total - a.total);
}

/** Consommation de chaque plein des 12 derniers mois de la période (pour la courbe). */
export function seriesConsommation(depenses, p, consoParPlein) {
  const [a, m] = p.fin.split('-').map(Number);
  const debut = iso(new Date(a, m - 1 - 12, 1));
  return depenses
    .filter((d) => consoParPlein.has(d.id) && d.date >= debut && d.date < p.fin)
    .sort((x, y) => x.date.localeCompare(y.date) || x.km - y.km)
    .map((d) => ({ date: d.date, km: d.km, valeur: consoParPlein.get(d.id) }));
}

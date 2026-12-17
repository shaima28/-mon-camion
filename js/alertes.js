/*
 * alertes.js — Calcul de l'état de chaque entretien et de chaque échéance.
 *
 * Couleurs :
 *   rouge   = en retard (km ou date dépassés)
 *   orange  = bientôt (moins de X km ou X jours, réglable dans Réglages)
 *   vert    = à jour
 *   inconnu = on ne sait pas quand il a été fait la dernière fois
 *
 * Aucun résultat n'est stocké : tout est recalculé à chaque affichage à
 * partir de l'historique. Supprimer une intervention met donc
 * automatiquement les alertes à jour.
 */
import { tout, lireReglage } from './db.js';
import { lireCamion } from './camion.js';
import { joursJusqua, joursEntre, ajouterMois, km, dateLisible } from './utils.js';

const RANG = { rouge: 0, orange: 1, inconnu: 2, vert: 3 };

export async function lireSeuils() {
  return {
    alerteJours: await lireReglage('alerteJours', 30),
    alerteKm: await lireReglage('alerteKm', 1000),
  };
}

/**
 * Quand l'opération a-t-elle été faite pour la dernière fois ?
 * 1) la plus récente intervention de l'historique qui la contient ;
 * 2) sinon, la date/km saisis à la création de l'opération (avant l'app).
 */
export function derniereFois(operation, interventions) {
  const faites = interventions
    .filter((i) => i.operations?.includes(operation.id))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.km ?? 0) - (a.km ?? 0));
  if (faites.length) return { date: faites[0].date, km: faites[0].km ?? null };
  if (operation.derniereFoisDate || operation.derniereFoisKm != null) {
    return { date: operation.derniereFoisDate || null, km: operation.derniereFoisKm ?? null };
  }
  return null;
}

/** État d'une opération d'entretien. */
export function etatOperation(operation, interventions, kmActuel, seuils) {
  const base = derniereFois(operation, interventions);
  const etat = {
    nature: 'entretien', id: operation.id, nom: operation.nom, base, statut: 'inconnu',
    resteKm: null, resteJours: null, prochaineKm: null, prochaineDate: null, progression: null,
  };
  if (!base) return etat;

  // Part de l'intervalle déjà « consommée », en km et en temps ; on garde la plus grande
  const parts = [];
  if (operation.intervalleKm && base.km !== null) {
    etat.prochaineKm = base.km + operation.intervalleKm;
    etat.resteKm = etat.prochaineKm - kmActuel;
    parts.push((kmActuel - base.km) / operation.intervalleKm);
  }
  if (operation.intervalleMois && base.date) {
    etat.prochaineDate = ajouterMois(base.date, operation.intervalleMois);
    etat.resteJours = joursJusqua(etat.prochaineDate);
    const duree = Math.max(1, joursEntre(base.date, etat.prochaineDate));
    parts.push((duree - etat.resteJours) / duree);
  }
  if (!parts.length) return etat; // ex. intervalle en km, mais km de la dernière fois inconnu

  etat.progression = Math.min(1, Math.max(0, ...parts));
  const enRetard = (etat.resteKm !== null && etat.resteKm <= 0) || (etat.resteJours !== null && etat.resteJours <= 0);
  const bientot = (etat.resteKm !== null && etat.resteKm <= seuils.alerteKm)
    || (etat.resteJours !== null && etat.resteJours <= seuils.alerteJours);
  etat.statut = enRetard ? 'rouge' : bientot ? 'orange' : 'vert';
  return etat;
}

/** État d'une échéance administrative (contrôle technique, assurance…). */
export function etatEcheance(echeance, seuils) {
  const resteJours = joursJusqua(echeance.dateExpiration);
  return {
    nature: 'echeance', id: echeance.id, nom: echeance.nom, resteJours,
    prochaineDate: echeance.dateExpiration,
    statut: resteJours <= 0 ? 'rouge' : resteJours <= seuils.alerteJours ? 'orange' : 'vert',
  };
}

/** Phrase courte qui explique l'état, pour l'affichage. */
export function texteEtat(etat) {
  const jours = (n) => `${n} jour${Math.abs(n) > 1 ? 's' : ''}`;
  if (etat.nature === 'echeance') {
    if (etat.resteJours < 0) return `Expirée depuis ${jours(-etat.resteJours)} (${dateLisible(etat.prochaineDate)})`;
    if (etat.resteJours === 0) return "Expire aujourd'hui";
    return `Expire dans ${jours(etat.resteJours)} (${dateLisible(etat.prochaineDate)})`;
  }
  if (etat.statut === 'inconnu') {
    return etat.base ? 'Indiquez le km de la dernière fois pour calculer la prochaine' : 'Indiquez quand il a été fait la dernière fois';
  }
  const morceaux = [];
  if (etat.resteKm !== null) {
    morceaux.push(etat.resteKm <= 0 ? `dépassé de ${km(-etat.resteKm)}` : `dans ${km(etat.resteKm)}`);
  }
  if (etat.resteJours !== null) {
    morceaux.push(etat.resteJours < 0 ? `en retard de ${jours(-etat.resteJours)}`
      : etat.resteJours === 0 ? "aujourd'hui" : `le ${dateLisible(etat.prochaineDate)}`);
  }
  const phrase = morceaux.join(' ou ');
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** Toutes les alertes, de la plus urgente à la moins urgente. */
export async function calculerAlertes() {
  const [camion, operations, interventions, echeances, seuils] = await Promise.all([
    lireCamion(), tout('planEntretien'), tout('interventions'), tout('echeances'), lireSeuils(),
  ]);
  const etats = [
    ...operations.map((op) => etatOperation(op, interventions, camion.kmActuel, seuils)),
    ...echeances.map((e) => etatEcheance(e, seuils)),
  ];
  // Urgence : couleur d'abord, puis le plus proche (en jours, ou à défaut en progression)
  const proximite = (e) => e.resteJours ?? (e.progression !== null ? (1 - e.progression) * 365 : 9999);
  return etats.sort((a, b) => RANG[a.statut] - RANG[b.statut] || proximite(a) - proximite(b));
}

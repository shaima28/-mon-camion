/*
 * periode.js — Sélecteur de mois « ◀ décembre 2026 ▶ » partagé par les écrans.
 * Le mois choisi est retenu pendant que l'app est ouverte, pour qu'on
 * retrouve le même mois en passant de Voyages à Dépenses.
 */
import { moisActuel, decalerMois, moisLisible } from './calculs.js';

let moisChoisi = moisActuel();

export const moisAffiche = () => moisChoisi;

export function htmlSelecteurMois() {
  const estActuel = moisChoisi === moisActuel();
  return `
    <div class="selecteur-mois">
      <button class="bouton-icone" data-mois="-1" aria-label="Mois précédent">◀</button>
      <strong>${moisLisible(moisChoisi)}</strong>
      <button class="bouton-icone" data-mois="1" aria-label="Mois suivant" ${estActuel ? 'disabled' : ''}>▶</button>
    </div>`;
}

/** Branche les flèches ; `redessiner` est appelé après chaque changement de mois. */
export function brancherSelecteurMois(racine, redessiner) {
  racine.querySelectorAll('[data-mois]').forEach((bouton) => {
    bouton.addEventListener('click', () => {
      moisChoisi = decalerMois(moisChoisi, Number(bouton.dataset.mois));
      redessiner();
    });
  });
}

/* ---------------------------------------------------------------------------
 * Choix d'une période « Mois / Trimestre / Année » + flèches, utilisé par
 * les écrans Stats et Comptabilité. Chaque écran garde son propre choix.
 * ------------------------------------------------------------------------- */

/** @param etat { type, decalage } ; @param libelle le nom de la période affichée */
export function htmlChoixPeriode(etat, libelle) {
  return `
    <section class="carte filtres">
      <div class="segments" role="group" aria-label="Période">
        ${[['mois', 'Mois'], ['trimestre', 'Trimestre'], ['annee', 'Année']].map(([v, l]) =>
          `<button class="segment ${etat.type === v ? 'actif' : ''}" data-type="${v}" aria-pressed="${etat.type === v}">${l}</button>`).join('')}
      </div>
      <div class="selecteur-mois">
        <button class="bouton-icone" data-decalage="-1" aria-label="Période précédente">◀</button>
        <strong>${libelle}</strong>
        <button class="bouton-icone" data-decalage="1" aria-label="Période suivante" ${etat.decalage >= 0 ? 'disabled' : ''}>▶</button>
      </div>
    </section>`;
}

/** Branche les boutons ; modifie `etat` puis appelle `redessiner`. */
export function brancherChoixPeriode(zone, etat, redessiner) {
  zone.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
    etat.type = b.dataset.type;
    etat.decalage = 0;
    redessiner();
  }));
  zone.querySelectorAll('[data-decalage]').forEach((b) => b.addEventListener('click', () => {
    etat.decalage += Number(b.dataset.decalage);
    redessiner();
  }));
}

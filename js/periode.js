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

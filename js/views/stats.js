/*
 * stats.js (écran) — Onglet « Stats » : tableaux de bord et graphiques.
 *
 * En haut, le choix de la période (mois, trimestre, année). Tout ce qui
 * est en dessous porte sur cette période, pour que les chiffres se recoupent :
 *  1. les indicateurs clés, comparés à la même période l'an passé ;
 *  2. le bénéfice des 12 derniers mois ;
 *  3. où part l'argent (dépenses par catégorie) ;
 *  4. les clients ;
 *  5. la consommation de carburant.
 * Chaque graphique a un tableau « Voir les chiffres » : rien n'est caché
 * derrière une info-bulle.
 */
import { tout } from '../db.js';
import { lireCamion } from '../camion.js';
import { esc, euros, km } from '../utils.js';
import { consommationParPlein } from '../calculs.js';
import {
  periode, memePeriodeAnPasse, indicateurs, evolution, douzeMois, parCategorie, parClient, seriesConsommation,
} from '../stats.js';
import { colonnesSignees, courbe } from '../graphiques.js';

let typePeriode = 'mois';
let decalage = 0;
let zoneCourante = null;

// Formats d'affichage
const eurosRonds = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const formatAxeEuros = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)} k€` : eurosRonds.format(v));
const parKm = (v) => `${String(v.toFixed(2)).replace('.', ',')} €/km`;
const conso = (v) => `${String(v).replace('.', ',')} L/100 km`;
const pourcent = (v) => `${Math.round(v)} %`;
// « 2026-12-05 » lu en heure locale (new Date('2026-12-05') le lirait en UTC)
const dateLocale = (iso) => { const [a, m, j] = iso.split('-').map(Number); return new Date(a, m - 1, j); };

/**
 * Indicateurs affichés en tuiles.
 * sens : +1 si une hausse est une bonne nouvelle, -1 si c'est une mauvaise, 0 si neutre.
 */
const TUILES = [
  { cle: 'gagne', libelle: 'Gagné', format: euros, sens: 1 },
  { cle: 'depense', libelle: 'Dépensé', format: euros, sens: -1 },
  { cle: 'km', libelle: 'Km roulés', format: km, sens: 0 },
  { cle: 'nbVoyages', libelle: 'Voyages', format: String, sens: 1 },
  { cle: 'revenuKm', libelle: 'Revenu par km', format: parKm, sens: 1 },
  { cle: 'coutKm', libelle: 'Coût par km', format: parKm, sens: -1 },
  { cle: 'beneficeParVoyage', libelle: 'Bénéfice par voyage', format: euros, sens: 1 },
  { cle: 'consommation', libelle: 'Consommation', format: conso, sens: -1 },
];

/** Ligne « ▲ 12 % vs décembre 2025 », colorée selon que c'est bon ou mauvais. */
function htmlEvolution(actuel, precedent, sens, libellePrecedent) {
  const ev = evolution(actuel, precedent);
  if (ev === null) return `<span class="evolution neutre">Pas de comparaison avec ${esc(libellePrecedent)}</span>`;
  const fleche = ev > 0 ? '▲' : ev < 0 ? '▼' : '=';
  const qualite = ev === 0 || sens === 0 ? 'neutre' : ev * sens > 0 ? 'bonne' : 'mauvaise';
  return `<span class="evolution ${qualite}">${fleche} ${Math.abs(ev)} % vs ${esc(libellePrecedent)}</span>`;
}

/** Tableau repliable « Voir les chiffres », pour chaque graphique. */
function htmlTableau(entetes, lignes) {
  return `
    <details class="voir-chiffres">
      <summary>Voir les chiffres</summary>
      <div class="tableau-defilant">
        <table>
          <thead><tr>${entetes.map((e, i) => `<th class="${i ? 'nombre' : ''}">${esc(e)}</th>`).join('')}</tr></thead>
          <tbody>${lignes.map((l) => `<tr>${l.map((c, i) => `<td class="${i ? 'nombre' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </details>`;
}

export async function afficher(zone) {
  zoneCourante = zone;
  installerRedimensionnement();

  const [camion, voyages, depenses, interventions, categories] = await Promise.all([
    lireCamion(), tout('voyages'), tout('depenses'), tout('interventions'), tout('categories'),
  ]);
  const donnees = { camion, voyages, depenses, interventions, categories };
  const p = periode(typePeriode, decalage);
  const pAvant = memePeriodeAnPasse(p);
  const ind = indicateurs(donnees, p);
  const indAvant = indicateurs(donnees, pAvant);
  const mois = douzeMois(donnees, p);
  const categoriesP = parCategorie(donnees, p);
  const clients = parClient(donnees, p);
  const consoPoints = seriesConsommation(depenses, p, consommationParPlein(depenses));
  const libelleCourt = pAvant.type === 'trimestre' ? pAvant.libelle.replace(/ \(.*\)/, '') : pAvant.libelle;

  zone.innerHTML = `
    <section class="carte filtres">
      <div class="segments" role="group" aria-label="Période">
        ${[['mois', 'Mois'], ['trimestre', 'Trimestre'], ['annee', 'Année']].map(([v, l]) =>
          `<button class="segment ${typePeriode === v ? 'actif' : ''}" data-type="${v}" aria-pressed="${typePeriode === v}">${l}</button>`).join('')}
      </div>
      <div class="selecteur-mois">
        <button class="bouton-icone" data-decalage="-1" aria-label="Période précédente">◀</button>
        <strong>${esc(p.libelle)}</strong>
        <button class="bouton-icone" data-decalage="1" aria-label="Période suivante" ${decalage >= 0 ? 'disabled' : ''}>▶</button>
      </div>
    </section>

    ${!voyages.length && !depenses.length ? `
      <section class="carte bientot">
        <div class="grand-icone">📊</div>
        <h2>Pas encore de chiffres</h2>
        <p>Les statistiques apparaîtront dès les premiers voyages et dépenses enregistrés.</p>
      </section>` : `

    <section class="carte carte-large">
      <div class="tuile-heros">
        <span class="tuile-libelle">Bénéfice</span>
        <span class="heros ${ind.benefice < 0 ? 'negatif' : ''}">${euros(ind.benefice)}</span>
        ${htmlEvolution(ind.benefice, indAvant.benefice, 1, libelleCourt)}
      </div>
      <div class="tuiles">
        ${TUILES.map((t) => `
          <div class="tuile">
            <span class="tuile-libelle">${t.libelle}</span>
            <span class="tuile-valeur">${ind[t.cle] === null ? '—' : t.format(ind[t.cle])}</span>
            ${htmlEvolution(ind[t.cle], indAvant[t.cle], t.sens, libelleCourt)}
          </div>`).join('')}
      </div>
      <p class="discret petit">Km roulés : d'après les relevés du compteur (voyages, pleins, entretiens), trajets à vide compris.
      ${ind.nonPayes > 0 ? `<br>Dont ${euros(ind.nonPayes)} pas encore payés.` : ''}</p>
    </section>

    <section class="carte carte-large">
      <h2>Bénéfice des 12 derniers mois</h2>
      <p class="discret">Ce qui reste chaque mois après les dépenses. Touchez une colonne pour le détail.</p>
      <div class="legende">
        <span><i style="background:#257de0"></i>Bénéfice</span>
        <span><i style="background:#ec4647"></i>Perte</span>
      </div>
      <div id="graphique-mois"></div>
      ${htmlTableau(['Mois', 'Gagné', 'Dépensé', 'Bénéfice'], mois.map((m) => [m.long, euros(m.gagne), euros(m.depense), euros(m.benefice)]))}
    </section>

    <section class="carte">
      <h2>Où part l'argent</h2>
      ${categoriesP.length ? `
        <ul class="repartition">
          ${categoriesP.map((c) => `
            <li>
              <span>${c.icone} ${esc(c.nom)}</span>
              <span class="repartition-barre"><span style="width:${Math.max(2, Math.round((c.montant / categoriesP[0].montant) * 100))}%"></span></span>
              <strong>${euros(c.montant)}</strong>
            </li>`).join('')}
        </ul>
        ${htmlTableau(['Catégorie', 'Montant', 'Part'], categoriesP.map((c) => [c.nom, euros(c.montant), pourcent((c.montant / ind.depense) * 100)]))}`
        : '<p class="vide">Aucune dépense sur cette période.</p>'}
    </section>

    <section class="carte">
      <h2>Clients</h2>
      ${clients.length ? `
        <div class="tableau-defilant">
          <table class="tableau-clients">
            <thead><tr><th>Client</th><th class="nombre">Voyages</th><th class="nombre">Facturé</th><th class="nombre">Non payé</th></tr></thead>
            <tbody>
              ${clients.map((c) => `
                <tr>
                  <td>${esc(c.nom)}
                    <span class="part" title="${pourcent((c.total / ind.gagne) * 100)} du chiffre"><span style="width:${Math.round((c.total / clients[0].total) * 100)}%"></span></span>
                  </td>
                  <td class="nombre">${c.nb}</td>
                  <td class="nombre">${euros(c.total)}</td>
                  <td class="nombre ${c.nonPaye > 0 ? 'a-encaisser' : ''}">${c.nonPaye > 0 ? euros(c.nonPaye) : '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`
        : '<p class="vide">Aucun voyage sur cette période.</p>'}
    </section>

    <section class="carte carte-large">
      <h2>Consommation de carburant</h2>
      ${consoPoints.length >= 2 ? `
        <p class="discret">Litres aux 100 km à chaque plein, sur 12 mois. Touchez la courbe pour le détail.</p>
        <div id="graphique-conso"></div>
        ${htmlTableau(['Date', 'Km au compteur', 'Consommation'], consoPoints.map((c) => [dateLocale(c.date).toLocaleDateString('fr-BE'), km(c.km), conso(c.valeur)]))}`
        : '<p class="vide">Il faut au moins trois pleins complets avec litres et km pour tracer la courbe.</p>'}
    </section>`}`;

  // Les graphiques se dessinent une fois leur place connue dans la page
  const zoneMois = zone.querySelector('#graphique-mois');
  if (zoneMois) {
    colonnesSignees(zoneMois, mois.map((m) => ({
      court: m.court,
      long: m.long,
      valeur: m.benefice,
      details: [['gagné', euros(m.gagne)], ['dépensé', euros(m.depense)], ['bénéfice', euros(m.benefice)]],
    })), { formatAxe: formatAxeEuros, formatValeur: euros, titre: 'Bénéfice des 12 derniers mois' });
  }
  const zoneConso = zone.querySelector('#graphique-conso');
  if (zoneConso) {
    courbe(zoneConso, consoPoints.map((c) => ({
      libelle: dateLocale(c.date).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short' }),
      valeur: c.valeur,
      details: [['consommation', conso(c.valeur)], ['au compteur', km(c.km)]],
    })), { formatAxe: (v) => String(v).replace('.', ','), formatValeur: conso, titre: 'Consommation de carburant' });
  }

  // Filtres
  zone.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => {
    typePeriode = b.dataset.type;
    decalage = 0;
    afficher(zone);
  }));
  zone.querySelectorAll('[data-decalage]').forEach((b) => b.addEventListener('click', () => {
    decalage += Number(b.dataset.decalage);
    afficher(zone);
  }));
}

/** Redessine les graphiques quand la tablette tourne (portrait ↔ paysage). */
let redimensionnementInstalle = false;
function installerRedimensionnement() {
  if (redimensionnementInstalle) return;
  redimensionnementInstalle = true;
  let minuterie;
  window.addEventListener('resize', () => {
    clearTimeout(minuterie);
    minuterie = setTimeout(() => {
      if (location.hash === '#/stats' && zoneCourante) afficher(zoneCourante);
    }, 250);
  });
}

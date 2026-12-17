/*
 * accueil.js — Écran d'accueil.
 * Étape 1 : le camion, son kilométrage et l'état de la sauvegarde.
 * Les alertes (étape 2) et les chiffres du mois (étape 3) viendront s'ajouter ici.
 */
import { lireCamion, mettreAJourKm } from '../camion.js';
import { lireReglage } from '../db.js';
import { esc, km, dateLisible, joursDepuis, lireNombre } from '../utils.js';
import { demander, toast } from '../ui.js';
import { exporterSauvegarde } from '../backup.js';

export async function afficher(zone) {
  const camion = await lireCamion();
  const derniereSauvegarde = await lireReglage('derniereSauvegarde');
  const delaiRappel = await lireReglage('rappelSauvegardeJours', 7);
  const joursKm = joursDepuis(camion.kmDate);

  // Couleur de la carte sauvegarde : vert si récente, orange si trop ancienne
  const joursSauvegarde = joursDepuis(derniereSauvegarde);
  const sauvegardeOk = joursSauvegarde <= delaiRappel;
  const texteSauvegarde = derniereSauvegarde
    ? `Dernière sauvegarde : ${dateLisible(derniereSauvegarde)}${joursSauvegarde > 0 ? ` (il y a ${joursSauvegarde} jour${joursSauvegarde > 1 ? 's' : ''})` : " (aujourd'hui)"}`
    : 'Aucune sauvegarde pour le moment.';

  zone.innerHTML = `
    <section class="carte carte-camion">
      <div class="grand-icone">🚚</div>
      <div>
        <div class="immatriculation">${esc(camion.immatriculation)}</div>
        <div class="sous-titre">${esc([camion.marque, camion.modele].filter(Boolean).join(' ') || 'Mon camion')}</div>
      </div>
    </section>

    <section class="carte">
      <h2>Kilométrage</h2>
      <div class="grand-chiffre">${km(camion.kmActuel)}</div>
      <p class="discret">Mis à jour le ${dateLisible(camion.kmDate)}</p>
      ${joursKm > 7 ? `<p class="alerte-texte orange">Pensez à mettre le kilométrage à jour : les alertes d'entretien en dépendent.</p>` : ''}
      <button class="bouton bouton-principal bouton-large" id="bouton-km">Mettre à jour le km</button>
    </section>

    <section class="carte carte-alerte ${sauvegardeOk ? 'vert' : 'orange'}">
      <h2>${sauvegardeOk ? '✅' : '⚠️'} Sauvegarde</h2>
      <p>${texteSauvegarde}</p>
      ${sauvegardeOk ? '' : '<p>Une sauvegarde protège vos données si la tablette est perdue ou cassée.</p>'}
      <button class="bouton ${sauvegardeOk ? 'bouton-secondaire' : 'bouton-principal'} bouton-large" id="bouton-sauvegarde">
        Sauvegarder maintenant
      </button>
    </section>

    <section class="carte discrete">
      <h2>Prochainement sur cet écran</h2>
      <ul class="liste-simple">
        <li>🔔 Les alertes d'entretien et d'échéances (étape 2)</li>
        <li>💶 Ce que vous avez gagné, dépensé et votre bénéfice du mois (étape 3)</li>
      </ul>
    </section>`;

  zone.querySelector('#bouton-km').addEventListener('click', async () => {
    const saisie = await demander({
      titre: 'Mettre à jour le kilométrage',
      libelle: 'Kilométrage affiché au compteur',
      valeur: String(camion.kmActuel),
      inputmode: 'numeric',
      verifier: (v) => {
        const n = lireNombre(v);
        if (n === null) return 'Entrez un nombre.';
        if (n < 0 || !Number.isInteger(n)) return 'Un nombre entier de km, sans virgule.';
        return null;
      },
    });
    if (saisie === null) return;
    if (await mettreAJourKm(lireNombre(saisie))) {
      toast('Kilométrage enregistré');
      afficher(zone);
    }
  });

  zone.querySelector('#bouton-sauvegarde').addEventListener('click', async () => {
    if (await exporterSauvegarde()) afficher(zone);
  });
}

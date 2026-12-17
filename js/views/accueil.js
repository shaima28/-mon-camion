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
import { calculerAlertes, texteEtat } from '../alertes.js';
import { tout } from '../db.js';
import { resumeMois, moisActuel, moisLisible, totalImpayes } from '../calculs.js';
import { euros } from '../utils.js';

const LIBELLE_STATUT = { rouge: 'En retard', orange: 'Bientôt', inconnu: 'À compléter' };

/**
 * Carte des alertes : tout ce qui est en retard, proche ou à compléter.
 * Sa couleur est celle de l'alerte la plus grave.
 */
function htmlAlertes(alertes) {
  if (!alertes.length) {
    return `
      <section class="carte">
        <h2>🔔 Alertes</h2>
        <p>Ajoutez vos entretiens (vidange, pneus…) et vos échéances (contrôle technique, assurance…)
        pour être prévenu à temps.</p>
        <a href="#/camion" class="bouton bouton-secondaire bouton-large">Aller à l'onglet Camion</a>
      </section>`;
  }
  const aSurveiller = alertes.filter((a) => a.statut !== 'vert');
  if (!aSurveiller.length) {
    const prochaine = alertes[0];
    return `
      <section class="carte carte-alerte vert">
        <h2>✅ Tout est à jour</h2>
        <p class="discret">Prochaine : ${esc(prochaine.nom)} — ${esc(texteEtat(prochaine).toLowerCase())}</p>
        <a href="#/camion" class="bouton bouton-secondaire bouton-large">Voir l'entretien</a>
      </section>`;
  }
  const pire = aSurveiller[0].statut === 'inconnu' ? 'orange' : aSurveiller[0].statut;
  return `
    <section class="carte carte-alerte ${pire}">
      <h2>${pire === 'rouge' ? '🚨' : '⚠️'} Alertes (${aSurveiller.length})</h2>
      <ul class="liste-alertes">
        ${aSurveiller.map((a) => `
          <li>
            <span class="statut statut-${a.statut}">${LIBELLE_STATUT[a.statut]}</span>
            <span><strong>${esc(a.nom)}</strong><br><span class="discret">${esc(texteEtat(a))}</span></span>
          </li>`).join('')}
      </ul>
      <a href="#/camion" class="bouton bouton-principal bouton-large">Voir l'entretien</a>
    </section>`;
}

export async function afficher(zone) {
  const camion = await lireCamion();
  const derniereSauvegarde = await lireReglage('derniereSauvegarde');
  const delaiRappel = await lireReglage('rappelSauvegardeJours', 7);
  const joursKm = joursDepuis(camion.kmDate);
  const alertes = await calculerAlertes();
  const [voyages, depenses] = await Promise.all([tout('voyages'), tout('depenses')]);
  const mois = resumeMois(voyages, depenses, moisActuel());
  const impayes = totalImpayes(voyages);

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

    ${htmlAlertes(alertes)}

    <section class="carte carte-mois">
      <h2>💶 ${moisLisible(moisActuel()).replace(/^./, (c) => c.toUpperCase())}</h2>
      <div class="chiffres">
        <div><span class="chiffre">${euros(mois.gagne)}</span><span>gagné</span></div>
        <div><span class="chiffre">${euros(mois.depense)}</span><span>dépensé</span></div>
        <div><span class="chiffre ${mois.benefice < 0 ? 'negatif' : 'positif'}">${euros(mois.benefice)}</span><span>bénéfice</span></div>
      </div>
      ${impayes > 0 ? `<p class="alerte-texte orange">💰 ${euros(impayes)} de voyages pas encore payés</p>` : ''}
      <div class="boutons-ligne">
        <a href="#/voyages" class="bouton bouton-secondaire">+ Voyage</a>
        <a href="#/depenses" class="bouton bouton-secondaire">+ Dépense</a>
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

    <section class="carte">
      <h2>📒 Comptabilité</h2>
      <p>Journal des recettes et dépenses, et fichier Excel à envoyer au comptable.</p>
      <a href="#/compta" class="bouton bouton-secondaire bouton-large">Ouvrir la comptabilité</a>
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

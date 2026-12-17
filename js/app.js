/*
 * app.js — Point de départ de l'application.
 *
 * 1. Prépare la base de données et les valeurs par défaut.
 * 2. Demande le code PIN s'il est activé.
 * 3. Au premier lancement, affiche la fiche du camion à remplir.
 * 4. Ensuite, affiche l'écran demandé dans l'adresse (#/accueil, #/reglages…).
 *
 * Navigation par « hash » (#/…) : simple, sans serveur, et le bouton
 * « retour » d'Android fonctionne naturellement.
 */
import { ouvrirBase } from './db.js';
import { initialiserValeursParDefaut } from './defaults.js';
import { lireCamion } from './camion.js';
import { verrouSiNecessaire } from './pin.js';
import * as accueil from './views/accueil.js';
import * as ficheCamion from './views/fiche-camion.js';
import * as reglages from './views/reglages.js';
import * as entretien from './views/entretien.js';
import * as voyages from './views/voyages.js';
import * as depenses from './views/depenses.js';
import * as stats from './views/stats.js';
import * as compta from './views/compta.js';

// Chaque écran : un titre et une fonction qui le dessine dans <main>
const ECRANS = {
  accueil: { titre: 'Accueil', afficher: accueil.afficher },
  voyages: { titre: 'Voyages', afficher: voyages.afficher },
  depenses: { titre: 'Dépenses', afficher: depenses.afficher },
  camion: { titre: 'Camion et entretien', afficher: entretien.afficher },
  stats: { titre: 'Statistiques', afficher: stats.afficher },
  compta: { titre: 'Comptabilité', afficher: compta.afficher, onglet: 'stats' },
  reglages: { titre: 'Réglages', afficher: reglages.afficher },
  'fiche-camion': { titre: 'Fiche du camion', afficher: (zone) => ficheCamion.afficher(zone, { mode: 'modification' }) },
};

const zone = document.getElementById('vue');

/** Affiche l'écran correspondant à l'adresse actuelle. */
async function afficherEcranCourant() {
  const nom = location.hash.replace('#/', '') || 'accueil';
  const ecran = ECRANS[nom] || ECRANS.accueil;

  document.getElementById('titre-ecran').textContent = ecran.titre;
  // Met en évidence l'onglet actif dans la barre du bas
  document.querySelectorAll('#navigation a').forEach((lien) => {
    lien.classList.toggle('actif', lien.dataset.route === (ecran.onglet || nom));
  });

  zone.innerHTML = '';
  zone.dataset.ecran = nom; // permet une mise en page propre à chaque écran (voir style.css)
  window.scrollTo(0, 0);
  try {
    await ecran.afficher(zone);
  } catch (erreur) {
    console.error(erreur);
    zone.innerHTML = '<div class="carte carte-alerte rouge"><p>Une erreur est survenue. Rechargez l\'application.</p></div>';
  }
}

/** Premier lancement : pas encore de camion → on affiche la fiche à remplir. */
async function premierLancement() {
  document.body.classList.add('sans-navigation');
  document.getElementById('titre-ecran').textContent = 'Bienvenue';
  zone.innerHTML = '';
  await ficheCamion.afficher(zone, {
    mode: 'creation',
    // Une fois la fiche enregistrée : on lance l'app normalement
    apresEnregistrement: () => {
      document.body.classList.remove('sans-navigation');
      // Changer l'adresse redessine l'écran ; si elle est déjà bonne, on le fait nous-mêmes
      if (location.hash === '#/accueil') afficherEcranCourant();
      else location.hash = '#/accueil';
    },
  });
}

let majDemandee = false; // devient true quand on appuie sur « Mettre à jour »

/** Enregistre le service worker et gère le bandeau « nouvelle version ». */
function preparerModeHorsLigne() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.register('./sw.js').then((inscription) => {
    const proposerMaj = (travailleur) => {
      const bandeau = document.getElementById('bandeau-maj');
      bandeau.hidden = false;
      document.getElementById('bouton-maj').onclick = () => {
        majDemandee = true;
        travailleur.postMessage('ACTIVER_NOUVELLE_VERSION');
      };
    };
    // Une nouvelle version attend déjà
    if (inscription.waiting && navigator.serviceWorker.controller) proposerMaj(inscription.waiting);
    // Une nouvelle version vient d'être téléchargée
    inscription.addEventListener('updatefound', () => {
      const nouveau = inscription.installing;
      nouveau?.addEventListener('statechange', () => {
        if (nouveau.state === 'installed' && navigator.serviceWorker.controller) proposerMaj(nouveau);
      });
    });
  }).catch((e) => console.warn('Service worker non enregistré :', e));

  // Quand la nouvelle version prend le relais, on recharge une seule fois.
  // Seulement si l'utilisateur l'a demandé : à la toute première installation,
  // le service worker prend aussi le relais, et un rechargement effacerait
  // la fiche du camion en cours de saisie.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!majDemandee) return;
    majDemandee = false;
    location.reload();
  });
}

/**
 * Demande au navigateur de ne pas effacer nos données quand la mémoire
 * de la tablette est pleine. Le résultat est affiché dans Réglages.
 */
async function demanderStockagePersistant() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch { /* pas grave : la sauvegarde manuelle reste la vraie protection */ }
}

async function demarrer() {
  preparerModeHorsLigne();
  await ouvrirBase();
  await initialiserValeursParDefaut();
  demanderStockagePersistant();

  await verrouSiNecessaire(); // attend le bon code PIN s'il est activé

  window.addEventListener('hashchange', afficherEcranCourant);

  if (!(await lireCamion())) {
    await premierLancement();
  } else {
    await afficherEcranCourant();
  }
}

demarrer();

/*
 * bientot.js — Écran provisoire pour les onglets des étapes suivantes.
 * Il dit clairement ce qui arrivera, pour que le propriétaire puisse
 * donner son avis avant que ce soit construit.
 */

const A_VENIR = {
  voyages: {
    icone: '🚚', etape: 3,
    texte: 'Enregistrer chaque voyage : client, trajet, kilomètres, mode de facturation et suivi des paiements.',
  },
  depenses: {
    icone: '💶', etape: 3,
    texte: 'Enregistrer chaque dépense par catégorie, avec le calcul de la consommation de carburant.',
  },
  camion: {
    icone: '🔧', etape: 2,
    texte: "Plan d'entretien, historique des réparations, échéances (contrôle technique, assurance…) et alertes.",
  },
  stats: {
    icone: '📊', etape: 4,
    texte: 'Tableaux de bord et graphiques : bénéfice par mois, coût par km, répartition des dépenses, meilleurs clients.',
  },
};

export function afficher(zone, nom) {
  const info = A_VENIR[nom];
  zone.innerHTML = `
    <div class="carte bientot">
      <div class="grand-icone">${info.icone}</div>
      <h2>Bientôt disponible</h2>
      <p>${info.texte}</p>
      <p class="etiquette">Prévu à l'étape ${info.etape}</p>
    </div>`;
}

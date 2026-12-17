/*
 * partage.js — Envoyer un fichier créé par l'app (sauvegarde, rappel
 * d'agenda, export Excel).
 *
 * Sur la tablette Android, le menu « Partager » permet de l'envoyer par
 * WhatsApp, Gmail, Drive… Si ce menu n'existe pas (ordinateur, vieux
 * navigateur), le fichier est simplement téléchargé.
 */

/** Télécharge le fichier dans le dossier Téléchargements. */
export function telecharger(fichier) {
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(fichier);
  lien.download = fichier.name;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 10000);
}

/**
 * Ouvre le menu « Partager » avec ce fichier, sinon le télécharge.
 * @returns 'partage' | 'annule' (l'utilisateur a fermé le menu) | 'telecharge'
 */
export async function partagerFichier(fichier, titre) {
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: titre });
      return 'partage';
    } catch (e) {
      if (e.name === 'AbortError') return 'annule';
      // Autre erreur (partage refusé) : on télécharge à la place
    }
  }
  telecharger(fichier);
  return 'telecharge';
}

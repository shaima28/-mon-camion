/*
 * backup.js — Sauvegarde et restauration de toutes les données.
 *
 * Les données n'existent que sur la tablette. La sauvegarde crée un fichier
 * (.json) que le propriétaire s'envoie sur WhatsApp, par e-mail ou copie
 * sur une clé USB. Avec ce fichier, tout peut être restauré, même sur une
 * nouvelle tablette.
 */
import { exporterTout, importerTout, ecrireReglage } from './db.js';
import { aujourdhui } from './utils.js';
import { toast, confirmer, informer } from './ui.js';

const SIGNATURE = 'mon-camion'; // permet de reconnaître nos fichiers
const FORMAT = 1;               // version du format, si on le fait évoluer un jour

/**
 * Crée le fichier de sauvegarde puis :
 *  - ouvre le menu « Partager » d'Android (WhatsApp, Gmail, Drive…) si possible ;
 *  - sinon, le télécharge dans le dossier Téléchargements.
 * @returns true si la sauvegarde a été produite
 */
export async function exporterSauvegarde() {
  // La date de sauvegarde est enregistrée AVANT l'export, pour qu'une
  // restauration de ce fichier n'affiche pas une ancienne date.
  const date = aujourdhui();
  await ecrireReglage('derniereSauvegarde', date);

  const contenu = {
    application: SIGNATURE,
    format: FORMAT,
    creeLe: new Date().toISOString(),
    donnees: await exporterTout(),
  };
  const nomFichier = `sauvegarde-camion-${date}.json`;
  const fichier = new File([JSON.stringify(contenu)], nomFichier, { type: 'application/json' });

  // 1) Menu de partage d'Android
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: 'Sauvegarde Mon Camion' });
      toast('Sauvegarde partagée');
      return true;
    } catch (e) {
      if (e.name === 'AbortError') {
        // Le partage a été annulé : on propose le téléchargement à la place
        if (!(await confirmer('Partage annulé. Voulez-vous plutôt télécharger le fichier sur la tablette ?', { libelleOui: 'Télécharger' }))) {
          return false;
        }
      }
    }
  }

  // 2) Téléchargement classique
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(fichier);
  lien.download = nomFichier;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 10000);
  toast('Sauvegarde téléchargée');
  return true;
}

/**
 * Restaure un fichier de sauvegarde choisi par l'utilisateur.
 * Toutes les données actuelles sont remplacées : on demande confirmation.
 * @returns true si la restauration a réussi
 */
export async function restaurerSauvegarde(fichier) {
  let contenu;
  try {
    contenu = JSON.parse(await fichier.text());
  } catch {
    await informer('Fichier illisible', "Ce fichier n'est pas une sauvegarde de Mon Camion.");
    return false;
  }

  if (contenu?.application !== SIGNATURE || !contenu.donnees) {
    await informer('Fichier non reconnu', "Ce fichier n'est pas une sauvegarde de Mon Camion.");
    return false;
  }
  if (contenu.format > FORMAT) {
    await informer('Version trop récente', "Cette sauvegarde vient d'une version plus récente de l'app. Mettez l'app à jour d'abord.");
    return false;
  }

  const dateFichier = new Date(contenu.creeLe).toLocaleDateString('fr-BE');
  const ok = await confirmer(
    `Restaurer la sauvegarde du ${dateFichier} ? Toutes les données actuelles de la tablette seront remplacées.`,
    { libelleOui: 'Restaurer', danger: true }
  );
  if (!ok) return false;

  try {
    await importerTout(contenu.donnees);
  } catch (e) {
    console.error(e);
    await informer('Échec', "La restauration a échoué. Aucune donnée n'a été modifiée.");
    return false;
  }
  toast('Sauvegarde restaurée');
  return true;
}

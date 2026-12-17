/*
 * db.js — Stockage des données sur la tablette (IndexedDB).
 *
 * IndexedDB est la base de données intégrée au navigateur. Elle fonctionne
 * hors ligne et garde les données d'une ouverture à l'autre.
 *
 * Pourquoi IndexedDB plutôt que localStorage ? localStorage est limité
 * (environ 5 Mo, texte seulement) et bloque l'écran pendant les lectures.
 * IndexedDB tient sans problème des années de voyages et de dépenses.
 *
 * Toutes les tables sont créées dès maintenant, même celles qui serviront
 * aux étapes suivantes : on évite ainsi une migration de données plus tard.
 */

const NOM_BASE = 'mon-camion';
const VERSION_BASE = 1;

// Liste des tables (« object stores ») et de leurs index de recherche
export const TABLES = {
  camion: { cle: 'id' },                       // une seule fiche, id = 'principal'
  clients: { cle: 'id', index: ['nom'] },
  voyages: { cle: 'id', index: ['date', 'clientId'] },
  depenses: { cle: 'id', index: ['date', 'categorieId'] },
  planEntretien: { cle: 'id' },
  interventions: { cle: 'id', index: ['date'] },
  echeances: { cle: 'id', index: ['dateExpiration'] },
  categories: { cle: 'id' },                   // catégories de dépenses
  modesFacturation: { cle: 'id' },
  reglages: { cle: 'cle' },                    // paires clé → valeur
};

let promesseBase = null;

/** Ouvre la base (une seule fois) et crée les tables au premier lancement. */
export function ouvrirBase() {
  if (promesseBase) return promesseBase;
  promesseBase = new Promise((resoudre, rejeter) => {
    const requete = indexedDB.open(NOM_BASE, VERSION_BASE);

    // Appelé seulement quand la base n'existe pas encore (ou change de version)
    requete.onupgradeneeded = () => {
      const base = requete.result;
      for (const [nom, def] of Object.entries(TABLES)) {
        if (base.objectStoreNames.contains(nom)) continue;
        const table = base.createObjectStore(nom, { keyPath: def.cle });
        for (const champ of def.index || []) table.createIndex(champ, champ);
      }
    };
    requete.onsuccess = () => resoudre(requete.result);
    requete.onerror = () => rejeter(requete.error);
  });
  return promesseBase;
}

/** Transforme une requête IndexedDB (basée sur des événements) en Promise. */
function enPromesse(requete) {
  return new Promise((resoudre, rejeter) => {
    requete.onsuccess = () => resoudre(requete.result);
    requete.onerror = () => rejeter(requete.error);
  });
}

/** Ouvre une transaction sur une table et renvoie la table. */
async function table(nom, mode = 'readonly') {
  const base = await ouvrirBase();
  return base.transaction(nom, mode).objectStore(nom);
}

export async function tout(nom) {
  return enPromesse((await table(nom)).getAll());
}

export async function lire(nom, cle) {
  return enPromesse((await table(nom)).get(cle));
}

/** Ajoute ou remplace un enregistrement (même identifiant = remplacement). */
export async function enregistrer(nom, valeur) {
  await enPromesse((await table(nom, 'readwrite')).put(valeur));
  return valeur;
}

export async function supprimer(nom, cle) {
  return enPromesse((await table(nom, 'readwrite')).delete(cle));
}

export async function compter(nom) {
  return enPromesse((await table(nom)).count());
}

/* ---------- Réglages : petites valeurs rangées par clé ---------- */

export async function lireReglage(cle, valeurParDefaut = null) {
  const ligne = await lire('reglages', cle);
  return ligne ? ligne.valeur : valeurParDefaut;
}

export async function ecrireReglage(cle, valeur) {
  return enregistrer('reglages', { cle, valeur });
}

/* ---------- Sauvegarde complète ---------- */

/** Renvoie le contenu de toutes les tables, pour le fichier de sauvegarde. */
export async function exporterTout() {
  const donnees = {};
  for (const nom of Object.keys(TABLES)) donnees[nom] = await tout(nom);
  return donnees;
}

/**
 * Remplace TOUTES les données par celles d'une sauvegarde.
 * Une seule transaction : si une erreur survient au milieu, rien n'est
 * modifié (soit tout est restauré, soit rien).
 */
export async function importerTout(donnees) {
  const base = await ouvrirBase();
  const noms = Object.keys(TABLES);
  return new Promise((resoudre, rejeter) => {
    const transaction = base.transaction(noms, 'readwrite');
    for (const nom of noms) {
      const t = transaction.objectStore(nom);
      t.clear();
      for (const ligne of donnees[nom] || []) t.put(ligne);
    }
    transaction.oncomplete = () => resoudre();
    transaction.onerror = () => rejeter(transaction.error);
    transaction.onabort = () => rejeter(transaction.error || new Error('Restauration annulée'));
  });
}

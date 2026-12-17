/*
 * compta.js — Comptabilité simplifiée et export Excel pour le comptable.
 *
 * L'app ne tient pas une comptabilité officielle : elle prépare un journal
 * propre des recettes (voyages facturés) et des dépenses, que le comptable
 * reprend dans ses propres outils.
 *
 * Recette = un voyage, à la date du voyage (date de facturation).
 * « Encaissée » = le voyage est marqué payé.
 * Les montants sont ceux saisis, sans distinction de TVA.
 */
import { somme, auCentime } from './calculs.js';
import { dansPeriode } from './stats.js';
import { creerClasseur, TYPE_MIME_XLSX } from './xlsx.js';
import { partagerFichier } from './partage.js';
import { aujourdhui, dateLisible } from './utils.js';

const MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** Tout ce qu'il faut pour l'écran et pour l'export, sur une période. */
export function preparerCompta({ voyages, depenses, categories }, p) {
  const nomCategorie = (id) => categories.find((c) => c.id === id)?.nom || 'Sans catégorie';
  const recettes = voyages.filter((v) => dansPeriode(v.date, p)).sort((a, b) => a.date.localeCompare(b.date));
  const sorties = depenses.filter((d) => dansPeriode(d.date, p)).sort((a, b) => a.date.localeCompare(b.date));

  // Journal : recettes et dépenses mêlées, dans l'ordre des dates
  const journal = [
    ...recettes.map((v) => ({
      date: v.date,
      type: 'Recette',
      libelle: `Voyage ${v.clientNom}${v.depart || v.arrivee ? ` (${[v.depart, v.arrivee].filter(Boolean).join(' → ')})` : ''}`,
      rubrique: v.clientNom,
      recette: v.montant,
      depense: null,
      etat: v.paye ? 'Encaissé' : 'À encaisser',
      note: v.note || '',
    })),
    ...sorties.map((d) => ({
      date: d.date,
      type: 'Dépense',
      libelle: [d.note, d.fournisseur].filter(Boolean).join(' — ') || nomCategorie(d.categorieId),
      rubrique: nomCategorie(d.categorieId),
      recette: null,
      depense: d.montant,
      etat: '',
      note: d.fournisseur || '',
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'Recette' ? -1 : 1));
  journal.forEach((ligne, i) => { ligne.numero = i + 1; });

  // Récapitulatif mois par mois sur la période
  const [annee, mois] = p.debut.split('-').map(Number);
  const recap = Array.from({ length: p.nbMois }, (_, i) => {
    const d = new Date(annee, mois - 1 + i, 1);
    const cle = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const r = somme(recettes.filter((v) => v.date.startsWith(cle)));
    const dep = somme(sorties.filter((x) => x.date.startsWith(cle)));
    return { libelle: `${MOIS_LONGS[d.getMonth()]} ${d.getFullYear()}`, recettes: r, depenses: dep, resultat: auCentime(r - dep) };
  });

  const totalRecettes = somme(recettes);
  const totalDepenses = somme(sorties);
  return {
    recettes,
    sorties,
    journal,
    recap,
    totaux: {
      recettes: totalRecettes,
      encaisse: somme(recettes.filter((v) => v.paye)),
      aEncaisser: somme(recettes.filter((v) => !v.paye)),
      depenses: totalDepenses,
      resultat: auCentime(totalRecettes - totalDepenses),
    },
    nomCategorie,
  };
}

/** Les feuilles du fichier Excel. */
function feuillesExcel(compta, p, camion) {
  const { totaux } = compta;
  return [
    {
      nom: 'Résumé',
      colonnes: [{ titre: 'Rubrique', largeur: 46, type: 'texte' }, { titre: 'Montant', largeur: 16, type: 'euro' }],
      lignes: [
        [`Camion : ${camion.immatriculation}${camion.marque ? ` (${[camion.marque, camion.modele].filter(Boolean).join(' ')})` : ''}`, null],
        [`Période : ${p.libelle}`, null],
        [`Exporté le : ${dateLisible(aujourdhui())}`, null],
        ['Recettes (voyages facturés)', totaux.recettes],
        ['   dont encaissées', totaux.encaisse],
        ['   dont à encaisser', totaux.aEncaisser],
        ['Dépenses', totaux.depenses],
        ['Résultat (recettes − dépenses)', totaux.resultat],
        ['Montants tels que saisis dans l\'app Mon Camion (TVA non distinguée).', null],
      ],
    },
    {
      nom: 'Journal',
      colonnes: [
        { titre: 'N°', largeur: 6, type: 'entier' },
        { titre: 'Date', largeur: 12, type: 'date' },
        { titre: 'Type', largeur: 10, type: 'texte' },
        { titre: 'Libellé', largeur: 44, type: 'texte' },
        { titre: 'Client / catégorie', largeur: 26, type: 'texte' },
        { titre: 'Recette', largeur: 14, type: 'euro' },
        { titre: 'Dépense', largeur: 14, type: 'euro' },
        { titre: 'Paiement', largeur: 13, type: 'texte' },
      ],
      lignes: compta.journal.map((l) => [l.numero, l.date, l.type, l.libelle, l.rubrique, l.recette, l.depense, l.etat]),
      totaux: [5, 6],
    },
    {
      nom: 'Recettes',
      colonnes: [
        { titre: 'Date', largeur: 12, type: 'date' },
        { titre: 'Client', largeur: 26, type: 'texte' },
        { titre: 'Départ', largeur: 18, type: 'texte' },
        { titre: 'Arrivée', largeur: 18, type: 'texte' },
        { titre: 'Km', largeur: 9, type: 'entier' },
        { titre: 'Facturation', largeur: 16, type: 'texte' },
        { titre: 'Quantité', largeur: 10, type: 'decimal' },
        { titre: 'Unité', largeur: 9, type: 'texte' },
        { titre: 'Tarif', largeur: 12, type: 'euro' },
        { titre: 'Montant', largeur: 14, type: 'euro' },
        { titre: 'Payé', largeur: 8, type: 'texte' },
        { titre: 'Payé le', largeur: 12, type: 'date' },
        { titre: 'Note', largeur: 30, type: 'texte' },
      ],
      lignes: compta.recettes.map((v) => [
        v.date, v.clientNom, v.depart, v.arrivee,
        v.kmArrivee !== null && v.kmArrivee !== undefined && v.kmDepart !== null && v.kmDepart !== undefined ? v.kmArrivee - v.kmDepart : null,
        v.modeNom, v.quantite, v.unite, v.tarif, v.montant, v.paye ? 'oui' : 'non', v.datePaiement, v.note,
      ]),
      totaux: [9],
    },
    {
      nom: 'Dépenses',
      colonnes: [
        { titre: 'Date', largeur: 12, type: 'date' },
        { titre: 'Catégorie', largeur: 30, type: 'texte' },
        { titre: 'Montant', largeur: 14, type: 'euro' },
        { titre: 'Litres', largeur: 9, type: 'decimal' },
        { titre: 'Km au compteur', largeur: 15, type: 'entier' },
        { titre: 'Fournisseur', largeur: 24, type: 'texte' },
        { titre: 'Note', largeur: 36, type: 'texte' },
      ],
      lignes: compta.sorties.map((d) => [d.date, compta.nomCategorie(d.categorieId), d.montant, d.litres, d.km, d.fournisseur, d.note]),
      totaux: [2],
    },
    {
      nom: 'Récap mensuel',
      colonnes: [
        { titre: 'Mois', largeur: 18, type: 'texte' },
        { titre: 'Recettes', largeur: 14, type: 'euro' },
        { titre: 'Dépenses', largeur: 14, type: 'euro' },
        { titre: 'Résultat', largeur: 14, type: 'euro' },
      ],
      // Résultat en formule (= recettes − dépenses), pour que le comptable la voie
      lignes: compta.recap.map((m, i) => [m.libelle, m.recettes, m.depenses, { formule: `B${i + 2}-C${i + 2}`, valeur: m.resultat }]),
      totaux: [1, 2, 3],
    },
  ];
}

/** « 1-ABC-123 » + trimestre 4 de 2026 → « compta-camion-1ABC123-2026-T4.xlsx ». */
function nomFichier(p, camion) {
  const immat = String(camion.immatriculation || '').replace(/[^A-Za-z0-9]/g, '');
  const [annee, mois] = p.debut.split('-');
  const suffixe = p.type === 'mois' ? `${annee}-${mois}` : p.type === 'trimestre' ? `${annee}-T${Math.floor((Number(mois) - 1) / 3) + 1}` : annee;
  return `compta-camion-${immat}-${suffixe}.xlsx`;
}

/** Crée le fichier Excel de la période et l'envoie (menu Partager ou téléchargement). */
export async function exporterExcel(donnees, p, camion) {
  const compta = preparerCompta(donnees, p);
  const octets = creerClasseur(feuillesExcel(compta, p, camion));
  const fichier = new File([octets], nomFichier(p, camion), { type: TYPE_MIME_XLSX });
  return partagerFichier(fichier, `Comptabilité ${p.libelle}`);
}

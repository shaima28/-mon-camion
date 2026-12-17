/*
 * entretien.js — Onglet « Camion » : échéances, plan d'entretien et historique.
 *
 * Tout est saisi par le propriétaire :
 *  - les échéances (contrôle technique, assurance…) avec leur date d'expiration ;
 *  - les opérations d'entretien avec SES intervalles (carnet d'entretien) ;
 *  - chaque entretien ou réparation réalisé.
 *
 * Un entretien enregistré avec un montant crée aussi la dépense
 * correspondante : pas de double saisie à l'étape 3 (onglet Dépenses).
 */
import { tout, lire, enregistrer, supprimer } from '../db.js';
import { lireCamion, enregistrerCamion } from '../camion.js';
import { etatOperation, etatEcheance, texteEtat, lireSeuils } from '../alertes.js';
import { proposerRappel } from '../calendrier.js';
import { esc, km, euros, dateLisible, aujourdhui, nouvelId, ajouterMois } from '../utils.js';
import { formulaire, confirmer, toast } from '../ui.js';

// Simples suggestions : le propriétaire peut taper n'importe quel autre nom
const SUGGESTIONS_OPERATIONS = [
  'Vidange moteur', 'Filtre à huile', 'Filtre à air', 'Filtre à carburant', 'Filtre habitacle',
  'Filtre AdBlue', 'Pneus', 'Plaquettes de frein', 'Disques de frein', 'Liquide de refroidissement',
  'Huile de boîte de vitesses', 'Huile de pont', 'Graissage', 'Courroie', 'Dessiccateur (air)',
];
const SUGGESTIONS_ECHEANCES = [
  'Contrôle technique', 'Assurance', 'Taxe de circulation', 'Étalonnage du chronotachygraphe',
  'Licence de transport', 'Extincteur', 'Carte conducteur',
];
// Une échéance renouvelée avec un montant devient une dépense de cette catégorie
const CATEGORIE_ECHEANCE = {
  'contrôle technique': 'controle-technique',
  assurance: 'assurance',
  'taxe de circulation': 'taxe-circulation',
};

const LIBELLE_STATUT = { rouge: 'En retard', orange: 'Bientôt', vert: 'À jour', inconnu: 'À compléter' };
const pastilleStatut = (statut) => `<span class="statut statut-${statut}">${LIBELLE_STATUT[statut]}</span>`;

/* ============================== Affichage ============================== */

export async function afficher(zone) {
  const [camion, operations, interventions, echeances, seuils] = await Promise.all([
    lireCamion(), tout('planEntretien'), tout('interventions'), tout('echeances'), lireSeuils(),
  ]);

  const etatsEcheances = echeances
    .map((e) => ({ e, etat: etatEcheance(e, seuils) }))
    .sort((a, b) => a.e.dateExpiration.localeCompare(b.e.dateExpiration));
  const etatsOperations = operations
    .sort((a, b) => a.ordre - b.ordre)
    .map((op) => ({ op, etat: etatOperation(op, interventions, camion.kmActuel, seuils) }));
  const historique = [...interventions].sort((a, b) => b.date.localeCompare(a.date) || (b.km ?? 0) - (a.km ?? 0));

  zone.innerHTML = `
    <button class="bouton bouton-principal bouton-large bouton-haut" data-action="intervention-ajouter">
      + Enregistrer un entretien ou une réparation
    </button>

    <section class="carte" data-section>
      <h2>📅 Échéances</h2>
      <p class="discret">Contrôle technique, assurance, taxe de circulation… avec leur date d'expiration.</p>
      ${etatsEcheances.length ? `<ul class="liste-blocs">${etatsEcheances.map(({ e, etat }) => `
        <li data-id="${esc(e.id)}">
          <div class="bloc-entete">${pastilleStatut(etat.statut)}<strong>${esc(e.nom)}</strong></div>
          <p>${esc(texteEtat(etat))}</p>
          ${e.note ? `<p class="discret">${esc(e.note)}</p>` : ''}
          <div class="actions-ligne">
            <button class="bouton bouton-mini" data-action="echeance-renouveler">✅ Renouvelée</button>
            <button class="bouton bouton-mini" data-action="echeance-rappel">📅 Agenda</button>
            <button class="bouton-icone" data-action="echeance-modifier" aria-label="Modifier">✏️</button>
            <button class="bouton-icone" data-action="echeance-supprimer" aria-label="Supprimer">🗑️</button>
          </div>
        </li>`).join('')}</ul>`
        : '<p class="vide">Aucune échéance pour le moment.</p>'}
      <button class="bouton bouton-secondaire bouton-large" data-action="echeance-ajouter">+ Ajouter une échéance</button>
    </section>

    <section class="carte" data-section>
      <h2>🔧 Plan d'entretien</h2>
      <p class="discret">Les opérations de votre carnet d'entretien et leurs intervalles. L'app calcule la prochaine fois.</p>
      ${etatsOperations.length ? `<ul class="liste-blocs">${etatsOperations.map(({ op, etat }) => `
        <li data-id="${esc(op.id)}">
          <div class="bloc-entete">${pastilleStatut(etat.statut)}<strong>${esc(op.nom)}</strong></div>
          <p class="discret">${esc(texteIntervalle(op))}</p>
          ${etat.progression !== null ? `
            <div class="barre" role="progressbar" aria-valuenow="${Math.round(etat.progression * 100)}" aria-valuemin="0" aria-valuemax="100">
              <span class="barre-${etat.statut}" style="width:${Math.max(4, Math.round(etat.progression * 100))}%"></span>
            </div>` : ''}
          <p>${esc(texteEtat(etat))}</p>
          ${etat.base ? `<p class="discret">Dernière fois : ${esc(texteDerniereFois(etat.base))}</p>` : ''}
          <div class="actions-ligne">
            <button class="bouton bouton-mini" data-action="operation-fait">✅ Fait</button>
            <button class="bouton-icone" data-action="operation-modifier" aria-label="Modifier">✏️</button>
            <button class="bouton-icone" data-action="operation-supprimer" aria-label="Supprimer">🗑️</button>
          </div>
        </li>`).join('')}</ul>`
        : "<p class=\"vide\">Aucune opération pour le moment. Ajoutez par exemple la vidange avec l'intervalle de votre carnet d'entretien.</p>"}
      <button class="bouton bouton-secondaire bouton-large" data-action="operation-ajouter">+ Ajouter une opération</button>
    </section>

    <section class="carte" data-section>
      <h2>📋 Historique</h2>
      ${historique.length ? `<ul class="liste-blocs">${historique.map((i) => `
        <li data-id="${esc(i.id)}">
          <div class="bloc-entete">
            <span class="pastille ${i.type === 'reparation' ? 'orange-doux' : 'bleue'}">${i.type === 'reparation' ? 'Réparation' : 'Entretien'}</span>
            <strong>${dateLisible(i.date)}</strong>${i.km !== null && i.km !== undefined ? ` <span class="discret">· ${km(i.km)}</span>` : ''}
          </div>
          ${i.operationsNoms?.length ? `<p>${esc(i.operationsNoms.join(', '))}</p>` : ''}
          ${i.description ? `<p class="discret">${esc(i.description)}</p>` : ''}
          <p class="discret">${[i.garage ? esc(i.garage) : '', i.montant ? `<strong class="montant">${euros(i.montant)}</strong>` : ''].filter(Boolean).join(' · ')}</p>
          <div class="actions-ligne">
            <button class="bouton-icone" data-action="intervention-modifier" aria-label="Modifier">✏️</button>
            <button class="bouton-icone" data-action="intervention-supprimer" aria-label="Supprimer">🗑️</button>
          </div>
        </li>`).join('')}</ul>`
        : '<p class="vide">Aucun entretien enregistré pour le moment.</p>'}
    </section>`;

  // Un seul gestionnaire de clics pour tout l'écran (les sections sont recréées à chaque affichage)
  const gerer = async (e) => {
    const bouton = e.target.closest('[data-action]');
    if (!bouton) return;
    const id = bouton.closest('li')?.dataset.id;
    const action = ACTIONS[bouton.dataset.action];
    if (action && (await action(id, { camion, seuils }))) afficher(zone);
  };
  zone.querySelectorAll('[data-section], .bouton-haut').forEach((el) => el.addEventListener('click', gerer));
}

function texteIntervalle(op) {
  const morceaux = [];
  if (op.intervalleKm) morceaux.push(km(op.intervalleKm));
  if (op.intervalleMois) morceaux.push(`${op.intervalleMois} mois`);
  return `Tous les ${morceaux.join(' ou ')}${morceaux.length > 1 ? ' (le premier atteint)' : ''}`;
}

function texteDerniereFois(base) {
  return [base.date ? dateLisible(base.date) : '', base.km !== null ? `à ${km(base.km)}` : ''].filter(Boolean).join(' ');
}

/* =============================== Actions =============================== */

const ACTIONS = {
  'intervention-ajouter': () => formulaireIntervention(null, []),
  'operation-fait': (id) => formulaireIntervention(null, [id]),
  'intervention-modifier': async (id) => formulaireIntervention(await lire('interventions', id)),
  'intervention-supprimer': supprimerIntervention,
  'operation-ajouter': () => formulaireOperation(null),
  'operation-modifier': async (id) => formulaireOperation(await lire('planEntretien', id)),
  'operation-supprimer': supprimerOperation,
  'echeance-ajouter': () => formulaireEcheance(null),
  'echeance-modifier': async (id) => formulaireEcheance(await lire('echeances', id)),
  'echeance-renouveler': renouvelerEcheance,
  'echeance-rappel': rappelEcheance,
  'echeance-supprimer': async (id) => {
    const e = await lire('echeances', id);
    if (!(await confirmer(`Supprimer l'échéance « ${e.nom} » ?`, { libelleOui: 'Supprimer', danger: true }))) return false;
    await supprimer('echeances', id);
    toast('Échéance supprimée');
    return true;
  },
};

/* ------------------------- Opérations d'entretien ------------------------- */

async function formulaireOperation(operation) {
  const [camion, operations, interventions] = await Promise.all([lireCamion(), tout('planEntretien'), tout('interventions')]);
  const dejaDansHistorique = operation && interventions.some((i) => i.operations?.includes(operation.id));

  const v = await formulaire({
    titre: operation ? "Modifier l'opération" : 'Nouvelle opération',
    intro: "Recopiez l'intervalle de votre carnet d'entretien. Remplissez au moins un des deux.",
    champs: [
      { nom: 'nom', libelle: 'Opération', type: 'texte', requis: true, valeur: operation?.nom, suggestions: SUGGESTIONS_OPERATIONS, placeholder: 'ex. Vidange moteur' },
      { nom: 'intervalleKm', libelle: 'Tous les … km', type: 'nombre', entier: true, min: 1, demi: true, valeur: operation?.intervalleKm, placeholder: 'ex. 60000' },
      { nom: 'intervalleMois', libelle: 'Tous les … mois', type: 'nombre', entier: true, min: 1, demi: true, valeur: operation?.intervalleMois, placeholder: 'ex. 12' },
      { nom: 'derniereFoisDate', libelle: 'Faite la dernière fois le', type: 'date', demi: true, valeur: operation?.derniereFoisDate },
      { nom: 'derniereFoisKm', libelle: 'à … km', type: 'nombre', entier: true, min: 0, demi: true, valeur: operation?.derniereFoisKm,
        aide: dejaDansHistorique ? "L'historique est utilisé en priorité." : '' },
    ],
    valider: (v) => ({
      nom: operations.some((o) => o.id !== operation?.id && o.nom.toLowerCase() === (v.nom || '').toLowerCase()) ? 'Cette opération existe déjà.' : '',
      intervalleKm: !v.intervalleKm && !v.intervalleMois ? 'Indiquez un intervalle en km ou en mois.' : '',
      derniereFoisDate: v.derniereFoisDate && v.derniereFoisDate > aujourdhui() ? 'Date dans le futur.' : '',
      derniereFoisKm: v.derniereFoisKm !== null && v.derniereFoisKm > camion.kmActuel
        ? `Plus grand que le kilométrage actuel (${km(camion.kmActuel)}).` : '',
    }),
  });
  if (!v) return false;

  await enregistrer('planEntretien', {
    ...(operation || { id: nouvelId(), ordre: Math.max(0, ...operations.map((o) => o.ordre)) + 1, creeLe: aujourdhui() }),
    nom: v.nom,
    intervalleKm: v.intervalleKm,
    intervalleMois: v.intervalleMois,
    derniereFoisDate: v.derniereFoisDate,
    derniereFoisKm: v.derniereFoisKm,
  });
  toast('Opération enregistrée');
  return true;
}

async function supprimerOperation(id) {
  const op = await lire('planEntretien', id);
  const ok = await confirmer(
    `Supprimer « ${op.nom} » du plan d'entretien ? Les entretiens déjà enregistrés restent dans l'historique.`,
    { libelleOui: 'Supprimer', danger: true }
  );
  if (!ok) return false;
  await supprimer('planEntretien', id);
  toast('Opération supprimée');
  return true;
}

/* ------------------------- Entretiens et réparations ------------------------- */

/**
 * Ajout (intervention = null) ou modification d'un entretien / d'une réparation.
 * @param operationsCochees opérations déjà cochées (bouton « Fait » d'une opération)
 */
async function formulaireIntervention(intervention, operationsCochees = []) {
  const [camion, operations, interventions] = await Promise.all([lireCamion(), tout('planEntretien'), tout('interventions')]);
  const garages = [...new Set(interventions.map((i) => i.garage).filter(Boolean))];

  const v = await formulaire({
    titre: intervention ? "Modifier l'intervention" : 'Entretien ou réparation',
    champs: [
      { nom: 'type', libelle: 'Type', type: 'choix', demi: true, valeur: intervention?.type || 'entretien',
        options: [{ valeur: 'entretien', libelle: 'Entretien' }, { valeur: 'reparation', libelle: 'Réparation' }] },
      { nom: 'date', libelle: 'Date', type: 'date', requis: true, demi: true, valeur: intervention?.date || aujourdhui() },
      { nom: 'km', libelle: 'Kilométrage au compteur', type: 'nombre', entier: true, min: 0, requis: true,
        valeur: intervention?.km ?? camion.kmActuel },
      { nom: 'operations', libelle: 'Opérations réalisées', type: 'cases',
        valeur: intervention?.operations || operationsCochees,
        options: operations.sort((a, b) => a.ordre - b.ordre).map((o) => ({ valeur: o.id, libelle: o.nom })),
        vide: "Aucune opération dans le plan d'entretien : décrivez le travail ci-dessous." },
      { nom: 'description', libelle: 'Description', type: 'zone', valeur: intervention?.description, placeholder: 'ex. Remplacement du démarreur' },
      { nom: 'garage', libelle: 'Garage', type: 'texte', demi: true, valeur: intervention?.garage, suggestions: garages },
      { nom: 'montant', libelle: 'Montant payé (€)', type: 'nombre', min: 0, demi: true, valeur: intervention?.montant,
        aide: 'Ajouté automatiquement aux dépenses.' },
    ],
    valider: (v) => ({
      date: v.date && v.date > aujourdhui() ? 'Date dans le futur.' : '',
      description: !v.operations.length && !v.description ? 'Cochez une opération ou décrivez le travail.' : '',
    }),
  });
  if (!v) return false;

  const nomsOperations = v.operations.map((id) => operations.find((o) => o.id === id)?.nom).filter(Boolean);
  const fiche = {
    ...(intervention || { id: nouvelId(), creeLe: aujourdhui() }),
    type: v.type,
    date: v.date,
    km: v.km,
    operations: v.operations,
    operationsNoms: nomsOperations, // gardés au cas où une opération serait supprimée du plan
    description: v.description,
    garage: v.garage,
    montant: v.montant,
  };

  // Dépense liée : créée, mise à jour ou supprimée selon le montant
  if (v.montant > 0) {
    const depenseId = fiche.depenseId || nouvelId();
    await enregistrer('depenses', {
      ...((fiche.depenseId && (await lire('depenses', fiche.depenseId))) || {}),
      id: depenseId,
      date: v.date,
      categorieId: v.type === 'reparation' ? 'reparation' : 'entretien',
      montant: v.montant,
      km: v.km,
      fournisseur: v.garage,
      note: [nomsOperations.join(', '), v.description].filter(Boolean).join(' — '),
      interventionId: fiche.id,
    });
    fiche.depenseId = depenseId;
  } else if (fiche.depenseId) {
    await supprimer('depenses', fiche.depenseId);
    fiche.depenseId = null;
  }
  await enregistrer('interventions', fiche);

  // Un km plus grand que le compteur connu est une nouvelle lecture du compteur
  if (v.km > camion.kmActuel) await enregistrerCamion({ ...camion, kmActuel: v.km, kmDate: v.date });

  toast(v.montant > 0 ? 'Enregistré, dépense ajoutée' : 'Enregistré');
  return true;
}

async function supprimerIntervention(id) {
  const i = await lire('interventions', id);
  const ok = await confirmer(
    `Supprimer cette intervention du ${dateLisible(i.date)} ?${i.depenseId ? ' La dépense liée sera aussi supprimée.' : ''}`,
    { libelleOui: 'Supprimer', danger: true }
  );
  if (!ok) return false;
  if (i.depenseId) await supprimer('depenses', i.depenseId);
  await supprimer('interventions', id);
  toast('Intervention supprimée');
  return true;
}

/* ------------------------------- Échéances ------------------------------- */

async function formulaireEcheance(echeance) {
  const v = await formulaire({
    titre: echeance ? "Modifier l'échéance" : 'Nouvelle échéance',
    champs: [
      { nom: 'nom', libelle: 'Échéance', type: 'texte', requis: true, valeur: echeance?.nom, suggestions: SUGGESTIONS_ECHEANCES, placeholder: 'ex. Contrôle technique' },
      { nom: 'dateExpiration', libelle: "Date d'expiration", type: 'date', requis: true, valeur: echeance?.dateExpiration },
      { nom: 'note', libelle: 'Note', type: 'texte', valeur: echeance?.note, placeholder: 'ex. n° de contrat, centre de contrôle…' },
    ],
  });
  if (!v) return false;
  await enregistrer('echeances', {
    ...(echeance || { id: nouvelId(), creeLe: aujourdhui() }),
    nom: v.nom,
    dateExpiration: v.dateExpiration,
    note: v.note,
  });
  toast('Échéance enregistrée');
  return true;
}

/** L'échéance a été renouvelée : nouvelle date, et la dépense si un montant est indiqué. */
async function renouvelerEcheance(id) {
  const e = await lire('echeances', id);
  const v = await formulaire({
    titre: `${e.nom} renouvelé(e)`,
    champs: [
      { nom: 'dateExpiration', libelle: "Nouvelle date d'expiration", type: 'date', requis: true, valeur: ajouterMois(e.dateExpiration, 12) },
      { nom: 'montant', libelle: 'Montant payé (€)', type: 'nombre', min: 0, valeur: null, aide: 'Facultatif. Ajouté automatiquement aux dépenses.' },
    ],
    valider: (v) => ({
      dateExpiration: v.dateExpiration && v.dateExpiration <= e.dateExpiration ? "Doit être après l'ancienne date." : '',
    }),
  });
  if (!v) return false;

  if (v.montant > 0) {
    await enregistrer('depenses', {
      id: nouvelId(),
      date: aujourdhui(),
      categorieId: CATEGORIE_ECHEANCE[e.nom.toLowerCase()] || 'divers',
      montant: v.montant,
      note: `Renouvellement : ${e.nom}`,
      echeanceId: e.id,
    });
  }
  await enregistrer('echeances', { ...e, dateExpiration: v.dateExpiration });
  toast(v.montant > 0 ? 'Échéance renouvelée, dépense ajoutée' : 'Échéance renouvelée');
  return true;
}

async function rappelEcheance(id, { camion, seuils }) {
  const e = await lire('echeances', id);
  const rappels = [...new Set([seuils.alerteJours, 7])].sort((a, b) => b - a);
  await proposerRappel({
    titre: `${e.nom} — camion ${camion.immatriculation}`,
    date: e.dateExpiration,
    description: `Échéance enregistrée dans Mon Camion.${e.note ? ` ${e.note}` : ''}`,
  }, rappels);
  return false;
}


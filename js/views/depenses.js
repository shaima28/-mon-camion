/*
 * depenses.js — Onglet « Dépenses » : ce que le camion coûte.
 *
 * Chaque dépense : date, catégorie (proposée ou ajoutée par le propriétaire),
 * montant, et pour le carburant les litres et le km au compteur, qui donnent
 * la consommation.
 *
 * Les dépenses créées depuis l'onglet Camion (entretien, réparation) y
 * restent liées : on les modifie là-bas, pour garder les deux cohérents.
 */
import { tout, lire, enregistrer, supprimer } from '../db.js';
import { lireCamion, enregistrerCamion } from '../camion.js';
import { esc, km, euros, dateLisible, aujourdhui, nouvelId } from '../utils.js';
import { formulaire, confirmer, toast } from '../ui.js';
import { duMois, somme, consommationParPlein, consommationMoyenne } from '../calculs.js';
import { moisAffiche, htmlSelecteurMois, brancherSelecteurMois } from '../periode.js';

const litresL100 = (n) => `${String(n).replace('.', ',')} L/100 km`;

/* ============================== Affichage ============================== */

export async function afficher(zone) {
  const [depenses, categories] = await Promise.all([tout('depenses'), tout('categories')]);
  const mois = moisAffiche();
  const duMoisChoisi = duMois(depenses, mois).sort((a, b) => b.date.localeCompare(a.date) || (b.km ?? 0) - (a.km ?? 0));
  const total = somme(duMoisChoisi);
  const categorie = (id) => categories.find((c) => c.id === id) || { nom: 'Sans catégorie', icone: '❔' };
  const conso = consommationParPlein(depenses);
  const consoMoyenne = consommationMoyenne(depenses);

  // Répartition du mois par catégorie, de la plus grosse à la plus petite
  const parCategorie = Object.entries(
    duMoisChoisi.reduce((acc, d) => ({ ...acc, [d.categorieId]: (acc[d.categorieId] || 0) + d.montant }), {})
  ).sort((a, b) => b[1] - a[1]);

  zone.innerHTML = `
    <button class="bouton bouton-principal bouton-large bouton-haut" data-action="ajouter">+ Nouvelle dépense</button>

    <section class="carte" data-section>
      ${htmlSelecteurMois()}
      <div class="chiffres">
        <div><span class="chiffre">${euros(total)}</span><span>dépensés</span></div>
        <div><span class="chiffre">${duMoisChoisi.length}</span><span>dépense${duMoisChoisi.length > 1 ? 's' : ''}</span></div>
        ${consoMoyenne ? `<div><span class="chiffre">${litresL100(consoMoyenne)}</span><span>consommation moyenne</span></div>` : ''}
      </div>

      ${parCategorie.length ? `
        <ul class="repartition">
          ${parCategorie.map(([id, montant]) => `
            <li>
              <span>${categorie(id).icone || '🏷️'} ${esc(categorie(id).nom)}</span>
              <span class="repartition-barre"><span style="width:${Math.max(2, Math.round((montant / total) * 100))}%"></span></span>
              <strong>${euros(montant)}</strong>
            </li>`).join('')}
        </ul>` : ''}

      ${duMoisChoisi.length ? `<ul class="liste-blocs">${duMoisChoisi.map((d) => htmlDepense(d, categorie(d.categorieId), conso.get(d.id))).join('')}</ul>`
        : '<p class="vide">Aucune dépense ce mois-ci.</p>'}
    </section>`;

  const gerer = async (e) => {
    const bouton = e.target.closest('[data-action]');
    if (!bouton) return;
    const id = bouton.closest('li')?.dataset.id;
    if (await ACTIONS[bouton.dataset.action]?.(id)) afficher(zone);
  };
  zone.querySelector('.bouton-haut').addEventListener('click', gerer);
  zone.querySelector('[data-section]').addEventListener('click', gerer);
  brancherSelecteurMois(zone, () => afficher(zone));
}

function htmlDepense(d, cat, consommation) {
  const liee = d.interventionId; // créée depuis l'onglet Camion
  const details = [
    d.km !== null && d.km !== undefined ? km(d.km) : '',
    d.litres ? `${String(d.litres).replace('.', ',')} L` : '',
    consommation ? litresL100(consommation) : '',
    d.fournisseur ? esc(d.fournisseur) : '',
  ].filter(Boolean).join(' · ');
  return `
    <li data-id="${esc(d.id)}">
      <div class="bloc-entete">
        <span class="element-icone">${cat.icone || '🏷️'}</span>
        <strong>${esc(cat.nom)}</strong>
        <span class="discret">${dateLisible(d.date)}</span>
      </div>
      <p class="ligne-montant"><span class="discret">${details}</span><strong class="montant">${euros(d.montant)}</strong></p>
      ${d.note ? `<p class="discret">${esc(d.note)}</p>` : ''}
      <div class="actions-ligne">
        ${liee
          ? '<a href="#/camion" class="bouton bouton-mini">🔧 Modifier dans Camion</a>'
          : `<button class="bouton-icone" data-action="modifier" aria-label="Modifier">✏️</button>
             <button class="bouton-icone" data-action="supprimer" aria-label="Supprimer">🗑️</button>`}
      </div>
    </li>`;
}

/* =============================== Actions =============================== */

const ACTIONS = {
  ajouter: () => formulaireDepense(null),
  modifier: async (id) => formulaireDepense(await lire('depenses', id)),
  supprimer: async (id) => {
    const d = await lire('depenses', id);
    if (!(await confirmer(`Supprimer cette dépense de ${euros(d.montant)} du ${dateLisible(d.date)} ?`, { libelleOui: 'Supprimer', danger: true }))) return false;
    await supprimer('depenses', id);
    toast('Dépense supprimée');
    return true;
  },
};

async function formulaireDepense(depense) {
  const [camion, depenses, toutesCategories] = await Promise.all([lireCamion(), tout('depenses'), tout('categories')]);
  const categories = toutesCategories
    .filter((c) => !c.masquee || c.id === depense?.categorieId)
    .sort((a, b) => a.ordre - b.ordre);
  const fournisseurs = [...new Set(depenses.map((d) => d.fournisseur).filter(Boolean))].sort();
  const estCarburant = (val) => val.categorieId === 'carburant';

  const v = await formulaire({
    titre: depense ? 'Modifier la dépense' : 'Nouvelle dépense',
    champs: [
      { nom: 'date', libelle: 'Date', type: 'date', requis: true, demi: true, valeur: depense?.date || aujourdhui() },
      { nom: 'categorieId', libelle: 'Catégorie', type: 'choix', demi: true, valeur: depense?.categorieId || 'carburant',
        options: categories.map((c) => ({ valeur: c.id, libelle: `${c.icone || '🏷️'} ${c.nom}` })) },
      { nom: 'montant', libelle: 'Montant (€)', type: 'nombre', requis: true, demi: true, valeur: depense?.montant },
      { nom: 'litres', libelle: 'Litres', type: 'nombre', min: 0, demi: true, valeur: depense?.litres, visibleSi: estCarburant },
      { nom: 'km', libelle: 'Km au compteur', type: 'nombre', entier: true, min: 0, valeur: depense ? depense.km : camion.kmActuel,
        aide: 'Pour le carburant : faites le plein complet et notez le km, la consommation est calculée automatiquement.' },
      { nom: 'fournisseur', libelle: 'Où / chez qui', type: 'texte', demi: true, valeur: depense?.fournisseur, suggestions: fournisseurs,
        placeholder: 'ex. Total Herstal' },
      { nom: 'note', libelle: 'Note', type: 'texte', demi: true, valeur: depense?.note },
    ],
    valider: (val) => ({
      date: val.date && val.date > aujourdhui() ? 'Date dans le futur.' : '',
      montant: val.montant !== null && val.montant <= 0 ? 'Le montant doit être plus grand que 0.' : '',
    }),
  });
  if (!v) return false;

  await enregistrer('depenses', {
    ...(depense || { id: nouvelId(), creeLe: aujourdhui() }),
    date: v.date,
    categorieId: v.categorieId,
    montant: v.montant,
    litres: v.categorieId === 'carburant' ? v.litres : null,
    km: v.km,
    fournisseur: v.fournisseur,
    note: v.note,
  });
  if (v.km !== null && v.km > camion.kmActuel) await enregistrerCamion({ ...camion, kmActuel: v.km, kmDate: v.date });
  toast('Dépense enregistrée');
  return true;
}

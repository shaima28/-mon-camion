/*
 * voyages.js — Onglet « Voyages » : ce que le camion rapporte.
 *
 * Chaque voyage : date, client, trajet, kilomètres, mode de facturation
 * (au voyage, à la tonne, au km… ou un mode ajouté par le propriétaire),
 * tarif × quantité = montant, et s'il a été payé.
 */
import { tout, lire, enregistrer, supprimer } from '../db.js';
import { lireCamion, enregistrerCamion } from '../camion.js';
import { esc, km, euros, dateLisible, aujourdhui, nouvelId } from '../utils.js';
import { formulaire, confirmer, toast } from '../ui.js';
import { distanceVoyage, quantiteFacturee, auCentime, duMois, somme, resumeMois } from '../calculs.js';
import { moisAffiche, htmlSelecteurMois, brancherSelecteurMois } from '../periode.js';

// Modes où l'on facture une seule fois le tarif : pas de quantité à saisir
const SANS_QUANTITE = ['voyage', 'forfait'];

let seulementImpayes = false; // filtre « non payés », retenu tant que l'app est ouverte

/* ============================== Affichage ============================== */

export async function afficher(zone) {
  const [voyages, depenses] = await Promise.all([tout('voyages'), tout('depenses')]);
  const mois = moisAffiche();
  const resume = resumeMois(voyages, depenses, mois);
  const impayes = voyages.filter((v) => !v.paye);

  const liste = (seulementImpayes ? impayes : duMois(voyages, mois))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.kmDepart ?? 0) - (a.kmDepart ?? 0));

  zone.innerHTML = `
    <button class="bouton bouton-principal bouton-large bouton-haut" data-action="ajouter">+ Nouveau voyage</button>

    ${impayes.length ? `
      <section class="carte carte-alerte orange">
        <h2>💰 Non payés : ${euros(somme(impayes))}</h2>
        <p>${impayes.length} voyage${impayes.length > 1 ? 's' : ''} en attente de paiement.</p>
        <button class="bouton ${seulementImpayes ? 'bouton-principal' : 'bouton-secondaire'} bouton-large" data-action="filtre">
          ${seulementImpayes ? 'Revenir à tous les voyages du mois' : 'Voir les voyages non payés'}
        </button>
      </section>` : ''}

    <section class="carte" data-section>
      ${seulementImpayes ? '<h2>Voyages non payés</h2>' : `
        ${htmlSelecteurMois()}
        <div class="chiffres">
          <div><span class="chiffre">${resume.nbVoyages}</span><span>voyage${resume.nbVoyages > 1 ? 's' : ''}</span></div>
          <div><span class="chiffre">${km(resume.km)}</span><span>parcourus</span></div>
          <div><span class="chiffre">${euros(resume.gagne)}</span><span>facturés</span></div>
        </div>`}
      ${liste.length ? `<ul class="liste-blocs">${liste.map(htmlVoyage).join('')}</ul>`
        : `<p class="vide">${seulementImpayes ? 'Aucun voyage non payé.' : 'Aucun voyage ce mois-ci.'}</p>`}
    </section>`;

  const gerer = async (e) => {
    const bouton = e.target.closest('[data-action]');
    if (!bouton) return;
    const id = bouton.closest('li')?.dataset.id;
    if (await ACTIONS[bouton.dataset.action]?.(id)) afficher(zone);
  };
  zone.querySelectorAll('[data-action]').forEach((el) => {
    if (!el.closest('[data-section]')) el.addEventListener('click', gerer);
  });
  zone.querySelector('[data-section]').addEventListener('click', gerer);
  brancherSelecteurMois(zone, () => afficher(zone));
}

function htmlVoyage(v) {
  const distance = distanceVoyage(v);
  const trajet = [v.depart, v.arrivee].filter(Boolean).map(esc).join(' → ');
  const detail = SANS_QUANTITE.includes(v.unite)
    ? esc(v.modeNom || '')
    : `${String(v.quantite).replace('.', ',')} ${esc(v.unite)} × ${euros(v.tarif)}`;
  return `
    <li data-id="${esc(v.id)}">
      <div class="bloc-entete">
        <span class="statut ${v.paye ? 'statut-vert' : 'statut-orange'}">${v.paye ? 'Payé' : 'Non payé'}</span>
        <strong>${esc(v.clientNom)}</strong>
        <span class="discret">${dateLisible(v.date)}</span>
      </div>
      ${trajet || distance !== null ? `<p>${[trajet, distance !== null ? `<span class="discret">${km(distance)}</span>` : ''].filter(Boolean).join(' · ')}</p>` : ''}
      <p class="ligne-montant"><span class="discret">${detail}</span><strong class="montant">${euros(v.montant)}</strong></p>
      ${v.note ? `<p class="discret">${esc(v.note)}</p>` : ''}
      <div class="actions-ligne">
        ${v.paye ? '' : '<button class="bouton bouton-mini" data-action="payer">✅ Payé</button>'}
        <button class="bouton-icone" data-action="modifier" aria-label="Modifier">✏️</button>
        <button class="bouton-icone" data-action="supprimer" aria-label="Supprimer">🗑️</button>
      </div>
    </li>`;
}

/* =============================== Actions =============================== */

const ACTIONS = {
  ajouter: () => formulaireVoyage(null),
  modifier: async (id) => formulaireVoyage(await lire('voyages', id)),
  filtre: () => { seulementImpayes = !seulementImpayes; return true; },
  payer: async (id) => {
    const v = await lire('voyages', id);
    await enregistrer('voyages', { ...v, paye: true, datePaiement: aujourdhui() });
    toast('Voyage marqué payé');
    return true;
  },
  supprimer: async (id) => {
    const v = await lire('voyages', id);
    if (!(await confirmer(`Supprimer le voyage du ${dateLisible(v.date)} pour ${v.clientNom} ?`, { libelleOui: 'Supprimer', danger: true }))) return false;
    await supprimer('voyages', id);
    toast('Voyage supprimé');
    return true;
  },
};

/** Formulaire d'ajout ou de modification d'un voyage. */
async function formulaireVoyage(voyage) {
  const [camion, voyages, clients, tousModes] = await Promise.all([
    lireCamion(), tout('voyages'), tout('clients'), tout('modesFacturation'),
  ]);
  // Modes proposés : ceux qui ne sont pas masqués, plus celui du voyage modifié
  const modes = tousModes
    .filter((m) => !m.masquee || m.id === voyage?.modeFacturationId)
    .sort((a, b) => a.ordre - b.ordre);
  const uniteDe = (id) => tousModes.find((m) => m.id === id)?.unite;
  const lieux = [...new Set(voyages.flatMap((v) => [v.depart, v.arrivee]).filter(Boolean))].sort();
  const dernier = [...voyages].sort((a, b) => b.date.localeCompare(a.date))[0];

  const v = await formulaire({
    titre: voyage ? 'Modifier le voyage' : 'Nouveau voyage',
    champs: [
      { nom: 'date', libelle: 'Date', type: 'date', requis: true, demi: true, valeur: voyage?.date || aujourdhui() },
      { nom: 'client', libelle: 'Client', type: 'texte', requis: true, demi: true, valeur: voyage?.clientNom,
        suggestions: clients.map((c) => c.nom).sort() },
      { nom: 'depart', libelle: 'Départ', type: 'texte', demi: true, valeur: voyage?.depart, suggestions: lieux, placeholder: 'ex. Liège' },
      { nom: 'arrivee', libelle: 'Arrivée', type: 'texte', demi: true, valeur: voyage?.arrivee, suggestions: lieux, placeholder: 'ex. Anvers' },
      { nom: 'kmDepart', libelle: 'Km au départ', type: 'nombre', entier: true, min: 0, demi: true,
        valeur: voyage ? voyage.kmDepart : camion.kmActuel },
      { nom: 'kmArrivee', libelle: "Km à l'arrivée", type: 'nombre', entier: true, min: 0, demi: true, valeur: voyage?.kmArrivee },
      { nom: 'modeFacturationId', libelle: 'Facturé', type: 'choix',
        valeur: voyage?.modeFacturationId || dernier?.modeFacturationId || modes[0]?.id,
        options: modes.map((m) => ({ valeur: m.id, libelle: `${m.nom} (${m.unite})` })) },
      { nom: 'quantite', libelle: 'Quantité', type: 'nombre', min: 0, demi: true, valeur: voyage && !SANS_QUANTITE.includes(voyage.unite) ? voyage.quantite : null,
        visibleSi: (val) => !SANS_QUANTITE.includes(uniteDe(val.modeFacturationId)),
        aide: 'Au km : laisser vide pour prendre la distance.' },
      { nom: 'tarif', libelle: 'Tarif (€)', type: 'nombre', min: 0, requis: true, demi: true, valeur: voyage?.tarif },
      { nom: 'paye', libelle: 'Paiement', type: 'choix', demi: true, valeur: voyage?.paye ? 'oui' : 'non',
        options: [{ valeur: 'non', libelle: 'Pas encore payé' }, { valeur: 'oui', libelle: 'Payé' }] },
      { nom: 'note', libelle: 'Note', type: 'texte', valeur: voyage?.note, placeholder: 'ex. n° de bon de livraison, marchandise…' },
    ],
    // Aperçu du calcul, mis à jour à chaque frappe
    apercu: (val) => {
      const unite = uniteDe(val.modeFacturationId);
      const distance = distanceVoyage(val);
      const quantite = SANS_QUANTITE.includes(unite) ? 1 : quantiteFacturee({ quantite: val.quantite, unite, distance });
      const lignes = [];
      if (distance !== null && distance >= 0) lignes.push(`Distance : <strong>${km(distance)}</strong>`);
      if (val.tarif !== null) {
        lignes.push(SANS_QUANTITE.includes(unite)
          ? `Montant : <strong>${euros(val.tarif)}</strong>`
          : `${String(quantite).replace('.', ',')} ${esc(unite)} × ${euros(val.tarif)} = <strong>${euros(auCentime(quantite * val.tarif))}</strong>`);
      }
      return lignes.join('<br>');
    },
    valider: (val) => ({
      date: val.date && val.date > aujourdhui() ? 'Date dans le futur.' : '',
      kmArrivee: val.kmArrivee !== null && val.kmDepart !== null && val.kmArrivee < val.kmDepart
        ? 'Doit être plus grand que le km au départ.' : '',
      quantite: val.quantite === null && uniteDe(val.modeFacturationId) !== 'km' && !SANS_QUANTITE.includes(uniteDe(val.modeFacturationId))
        ? 'Indiquez la quantité.' : '',
    }),
  });
  if (!v) return false;

  // Client : on réutilise la fiche existante (même nom), sinon on la crée
  const nomClient = v.client.trim();
  let client = clients.find((c) => c.nom.toLowerCase() === nomClient.toLowerCase());
  if (!client) {
    client = { id: nouvelId(), nom: nomClient, creeLe: aujourdhui() };
    await enregistrer('clients', client);
  }

  const mode = tousModes.find((m) => m.id === v.modeFacturationId);
  const distance = distanceVoyage(v);
  const quantite = SANS_QUANTITE.includes(mode.unite) ? 1 : quantiteFacturee({ quantite: v.quantite, unite: mode.unite, distance });
  const paye = v.paye === 'oui';

  await enregistrer('voyages', {
    ...(voyage || { id: nouvelId(), creeLe: aujourdhui() }),
    date: v.date,
    clientId: client.id,
    clientNom: client.nom,
    depart: v.depart,
    arrivee: v.arrivee,
    kmDepart: v.kmDepart,
    kmArrivee: v.kmArrivee,
    modeFacturationId: mode.id,
    modeNom: mode.nom,      // gardés tels quels si le mode est renommé plus tard
    unite: mode.unite,
    quantite,
    tarif: v.tarif,
    montant: auCentime(quantite * v.tarif),
    paye,
    datePaiement: paye ? voyage?.datePaiement || aujourdhui() : null,
    note: v.note,
  });

  // Un km d'arrivée plus grand que le compteur connu met le compteur à jour
  if (v.kmArrivee !== null && v.kmArrivee > camion.kmActuel) {
    await enregistrerCamion({ ...camion, kmActuel: v.kmArrivee, kmDate: v.date });
  }
  toast('Voyage enregistré');
  return true;
}

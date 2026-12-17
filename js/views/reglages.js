/*
 * reglages.js — Écran Réglages.
 * Fiche du camion, listes personnalisables (catégories de dépenses et
 * modes de facturation), seuils d'alerte, code PIN et sauvegarde.
 */
import { tout, enregistrer, supprimer, lireReglage, ecrireReglage } from '../db.js';
import { lireCamion } from '../camion.js';
import { esc, km, dateLisible, nouvelId, lireNombre } from '../utils.js';
import { fenetre, demander, confirmer, informer, toast } from '../ui.js';
import { pinActive, definirPin, retirerPin, pinCorrect, LONGUEUR_PIN } from '../pin.js';
import { exporterSauvegarde, restaurerSauvegarde } from '../backup.js';

// Description des deux listes personnalisables
const LISTES = {
  categories: {
    titre: 'Catégories de dépenses',
    aide: 'Masquez celles qui ne vous servent pas, ajoutez les vôtres.',
    iconeNouvelle: '🏷️',
    avecUnite: false,
    usage: { table: 'depenses', champ: 'categorieId', quoi: 'dépense' },
  },
  modesFacturation: {
    titre: 'Modes de facturation',
    aide: "L'unité sert au calcul : tarif × quantité (ex. 15 € × 12 t).",
    iconeNouvelle: '',
    avecUnite: true,
    usage: { table: 'voyages', champ: 'modeFacturationId', quoi: 'voyage' },
  },
};

export async function afficher(zone) {
  const camion = await lireCamion();
  const reglages = {
    alerteJours: await lireReglage('alerteJours', 30),
    alerteKm: await lireReglage('alerteKm', 1000),
    rappelSauvegardeJours: await lireReglage('rappelSauvegardeJours', 7),
    derniereSauvegarde: await lireReglage('derniereSauvegarde'),
  };
  const avecPin = await pinActive();
  let persistant = false;
  try { persistant = await navigator.storage.persisted(); } catch { /* navigateur sans cette fonction */ }

  zone.innerHTML = `
    <section class="carte">
      <h2>🚚 Mon camion</h2>
      <p><strong>${esc(camion.immatriculation)}</strong>
        ${esc([camion.marque, camion.modele, camion.annee].filter(Boolean).join(' · '))}</p>
      <p class="discret">${km(camion.kmActuel)}${camion.mma ? ` · ${String(camion.mma).replace('.', ',')} t` : ''} · ${esc(camion.carburant || '')}</p>
      <a href="#/fiche-camion" class="bouton bouton-secondaire bouton-large">Modifier la fiche</a>
    </section>

    ${await htmlListe('categories')}
    ${await htmlListe('modesFacturation')}

    <section class="carte">
      <h2>🔔 Alertes</h2>
      <p class="discret">Quand une carte devient orange sur l'accueil.</p>
      <div class="ligne-reglage">
        <span>Échéance dans moins de</span>
        <button class="bouton bouton-secondaire" data-reglage="alerteJours">${reglages.alerteJours} jours</button>
      </div>
      <div class="ligne-reglage">
        <span>Entretien dans moins de</span>
        <button class="bouton bouton-secondaire" data-reglage="alerteKm">${km(reglages.alerteKm)}</button>
      </div>
      <div class="ligne-reglage">
        <span>Rappel de sauvegarde après</span>
        <button class="bouton bouton-secondaire" data-reglage="rappelSauvegardeJours">${reglages.rappelSauvegardeJours} jours</button>
      </div>
    </section>

    <section class="carte">
      <h2>🔒 Code PIN</h2>
      <p>${avecPin ? "Un code est demandé à l'ouverture de l'app." : "Aucun code n'est demandé à l'ouverture."}</p>
      <p class="discret">Protection légère contre les regards curieux. En cas d'oubli, l'immatriculation du camion permet de le retirer.</p>
      ${avecPin
        ? `<div class="boutons-ligne">
             <button class="bouton bouton-secondaire" id="pin-modifier">Changer le code</button>
             <button class="bouton bouton-danger-doux" id="pin-retirer">Retirer le code</button>
           </div>`
        : '<button class="bouton bouton-secondaire bouton-large" id="pin-activer">Activer un code PIN</button>'}
    </section>

    <section class="carte">
      <h2>💾 Sauvegarde</h2>
      <p>${reglages.derniereSauvegarde ? `Dernière sauvegarde : ${dateLisible(reglages.derniereSauvegarde)}` : 'Aucune sauvegarde pour le moment.'}</p>
      <p class="discret">Le fichier contient toutes vos données en clair : envoyez-le uniquement à vous-même.</p>
      <div class="boutons-ligne">
        <button class="bouton bouton-principal" id="sauvegarder">Sauvegarder</button>
        <label class="bouton bouton-secondaire">
          Restaurer
          <input type="file" id="fichier-restauration" accept=".json,application/json" hidden>
        </label>
      </div>
      <p class="discret">Protection du stockage par le navigateur : ${persistant ? 'activée ✅' : 'non garantie — sauvegardez régulièrement'}</p>
    </section>

    <section class="carte discrete">
      <h2>ℹ️ À propos</h2>
      <p class="discret">Mon Camion — version 1.3.0 (étape 4). Vos données restent sur cette tablette.</p>
    </section>`;

  brancherListes(zone);
  brancherAlertes(zone);
  brancherPin(zone);
  brancherSauvegarde(zone);
}

/* ======================= Listes personnalisables ======================= */

async function htmlListe(table) {
  const def = LISTES[table];
  const elements = (await tout(table)).sort((a, b) => a.ordre - b.ordre);
  return `
    <section class="carte" data-liste="${table}">
      <h2>${esc(def.titre)}</h2>
      <p class="discret">${esc(def.aide)}</p>
      <ul class="liste-editable">
        ${elements.map((el) => `
          <li class="${el.masquee ? 'masquee' : ''}" data-id="${esc(el.id)}">
            <span class="element-nom">
              ${el.icone ? `<span class="element-icone">${el.icone}</span>` : ''}
              <span class="element-texte">
                ${esc(el.nom)}
                ${def.avecUnite ? `<span class="pastille">${esc(el.unite)}</span>` : ''}
                ${el.masquee ? '<span class="pastille grise">masqué</span>' : ''}
                ${el.parDefaut ? '' : '<span class="pastille bleue">ajouté</span>'}
              </span>
            </span>
            <span class="element-actions">
              <button class="bouton-icone" data-action="modifier" aria-label="Modifier">✏️</button>
              <button class="bouton-icone" data-action="masquer" aria-label="${el.masquee ? 'Afficher' : 'Masquer'}">${el.masquee ? '👁️' : '🙈'}</button>
              ${el.parDefaut ? '' : '<button class="bouton-icone" data-action="supprimer" aria-label="Supprimer">🗑️</button>'}
            </span>
          </li>`).join('')}
      </ul>
      <button class="bouton bouton-secondaire bouton-large" data-action="ajouter">+ Ajouter</button>
    </section>`;
}

function brancherListes(zone) {
  zone.querySelectorAll('[data-liste]').forEach((section) => {
    const table = section.dataset.liste;
    section.addEventListener('click', async (e) => {
      const bouton = e.target.closest('[data-action]');
      if (!bouton) return;
      const id = bouton.closest('li')?.dataset.id;
      const elements = await tout(table);
      const element = elements.find((el) => el.id === id);

      const actions = {
        ajouter: () => editerElement(table, null, elements),
        modifier: () => editerElement(table, element, elements),
        masquer: async () => {
          await enregistrer(table, { ...element, masquee: !element.masquee });
          return true;
        },
        supprimer: () => supprimerElement(table, element),
      };
      if (await actions[bouton.dataset.action]()) afficher(zone);
    });
  });
}

/** Fenêtre d'ajout ou de modification d'un élément de liste. */
async function editerElement(table, element, elements) {
  const def = LISTES[table];
  const { valeur, dialog } = await fenetre({
    titre: element ? 'Modifier' : 'Ajouter',
    contenu: `
      <label class="champ">
        <span>Nom</span>
        <input name="nom" value="${esc(element?.nom)}" autocomplete="off">
        <small class="erreur" hidden></small>
      </label>
      ${def.avecUnite ? `
        <label class="champ">
          <span>Unité (ce que l'on compte)</span>
          <input name="unite" value="${esc(element?.unite)}" placeholder="ex. palette, m³, colis" autocomplete="off">
          <small class="erreur" hidden></small>
        </label>` : ''}`,
    boutons: [
      { libelle: 'Annuler', valeur: false },
      { libelle: 'Enregistrer', valeur: true, style: 'principal' },
    ],
    avantFermeture: (ok, dlg) => {
      if (!ok) return true;
      const nom = dlg.querySelector('[name=nom]').value.trim();
      const unite = dlg.querySelector('[name=unite]')?.value.trim();
      const memeNom = elements.some((el) => el.id !== element?.id && el.nom.toLowerCase() === nom.toLowerCase());
      const erreurs = {
        nom: !nom ? 'Le nom est obligatoire.' : memeNom ? 'Ce nom existe déjà.' : '',
        unite: def.avecUnite && !unite ? "L'unité est obligatoire." : '',
      };
      dlg.querySelectorAll('.champ').forEach((champ) => {
        const nomChamp = champ.querySelector('input').name;
        const zoneErreur = champ.querySelector('.erreur');
        zoneErreur.hidden = !erreurs[nomChamp];
        zoneErreur.textContent = erreurs[nomChamp];
      });
      return !erreurs.nom && !erreurs.unite;
    },
  });
  if (!valeur) return false;

  const nom = dialog.querySelector('[name=nom]').value.trim();
  const unite = dialog.querySelector('[name=unite]')?.value.trim();
  const nouvelElement = element
    ? { ...element, nom, ...(def.avecUnite ? { unite } : {}) }
    : {
        id: nouvelId(), nom, ordre: Math.max(0, ...elements.map((el) => el.ordre)) + 1,
        parDefaut: false, masquee: false,
        ...(def.avecUnite ? { unite } : { icone: def.iconeNouvelle }),
      };
  await enregistrer(table, nouvelElement);
  toast('Enregistré');
  return true;
}

/**
 * Supprime un élément ajouté par l'utilisateur.
 * Refusé s'il est déjà utilisé (une dépense ou un voyage y fait référence) :
 * dans ce cas, on propose de le masquer, ce qui ne casse rien.
 */
async function supprimerElement(table, element) {
  const { usage } = LISTES[table];
  const utilisations = (await tout(usage.table)).filter((ligne) => ligne[usage.champ] === element.id).length;
  if (utilisations > 0) {
    await informer('Suppression impossible',
      `« ${element.nom} » est utilisé par ${utilisations} ${usage.quoi}${utilisations > 1 ? 's' : ''}. Vous pouvez le masquer à la place.`);
    return false;
  }
  if (!(await confirmer(`Supprimer « ${element.nom} » ?`, { libelleOui: 'Supprimer', danger: true }))) return false;
  await supprimer(table, element.id);
  toast('Supprimé');
  return true;
}

/* ============================== Alertes ============================== */

function brancherAlertes(zone) {
  const LIMITES = {
    alerteJours: { titre: "Délai d'alerte des échéances", libelle: 'Nombre de jours', min: 1, max: 365 },
    alerteKm: { titre: "Délai d'alerte des entretiens", libelle: 'Nombre de kilomètres', min: 100, max: 50000 },
    rappelSauvegardeJours: { titre: 'Rappel de sauvegarde', libelle: 'Nombre de jours', min: 1, max: 60 },
  };
  zone.querySelectorAll('[data-reglage]').forEach((bouton) => {
    bouton.addEventListener('click', async () => {
      const cle = bouton.dataset.reglage;
      const lim = LIMITES[cle];
      const saisie = await demander({
        titre: lim.titre,
        libelle: lim.libelle,
        valeur: String(await lireReglage(cle)),
        inputmode: 'numeric',
        verifier: (v) => {
          const n = lireNombre(v);
          return n !== null && Number.isInteger(n) && n >= lim.min && n <= lim.max
            ? null : `Un nombre entier entre ${lim.min} et ${lim.max}.`;
        },
      });
      if (saisie === null) return;
      await ecrireReglage(cle, lireNombre(saisie));
      toast('Réglage enregistré');
      afficher(zone);
    });
  });
}

/* ============================== Code PIN ============================== */

const pinValide = (v) => new RegExp(`^\\d{${LONGUEUR_PIN}}$`).test(v);

/** Demande un nouveau code deux fois. @returns le code, ou null */
async function saisirNouveauPin() {
  const { valeur, dialog } = await fenetre({
    titre: 'Nouveau code PIN',
    contenu: `
      <label class="champ">
        <span>Code à ${LONGUEUR_PIN} chiffres</span>
        <input name="pin1" type="password" inputmode="numeric" maxlength="${LONGUEUR_PIN}" autocomplete="off">
      </label>
      <label class="champ">
        <span>Répétez le code</span>
        <input name="pin2" type="password" inputmode="numeric" maxlength="${LONGUEUR_PIN}" autocomplete="off">
        <small class="erreur" hidden></small>
      </label>`,
    boutons: [
      { libelle: 'Annuler', valeur: false },
      { libelle: 'Enregistrer', valeur: true, style: 'principal' },
    ],
    avantFermeture: (ok, dlg) => {
      if (!ok) return true;
      const p1 = dlg.querySelector('[name=pin1]').value;
      const p2 = dlg.querySelector('[name=pin2]').value;
      const erreur = !pinValide(p1) ? `Le code doit faire ${LONGUEUR_PIN} chiffres.`
        : p1 !== p2 ? 'Les deux codes ne sont pas identiques.' : '';
      const zoneErreur = dlg.querySelector('.erreur');
      zoneErreur.hidden = !erreur;
      zoneErreur.textContent = erreur;
      return !erreur;
    },
  });
  return valeur ? dialog.querySelector('[name=pin1]').value : null;
}

/** Vérifie le code actuel avant de le changer ou de le retirer. */
async function verifierPinActuel() {
  const saisie = await demander({
    titre: 'Code actuel',
    libelle: 'Entrez le code actuel',
    type: 'password',
    inputmode: 'numeric',
    verifier: async (v) => ((await pinCorrect(v)) ? null : 'Code incorrect.'),
  });
  return saisie !== null;
}

function brancherPin(zone) {
  zone.querySelector('#pin-activer')?.addEventListener('click', async () => {
    const pin = await saisirNouveauPin();
    if (!pin) return;
    await definirPin(pin);
    toast('Code PIN activé');
    afficher(zone);
  });
  zone.querySelector('#pin-modifier')?.addEventListener('click', async () => {
    if (!(await verifierPinActuel())) return;
    const pin = await saisirNouveauPin();
    if (!pin) return;
    await definirPin(pin);
    toast('Code PIN modifié');
  });
  zone.querySelector('#pin-retirer')?.addEventListener('click', async () => {
    if (!(await verifierPinActuel())) return;
    await retirerPin();
    toast('Code PIN retiré');
    afficher(zone);
  });
}

/* ============================== Sauvegarde ============================== */

function brancherSauvegarde(zone) {
  zone.querySelector('#sauvegarder').addEventListener('click', async () => {
    if (await exporterSauvegarde()) afficher(zone);
  });
  zone.querySelector('#fichier-restauration').addEventListener('change', async (e) => {
    const fichier = e.target.files[0];
    e.target.value = ''; // permet de rechoisir le même fichier plus tard
    if (fichier && (await restaurerSauvegarde(fichier))) {
      // Recharge complète : l'app repart sur les données restaurées (et leur PIN)
      location.hash = '#/accueil';
      location.reload();
    }
  });
}

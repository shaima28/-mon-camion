/*
 * pin.js — Code PIN optionnel à l'ouverture de l'app.
 *
 * C'est une protection légère contre un regard curieux, pas un chiffrement :
 * les données restent lisibles par quelqu'un de très technique qui aurait
 * la tablette en main. Le PIN n'est jamais stocké en clair, seulement son
 * empreinte SHA-256 (avec un « sel » aléatoire pour la rendre unique).
 *
 * PIN oublié : on peut le retirer en tapant l'immatriculation du camion.
 * Cohérent avec une protection légère, et évite de bloquer ses données.
 */
import { lireReglage, ecrireReglage } from './db.js';
import { sha256 } from './utils.js';
import { lireCamion } from './camion.js';
import { demander, informer } from './ui.js';

const LONGUEUR_PIN = 4;

export async function pinActive() {
  return Boolean(await lireReglage('pinEmpreinte'));
}

export async function definirPin(pin) {
  const sel = crypto.getRandomValues(new Uint32Array(2)).join('-');
  await ecrireReglage('pinSel', sel);
  await ecrireReglage('pinEmpreinte', await sha256(`${sel}:${pin}`));
}

export async function retirerPin() {
  await ecrireReglage('pinEmpreinte', null);
  await ecrireReglage('pinSel', null);
}

export async function pinCorrect(pin) {
  const sel = await lireReglage('pinSel');
  const empreinte = await lireReglage('pinEmpreinte');
  return empreinte === (await sha256(`${sel}:${pin}`));
}

/**
 * Si le PIN est activé, affiche un clavier numérique plein écran et ne
 * rend la main qu'avec le bon code.
 */
export async function verrouSiNecessaire() {
  if (!(await pinActive())) return;

  return new Promise((resoudre) => {
    const ecran = document.createElement('div');
    ecran.className = 'verrou';
    const touches = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'oublie', '0', 'effacer'];
    ecran.innerHTML = `
      <div class="verrou-boite">
        <div class="verrou-icone">🔒</div>
        <h2>Entrez votre code</h2>
        <div class="verrou-points">${'<span></span>'.repeat(LONGUEUR_PIN)}</div>
        <p class="verrou-erreur" hidden>Code incorrect</p>
        <div class="clavier">
          ${touches.map((t) => {
            if (t === 'oublie') return '<button class="touche touche-texte" data-t="oublie">Oublié ?</button>';
            if (t === 'effacer') return '<button class="touche" data-t="effacer" aria-label="Effacer">⌫</button>';
            return `<button class="touche" data-t="${t}">${t}</button>`;
          }).join('')}
        </div>
      </div>`;
    document.body.appendChild(ecran);

    let saisie = '';
    const points = ecran.querySelectorAll('.verrou-points span');
    const erreur = ecran.querySelector('.verrou-erreur');
    const dessiner = () => points.forEach((p, i) => p.classList.toggle('plein', i < saisie.length));

    ecran.querySelector('.clavier').addEventListener('click', async (e) => {
      const t = e.target.closest('button')?.dataset.t;
      if (!t) return;
      erreur.hidden = true;

      if (t === 'effacer') saisie = saisie.slice(0, -1);
      else if (t === 'oublie') return pinOublie(ecran, resoudre);
      else if (saisie.length < LONGUEUR_PIN) saisie += t;
      dessiner();

      if (saisie.length === LONGUEUR_PIN) {
        if (await pinCorrect(saisie)) {
          ecran.remove();
          resoudre();
        } else {
          erreur.hidden = false;
          saisie = '';
          setTimeout(dessiner, 250);
        }
      }
    });
  });
}

/** Retire le PIN si l'immatriculation tapée correspond à celle du camion. */
async function pinOublie(ecran, resoudre) {
  const camion = await lireCamion();
  const normaliser = (s) => String(s || '').replace(/[\s.-]/g, '').toUpperCase();
  const reponse = await demander({
    titre: 'Code oublié',
    libelle: "Tapez l'immatriculation du camion pour retirer le code",
    verifier: (v) => (normaliser(v) === normaliser(camion?.immatriculation) ? null : 'Immatriculation incorrecte'),
  });
  if (reponse === null) return;
  await retirerPin();
  ecran.remove();
  await informer('Code retiré', `Le code a été retiré. Vous pouvez en créer un nouveau dans Réglages.`);
  resoudre();
}

export { LONGUEUR_PIN };

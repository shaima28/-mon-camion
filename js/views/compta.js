/*
 * compta.js (écran) — Comptabilité simplifiée.
 * Résumé de la période, export Excel pour le comptable, récapitulatif
 * mois par mois et journal de toutes les recettes et dépenses.
 */
import { tout } from '../db.js';
import { lireCamion } from '../camion.js';
import { esc, euros, dateLisible } from '../utils.js';
import { toast } from '../ui.js';
import { periode } from '../stats.js';
import { preparerCompta, exporterExcel } from '../compta.js';
import { htmlChoixPeriode, brancherChoixPeriode } from '../periode.js';

const choix = { type: 'mois', decalage: 0 };

/** Petite ligne sous le libellé : client ou catégorie (si différent), et « à encaisser ». */
function htmlSousLigne(l) {
  const morceaux = [];
  if (l.rubrique && l.rubrique !== l.libelle && !l.libelle.includes(l.rubrique)) morceaux.push(esc(l.rubrique));
  if (l.etat === 'À encaisser') morceaux.push('<span class="a-encaisser">à encaisser</span>');
  return morceaux.length ? `<br><span class="discret">${morceaux.join(' · ')}</span>` : '';
}

export async function afficher(zone) {
  const [camion, voyages, depenses, categories] = await Promise.all([
    lireCamion(), tout('voyages'), tout('depenses'), tout('categories'),
  ]);
  const donnees = { voyages, depenses, categories };
  const p = periode(choix.type, choix.decalage);
  const { journal, recap, totaux } = preparerCompta(donnees, p);
  const dateCourte = (iso) => dateLisible(iso).replace(/ \d{4}$/, '');

  zone.innerHTML = `
    ${htmlChoixPeriode(choix, esc(p.libelle))}

    <section class="carte carte-large">
      <h2>Résumé</h2>
      <div class="chiffres">
        <div><span class="chiffre">${euros(totaux.recettes)}</span><span>recettes</span></div>
        <div><span class="chiffre">${euros(totaux.depenses)}</span><span>dépenses</span></div>
        <div><span class="chiffre ${totaux.resultat < 0 ? 'negatif' : 'positif'}">${euros(totaux.resultat)}</span><span>résultat</span></div>
      </div>
      <p class="discret">Recettes encaissées : <strong>${euros(totaux.encaisse)}</strong>
        · à encaisser : <strong class="${totaux.aEncaisser > 0 ? 'a-encaisser' : ''}">${euros(totaux.aEncaisser)}</strong></p>
    </section>

    <section class="carte carte-large export">
      <h2>📤 Pour le comptable</h2>
      <p>Un fichier Excel de la période choisie, avec cinq onglets : résumé, journal, recettes, dépenses et récapitulatif mensuel.</p>
      <button class="bouton bouton-principal bouton-large" id="exporter" ${journal.length ? '' : 'disabled'}>
        Exporter ${esc(p.libelle)} en Excel
      </button>
      <p class="discret petit">Le menu « Partager » s'ouvre : choisissez WhatsApp, Gmail ou Drive pour l'envoyer.
      Les montants sont ceux saisis dans l'app, sans distinction de TVA.</p>
    </section>

    ${recap.length > 1 ? `
      <section class="carte carte-large">
        <h2>Mois par mois</h2>
        <div class="tableau-defilant">
          <table>
            <thead><tr><th>Mois</th><th class="nombre">Recettes</th><th class="nombre">Dépenses</th><th class="nombre">Résultat</th></tr></thead>
            <tbody>${recap.map((m) => `
              <tr><td>${esc(m.libelle)}</td><td class="nombre">${euros(m.recettes)}</td><td class="nombre">${euros(m.depenses)}</td>
              <td class="nombre ${m.resultat < 0 ? 'negatif-texte' : ''}"><strong>${euros(m.resultat)}</strong></td></tr>`).join('')}
            </tbody>
            <tfoot><tr><td>Total</td><td class="nombre">${euros(totaux.recettes)}</td><td class="nombre">${euros(totaux.depenses)}</td>
              <td class="nombre"><strong>${euros(totaux.resultat)}</strong></td></tr></tfoot>
          </table>
        </div>
      </section>` : ''}

    <section class="carte carte-large">
      <h2>Journal (${journal.length} opération${journal.length > 1 ? 's' : ''})</h2>
      ${journal.length ? `
        <div class="tableau-defilant">
          <table class="journal">
            <thead><tr><th>Date</th><th>Libellé</th><th class="nombre">Recette</th><th class="nombre">Dépense</th></tr></thead>
            <tbody>${journal.map((l) => `
              <tr>
                <td class="date">${dateCourte(l.date)}</td>
                <td>${esc(l.libelle)}${htmlSousLigne(l)}</td>
                <td class="nombre">${l.recette !== null ? euros(l.recette) : ''}</td>
                <td class="nombre">${l.depense !== null ? euros(l.depense) : ''}</td>
              </tr>`).join('')}
            </tbody>
            <tfoot><tr><td></td><td>Total</td><td class="nombre">${euros(totaux.recettes)}</td><td class="nombre">${euros(totaux.depenses)}</td></tr></tfoot>
          </table>
        </div>`
        : '<p class="vide">Aucune recette ni dépense sur cette période.</p>'}
    </section>`;

  brancherChoixPeriode(zone, choix, () => afficher(zone));
  const bouton = zone.querySelector('#exporter');
  bouton.addEventListener('click', async () => {
    bouton.disabled = true; // évite deux exports en tapant deux fois
    try {
      const resultat = await exporterExcel(donnees, p, camion);
      if (resultat === 'partage') toast('Fichier Excel envoyé');
      if (resultat === 'telecharge') toast('Fichier Excel téléchargé');
    } finally {
      bouton.disabled = false;
    }
  });
}

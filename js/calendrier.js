/*
 * calendrier.js — Rappels dans l'agenda de la tablette.
 *
 * L'app ne peut pas envoyer de notification quand elle est fermée (il
 * faudrait un serveur). On confie donc le rappel à l'agenda, qui sait le
 * faire. Deux façons, car les agendas Android ne réagissent pas tous pareil :
 *
 *  1. Un fichier .ics (format standard des agendas) avec deux rappels
 *     intégrés, à J-30 et J-7. Il passe par le menu « Partager » d'Android.
 *  2. Un lien Google Agenda qui ouvre l'événement pré-rempli. Les rappels
 *     sont alors ceux réglés par défaut dans Google Agenda.
 */
import { esc, nouvelId } from './utils.js';
import { fenetre, toast } from './ui.js';

const sansTirets = (iso) => iso.replaceAll('-', '');

/** Le lendemain d'une date ISO (fin d'un événement « journée entière »). */
function lendemain(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(a, m - 1, j + 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

/** Échappe le texte selon les règles du format .ics. */
const texteIcs = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

function contenuIcs({ titre, date, description, rappelsJours }) {
  const horodatage = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const alarmes = rappelsJours.map((j) => [
    'BEGIN:VALARM',
    `TRIGGER:-P${j}D`,
    'ACTION:DISPLAY',
    `DESCRIPTION:${texteIcs(`${titre} dans ${j} jours`)}`,
    'END:VALARM',
  ].join('\r\n'));
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mon Camion//FR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${nouvelId()}@mon-camion`,
    `DTSTAMP:${horodatage}`,
    `DTSTART;VALUE=DATE:${sansTirets(date)}`,
    `DTEND;VALUE=DATE:${lendemain(date)}`,
    `SUMMARY:${texteIcs(titre)}`,
    `DESCRIPTION:${texteIcs(description)}`,
    ...alarmes,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

function lienGoogleAgenda({ titre, date, description }) {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: titre,
    dates: `${sansTirets(date)}/${lendemain(date)}`,
    details: description,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

async function partagerIcs(evenement) {
  // « Contrôle technique » → « rappel-controle-technique.ics » (accents retirés)
  const nom = `rappel-${evenement.titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'echeance'}.ics`;
  const fichier = new File([contenuIcs(evenement)], nom, { type: 'text/calendar' });
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: evenement.titre });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(fichier);
  lien.download = nom;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 10000);
  toast("Fichier d'agenda téléchargé : ouvrez-le pour l'ajouter");
}

/**
 * Propose d'ajouter une échéance à l'agenda.
 * @param evenement { titre, date (AAAA-MM-JJ), description }
 */
export async function proposerRappel(evenement, rappelsJours = [30, 7]) {
  const { valeur } = await fenetre({
    titre: "Ajouter à l'agenda",
    contenu: `
      <p><strong>${esc(evenement.titre)}</strong></p>
      <p>L'agenda de la tablette vous préviendra, même si l'app est fermée.</p>
      <p class="discret">« Agenda de la tablette » ajoute deux rappels, ${rappelsJours.map((j) => `${j} jours`).join(' et ')} avant.
      Si votre agenda ne s'ouvre pas, choisissez « Google Agenda ».</p>`,
    boutons: [
      { libelle: 'Annuler', valeur: null },
      { libelle: 'Google Agenda', valeur: 'google' },
      { libelle: 'Agenda de la tablette', valeur: 'ics', style: 'principal' },
    ],
  });
  if (valeur === 'ics') await partagerIcs({ ...evenement, rappelsJours });
  if (valeur === 'google') window.open(lienGoogleAgenda(evenement), '_blank', 'noopener');
}

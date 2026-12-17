/*
 * utils.js — Petites fonctions utilisées partout : formats belges,
 * dates, identifiants, sécurité de l'affichage.
 */

// Formats belges : « 1 250,50 € » et « 125 400 km »
const formatEuroBE = new Intl.NumberFormat('fr-BE', { style: 'currency', currency: 'EUR' });
const formatNombreBE = new Intl.NumberFormat('fr-BE', { maximumFractionDigits: 0 });
const formatDateBE = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' });

export const euros = (montant) => formatEuroBE.format(Number(montant) || 0);
export const km = (valeur) => `${formatNombreBE.format(Number(valeur) || 0)} km`;

/** Date du jour au format AAAA-MM-JJ, en heure locale (pas en UTC). */
export function aujourdhui() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** « 2026-12-17 » → « 17 décembre 2026 ». */
export function dateLisible(iso) {
  if (!iso) return '—';
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  return formatDateBE.format(new Date(a, m - 1, j));
}

/** Nombre de jours entre une date ISO et aujourd'hui (positif = dans le passé). */
export function joursDepuis(iso) {
  if (!iso) return Infinity;
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  const debut = new Date(a, m - 1, j);
  const maintenant = new Date();
  maintenant.setHours(0, 0, 0, 0);
  return Math.round((maintenant - debut) / 86400000);
}

/** Nombre de jours d'aujourd'hui jusqu'à une date ISO (négatif = date dépassée). */
export const joursJusqua = (iso) => -joursDepuis(iso);

/** Nombre de jours entre deux dates ISO. */
export function joursEntre(debutIso, finIso) {
  const versDate = (iso) => { const [a, m, j] = iso.split('-').map(Number); return new Date(a, m - 1, j); };
  return Math.round((versDate(finIso) - versDate(debutIso)) / 86400000);
}

/**
 * Ajoute des mois à une date ISO. Si le jour n'existe pas dans le mois
 * d'arrivée (ex. 31 janvier + 1 mois), on prend le dernier jour du mois.
 */
export function ajouterMois(iso, mois) {
  const [a, m, j] = iso.split('-').map(Number);
  const cible = new Date(a, m - 1 + mois, 1);
  const dernierJour = new Date(cible.getFullYear(), cible.getMonth() + 1, 0).getDate();
  cible.setDate(Math.min(j, dernierJour));
  return `${cible.getFullYear()}-${String(cible.getMonth() + 1).padStart(2, '0')}-${String(cible.getDate()).padStart(2, '0')}`;
}

/** Identifiant unique pour chaque enregistrement. */
export function nouvelId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  // Repli pour les vieux navigateurs
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Échappe le texte saisi avant de l'insérer dans la page.
 * Sans cela, un nom de client contenant « <b> » casserait l'affichage.
 */
export function esc(texte) {
  return String(texte ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Empreinte SHA-256 en hexadécimal (pour ne jamais stocker le code PIN en clair). */
export async function sha256(texte) {
  const octets = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return [...new Uint8Array(octets)].map((o) => o.toString(16).padStart(2, '0')).join('');
}

/** Lit un nombre saisi : accepte la virgule belge (« 12,5 ») comme le point. */
export function lireNombre(valeur) {
  if (valeur === null || valeur === undefined || String(valeur).trim() === '') return null;
  const n = Number(String(valeur).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/*
 * graphiques.js — Graphiques dessinés en SVG, sans bibliothèque.
 *
 * Pourquoi pas une bibliothèque (Chart.js…) ? L'app doit marcher hors ligne
 * et rester légère ; trois types de graphiques simples suffisent ici.
 *
 * Règles de lisibilité appliquées partout :
 *  - barres fines (24 px max), bout arrondi côté valeur, carré côté zéro ;
 *  - lignes de 2 px, points de 8 px entourés de blanc ;
 *  - grille fine et discrète, textes dans les couleurs du texte (jamais
 *    dans la couleur des données) ;
 *  - une valeur affichée seulement là où elle compte ; les autres au toucher
 *    (info-bulle) et dans le tableau « Voir les chiffres ».
 *  - bleu = positif, rouge = négatif (paire vérifiée lisible par les daltoniens).
 */

const NS = 'http://www.w3.org/2000/svg';
const COULEURS = {
  positif: '#257de0',
  negatif: '#ec4647',
  serie: '#257de0',
  grille: '#e6e9ef',
  zero: '#b8bfcc',
  texte: '#1f2937',
  texteDoux: '#5b6472',
  surface: '#ffffff',
};

/** Crée un élément SVG avec ses attributs. */
function svg(nom, attributs = {}, parent = null) {
  const el = document.createElementNS(NS, nom);
  for (const [cle, valeur] of Object.entries(attributs)) el.setAttribute(cle, valeur);
  if (parent) parent.appendChild(el);
  return el;
}

/** Graduations « rondes » de l'axe (0, 500, 1 000…) couvrant [min ; max]. */
function graduations(min, max, nombreVise = 5) {
  if (min === max) { max = min + 1; }
  const brut = (max - min) / nombreVise;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((f) => f * puissance).find((p) => brut <= p);
  const debut = Math.floor(min / pas) * pas;
  const fin = Math.ceil(max / pas) * pas;
  const resultat = [];
  for (let v = debut; v <= fin + pas / 2; v += pas) resultat.push(Math.round(v * 100) / 100);
  return resultat;
}

/* ------------------------------ Info-bulle ------------------------------ */

/**
 * Info-bulle partagée par un graphique. Au doigt (tablette) : un appui
 * affiche les détails, un appui ailleurs les cache.
 * Le texte est inséré avec textContent (jamais en HTML) : un nom de client
 * ne peut pas casser l'affichage.
 */
function creerInfoBulle(conteneur) {
  const bulle = document.createElement('div');
  bulle.className = 'info-bulle';
  bulle.hidden = true;
  conteneur.appendChild(bulle);
  return {
    montrer(x, y, titre, lignes) {
      bulle.replaceChildren();
      const t = document.createElement('div');
      t.className = 'info-bulle-titre';
      t.textContent = titre;
      bulle.appendChild(t);
      for (const [libelle, valeur, couleur] of lignes) {
        const ligne = document.createElement('div');
        ligne.className = 'info-bulle-ligne';
        if (couleur) {
          const cle = document.createElement('span');
          cle.className = 'info-bulle-cle';
          cle.style.background = couleur;
          ligne.appendChild(cle);
        }
        const v = document.createElement('strong');
        v.textContent = valeur;
        const l = document.createElement('span');
        l.textContent = libelle;
        ligne.append(v, l);
        bulle.appendChild(ligne);
      }
      bulle.hidden = false;
      // Placée au-dessus du point touché, sans déborder du graphique
      const largeur = conteneur.clientWidth;
      const l = bulle.offsetWidth;
      bulle.style.left = `${Math.min(Math.max(0, x - l / 2), largeur - l)}px`;
      bulle.style.top = `${Math.max(0, y - bulle.offsetHeight - 12)}px`;
    },
    cacher() { bulle.hidden = true; },
  };
}

/* ------------------------- Colonnes positives / négatives ------------------------- */

/**
 * Une colonne par mois : bleue si le bénéfice est positif, rouge s'il est négatif.
 * @param donnees [{ court, long, valeur, details: [[libellé, valeur formatée]] }]
 * @param options { formatAxe, formatValeur, titre }
 */
export function colonnesSignees(conteneur, donnees, { formatAxe, formatValeur, titre }) {
  conteneur.replaceChildren();
  conteneur.classList.add('graphique');
  const L = Math.max(320, conteneur.clientWidth);
  const H = 260;
  const marge = { haut: 24, droite: 12, bas: 30, gauche: 64 };
  const larg = L - marge.gauche - marge.droite;
  const haut = H - marge.haut - marge.bas;

  const valeurs = donnees.map((d) => d.valeur);
  const ticks = graduations(Math.min(0, ...valeurs), Math.max(0, ...valeurs));
  const yMin = ticks[0];
  const yMax = ticks.at(-1);
  const y = (v) => marge.haut + haut - ((v - yMin) / (yMax - yMin)) * haut;
  const bande = larg / donnees.length;
  const epaisseur = Math.min(24, bande * 0.6);

  const racine = svg('svg', { viewBox: `0 0 ${L} ${H}`, width: L, height: H, role: 'img', 'aria-label': titre });
  conteneur.appendChild(racine);

  // Grille et graduations
  for (const t of ticks) {
    svg('line', { x1: marge.gauche, x2: L - marge.droite, y1: y(t), y2: y(t), stroke: t === 0 ? COULEURS.zero : COULEURS.grille, 'stroke-width': 1 }, racine);
    const texte = svg('text', { x: marge.gauche - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'axe' }, racine);
    texte.textContent = formatAxe(t);
  }

  const bulle = creerInfoBulle(conteneur);
  const pasEtiquette = bande < 40 ? 2 : 1; // un mois sur deux si l'écran est étroit

  donnees.forEach((d, i) => {
    const cx = marge.gauche + bande * i + bande / 2;
    const x0 = cx - epaisseur / 2;
    const y0 = y(0);
    const y1 = y(d.valeur);
    const groupe = svg('g', { class: 'marque', tabindex: 0, role: 'button', 'aria-label': `${d.long} : ${formatValeur(d.valeur)}` }, racine);

    if (d.valeur !== 0) {
      // Bout arrondi (4 px) du côté de la valeur, carré du côté de zéro
      const r = Math.min(4, Math.abs(y1 - y0), epaisseur / 2);
      const haut1 = Math.min(y0, y1);
      const bas1 = Math.max(y0, y1);
      const chemin = d.valeur > 0
        ? `M${x0},${bas1} V${haut1 + r} Q${x0},${haut1} ${x0 + r},${haut1} H${x0 + epaisseur - r} Q${x0 + epaisseur},${haut1} ${x0 + epaisseur},${haut1 + r} V${bas1} Z`
        : `M${x0},${haut1} V${bas1 - r} Q${x0},${bas1} ${x0 + r},${bas1} H${x0 + epaisseur - r} Q${x0 + epaisseur},${bas1} ${x0 + epaisseur},${bas1 - r} V${haut1} Z`;
      svg('path', { d: chemin, fill: d.valeur > 0 ? COULEURS.positif : COULEURS.negatif }, groupe);
    }
    // Zone de toucher : toute la hauteur de la colonne, plus large que la barre
    svg('rect', { x: marge.gauche + bande * i, y: marge.haut, width: bande, height: haut, fill: 'transparent' }, groupe);

    if (i % pasEtiquette === (donnees.length - 1) % pasEtiquette) {
      const etiquette = svg('text', { x: cx, y: H - 10, 'text-anchor': 'middle', class: i === donnees.length - 1 ? 'axe fort' : 'axe' }, racine);
      etiquette.textContent = d.court;
    }

    const montrer = () => {
      racine.querySelectorAll('.marque').forEach((m) => m.classList.toggle('active', m === groupe));
      bulle.montrer(cx, Math.min(y0, y1), d.long, d.details);
    };
    groupe.addEventListener('pointerenter', montrer);
    groupe.addEventListener('pointerdown', montrer);
    groupe.addEventListener('focus', montrer);
  });

  // Seule la dernière colonne (la période choisie) porte sa valeur en permanence
  const dernier = donnees.at(-1);
  const cxDernier = marge.gauche + bande * (donnees.length - 1) + bande / 2;
  const yEtiquette = dernier.valeur >= 0 ? y(dernier.valeur) - 6 : y(dernier.valeur) + 16;
  const valeurFinale = svg('text', { x: Math.min(cxDernier, L - marge.droite - 4), y: yEtiquette, 'text-anchor': 'end', class: 'valeur' }, racine);
  valeurFinale.textContent = formatValeur(dernier.valeur);

  racine.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { bulle.cacher(); racine.querySelectorAll('.marque').forEach((m) => m.classList.remove('active')); } });
}

/* --------------------------- Courbe (consommation) --------------------------- */

/**
 * Une courbe dans le temps (ex. consommation de chaque plein).
 * @param points [{ libelle, valeur, details }] dans l'ordre chronologique
 */
export function courbe(conteneur, points, { formatAxe, formatValeur, titre }) {
  conteneur.replaceChildren();
  conteneur.classList.add('graphique');
  const L = Math.max(320, conteneur.clientWidth);
  const H = 220;
  const marge = { haut: 20, droite: 110, bas: 30, gauche: 56 }; // place à droite pour « 24,4 L/100 km »
  const larg = L - marge.gauche - marge.droite;
  const haut = H - marge.haut - marge.bas;

  const valeurs = points.map((p) => p.valeur);
  const ticks = graduations(Math.min(...valeurs) * 0.9, Math.max(...valeurs) * 1.05, 4);
  const yMin = ticks[0];
  const yMax = ticks.at(-1);
  const x = (i) => marge.gauche + (points.length === 1 ? larg / 2 : (i / (points.length - 1)) * larg);
  const y = (v) => marge.haut + haut - ((v - yMin) / (yMax - yMin)) * haut;

  const racine = svg('svg', { viewBox: `0 0 ${L} ${H}`, width: L, height: H, role: 'img', 'aria-label': titre });
  conteneur.appendChild(racine);

  for (const t of ticks) {
    svg('line', { x1: marge.gauche, x2: L - marge.droite, y1: y(t), y2: y(t), stroke: COULEURS.grille, 'stroke-width': 1 }, racine);
    const texte = svg('text', { x: marge.gauche - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'axe' }, racine);
    texte.textContent = formatAxe(t);
  }
  // Dates du premier et du dernier point seulement (les autres au toucher)
  [[0, 'start'], [points.length - 1, 'end']].forEach(([i, ancre]) => {
    if (points.length < 2 && i > 0) return;
    const t = svg('text', { x: x(i), y: H - 10, 'text-anchor': points.length < 2 ? 'middle' : ancre, class: 'axe' }, racine);
    t.textContent = points[i].libelle;
  });

  // Ligne de 2 px
  svg('path', {
    d: points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.valeur)}`).join(' '),
    fill: 'none', stroke: COULEURS.serie, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
  }, racine);

  // Ligne verticale qui suit le doigt, et le point le plus proche
  const repere = svg('line', { y1: marge.haut, y2: marge.haut + haut, stroke: COULEURS.zero, 'stroke-width': 1, visibility: 'hidden' }, racine);
  const pointsSvg = points.map((p, i) => svg('circle', {
    cx: x(i), cy: y(p.valeur), r: 4, fill: COULEURS.serie, stroke: COULEURS.surface, 'stroke-width': 2,
  }, racine));

  // Valeur au bout de la courbe
  const fin = svg('text', { x: x(points.length - 1) + 10, y: y(points.at(-1).valeur) + 4, class: 'valeur' }, racine);
  fin.textContent = formatValeur(points.at(-1).valeur);

  const bulle = creerInfoBulle(conteneur);
  const zone = svg('rect', { x: marge.gauche - 10, y: marge.haut, width: larg + 20, height: haut, fill: 'transparent' }, racine);
  const suivre = (e) => {
    const boite = racine.getBoundingClientRect();
    const px = ((e.clientX - boite.left) / boite.width) * L;
    let proche = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(proche) - px)) proche = i; });
    repere.setAttribute('x1', x(proche));
    repere.setAttribute('x2', x(proche));
    repere.setAttribute('visibility', 'visible');
    pointsSvg.forEach((c, i) => c.setAttribute('r', i === proche ? 6 : 4));
    bulle.montrer(x(proche), y(points[proche].valeur), points[proche].libelle, points[proche].details);
  };
  zone.addEventListener('pointermove', suivre);
  zone.addEventListener('pointerdown', suivre);
}

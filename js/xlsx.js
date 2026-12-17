/*
 * xlsx.js — Fabrique un vrai fichier Excel (.xlsx) directement sur la tablette.
 *
 * Un fichier .xlsx est une archive ZIP qui contient quelques fichiers XML
 * (un par feuille, plus la description du classeur et des styles).
 * On écrit ces XML puis on les range dans un ZIP « sans compression »,
 * ce qu'Excel, LibreOffice et Google Sheets acceptent parfaitement.
 *
 * Pourquoi ne pas utiliser une bibliothèque (SheetJS…) ? Elle pèse plus
 * lourd que toute l'app, et ce dont on a besoin ici tient en 200 lignes.
 *
 * Ce que le comptable reçoit :
 *  - de vraies dates (triables, filtrables) et de vrais nombres en euros ;
 *  - une ligne de total avec une formule SOMME, déjà calculée ;
 *  - la ligne d'en-tête figée et des filtres sur chaque colonne ;
 *  - une impression en A4 paysage, ajustée à la largeur de la page.
 */

/* ============================== Styles ============================== */

// Index des styles de cellule définis dans styles.xml (voir STYLES_XML)
const STYLE = { normal: 0, entete: 1, date: 2, euro: 3, euroGras: 4, entier: 5, decimal: 6, texteGras: 7 };
const STYLE_PAR_TYPE = { texte: STYLE.normal, date: STYLE.date, euro: STYLE.euro, entier: STYLE.entier, decimal: STYLE.decimal };

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/>
    <numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>
    <numFmt numFmtId="166" formatCode="0.0"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8EFFF"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FF9AA3B2"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/* ============================== Outils ============================== */

/** Échappe le texte pour le XML et retire les caractères interdits. */
function xml(texte) {
  return String(texte)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 0 → « A », 25 → « Z », 26 → « AA ». */
function lettreColonne(index) {
  let n = index + 1;
  let lettres = '';
  while (n > 0) {
    const reste = (n - 1) % 26;
    lettres = String.fromCharCode(65 + reste) + lettres;
    n = Math.floor((n - 1) / 26);
  }
  return lettres;
}

/** « 2026-12-17 » → nombre de jours depuis le 30/12/1899, le format des dates d'Excel. */
function dateExcel(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  return (Date.UTC(a, m - 1, j) - Date.UTC(1899, 11, 30)) / 86400000;
}

/** Nom de feuille valide pour Excel : 31 caractères au plus, sans []:*?/\ */
const nomFeuille = (nom) => nom.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31);

/* ============================== Feuilles ============================== */

/**
 * XML d'une feuille.
 * @param feuille {
 *   nom, colonnes: [{ titre, largeur, type: 'texte'|'date'|'euro'|'entier'|'decimal' }],
 *   lignes: [[valeur, …]],         // null = cellule vide
 *   totaux: [index de colonne…]    // colonnes additionnées dans une ligne « Total »
 * }
 */
function xmlFeuille({ colonnes, lignes, totaux = [] }) {
  const cellule = (valeur, colonne, ligne, style) => {
    const ref = `${lettreColonne(colonne)}${ligne}`;
    if (valeur === null || valeur === undefined || valeur === '') return '';
    if (typeof valeur === 'object' && valeur.formule) {
      // Formule + sa valeur déjà calculée (pour les aperçus qui ne calculent pas)
      return `<c r="${ref}" s="${style}"><f>${xml(valeur.formule)}</f><v>${valeur.valeur}</v></c>`;
    }
    if (typeof valeur === 'number') return `<c r="${ref}" s="${style}"><v>${valeur}</v></c>`;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(valeur)}</t></is></c>`;
  };

  const rangees = [];
  // Ligne 1 : en-têtes
  rangees.push(`<row r="1">${colonnes.map((c, i) => cellule(c.titre, i, 1, STYLE.entete)).join('')}</row>`);
  // Données
  lignes.forEach((ligne, n) => {
    const r = n + 2;
    rangees.push(`<row r="${r}">${ligne.map((v, i) => {
      const type = colonnes[i].type;
      const valeur = type === 'date' && v ? dateExcel(v) : v;
      return cellule(valeur, i, r, STYLE_PAR_TYPE[type] ?? STYLE.normal);
    }).join('')}</row>`);
  });
  // Ligne de total
  const derniere = lignes.length + 1;
  if (totaux.length && lignes.length) {
    const r = derniere + 2; // une ligne vide avant le total
    const cellules = [cellule('Total', 0, r, STYLE.texteGras)];
    for (const i of totaux) {
      const lettre = lettreColonne(i);
      // Une cellule formule ({ formule, valeur }) compte pour sa valeur calculée
      const nombre = (x) => (x && typeof x === 'object' ? x.valeur : x);
      const somme = Math.round(lignes.reduce((t, l) => t + (Number(nombre(l[i])) || 0), 0) * 100) / 100;
      cellules.push(cellule({ formule: `SUM(${lettre}2:${lettre}${derniere})`, valeur: somme }, i, r, STYLE.euroGras));
    }
    rangees.push(`<row r="${r}">${cellules.join('')}</row>`);
  }

  const fin = `${lettreColonne(colonnes.length - 1)}${Math.max(derniere, 1)}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${colonnes.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.largeur || 14}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rangees.join('')}</sheetData>
${lignes.length ? `<autoFilter ref="A1:${fin}"/>` : ''}
<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

/* ================================ ZIP ================================ */

let tableCrc = null;
/** Somme de contrôle CRC-32, exigée par le format ZIP pour chaque fichier. */
function crc32(octets) {
  if (!tableCrc) {
    tableCrc = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tableCrc[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const o of octets) crc = tableCrc[(crc ^ o) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Range des fichiers dans une archive ZIP sans compression. */
function zip(fichiers) {
  const encodeur = new TextEncoder();
  const maintenant = new Date();
  const heureDos = (maintenant.getHours() << 11) | (maintenant.getMinutes() << 5) | Math.floor(maintenant.getSeconds() / 2);
  const dateDos = ((maintenant.getFullYear() - 1980) << 9) | ((maintenant.getMonth() + 1) << 5) | maintenant.getDate();

  const morceaux = [];
  const central = [];
  let position = 0;

  for (const { nom, contenu } of fichiers) {
    const nomOctets = encodeur.encode(nom);
    const donnees = encodeur.encode(contenu);
    const crc = crc32(donnees);

    const entete = new DataView(new ArrayBuffer(30));
    entete.setUint32(0, 0x04034b50, true);   // signature « en-tête local »
    entete.setUint16(4, 20, true);           // version nécessaire
    entete.setUint16(6, 0x0800, true);       // noms en UTF-8
    entete.setUint16(8, 0, true);            // 0 = pas de compression
    entete.setUint16(10, heureDos, true);
    entete.setUint16(12, dateDos, true);
    entete.setUint32(14, crc, true);
    entete.setUint32(18, donnees.length, true);
    entete.setUint32(22, donnees.length, true);
    entete.setUint16(26, nomOctets.length, true);
    entete.setUint16(28, 0, true);
    morceaux.push(new Uint8Array(entete.buffer), nomOctets, donnees);

    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);         // signature « répertoire central »
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, heureDos, true);
    c.setUint16(14, dateDos, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, donnees.length, true);
    c.setUint32(24, donnees.length, true);
    c.setUint16(28, nomOctets.length, true);
    c.setUint32(42, position, true);          // où commence l'en-tête local
    central.push(new Uint8Array(c.buffer), nomOctets);

    position += 30 + nomOctets.length + donnees.length;
  }

  const tailleCentral = central.reduce((t, m) => t + m.length, 0);
  const finArchive = new DataView(new ArrayBuffer(22));
  finArchive.setUint32(0, 0x06054b50, true);  // signature « fin du répertoire central »
  finArchive.setUint16(8, fichiers.length, true);
  finArchive.setUint16(10, fichiers.length, true);
  finArchive.setUint32(12, tailleCentral, true);
  finArchive.setUint32(16, position, true);

  const tout = [...morceaux, ...central, new Uint8Array(finArchive.buffer)];
  const resultat = new Uint8Array(tout.reduce((t, m) => t + m.length, 0));
  let decalage = 0;
  for (const m of tout) { resultat.set(m, decalage); decalage += m.length; }
  return resultat;
}

/* ============================== Classeur ============================== */

/** Crée le fichier .xlsx (octets) à partir d'une liste de feuilles. */
export function creerClasseur(feuilles) {
  const n = feuilles.length;
  const fichiers = [
    { nom: '[Content_Types].xml', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>` },
    { nom: '_rels/.rels', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>` },
    { nom: 'xl/workbook.xml', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${feuilles.map((f, i) => `<sheet name="${xml(nomFeuille(f.nom))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
<calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>` },
    { nom: 'xl/_rels/workbook.xml.rels', contenu: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>` },
    { nom: 'xl/styles.xml', contenu: STYLES_XML },
    ...feuilles.map((f, i) => ({ nom: `xl/worksheets/sheet${i + 1}.xml`, contenu: xmlFeuille(f) })),
  ];
  return zip(fichiers);
}

export const TYPE_MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

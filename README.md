# Mon Camion — version complète (étapes 1 à 5)

Application web installable (PWA) pour gérer un camion : voyages, dépenses, entretien,
échéances et alertes, statistiques, comptabilité et export Excel, réglages, code PIN et sauvegarde. Les données restent sur la tablette (IndexedDB).
Aucun serveur, aucun coût.

## Contenu

```
index.html            page unique de l'app
manifest.webmanifest  nom, icônes : permet « Installer l'application »
sw.js                 service worker : fonctionnement hors ligne
css/style.css         apparence
js/app.js             démarrage et navigation entre les écrans
js/db.js              base de données locale (IndexedDB)
js/defaults.js        catégories, modes de facturation et seuils proposés
js/camion.js          règles sur la fiche et le kilométrage
js/backup.js          sauvegarde et restauration
js/pin.js             code PIN optionnel
js/ui.js              fenêtres et messages
js/utils.js           formats belges (€, km, dates)
js/calculs.js, js/stats.js   calculs d’argent, de km, de périodes
js/graphiques.js      graphiques SVG
js/compta.js, js/xlsx.js     journal comptable et fichier Excel
js/partage.js         envoi de fichiers (menu Partager)
js/views/             un fichier par écran
icons/                icônes de l'app
```

## Mettre l'app en ligne (GitHub Pages, gratuit)

1. Créer un compte gratuit sur github.com.
2. Créer un dépôt **public**, par exemple `mon-camion` (bouton « New »).
3. Dans le dépôt : **Add file → Upload files**, glisser **tout le contenu** de ce dossier
   (en gardant les dossiers `css`, `js`, `icons`), puis **Commit changes**.
4. **Settings → Pages** : Source = **Deploy from a branch**, branche **main**, dossier **/ (root)**, **Save**.
5. Après une à deux minutes, l'app est disponible sur `https://<votre-pseudo>.github.io/mon-camion/`.

## L'installer sur la tablette Android

1. Ouvrir l'adresse ci-dessus dans **Chrome**.
2. Menu **⋮** → **Installer l'application** (ou « Ajouter à l'écran d'accueil »).
3. L'icône « Mon Camion » apparaît sur l'écran d'accueil ; l'app fonctionne ensuite sans internet.

## Publier une nouvelle version

1. Remplacer les fichiers modifiés dans le dépôt GitHub.
2. **Toujours** augmenter `VERSION` en haut de `sw.js` (ex. `v1.0.0` → `v1.1.0`).
3. À la prochaine ouverture avec internet, l'app affiche « Une nouvelle version est disponible ».
   Les données ne sont pas touchées par une mise à jour.

## Tester sur un ordinateur

Le service worker exige `https://` ou `localhost`. Depuis ce dossier :

```
python3 -m http.server 8000
```

puis ouvrir `http://localhost:8000` dans Chrome (mode « appareil » des outils de
développement pour simuler une tablette).

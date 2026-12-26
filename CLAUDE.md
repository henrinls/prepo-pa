# prepo-pa — consignes pour Claude

Appli web (PWA, sans serveur ni compilation) de précision d'atterrissage : cible, secteur de finale face au vent, prépo entre vent nul et vent max, chemin 0 → vent max, repères, cercles des 20 m et des 100 m, mesure, étalonnage sur la carte, vents, PDF.
En ligne : https://henrinls.github.io/prepo-pa/ (GitHub Pages, branche main). Auteur : Henri. Sert à plusieurs personnes : ne pas supposer que l'utilisateur est l'auteur. Textes de l'appli et commentaires en français.

Ce fichier porte ce qui est propre à prepo-pa. Les règles communes aux applis d'Henri (début de session, fichiers communs aux applis carte, étapes pour publier, outils du Mac, manière de travailler avec lui) sont dans le `CLAUDE.md` du dossier « 07-Applis para (conception) » de son Mac, chargé tout seul quand le dépôt est à sa place : `prepo-PA/prepo-pa`. Dépôt cloné ailleurs, sans ce fichier : le dire à Henri avant toute modification.
Ajouter ici chaque règle propre à l'appli donnée par Henri et chaque piège rencontré (court, vérifié dans le code). Le dépôt est public : jamais de jeton, de mot de passe ni d'information personnelle.

## Rôle des fichiers
| Fichier | Rôle |
|---|---|
| index.html | page unique, textes d'aide ; charge les scripts dans un ordre imposé |
| app.js | toute l'appli à l'écran (~1 650 lignes) : zones, manœuvre, figure (`prepoAt`, `figure`), carte, cadrage, repères, mesure, PDF, export / import, calcul de l'étalonnage (`applyCalib`) |
| geo.js | géométrie pure : passage lat / lng ↔ mètres autour de la cible, graduations |
| calib.js | pose du point et fenêtre du vent de l'étalonnage (le calcul est dans app.js) |
| wind.js, windpick.js, barb.js | prévision (Open-Meteo) et tableau des vents ; vents en un point choisi ; barbule |
| wmm.js | déclinaison magnétique (WMM2025) |
| fonds.js, bgfiles.js, terrain.js, tiles.js | fonds de carte et photos géoréférencées ; import GeoTIFF / MBTiles ; projections ; découpage en tuiles |
| lpmove.js | menu « Déplacer » après un appui long relâché sur place ; place des bandeaux jaunes |
| mypos.js | point bleu, « Ma position » |
| undo.js, showmenu.js, pdfview.js, clubs.js | ↶ ↷ ; menu « Affichage » ; aperçu PDF ; liste des centres |
| sw.js | service worker : cache de l'appli (`APP_CACHE`) et des tuiles (`TILE_CACHE`, même nom que dans app.js ; ne pas le renommer, il porte le hors-ligne) |
| vendor/ | Leaflet, leaflet-rotate, jsPDF, pdf.js : ne pas modifier |

Ordre de chargement : tous les modules **avant** app.js, sauf mypos.js et showmenu.js **après**.
Dans le code : `current` = zone ouverte, `profile` = manœuvre, `d0/s0/h0` et `dM/sM/hM` = profondeur, déport, hauteur par vent nul et au vent max, `side` = prépo à droite (D) ou à gauche (G). Clés de stockage `pa.*` (même site que les autres applis).

## Publier une version (ce qui est propre à prepo-pa)
Les étapes sont dans le `CLAUDE.md` du dossier parent. Ici :
- Numéro : `VERSION` (app.js), `APP_CACHE` (sw.js, `pa-app-v…`) et tous les `?v=` (index.html, 20 lignes). Avec A = ancien et N = nouveau numéro :
  `A=1.24.2 N=X.Y.Z; perl -pi -e "s/(\?v=|VERSION = '|pa-app-v)\Q$A\E/\${1}$N/g" index.html sw.js app.js; grep -c "?v=$N" index.html`
- Pas de banc d'essai dans ce dépôt : essai Playwright, format téléphone, service worker bloqué, prévision simulée, en comparant avant / après, avec et sans cible, et en relevant les erreurs JS.

## Vocabulaire
- **Prépo** = prépositionnement. **Approche** = de la prépo à l'entrée du secteur. **Finale** = de l'entrée du secteur à la cible.
- « Cercle » (des 20 m, des 100 m), jamais « rond ». Exception voulue par Henri : « le rond orange », la poignée du vent de l'étalonnage (calib.js) ; ne pas le changer.
- Tous les caps affichés ou saisis sont magnétiques, notés « ° M » (`hdg`, `magOf`) ; un point cardinal affiché se calcule aussi sur le cap magnétique.
- Prépo « à droite / à gauche » : face à la cible, face au vent. Profondeur négative = de l'autre côté de la cible.
- Onglets **Manœuvre** et **Zones**. Chemin jaune = prépos de 0 au vent max.

## Règles de calcul à ne pas changer
- Géométrie et vents gardés en degrés vrais ; conversion en magnétique seulement à l'affichage et à la saisie.
- Vent utilisé (`windNow`) = prévision au sol (10 m) à l'heure du panneau 🌬, sauf direction ou force forcées, **séparément** (`forceDir`, `forceSpd`).
- Prépo (`prepoAt`) : profondeur, déport et hauteur interpolés en **ligne droite** entre vent nul et vent max ; au-delà du vent max, on reste à la prépo du vent max.
- Secteur : sommet sur la cible, centré sur l'axe du vent, ouvert sous le vent, toujours jusqu'au cercle des 100 m (`ROSE_R`), pas jusqu'à la prépo.
- Segment de prépo : perpendiculaire au vent, long comme la largeur du secteur à `zoneFrac` × distance de la prépo (0 = simple point).
- **Barbule** : toujours le vent réel (`netWind`), jamais le vent forcé ; seule sa place suit le vent utilisé, pour rester hors du secteur.
- La manœuvre (`PROFILE_KEYS`) est commune à **toutes** les zones. Valeurs par défaut (`DEFAULT_PARAMS`) = une vraie manœuvre, choisie par Henri : ne pas les changer sans son accord.
- Étalonnage : prépo posée par vent nul → change le vent nul ; par vent > 0 → le vent nul reste, le vent max est recalculé.
- Importer des zones = ajouter, jamais écraser ; elles prennent la manœuvre en place. Importer une manœuvre = remplacer la manœuvre, sans toucher aux zones.
- Le PDF reprend ce qui est affiché : tout changement de dessin se fait dans `draw()` **et** dans `renderPdfCanvas()`.

## Pièges à ne pas réintroduire
- **Secteur, bissectrice et sa poignée, prépo, cible, repères : calques persistants.** `setLatLng(s)` et texte changé en place, jamais `setIcon` ni recréation pendant un geste, sinon le doigt perd l'objet. Pas de `setLatLng` sur l'objet qu'on glisse (`isDragging`, `axisMkDrag`).
- **La mesure n'est jamais effacée par la pose d'un repère**, ni depuis ＋◆ ni depuis l'onglet Zones (corrigé en v1.24.2 : l'onglet appelait `stopMeasure()`).
- **Bandeau jaune** : `draw()` le remet à jour à chaque redessin, zoom compris, alors que d'autres modes s'en servent sans passer par `placing` (point des vents, photo géoréférencée, étalonnage). Consigne de l'appli : `setBanner(texte, true)` ; tout autre bandeau affiché est laissé en place (`bannerHeld`, v1.24.2 : la consigne disparaissait au zoom, mais le mode prenait toujours l'appui suivant).
- **Textes d'aide** : ne pas y écrire en dur les valeurs par défaut de la manœuvre. Élément ou comportement changé : chercher (grep) les textes qui le citent.
- Nouveau réglage de manœuvre : `DEFAULT_PARAMS`, `PROFILE_KEYS` et champ `p_…` d'index.html ; sinon il n'est ni commun aux zones ni exporté.
- Valeur recalculée toute seule et rangée dans la zone : l'ajouter à la liste ignorée d'undo, sinon ↶ « ne fait rien ».
- Boutons d'affichage de la colonne : masqués, mais « cliqués » par showmenu.js, qui lit leur classe `on` ; ne pas les supprimer.
- Colonne de boutons `#quick` : ne pas se fier à sa largeur (Safari garde celle d'une seule colonne) ; prendre le bord droit de ses boutons.
- Rotation du téléphone : attendre la fin avant de recadrer (iOS envoie plusieurs `resize`).
- iPhone : après une saisie, remettre la page en place (`focusout`), sinon les appuis tombent à côté.
- Partage de fichier : jamais de `title` dans `navigator.share` (iOS ajoute un .txt).
- Garder les `?v=` et le `no-cache` de sw.js. Pas de rechargement automatique pendant qu'une question est affichée.
<<<<<<< Updated upstream

## Manière de travailler avec Henri
- En français, franc et bref ; commentaires d'abord, livrable en dernier. Il dicte : corriger la dictée sans le dire.
- S'il veut seulement discuter : pas de code.
- Une valeur arbitraire va dans les réglages de l'appli, pas en dur.
- Bug vu en passant : le corriger et le dire.
- Questions et arbitrages : toujours sous forme de questionnaire à boutons (`AskUserQuestion`), choix conseillé en premier, jamais une question laissée dans le texte.
=======
>>>>>>> Stashed changes

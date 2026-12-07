# Guide d’utilisation de Loupiote

*[English version](../en/README.md)*

Loupiote est un lanceur pour GNOME : un raccourci, quelques lettres, et les applications, les fichiers, les réponses à vos calculs, les émojis et les actions du système apparaissent dans une petite fenêtre, pendant que vous tapez. Ce guide vous montre comment l’utiliser, de la première recherche aux réglages.

<img src="../../screenshots/search.fr.png" alt="Loupiote affichant le meilleur résultat, une application et des panneaux de Paramètres pour quelques lettres" width="720">

## Sommaire

**Découvrir**

- [Premiers pas](#premiers-pas) : installer, ouvrir, chercher, fermer
- [Chercher](#chercher) : applications, fichiers, dossiers, contenu, types de fichiers, phrases et périodes, alias, miniatures
- [Agir sur un résultat](#agir-sur-un-résultat) : ouvrir, aperçu, menu d’actions, copier

**Utiliser**

- [Calculer](#calculer) : opérations, unités, dates, et questions en mots simples
- [Minuteur](#minuteur) : lancer un compte à rebours et être prévenu à la fin
- [Réglages rapides, Paramètres et actions du système](#réglages-rapides-paramètres-et-actions-du-système)
- [Émojis et symboles](#émojis-et-symboles)
- [Chemins et adresses web](#chemins-et-adresses-web)
- [Se souvenir de ce que vous avez fait](#se-souvenir-de-ce-que-vous-avez-fait) : recherches précédentes, résultats fréquents, apprentissage de vos choix

**Aller plus loin**

- [Préférences](#préférences) : les trois pages de réglages
- [Thèmes et apparence](#thèmes-et-apparence)
- [Raccourcis clavier](#raccourcis-clavier)
- [Vie privée](#vie-privée)
- [Questions et réponses](#questions-et-réponses)

## Premiers pas

> [!NOTE]
> Loupiote est une extension de GNOME Shell. Il n’y a rien à lancer ni à garder ouvert : une fois activée, elle fait partie de votre bureau.

### L’installer

1. Téléchargez `loupiote@gor3pig.github.io.shell-extension.zip` depuis la [dernière version](https://github.com/Gor3pig/Loupiote/releases/latest).
2. Installez-la :

   ```sh
   gnome-extensions install --force loupiote@gor3pig.github.io.shell-extension.zip
   ```

3. Fermez votre session puis rouvrez-la (GNOME sous Wayland ne charge les nouvelles extensions qu’à la connexion), puis activez-la :

   ```sh
   gnome-extensions enable loupiote@gor3pig.github.io
   ```

Loupiote fonctionne avec GNOME Shell 50 et 51.

### L’ouvrir, chercher, la fermer

1. Appuyez sur <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espace</kbd>, ou cliquez sur la loupe de la barre du haut. Le raccourci se change dans les [préférences](#préférences).
2. Tapez quelques lettres. Les résultats apparaissent pendant la frappe, rangés par sections : **Meilleur résultat**, **Applications**, **Fichiers**, **Dossiers**, **Calculatrice**, **Système**…
3. Appuyez sur <kbd>Entrée</kbd> pour ouvrir le résultat en surbrillance, ou sur <kbd>↑</kbd> et <kbd>↓</kbd> pour en choisir un autre.
4. Appuyez sur <kbd>Échap</kbd> pour vider le champ, et encore sur <kbd>Échap</kbd> pour tout ranger.

Les trois premières fois que la fenêtre s’ouvre, une ligne sous le champ dit quoi taper ; elle disparaît dès que vous tapez, et ne revient pas.

> [!TIP]
> Tapez `?` seul pour voir ce qu’on peut taper : un type de fichier, une période, une phrase exacte, un mot à écarter, un minuteur, une conversion, un chemin. <kbd>Entrée</kbd> sur une ligne met son exemple dans le champ, prêt à être modifié.

> [!TIP]
> <kbd>Tab</kbd> saute à la section suivante, et <kbd>Ctrl</kbd>+<kbd>0</kbd> à <kbd>Ctrl</kbd>+<kbd>6</kbd> n’affichent qu’une section (voir [Raccourcis clavier](#raccourcis-clavier)). Les boutons sous le champ font la même chose à la souris.

## Chercher

### Applications et fichiers côte à côte

Loupiote ignore les majuscules et les accents, et comprend les initiales et les lettres dans l’ordre : `ff` trouve *Firefox*. Le meilleur résultat vient en premier, sous **Meilleur résultat**.

### Fichiers et dossiers

Les fichiers et les dossiers viennent de l’index que GNOME tient déjà (le service de recherche de fichiers du bureau, celui de Fichiers et de la recherche des Activités). Loupiote n’indexe rien elle-même.

Sous chaque fichier, vous voyez son dossier ; à droite de la rangée, en gras, quand il a changé puis, dessous, sa taille (*hier*, *184 ko*). Les fichiers récents sont datés en jours (*hier*, *il y a 3 jours*), puis en semaines, puis par une date. Un dossier n’a qu’une date. Les tailles sont comptées comme le fait Fichiers (1 ko = 1000 octets). Quand le dossier est trop long pour la ligne, son milieu est raccourci pour que la date et la taille restent toujours lisibles ; gardez le pointeur immobile environ une seconde sur la rangée pour voir le chemin complet à côté. La date, la taille et cette infobulle se désactivent dans les préférences.

Si l’index ne connaît pas encore un fichier, il ne peut pas être trouvé. Voir [Questions et réponses](#questions-et-réponses).

### Retrouver un document par ce qu’il contient

Avec **Texte dans les fichiers** activé (voir [Préférences](#préférences)), un document est aussi trouvé par un mot de son contenu. Il apparaît dans la section **Dans le contenu**, avec le passage où se trouve le mot, les mots trouvés en gras. Il faut un mot d’au moins trois lettres.

<img src="../../screenshots/content.fr.png" alt="Des documents trouvés par un mot de leur contenu" width="400">

### Un seul type de fichier

Tapez <kbd>/</kbd> et un type, puis vos mots : `/pdf facture`, `/images vacances`. Taper <kbd>/</kbd> seul liste les types.

| Type | Ce qu’il couvre |
|---|---|
| `/pdf` | les documents PDF |
| `/documents` (`/docs`) | PDF, OpenDocument, Word, Excel, PowerPoint, RTF |
| `/images` (`/photos`) | PNG, JPEG, GIF, WebP, SVG, HEIC… |
| `/texte` | texte, Markdown, CSV, HTML, JSON, fichiers de configuration… |
| `/musique` (`/audio`) | MP3, Ogg, FLAC, WAV… |
| `/videos` | MP4, MKV, WebM… |
| `/archives` (`/zip`) | zip et autres archives |
| `/dossiers` | les dossiers seulement |

Les noms anglais fonctionnent aussi (`/folders`, `/music`…).

<img src="../../screenshots/types.fr.png" alt="La recherche limitée aux fichiers PDF avec /pdf" width="400">

### Phrases exactes, exclusions et dates

Trois choses à ajouter à une recherche de fichiers :

- **Une phrase entre guillemets** trouve les mots ensemble, dans cet ordre : `"rapport annuel"`.
- **Un tiret devant un mot** écarte les fichiers dont le nom le contient : `rapport -brouillon`, ou `rapport -"premier jet"`.
- **Une période** trouve les fichiers modifiés pendant celle-ci : `rapport semaine dernière`, `facture hier`, `photos en mars`, `notes les 7 derniers jours`, `impôts en 2025`. Aujourd’hui, hier, cette semaine ou la dernière, le mois, l’année, un mois avec ou sans son année, une année, et « les N derniers jours, semaines, mois ou années » sont compris, en français comme en anglais. La période comprise s’affiche en petite étiquette à droite du champ ; un clic dessus l’enlève de la recherche et garde les mots.

Une période ne compte que dite avec son mot (*semaine dernière*, *en mars*) : un fichier nommé `mars.txt` ou `aujourdhui.txt` reste trouvable, et des mots entre guillemets sont toujours cherchés tels quels.

### Vos propres alias

Un alias est un mot court de votre choix pour une application, un fichier ou un dossier : tapé seul, il amène sa cible en premier, quel que soit son vrai nom (`ff` pour Firefox, `docs` pour un dossier). On les crée dans **Préférences › Recherche › Alias**. Pendant que vous tapez le mot, le formulaire signale s’il est déjà le début du nom d’une application (`fir` mène à Firefox) : l’alias est quand même accepté, et passe devant. Un alias dont la cible a disparu est signalé comme manquant et ne fait rien.

### Miniatures

Les images et les fichiers PDF montrent leur miniature à la place de l’icône, une fois celle-ci créée par GNOME (Loupiote n’en crée jamais). Un fichier qui n’en a pas garde son icône. Elles sont désactivées par défaut : on les active dans **Préférences › Recherche**.

### Quand la recherche de fichiers est occupée ou coupée

Si l’index travaille encore, une ligne sous les résultats le dit (*Indexation en cours (63 %) : des fichiers récents peuvent manquer*). Si le service de recherche de fichiers est coupé ou ne répond pas, une ligne invite à l’activer dans Paramètres › Recherche. Rien ne s’affiche quand tout va bien, et les autres sources continuent de fonctionner.

### Écarter certains endroits

Dans **Recherche** (voir [Préférences](#préférences)), vous pouvez exclure des dossiers (`node_modules` l’est par défaut) et des types de fichiers, pour qu’ils n’apparaissent jamais.

## Agir sur un résultat

### L’ouvrir

<kbd>Entrée</kbd> ouvre le résultat en surbrillance : une application démarre, un fichier s’ouvre dans son application habituelle, un dossier dans Fichiers. À la souris, un clic l’ouvre (ou un double clic, si vous l’avez choisi dans les préférences).

### Voir un aperçu

<kbd>Espace</kbd> (une fois que vous vous êtes déplacé avec les flèches : avant, c’est une espace dans votre recherche) ou <kbd>Ctrl</kbd>+<kbd>Y</kbd> affiche l’aperçu du fichier dans la visionneuse de GNOME, si elle est installée. Fermez l’aperçu : Loupiote est exactement où vous l’avez laissée.

### Le menu d’actions

<kbd>Ctrl</kbd>+<kbd>K</kbd>, la touche <kbd>→</kbd> en fin de champ, ou un clic droit ouvre le menu du résultat, comme dans Fichiers :

| Action | Ce qu’elle fait |
|---|---|
| **Ouvrir** (<kbd>Entrée</kbd>) | l’ouvre |
| **Ouvrir avec…** | vous laisse choisir l’application |
| **Aperçu** (<kbd>Ctrl</kbd>+<kbd>Y</kbd>) | l’affiche dans la visionneuse |
| **Afficher dans le dossier** (<kbd>Ctrl</kbd>+<kbd>Entrée</kbd>) | ouvre Fichiers avec le fichier sélectionné |
| **Propriétés** (<kbd>Alt</kbd>+<kbd>Entrée</kbd>) | affiche la fenêtre de propriétés de Fichiers : nom, type, taille, dates, permissions |
| **Ouvrir son dossier dans Terminal** | ouvre votre terminal dans le dossier |
| **Copier le fichier** (<kbd>Ctrl</kbd>+<kbd>C</kbd>) | met le fichier dans le presse-papiers, prêt à être collé dans Fichiers |
| **Copier le chemin**, **Copier le nom** | met le chemin ou le nom dans le presse-papiers, comme texte |

**Propriétés** n’apparaît que pour un fichier ou un dossier local, et seulement si Fichiers répond.

<img src="../../screenshots/menu.fr.png" alt="Le menu d’actions d’un fichier" width="400">

> [!NOTE]
> Rien n’est jamais écrit dans le presse-papiers sans que vous le demandiez : <kbd>Entrée</kbd> sur une réponse ou un émoji le copie, et les actions ci-dessus copient ce qu’elles nomment.

## Calculer

Tapez un calcul, une conversion, une date ou une question : la réponse vient en premier, dans la section **Calculatrice**. <kbd>Entrée</kbd> la copie, et le menu (<kbd>Ctrl</kbd>+<kbd>K</kbd>) peut aussi copier le calcul complet.

<img src="../../screenshots/sentence.fr.png" alt="Une question en mots simples, résolue dans le champ" width="400">

### Opérations et unités

`2+2*3`, `(12+8)/4`, `15 % de 80`, `racine(144)` ; unités : `5 km en m`, `20 °C en °F`, `3 lb en kg`, `90 km/h en m/s`, `10 acres en hectares`, `2,2 bar en psi`, `2000 kcal en kJ`.

### Dates, heures et fuseaux

| Vous tapez | Vous obtenez |
|---|---|
| `15h Tokyo` | l’heure ici, et l’écart |
| `dans 45 jours` | la date |
| `lundi prochain`, `vendredi dernier` | la date de ce jour de la semaine (jamais aujourd’hui : la semaine d’après ou d’avant) |
| `jours jusqu’au 25/12` | le nombre de jours, et en semaines |
| `25/12` | la date (25 décembre) **et**, dessous, la division. Quand le premier nombre peut être un mois (`1/4`, `10/3`), la division passe en premier |

### Des questions en mots simples

Loupiote comprend les questions posées comme on les dirait, en français ou en anglais. Les majuscules, les accents, la ponctuation et un `?` final n’ont pas d’importance. Une phrase qui n’est pas comprise du premier au dernier mot ne donne **aucune réponse** plutôt qu’une supposition, et les autres sections restent telles quelles.

**Heures et durées**

| Vous tapez | Vous obtenez |
|---|---|
| `combien d’heures entre 13h45 et 18h30` | 4 h 45 min |
| `de 22h à 6h` | 8 h (en passant minuit) |
| `13h45 + 2h30` | 16:15 |
| `1h20 + 45 min + 2h` | 4 h 05 min |
| `1,75 h` | 1 h 45 min |
| `jusqu’à 18h` | le temps restant |
| `25 % de 8 h`, `7h30 × 5` | 2 h, 37 h 30 min |

**Dates et calendrier**

| Vous tapez | Vous obtenez |
|---|---|
| `quel jour le 14/07/2027` | le jour de la semaine, et le numéro de semaine |
| `semaine 12`, `semaine actuelle` | du lundi au dimanche |
| `25/12 + 45 jours`, `15/01 + 2 mois` | la date (31/01 + 1 mois donne la fin février) |
| `depuis le 1/09/2020`, `âge 12/03/1980` | années, mois et jours |
| `jours entre le 3/12 et le 25/12` | 22 jours (3 semaines et 1 jour) |
| `du 1/12 au 31/12` | sans année, les deux dates sont de l’année en cours |
| `jours ouvrés entre le 1/12 et le 31/12` | les jours ouvrés, jours fériés déduits |
| `10 jours ouvrés après le 3/12` | la date |
| `fériés 2027`, `Pâques 2027` | les jours fériés français (France métropolitaine seulement) |

**Argent** (aucune conversion de devises : un `€` tapé est seulement repris)

| Vous tapez | Vous obtenez |
|---|---|
| `120 TTC en HT`, `100 HT à 5,5 %` | le montant avec et sans TVA (20 % par défaut) |
| `89 moins 15 %`, `de 80 à 95` | le nouveau prix, l’évolution en % |
| `87,50 à 4`, `pourboire 15 % sur 64` | la part de chacun, le pourboire et le total |
| `prêt 200000 à 3,5 % sur 20 ans` | la mensualité et le coût des intérêts, hors assurance |
| `1000 à 3 % pendant 10 ans` | épargne et intérêts composés |
| `2,49 les 750 g au kg` | le prix au kilo ou au litre |
| `3 pour 12, 7 pour ?` | règle de trois |

<img src="../../screenshots/money.fr.png" alt="Un pourboire calculé dans le champ : le pourboire et le total" width="400">

**Trajets et données**

| Vous tapez | Vous obtenez |
|---|---|
| `4 Go à 100 Mb/s`, `1 To en 2 h` | la durée, ou le débit |
| `120 km à 90 km/h`, `250 km en 2h30` | la durée, ou la vitesse |
| `10 km en 52 min`, `semi à 5:30` | l’allure au kilomètre et la vitesse |
| `450 km à 6,5 L/100 à 1,85 le litre` | le carburant et son prix |
| `10 Mb/s pendant un mois` | le volume de données |

**Nombres et le reste**

| Vous tapez | Vous obtenez |
|---|---|
| `1990 en lettres` | le nombre en toutes lettres (français et anglais) |
| `MCMXC`, `1990 en chiffres romains` | les chiffres romains, dans les deux sens |
| `moyenne 12 15 9 18` | moyenne, somme, médiane, minimum, maximum |
| `1920x1080 ratio`, `16:9 de 1280 de large` | le ratio, l’autre côté |
| `imc 75 kg 1,80 m` | l’indice de masse corporelle et sa catégorie (jamais gardé dans votre historique) |
| `2000 W pendant 3 h à 0,25 le kWh` | l’énergie et son coût |
| `12 V 2 A` | la résistance et la puissance (loi d’Ohm) |
| `27 pouces 2560x1440` | la densité de pixels |
| `raid 5 4 disques de 4 To` | la capacité utile et les pannes tolérées |
| `50 Wh à 10 W`, `20000 mAh 3,7 V` | l’autonomie d’une batterie, l’énergie |
| `180 °C en thermostat`, `th 7` | le thermostat du four, dans les deux sens |
| `prochaine pleine lune`, `lune le 24/12` | la date et la phase |

Les calculs du quotidien ci-dessous se posent avec vos propres mots, en français ou en anglais. Loupiote ne répond que s’il comprend toute la phrase : un mot qu’il ne connaît pas laisse la phrase à la recherche normale, donc un fichier de ce nom reste trouvé, et aucun chiffre n’est jamais deviné.

**Cuisine et maison**

| Vous tapez | Vous obtenez |
|---|---|
| `2 tasses en ml`, `3 c. à soupe en ml` | la conversion (tasse française : 250 ml ; `cup` : 236,6 ml) |
| `recette pour 4 personnes 250 g de farine pour 6` | les quantités pour l’autre nombre de personnes |
| `pain hydratation 70 % 500 g de farine` | l’eau, ou la farine, à ce taux d’hydratation |
| `surface pièce 4 m par 3,5 m` | la surface en m² |
| `peinture 30 m²` | les litres (10 m² par litre, 2 couches) |
| `carrelage 12 m² carreaux 30x30` | le nombre de carreaux, 10 % de chutes comprises |
| `béton dalle 4 m par 3 m 12 cm` | le volume et la masse (2 400 kg par m³) |

**Corps et travail**

| Vous tapez | Vous obtenez |
|---|---|
| `fc max 40 ans` | la fréquence cardiaque maximale (220 − âge) et la zone d’endurance |
| `métabolisme homme 80 kg 180 cm 30 ans` | le métabolisme de base (Mifflin-St Jeor) |
| `1rm 100 kg 5 répétitions` | la charge maximale estimée (Epley) |
| `perdre 2 kg en 8 semaines déficit` | le déficit par jour (7 700 kcal par kg) |
| `moyenne 12 coef 2 et 15 coef 3` | la moyenne pondérée |
| `14 sur 20 en pourcentage`, `14 sur 20 sur 10` | la note en %, ou sur une autre échelle |
| `quelle note coef 2 pour 10 de moyenne avec 8 coef 2 et 11 coef 3` | la note qu’il reste à obtenir |
| `15 € de l’heure en mensuel`, `15 €/h en mensuel`, `3000 € mensuel en annuel` | le taux horaire, mensuel ou annuel (35 h par semaine, sauf indication) |
| `congés acquis après 7 mois` | les jours de congés (2,5 par mois) |

**Informatique**

| Vous tapez | Vous obtenez |
|---|---|
| `sla 99,9 % par an`, `sla 4 h par an` | l’arrêt toléré, ou le taux de disponibilité |
| `chmod 755`, `rwxr-xr-x en octal` | les droits, dans les deux sens, expliqués |
| `timestamp 1700000000`, `timestamp 1er janvier 2030` | la date (UTC et ici), ou l’horodatage |
| `255 en hexadécimal`, `0xff en décimal` | la conversion entre binaire, octal, décimal et hexadécimal |
| `cron */5 * * * *`, `cron tous les jours à 22h`, `cron toutes les 15 minutes` | la phrase en clair et la prochaine exécution, ou l’expression |
| `code ascii de A`, `ascii 97` | le code d’un caractère, ou le caractère d’un code |

**Vie quotidienne**

| Vous tapez | Vous obtenez |
|---|---|
| `réveil à 6h30 heure de coucher`, `si je me couche à 23h je me réveille à quelle heure` | les heures de coucher ou de réveil, par cycles de 90 minutes |
| `racine de 144`, `2 puissance 10`, `factorielle de 5` | le résultat |
| `pgcd de 12 et 18`, `ppcm de 4 et 6` | le plus grand commun diviseur, le plus petit commun multiple |
| `91 est-il premier` | la réponse, ou la décomposition en facteurs premiers |

> [!NOTE]
> En session française, `3/12` se lit jour d’abord (3 décembre) ; en session anglaise, mois d’abord. Écrite avec le nom du mois (`3 déc`), une date n’est jamais ambiguë.

> [!NOTE]
> Les mots seuls ne déclenchent pas un calcul. `semaine`, `fériés` ou `lune` seuls restent une recherche ordinaire, pour qu’un fichier de ce nom soit toujours trouvé.

### Réseaux

`192.168.1.0/24`, `2001:db8::/48` : la plage utilisable, le masque, les adresses du réseau et de diffusion, le nombre d’adresses.

## Minuteur

Tapez `minuteur 10 min`, `minuteur 1h30 thé` ou `minuteur 25m` (en anglais, `timer`), puis appuyez sur <kbd>Entrée</kbd> : le minuteur démarre et Loupiote se ferme. À la fin, GNOME affiche une notification avec une icône d’alarme et joue le son de réveil de votre thème de sons (vous pouvez couper le son dans les préférences ; il suit aussi le réglage de GNOME pour les sons d’événements). Un minuteur dure de 1 seconde à 24 heures, et dix peuvent tourner en même temps.

<img src="../../screenshots/timer.fr.png" alt="Un minuteur prêt à démarrer, avec l’heure à laquelle il sonnera" width="400">

- Tapez `minuteur` seul pour voir les minuteurs en cours, avec le temps restant (s’il n’y en a aucun, une première ligne rappelle comment en lancer un : <kbd>Entrée</kbd> met l’exemple dans le champ). Un nombre sans unité (`minuteur 10`) n’est pas deviné : une ligne demande d’en ajouter une (`minuteur 10 min`).
- Le menu d’un minuteur en cours (<kbd>Ctrl</kbd>+<kbd>K</kbd>) ne propose que **Annuler le minuteur** : un minuteur en cours n’a rien à ouvrir.
- Les minuteurs survivent à une fermeture et une réouverture de session. Un minuteur arrivé à échéance pendant que la session était verrouillée ou fermée est annoncé à votre retour, une seule fois.

## Réglages rapides, Paramètres et actions du système

- **Réglages rapides** : `sombre`, `ne pas déranger`, `éclairage nocturne`, `wifi`, `bluetooth`, `avion`. La ligne montre l’état actuel, et <kbd>Entrée</kbd> le bascule. L’état n’est lu que lorsque votre recherche le concerne.
- **Panneaux de Paramètres** : `affichage`, `son`, `clavier`… ouvrent le panneau, en français comme en anglais (`display`, `sound`, `wallpaper`).
- **Actions du système** : verrouiller, capture d’écran, redémarrer, fermer la session, suspendre, changer d’utilisateur, éteindre. Rien de ce qui termine votre session n’est jamais choisi à votre place : Loupiote propose l’action, et le shell demande lui-même confirmation pour les plus lourdes. Elles se trouvent par leur nom et par les mots courants des deux langues (`logout`, `sleep`, `lock`, `shutdown`, `quitter`), même si votre session est en français.

## Émojis et symboles

Tapez <kbd>:</kbd> et un mot : `:coeur`, `:flèche`, `:euro`. Une grille apparaît : <kbd>↓</kbd> y entre, les quatre flèches la parcourent, et <kbd>Entrée</kbd> copie le caractère. La recherche se fait par le nom dans votre langue.

<img src="../../screenshots/emoji.fr.png" alt="La grille des émojis pour « :coeur »" width="400">

## Chemins et adresses web

- Un chemin (`~/Doc`, `/etc/ho`, ou simplement `/usr`) liste le dossier ; <kbd>Tab</kbd> complète le nom, comme dans un terminal. <kbd>Entrée</kbd> ouvre le dossier dans Fichiers.
- Une adresse web (`github.com`) propose de l’ouvrir dans votre navigateur. Loupiote elle-même ne se connecte jamais à rien.

## Se souvenir de ce que vous avez fait

- <kbd>↑</kbd> dans le champ vide rappelle vos recherches précédentes. **Retenir les recherches** dans les préférences l’active ou le coupe, et **Effacer l’historique** l’efface.
- Ce que vous ouvrez souvent passe en premier parmi les résultats qui correspondent aussi bien.
- **Reprendre la dernière recherche** (désactivé par défaut, dans **Recherche › Historique**) : si vous fermez la fenêtre sans rien choisir et la rouvrez dans les deux minutes, la recherche revient, sélectionnée : taper la remplace. Elle n’est gardée qu’en mémoire, jamais écrite, oubliée au verrouillage de la session, et une recherche sur la santé n’est jamais gardée.
- **Apprendre de mes choix** (désactivé par défaut, dans **Recherche › Historique**) : quand vous choisissez deux fois le même résultat pour la même recherche, Loupiote le place en premier parmi les résultats qui correspondent aussi bien. Elle n’ajoute ni ne cache jamais un résultat, ne passe jamais devant une meilleure correspondance, et ce qu’elle a appris reste sur votre ordinateur. **Effacer l’historique** l’efface, et désactiver l’option aussi.

## Préférences

Ouvrez-les par Extensions › Loupiote, par un clic droit sur la loupe de la barre du haut (son menu ouvre aussi ce guide), ou avec `gnome-extensions prefs loupiote@gor3pig.github.io`. La première ligne de la page **Général** ouvre ce guide.

### Général

Le raccourci qui ouvre Loupiote ; la loupe de la barre du haut, et son icône (neuf au choix : la loupe, l’icône de Loupiote, une ampoule, des étincelles, un œil, une cible, un éclair, une boussole ou une loupe inversée) ; si un résultat s’ouvre d’un clic ou d’un double clic ; le nombre de résultats par source ; le terminal utilisé par « Ouvrir dans le terminal » (automatique par défaut) ; le son des minuteurs ; l’infobulle qui montre le chemin complet d’un dossier raccourci.

**Sauvegarde** : *Exporter les réglages…* enregistre vos réglages dans un petit fichier, et *Importer des réglages…* les restaure depuis un fichier, par exemple sur un autre ordinateur. Votre historique et ce que Loupiote a appris ne sont jamais dans le fichier. Un import se fait en bloc ou pas du tout : un fichier qui n’est pas de Loupiote, qui vient d’une autre version ou qui contient une valeur invalide ne change rien, et une confirmation est demandée avant tout remplacement.

<img src="../../screenshots/prefs-general.fr.png" alt="La page Général des préférences" width="400">

### Apparence

Le [thème](#thèmes-et-apparence) ; l’opacité de la fenêtre, et un flou facultatif de ce qui transparaît, léger, moyen ou fort (il peut ralentir un ordinateur modeste) ; si le menu d’actions est aussi transparent, avec le même flou ; le voile qui assombrit le reste de l’écran (aucun, léger, standard) ; les animations (elles suivent aussi le réglage de GNOME).

<img src="../../screenshots/prefs-appearance.fr.png" alt="La page Apparence : les douze thèmes" width="400">
<img src="../../screenshots/prefs-blur.fr.png" alt="Les réglages de transparence : opacité, flou et son intensité" width="400">

### Recherche

Les sources interrogées (applications, fichiers, dossiers, texte des fichiers, calculatrice, système, émojis) ; les dossiers et types de fichiers à écarter ; si la date et la taille s’affichent à droite de la ligne d’un fichier (chacune peut être désactivée) ; les miniatures ; vos alias ; si les recherches sont mémorisées, avec le bouton pour les oublier ; l’apprentissage de vos choix.

<img src="../../screenshots/prefs-search.fr.png" alt="La page Recherche : détails des fichiers et historique" width="400">

## Thèmes et apparence

Par défaut, Loupiote ressemble au reste de votre bureau et suit le style clair ou sombre de GNOME et sa couleur d’accent. Douze thèmes sont aussi proposés (Gruvbox, Dracula, Nord, Catppuccin, Tokyo Night, Solarized, One Dark…, en variantes claire et sombre), et la fenêtre peut être transparente, avec un flou qui rend le texte plus lisible sur un fond d’écran chargé. Le menu d’actions peut suivre. Quand le mode contraste élevé de GNOME est actif, la fenêtre est opaque et sans flou, quels que soient les réglages.

<img src="../../screenshots/hero.fr.png" alt="Loupiote en style sombre, avec une fenêtre transparente et floutée" width="400">
<img src="../../screenshots/themes.fr.png" alt="Loupiote avec le thème Gruvbox" width="400">

## Raccourcis clavier

| Touches | Ce qu’elles font |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espace</kbd> | ouvrir ou fermer Loupiote (modifiable dans les préférences) |
| <kbd>↑</kbd> <kbd>↓</kbd> · <kbd>Tab</kbd> | se déplacer dans les résultats · sauter à la section suivante |
| <kbd>Entrée</kbd> | ouvrir, copier la réponse, basculer le réglage… |
| <kbd>Ctrl</kbd>+<kbd>Entrée</kbd> | afficher le fichier dans son dossier |
| <kbd>Alt</kbd>+<kbd>Entrée</kbd> | les propriétés du fichier |
| <kbd>Ctrl</kbd>+<kbd>K</kbd>, <kbd>→</kbd> en fin de champ, ou un clic droit | le menu du résultat |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | copier le fichier ou le dossier, pour le coller dans Fichiers |
| <kbd>Espace</kbd> (après un déplacement aux flèches) ou <kbd>Ctrl</kbd>+<kbd>Y</kbd> | l’aperçu du fichier |
| <kbd>Ctrl</kbd>+<kbd>0</kbd> … <kbd>6</kbd> | tout, applications, fichiers, dossiers, calculatrice, système, émojis |
| <kbd>↑</kbd> dans le champ vide | une recherche précédente |
| <kbd>/</kbd> | un type de fichier : `/pdf`, `/images`… |
| <kbd>:</kbd> | émojis et symboles |
| <kbd>~/</kbd> ou un chemin, puis <kbd>Tab</kbd> | compléter un chemin |
| <kbd>Échap</kbd> | vider le champ, puis fermer |

## Vie privée

- Rien ne quitte votre ordinateur : aucun accès réseau, aucune télémétrie, aucun compte.
- Ce que vous tapez est réduit à des mots simples et donné à l’index des fichiers comme une valeur, jamais comme une partie de requête.
- Ce que Loupiote retient (les résultats que vous ouvrez, pour les classer, vos dernières recherches, ce qu’elle a appris de vos choix, vos minuteurs en cours) reste dans `~/.local/share/loupiote/`, lisible par vous seul, et s’efface depuis les préférences.
- Loupiote n’écrit dans le presse-papiers que lorsque vous le demandez.
- Un fichier de réglages que vous exportez n’est écrit qu’à l’endroit choisi, et ne contient rien de votre historique.

La manière dont chaque entrée est traitée et testée est décrite dans [les notes de sécurité](../../security.md) (en anglais).

## Questions et réponses

### Loupiote n’apparaît pas après l’installation

GNOME sous Wayland ne charge les nouvelles extensions qu’à la connexion : fermez votre session puis rouvrez-la, et lancez `gnome-extensions enable loupiote@gor3pig.github.io`.

### Mes fichiers ne sont pas trouvés

Loupiote utilise l’index de fichiers du bureau (LocalSearch). Si un fichier manque, vérifiez que la recherche de fichiers est activée dans Paramètres › Recherche › Emplacements de recherche, et patientez un peu après la création d’un fichier : l’index doit d’abord le voir. Un fichier d’un dossier écarté ou d’un type écarté est caché volontairement.

### Pourquoi une phrase ne donne-t-elle aucune réponse ?

Loupiote ne répond que lorsqu’elle a compris toute la phrase, pour ne jamais donner une réponse fausse. Essayez une forme plus courte, comme `combien d’heures entre 9h et 17h`.

### Loupiote envoie-t-elle quelque chose sur Internet ?

Non. Elle n’a aucun accès réseau. Une adresse web que vous choisissez est ouverte par votre navigateur.

### Comment signaler un bug ou proposer une idée ?

Ouvrez un ticket (*issue*) sur [GitHub](https://github.com/Gor3pig/Loupiote/issues).

[Retour au sommaire](#sommaire)

<div align="center">

<img src="data/icons/luciole-256x256.png" alt="Luciole" width="160" height="160">

# Luciole

*Éclaire ce que tu cherches.*

Un lanceur à la Spotlight pour GNOME : un raccourci, quelques lettres, et tes applications,
fichiers, réglages et réponses sont là.

[![Licence : GPL v2+](https://img.shields.io/badge/licence-GPL--2.0--or--later-3584e4?style=for-the-badge)](LICENSE)
[![GNOME](https://img.shields.io/badge/GNOME-50%20%C2%B7%2051-4a86cf?style=for-the-badge&logo=gnome&logoColor=white)](https://www.gnome.org)
[![GJS](https://img.shields.io/badge/GJS-extension%20GNOME%20Shell-e66100?style=for-the-badge&logo=javascript&logoColor=white)](https://gjs.guide/extensions/)
[![Dernière version](https://img.shields.io/github/v/release/Gor3pig/Luciole?style=for-the-badge&label=version&color=9141ac)](https://github.com/Gor3pig/Luciole/releases/latest)

[English](README.md) · **Français**

[Fonctions](#fonctions) · [Principes](#principes) · [Installation](#installation) · [Clavier](#clavier) · [Vie privée](#vie-privée) · [Développement](#développement)

<img src="docs/screenshots/search.fr.png" alt="Luciole affiche des applications et des fichiers pour quelques lettres" width="720">

</div>

---

## Qu'est-ce que Luciole ?

Appuie sur <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espace</kbd> (ou clique sur la loupe de la barre du haut), tape quelques lettres : une petite
fenêtre au milieu de l'écran montre ce qui correspond, au fil de la frappe. <kbd>Entrée</kbd>
l'ouvre, <kbd>Échap</kbd> range tout. Luciole est une extension de GNOME Shell : rien à lancer,
rien à garder ouvert, et elle ressemble au reste de ton bureau.

## Fonctions

<table>
<tr>
<td width="33%" valign="top">

**Chercher**<br>Applications et fichiers côte à côte, sans se soucier des accents ni des
majuscules ; les initiales et les lettres dans l'ordre suffisent.

</td>
<td width="33%" valign="top">

**Fichiers et dossiers**<br>Depuis l'index que GNOME tient déjà, les dossiers dans leur propre
section, et un document retrouvé par un mot de son contenu ; <kbd>/pdf</kbd>, <kbd>/images</kbd>…
limitent une recherche à un type de fichier.

</td>
<td width="33%" valign="top">

**Calculer**<br>`2+2*3`, `15 % de 80`, `5 km en m`, `20 °C en °F`, et les dates et fuseaux :
`15h Tokyo`, `dans 45 jours`, `jours jusqu'au 25/12`, et les réseaux : `192.168.1.0/24`,
`2001:db8::/48`. Aussi des questions en mots simples, en français ou en anglais :
`combien d'heures entre 13h45 et 18h30`, `jours jusqu'au 25/12`, `semaine 12`,
`jours ouvrés entre le 1/12 et le 31/12`, `fériés 2027`, `120 TTC en HT`,
`prêt 200000 à 3,5 % sur 20 ans`, `4 Go à 100 Mb/s`, `10 km en 52 min`, `42 en lettres`,
`prochaine pleine lune`. La réponse vient en premier, et <kbd>Entrée</kbd> la copie. Une phrase
qui n'est pas comprise en entier ne donne aucune réponse, jamais une supposition.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Système**<br>Les panneaux de Paramètres et les actions du shell : verrouiller, capture
d'écran, redémarrer… Rien de ce qui ferme ta session n'est choisi à ta place.

</td>
<td width="33%" valign="top">

**Aperçu et actions**<br><kbd>Espace</kbd> affiche un aperçu du fichier ; <kbd>Ctrl</kbd>+<kbd>K</kbd> ou un
clic droit ouvre son menu, comme dans Fichiers : ouvrir avec…, afficher dans le dossier, l'ouvrir
dans ton terminal, le copier.

</td>
<td width="33%" valign="top">

**Se souvenir**<br><kbd>↑</kbd> rappelle tes recherches précédentes, et ce que tu ouvres souvent
passe en premier.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Réglages rapides**<br>`sombre`, `ne pas déranger`, `veilleuse`, `wifi`, `bluetooth`,
`mode avion` : l'état est affiché, <kbd>Entrée</kbd> le bascule.

</td>
<td width="33%" valign="top">

**Émojis et caractères**<br>`:coeur`, `:flèche`, `:euro` : une grille où choisir, et
<kbd>Entrée</kbd> copie le caractère.

</td>
<td width="33%" valign="top">

**Chemins et adresses**<br>`~/Doc` ou `/etc/ho` liste le dossier ; <kbd>Tab</kbd> complète le nom,
comme dans un terminal. `github.com` s'ouvre dans ton navigateur.

</td>
</tr>
</table>

<p align="center">
<img src="docs/screenshots/menu.fr.png" alt="Le menu des actions d'un fichier" width="400">
<img src="docs/screenshots/calculator.fr.png" alt="Un calcul résolu dans le champ" width="400">
</p>

<p align="center">
<img src="docs/screenshots/sentence.fr.png" alt="Une question en mots simples, résolue dans le champ" width="400">
</p>

<p align="center">
<img src="docs/screenshots/quick.fr.png" alt="Le style sombre, un réglage rapide, avec son état" width="400">
<img src="docs/screenshots/emoji.fr.png" alt="La grille des émojis pour « :coeur »" width="400">
</p>

<p align="center">
<img src="docs/screenshots/content.fr.png" alt="Des documents trouvés par un mot de leur contenu" width="400">
<img src="docs/screenshots/network.fr.png" alt="Le calcul d'un réseau : plage, masque, adresses" width="400">
</p>

## Principes

**Tout en local, aucun réseau** · **Rien de ce que tu tapes n'est envoyé** · **Pensée pour GNOME** · **Testée dans un vrai shell**

## Installation

Luciole demande **GNOME Shell 50 ou 51** sous Wayland. Les résultats de fichiers demandent
**LocalSearch**, l'indexeur fourni avec GNOME (les applications et le reste fonctionnent sans lui).

### Depuis une version publiée

1. Télécharge `luciole@gor3pig.github.io.shell-extension.zip` depuis la
   [dernière version](https://github.com/Gor3pig/Luciole/releases/latest).
2. Installe-le :

   ```sh
   gnome-extensions install --force luciole@gor3pig.github.io.shell-extension.zip
   ```

3. Ferme ta session et rouvre-la (sous Wayland, GNOME charge les nouvelles extensions à la
   connexion), puis active-la :

   ```sh
   gnome-extensions enable luciole@gor3pig.github.io
   ```

### Depuis les sources

```sh
git clone https://github.com/Gor3pig/Luciole.git
cd Luciole
make pack
gnome-extensions install --force dist/luciole@gor3pig.github.io.shell-extension.zip
```

Puis ferme et rouvre ta session, et active-la comme ci-dessus.

## Clavier

| Touches | Effet |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espace</kbd> | ouvrir ou fermer Luciole (modifiable dans les réglages) |
| <kbd>↑</kbd> <kbd>↓</kbd> · <kbd>Tab</kbd> | se déplacer dans les résultats · passer à la section suivante |
| <kbd>Entrée</kbd> · <kbd>Ctrl</kbd>+<kbd>Entrée</kbd> | ouvrir · afficher un fichier, sélectionné, dans son dossier |
| <kbd>Ctrl</kbd>+<kbd>K</kbd>, <kbd>→</kbd> en fin de champ, ou clic droit | le menu du résultat choisi (ou de celui cliqué) |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> | copier le fichier ou le dossier choisi, pour le coller dans Fichiers |
| <kbd>Espace</kbd> ou <kbd>Ctrl</kbd>+<kbd>Y</kbd> | aperçu du fichier choisi |
| <kbd>Ctrl</kbd>+<kbd>0</kbd> … <kbd>6</kbd> | tout, applications, fichiers, dossiers, calculatrice, système, émojis |
| <kbd>↑</kbd> dans le champ vide | une recherche précédente |
| <kbd>/</kbd> | un type de fichier : `/pdf`, `/images`, `/documents`, `/dossiers`… |
| <kbd>:</kbd> | des émojis et caractères (`:coeur`) ; ↓ entre dans la grille, puis les quatre flèches la parcourent |
| <kbd>~/</kbd> ou un chemin, puis <kbd>Tab</kbd> | compléter un chemin |
| <kbd>Échap</kbd> | vider le champ, puis fermer |

## Réglages

`gnome-extensions prefs luciole@gor3pig.github.io`, ou Extensions › Luciole, en trois pages :
**Général** (le raccourci, la loupe dans la barre du haut, l'ouverture d'un résultat d'un simple ou d'un double clic, le nombre de
résultats par source, le terminal à ouvrir), **Apparence** (le thème, parmi « GNOME », qui suit la couleur d'accent de
GNOME, Gruvbox, Dracula, Nord, Catppuccin, Tokyo Night, Solarized et One Dark ; la transparence du
fond, avec un flou en option ; un fond assombri, les animations) et **Recherche** (les sources
cherchées, dont le texte des fichiers et les émojis, les dossiers et types de fichiers à laisser de côté, la mémoire des recherches avec un
bouton pour l'effacer).

<p align="center">
<img src="docs/screenshots/dark.fr.png" alt="Luciole en style sombre, avec le filtre des types de fichiers" width="400">
<img src="docs/screenshots/themes.fr.png" alt="Luciole avec le thème Gruvbox" width="400">
</p>

## Vie privée

- Rien ne sort de ton ordinateur : aucun accès réseau, aucune télémétrie, aucun compte.
- Ce que tu tapes est réduit à de simples mots, transmis à l'index des fichiers comme une valeur,
  jamais comme un morceau de requête.
- Un réglage rapide n'est lu que si ta recherche porte sur lui, et changé seulement quand tu
  appuies sur <kbd>Entrée</kbd> sur sa ligne.
- Ce dont Luciole se souvient (les résultats que tu ouvres, pour les classer, et tes dernières
  recherches) reste dans `~/.local/share/luciole/`, lisible par toi seul, et s'efface depuis les
  réglages.

Le traitement de chaque donnée reçue, et la façon dont il est testé, sont décrits (en anglais)
dans [docs/security.md](docs/security.md).

## Développement

```sh
make check          # ESLint et tests unitaires (gjs seul, sans shell)
make gate           # la porte de qualité : tests unitaires, aléatoires, mutations et vrai shell
make test-gnome50   # les tests sur GNOME Shell 50, dans un conteneur podman
make capture        # captures de la fenêtre, en clair et en sombre
```

[docs/testing.md](docs/testing.md) explique les tests, [docs/architecture.md](docs/architecture.md)
le code, et [docs/performance.md](docs/performance.md) les budgets de temps (en anglais).

## Licence

Luciole est un logiciel libre publié sous la [GNU GPL v2 ou ultérieure](LICENSE).

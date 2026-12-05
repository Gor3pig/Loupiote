<div align="center">

<img src="data/icons/loupiote-256x256.png" alt="Loupiote" width="160" height="160">

# Loupiote

*Éclaire ce que vous cherchez.*

Un lanceur à la Spotlight pour GNOME : un raccourci, quelques lettres, et vos applications,
fichiers, réglages et réponses sont là.

[![Licence : GPL v2+](https://img.shields.io/badge/licence-GPL--2.0--or--later-3584e4?style=for-the-badge)](LICENSE)
[![GNOME](https://img.shields.io/badge/GNOME-50%20%C2%B7%2051-4a86cf?style=for-the-badge&logo=gnome&logoColor=white)](https://www.gnome.org)
[![GJS](https://img.shields.io/badge/GJS-extension%20GNOME%20Shell-e66100?style=for-the-badge&logo=javascript&logoColor=white)](https://gjs.guide/extensions/)
[![Dernière version](https://img.shields.io/github/v/release/Gor3pig/Loupiote?style=for-the-badge&label=version&color=9141ac)](https://github.com/Gor3pig/Loupiote/releases/latest)

[English](README.md) · **Français**

[Fonctions](#fonctions) · [Guide](docs/help/fr/README.md) · [Principes](#principes) · [Installation](#installation) · [Clavier](#clavier) · [Vie privée](#vie-privée) · [Développement](#développement)

<img src="docs/screenshots/hero.fr.png" alt="Loupiote avec une fenêtre transparente et floutée, en style sombre, qui affiche des fichiers pour quelques lettres" width="720">

</div>

---

## Qu'est-ce que Loupiote ?

Appuyez sur <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espace</kbd> (ou cliquez sur la loupe de la barre du haut), tapez quelques lettres : une petite
fenêtre au milieu de l'écran montre ce qui correspond, au fil de la frappe. <kbd>Entrée</kbd>
l'ouvre, <kbd>Échap</kbd> range tout. Loupiote est une extension de GNOME Shell : rien à lancer,
rien à garder ouvert, et elle ressemble au reste de votre bureau.

## Fonctions

<table>
<tr>
<td width="33%" valign="top">

**Chercher**<br>Applications et fichiers côte à côte, sans se soucier des accents ni des
majuscules ; les initiales et les lettres dans l'ordre suffisent. Chaque fichier montre son
dossier, quand il a changé et sa taille.

</td>
<td width="33%" valign="top">

**Fichiers et dossiers**<br>Depuis l'index que GNOME tient déjà, les dossiers dans leur propre
section, et un document retrouvé par un mot de son contenu ; <kbd>/pdf</kbd>, <kbd>/images</kbd>…
limitent une recherche à un type de fichier, `"phrase exacte"`, `-exclu` et `semaine dernière` l’affinent encore,
et vos propres alias, des miniatures, un avis d’indexation et une aide `?` s’y ajoutent.

</td>
<td width="33%" valign="top">

**Calculer**<br>`2+2*3`, `5 km en m`, `15h Tokyo`, `192.168.1.0/24`, et des questions en mots
simples, en français ou en anglais : `combien d'heures entre 13h45 et 18h30`,
`jours ouvrés entre le 1/12 et le 31/12`, `prêt 200000 à 3,5 % sur 20 ans`, `4 Go à 100 Mb/s`,
`prochaine pleine lune`… Une phrase qui n'est pas comprise en entier ne donne aucune réponse,
jamais une supposition.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Minuteur**<br>`minuteur 10 min`, `minuteur 1h30 thé` : <kbd>Entrée</kbd> le lance, GNOME vous
prévient à la fin, même si vous avez fermé votre session entre-temps.

</td>
<td width="33%" valign="top">

**Aperçu et actions**<br><kbd>Espace</kbd> affiche l'aperçu d'un fichier ; <kbd>Ctrl</kbd>+<kbd>K</kbd>
ou un clic droit ouvre son menu, comme dans Fichiers : ouvrir avec…, afficher dans le dossier,
propriétés (<kbd>Alt</kbd>+<kbd>Entrée</kbd>), l'ouvrir dans votre terminal, le copier.

</td>
<td width="33%" valign="top">

**Se souvenir**<br><kbd>↑</kbd> rappelle vos recherches précédentes, et ce que vous ouvrez
souvent passe en premier. En option, Loupiote apprend aussi les résultats que vous choisissez
deux fois.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Système**<br>Les panneaux de Paramètres et les actions du shell : verrouiller, capture
d'écran, redémarrer… Rien de ce qui termine votre session n'est jamais choisi à votre place.
Les réglages rapides (`sombre`, `wifi`…) montrent leur état.

</td>
<td width="33%" valign="top">

**Émojis et symboles**<br>`:coeur`, `:flèche`, `:euro` : une grille où choisir, et
<kbd>Entrée</kbd> copie le caractère.

</td>
<td width="33%" valign="top">

**Chemins et adresses**<br>`~/Doc` ou `/etc/ho` liste le dossier ; <kbd>Tab</kbd> complète le nom,
comme dans un terminal. `github.com` s'ouvre dans votre navigateur.

</td>
</tr>
</table>

Tout est expliqué, avec des exemples, dans le **[guide d'utilisation](docs/help/fr/README.md)**, que Loupiote ouvre aussi depuis ses préférences.

<p align="center">
<img src="docs/screenshots/sentence.fr.png" alt="Une question en mots simples, résolue dans le champ" width="400">
<img src="docs/screenshots/content.fr.png" alt="Des documents trouvés par un mot de leur contenu" width="400">
</p>

<p align="center">
<img src="docs/screenshots/emoji.fr.png" alt="La grille des émojis pour « :coeur »" width="400">
<img src="docs/screenshots/quick.fr.png" alt="Le style sombre, un réglage rapide, avec son état" width="400">
</p>

## Principes

**Tout en local, aucun réseau** · **Rien de ce que vous tapez n'est envoyé** · **Pensée pour GNOME** · **Testée dans un vrai shell**

## Installation

Loupiote demande **GNOME Shell 50 ou 51** sous Wayland. Les résultats de fichiers demandent
**LocalSearch**, l'indexeur fourni avec GNOME (les applications et le reste fonctionnent sans lui).

### Depuis une version publiée

1. Téléchargez `loupiote@gor3pig.github.io.shell-extension.zip` depuis la
   [dernière version](https://github.com/Gor3pig/Loupiote/releases/latest).
2. Installez-le :

   ```sh
   gnome-extensions install --force loupiote@gor3pig.github.io.shell-extension.zip
   ```

3. Fermez votre session et rouvrez-la (sous Wayland, GNOME charge les nouvelles extensions à la
   connexion), puis activez-la :

   ```sh
   gnome-extensions enable loupiote@gor3pig.github.io
   ```

### Depuis les sources

```sh
git clone https://github.com/Gor3pig/Loupiote.git
cd Loupiote
make pack
gnome-extensions install --force dist/loupiote@gor3pig.github.io.shell-extension.zip
```

Puis fermez et rouvrez votre session, et activez-la comme ci-dessus.

## Clavier

| Touches | Effet |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Espace</kbd> | ouvrir ou fermer Loupiote (modifiable dans les préférences) |
| <kbd>↑</kbd> <kbd>↓</kbd> · <kbd>Tab</kbd> | se déplacer dans les résultats · passer à la section suivante |
| <kbd>Entrée</kbd> · <kbd>Ctrl</kbd>+<kbd>Entrée</kbd> · <kbd>Alt</kbd>+<kbd>Entrée</kbd> | ouvrir · afficher le fichier dans son dossier · ses propriétés |
| <kbd>Ctrl</kbd>+<kbd>K</kbd>, ou clic droit | le menu du résultat choisi |
| <kbd>Espace</kbd> ou <kbd>Ctrl</kbd>+<kbd>Y</kbd> | aperçu du fichier choisi (pour Espace, une fois déplacé avec les flèches) |
| <kbd>Échap</kbd> | vider le champ, puis fermer |

Toutes les touches sont dans le [guide](docs/help/fr/README.md#raccourcis-clavier).

## Préférences

`gnome-extensions prefs loupiote@gor3pig.github.io`, ou Extensions › Loupiote, en trois pages :
**Général**, **Apparence** (douze thèmes, fenêtre transparente, flou) et **Recherche** (sources,
exclusions, historique, apprentissage de vos choix). Le [guide](docs/help/fr/README.md#préférences) décrit chaque réglage.

<p align="center">
<img src="docs/screenshots/themes.fr.png" alt="Loupiote avec le thème Gruvbox" width="400">
</p>

## Vie privée

- Rien ne sort de votre ordinateur : aucun accès réseau, aucune télémétrie, aucun compte.
- Ce que vous tapez est réduit à de simples mots, transmis à l'index des fichiers comme une valeur,
  jamais comme un morceau de requête.
- Un réglage rapide n'est lu que si votre recherche porte sur lui, et changé seulement quand vous
  appuyez sur <kbd>Entrée</kbd> sur sa ligne.
- Ce dont Loupiote se souvient (les résultats que vous ouvrez, pour les classer, vos dernières
  recherches, ce qu'elle a appris de vos choix, vos minuteurs en cours) reste dans
  `~/.local/share/loupiote/`, lisible par vous seul, et s'efface depuis les préférences.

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

Loupiote est un logiciel libre publié sous la [GNU GPL v2 ou ultérieure](LICENSE).

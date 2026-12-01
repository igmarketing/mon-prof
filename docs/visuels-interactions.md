# Visuels et interactions

Tout ce qui apparaît au **tableau** est dessiné et animé par code, à partir d'une spécification JSON que le prof envoie avec l'outil `afficher_visuel` (ou que le générateur d'exercices produit). Ça vaut pour **toutes les matières**, pas seulement les mathématiques.

Pourquoi par code plutôt qu'avec des images générées par IA :

- **exact** : les données affichées sont celles de l'exercice, jamais une approximation ;
- **interactif** : l'enfant clique, glisse, dessine, et le code sait ce qu'il a fait ;
- **animé au rythme de la voix** : le prof dit « regarde ce mot » et le mot s'allume au même moment ;
- **instantané et gratuit**.

## Principes communs

- Un seul visuel actif à la fois au tableau (règle TDAH).
- Chaque visuel peut être **animé étape par étape**, synchronisé avec les frontières de mots de la voix.
- Chaque visuel interactif renvoie un **résultat vérifiable** (ce que l'enfant a cliqué, placé ou écrit), vérifié par le code.
- Gros éléments manipulables (cibles d'au moins 48 px), glisser-déposer tolérant.
- Animations courtes ; mode calme et `prefers-reduced-motion` respectés.
- Technologies : React, SVG, Motion pour les animations, `dnd-kit` pour le glisser-déposer.

## Mathématique

| Visuel | Interactions possibles |
|---|---|
| Fractions (cercle, rectangle, collection d'objets) | Colorier les parts, comparer deux fractions, trouver des fractions équivalentes |
| Droite numérique | Placer un nombre, sauter de 10 en 10, montrer une addition en bonds |
| Blocs base 10 | Échanger 10 unités contre une dizaine, représenter un nombre, montrer une retenue |
| Tableau de numération | Placer les chiffres, voir la valeur de position s'allumer |
| Opérations posées | Calcul en colonnes étape par étape, retenues animées |
| Horloge | Déplacer les aiguilles, lire l'heure |
| Monnaie canadienne | Payer un montant, rendre la monnaie |
| Figures et solides | Tourner, compter côtés et sommets, reconnaître les angles |
| Plan cartésien | Placer et lire des coordonnées |
| Diagrammes (bandes, pictogrammes) | Lire, compléter, comparer |
| Mesure (règle, aire sur quadrillage) | Mesurer, compter les carrés |

## Français

Les visuels de français suivent les notions et le vocabulaire du **programme actualisé** (voir [programme-scolaire.md](programme-scolaire.md)), notamment ses cartes conceptuelles de grammaire (annexe 3) et sa démarche de raisonnement grammatical (annexe 4).

### Lecture

| Visuel | Interactions possibles |
|---|---|
| Texte lu avec surlignage | Le prof lit, chaque mot s'allume au moment où il est prononcé ; l'enfant peut toucher un mot pour l'entendre seul |
| **Lecture à voix haute de l'enfant** | L'enfant lit un court texte ; Whisper transcrit et le code compare au texte : mots bien lus en vert, mots à retravailler soulignés doucement. Aucune note de vitesse affichée à l'enfant |
| Questions de compréhension | L'enfant surligne dans le texte la phrase qui contient la réponse |
| Ordre des événements | Remettre en ordre les étapes d'une histoire (glisser-déposer) |

### Grammaire de la phrase

| Visuel | Interactions possibles |
|---|---|
| **Chaîne d'accords** | Flèches animées du donneur vers les receveurs (nom → déterminant et adjectif ; sujet → verbe) ; l'enfant trace lui-même les flèches |
| Groupes de la phrase | Encadrer les groupes en couleur (sujet, prédicat, complément de phrase), selon les termes du programme |
| **Manipulations syntaxiques** | Effacer, déplacer, remplacer un groupe et voir si la phrase reste correcte ; les mots bougent réellement à l'écran |
| Classes de mots | Trier des mots-étiquettes dans les bonnes boîtes |
| Construire une phrase | Assembler des étiquettes-mots pour former une phrase correcte, avec la ponctuation |

### Conjugaison

| Visuel | Interactions possibles |
|---|---|
| Tableau de conjugaison animé | La terminaison s'allume selon la personne choisie |
| Roue des personnes | Tourner la roue, conjuguer le verbe à la personne tombée |
| Ligne du temps | Placer une phrase au passé, au présent ou au futur |

Les verbes et les temps proposés suivent le tableau officiel du 2e cycle (annexe 8 du programme actualisé).

### Orthographe et lexique

| Visuel | Interactions possibles |
|---|---|
| Mot décomposé | Syllabes en couleurs, lettres muettes en pâle, sons difficiles mis en évidence |
| Lettres à replacer | Remettre les lettres dans l'ordre |
| Dictée interactive | Le prof dicte, l'enfant écrit ; rétroaction précise (« il manque juste l'accent ») |
| Mot à trous | Compléter le son manquant (correspondances phonèmes-graphèmes, annexe 6) |
| Familles de mots | Relier les mots de même famille |
| Jeu de mémoire | Retrouver les paires mot / image ou mot / définition |

Les mots viennent de la **liste orthographique officielle** de l'année de l'enfant, et de ceux de ses devoirs de la semaine.

### Oral

Le programme actualisé met l'accent sur la communication orale (discussions, débats, jeux de rôle). La voix du prof s'y prête bien : jeux de rôle (commander au restaurant, présenter son animal), petites discussions où l'enfant donne son avis et le justifie, devinettes.

## Images d'illustration

Pour le vocabulaire ou les histoires, on utilise une **bibliothèque libre de pictogrammes** (ex. OpenMoji, licence CC BY-SA, avec attribution), choisie par le prof dans une liste de mots-clés. Licence à vérifier avant l'intégration. Pas d'images générées par IA.

## Ajouter un nouveau visuel

1. Définir son schéma JSON (Zod) dans `packages/visuals`.
2. Écrire le composant, ses étapes d'animation et, s'il est interactif, sa fonction de vérification.
3. Ajouter des tests de rendu et de vérification.
4. Documenter le visuel ici et l'ajouter à la liste des visuels que l'outil `afficher_visuel` accepte.

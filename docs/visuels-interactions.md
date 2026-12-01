# Visuels et interactions

Tout ce qui apparaît au **tableau** est dessiné et animé par code, à partir d'une spécification JSON que le prof envoie avec l'outil `afficher_visuel` (ou que le générateur d'exercices produit). Ça vaut pour **toutes les matières**, pas seulement les mathématiques.

Pourquoi par code plutôt qu'avec des images générées par IA :

- **exact** : les données affichées sont celles de l'exercice, jamais une approximation ;
- **interactif** : l'enfant clique, glisse, dessine, et le code sait ce qu'il a fait ;
- **animé au rythme de la voix** : le prof dit « regarde ce mot » et le mot s'allume au même moment ;
- **instantané et gratuit**.

## Le plus de visuels possible

Demande du parent (1er décembre 2026) : l'enfant a énormément de difficulté à comprendre en lisant ou en écoutant seulement, et ce, **dans toutes les matières**. Donc :

- **Chaque explication a un visuel** au tableau, et chaque nouvelle notion commence par un exemple visuel.
- **L'enfant peut en demander un à tout moment** (« montre-moi », « je comprends pas ») : le prof en montre un tout de suite. Il le fait aussi de lui-même quand l'enfant hésite ou se trompe (échelle d'indices, [tdah-pedagogie.md](tdah-pedagogie.md)).
- **Le prof crée le visuel qui aide** avec l'outil `afficher_visuel` : il choisit le type et les nombres, le code vérifie que tout est cohérent (Zod) et le dessine. Pendant un exercice, `montrer_aide_visuelle` dessine le visuel de l'exercice avec ses vrais nombres, sans la réponse.
- **Chaque famille d'exercices a son visuel d'aide**, préparé par le code avec les nombres de l'exercice.
- **On en ajoute le plus possible**, à chaque étape : un nouveau type d'exercice vient avec son visuel, et le français aura les siens (étape 3).

Ce qui reste interdit : les images générées par IA. Le visuel est toujours dessiné par le code, à partir d'une description vérifiée.

## Visuels disponibles

Phase 4, étapes 2 et 3 : `packages/visuals` (schémas Zod, dessins SVG, descriptions pour les lecteurs d'écran). Dans le prototype, le visuel s'affiche sous l'avatar, et l'exercice à côté.

| Type | Ce qu'il montre | Sert à |
|---|---|---|
| `cadres_dix` | Jetons dans des cadres de dix, deux couleurs, jetons barrés | Faits d'addition et de soustraction jusqu'à 20 |
| `droite_numerique` | Droite graduée, points et bonds (nombres naturels ou décimaux) | Compter par bonds, situer, arrondir, terme manquant |
| `blocs_base10` | Gros cubes, plaques, bâtonnets, petits cubes (jusqu'à 9 999) | Valeur de position, composer un nombre |
| `tableau_numeration` | Tableau DM, UM, C, D, U, d, c ; une à trois lignes | Lire, décomposer, comparer des nombres |
| `operation_posee` | Addition ou soustraction en colonnes, résultat et retenues cachés ou montrés | Calcul posé, nombres décimaux |
| `disposition_rectangulaire` | Rangées de points (jusqu'à 10 × 10) | Multiplication et division |
| `fraction_forme` | Rectangle ou cercle partagé en parts égales | Fractions d'un tout, fractions équivalentes |
| `fraction_collection` | Groupe d'objets (ronds, carrés, étoiles, cœurs), certains colorés | Fraction d'un groupe |
| `grille_cent` | Grille de cent cases | Dixièmes et centièmes |
| `suite` | Suite de nombres en cases, case à trouver, écarts | Régularités, suites |
| `boites_classes` | Un mot sur une étiquette et 2 à 4 boîtes (nom, adjectif, verbe, adverbe…) ; le mot peut être rangé | Classes de mots |
| `etiquette_mot` | Un mot sur une étiquette, un mot avant ou après (« ___ chapeau », « un bureau ») et des lettres surlignées (la finale) | Genre du nom, pluriel |
| `mot_a_trous` | Les lettres d'un mot en cases, certaines vides (la première est montrée) | Dictée, orthographe |
| `tableau_conjugaison` | Pronoms et formes d'un temps, case à trouver vide, ligne surlignée | Conjugaison |
| `chaine_accords` | Groupe du nom avec des flèches du nom (donneur) vers le déterminant et l'adjectif (receveurs), genre et nombre transmis | Accords dans le groupe du nom |

Les retenues et les emprunts de l'opération posée sont calculés par le code (`columnLayout`), jamais par le modèle. Les visuels de français n'acceptent que des lettres (pas de balises) et montrent la case à trouver vide : jamais la réponse.

**Répondre en français, au tableau** (prototype) : un clavier avec les lettres accentuées à un clic (é, è, ê, ë, à, â, ç, î, ï, ô, û, ù, œ), sans correcteur du navigateur ; des boutons pour les choix (« Nom », « un » ou « une ») ; pour une dictée, un bouton « 🔊 Écouter le mot » (la voix du prof dit « un piano » ; le mot n'arrive jamais à l'écran en texte). En orthographe, seule la réponse écrite compte : une réponse dite au micro serait écrite par la transcription.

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

1. Définir son schéma (Zod) dans `packages/visuals/src/schema.ts`, avec les vérifications de cohérence, et sa description pour le prof (`VISUAL_DESCRIPTIONS`) : l'outil `afficher_visuel` l'accepte alors tout seul.
2. Écrire son dessin SVG (`components.tsx`) et sa description pour les lecteurs d'écran (`describe.ts`) ; plus tard, ses étapes d'animation et, s'il est interactif, sa fonction de vérification.
3. Ajouter des tests de validation et de rendu (`visuals.test.ts`).
4. Le documenter dans le tableau « Visuels disponibles » ci-dessus.

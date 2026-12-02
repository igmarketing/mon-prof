# Design de l'interface

Objectif : une interface **moderne, jolie et calme**, pensée pour des enfants de 9-10 ans avec un TDAH, utilisée sur un laptop. Les règles de [tdah-pedagogie.md](tdah-pedagogie.md) s'appliquent à tous les écrans enfant.

Deux univers visuels distincts :

- **Espace enfant** : chaleureux, aéré, gros éléments, l'avatar au centre de l'attention.
- **Espace parent (admin)** : sobre et efficace, plus dense en information.

## Écran de séance (le plus important)

Disposition pour un écran de laptop (de 1366×768 à 1920×1080) :

```
┌──────────────────────────────────────────────────────────────┐
│  ● ● ● ○ ○ ○ ○   Étape 3 sur 7 : Notion du jour     [⏸ Pause] │
├───────────────────────┬──────────────────────────────────────┤
│                       │                                      │
│                       │             LE TABLEAU               │
│   PROF ILLUSTRÉ       │   (visuel, exercice ou texte actif)  │
│      du prof          │                                      │
│                       │                                      │
│  « Regarde les        │                                      │
│    dizaines… »        │                                      │
│  (sous-titre, mot     │                                      │
│   surligné en direct) │                                      │
├───────────────────────┴──────────────────────────────────────┤
│        [ 🎤  Appuie pour parler ]        [ Écrire ma réponse ] │
└──────────────────────────────────────────────────────────────┘
```

- **Prof** : environ 35 à 40 % de la largeur, illustration en papier découpé (voir [voix-avatar.md](voix-avatar.md#les-profs-illustrés)). Il cligne des yeux, respire, ses lèvres suivent chaque son et son visage réagit (bravo, encourage, écoute, réflexion).
- **Tableau** : la zone de travail. Un seul élément actif à la fois.
- **Sous-titres** : ce que dit le prof, mot surligné au fil de la voix (aide aussi à la lecture).
- **Barre du bas** : le gros bouton micro (un clic pour commencer, un clic pour envoyer ; ou maintenir le bouton ou la barre d'espace), et une alternative pour écrire. Elle reste **fixe** : les messages (« Je n'ai rien entendu », erreurs) ont un espace réservé et ne déplacent jamais le bouton. Le bouton garde la même taille quel que soit son libellé.
- **Barre du haut** : progression en étapes (pas en minutes), bouton pause toujours visible.

### Direction choisie : « Lumière douce »

Le 1er décembre 2026, trois maquettes cliquables de cet écran ont été montrées à l'enfant : « Lumière douce », « Tableau vert » (tableau à craie, réponses sur papillons collants) et « Mission espace » (thème sombre, étoiles). Choix retenu : **« Lumière douce »**. C'est la référence pour l'écran de séance final (phase 4, étape 7) et pour les visuels du tableau.

- Fond de page `--bg`, le prof à gauche, sur la couleur crème du papier de son portrait (le panneau bleu `--prof-bg` du début ne sert plus à l'écran de séance).
- Sous-titres dans une carte blanche, sous le prof ; le mot dit est surligné en jaune pâle (`--hl`).
- Tableau : carte blanche, coins de 24 px, ombre très légère.
- Progression : 7 pastilles ; les étapes faites sont pleines (`--primary`), l'étape en cours est un anneau plus gros.
- Choix de réponse : gros boutons blancs à bordure grise. « Presque ! » : bordure `--almost`, fond orangé pâle, icône d'ampoule. Réussite : bordure `--success`, crochet, et une gerbe d'étoiles `--reward` (1,5 s au plus, rien avec `prefers-reduced-motion`).
- Pause : le tableau est couvert d'un voile calme, avec un cercle qui respire et un seul bouton « Je continue ».

### Mise en œuvre (phase 4, étape 7)

L'écran de séance est à `/enfant`, juste après le choix du profil (`apps/web/src/app/enfant/session-screen.tsx`). `/proto` reste l'outil d'essai du parent. Les deux partagent la logique de séance (`apps/web/src/lib/tutor/use-tutor-session.ts`) et le tableau (`apps/web/src/components/board.tsx`, règles dans `apps/web/src/lib/tutor/board-state.ts`).

- Avant de commencer : « Salut {prénom} ! » et un seul bouton « On commence ! » (le navigateur demande un clic avant de jouer la voix).
- Célébration : **« Étoiles, sans son »** (choix du parent, 1er décembre 2026). Dix étoiles `--reward` à contour blanc jaillissent du tableau pendant 1,3 s. Rien en mode calme ni avec `prefers-reduced-motion`.
- Une manipulation réussie (parts coloriées, nombre placé…) reste au tableau, figée, sous « ✓ Juste ! ». Un exercice réussi quitte le tableau quand un nouveau visuel arrive : un seul élément actif.
- Les énoncés des exercices de français sont en Andika.
- Pause : la voix se tait et le tour en cours s'arrête. Le voile est opaque (`--bg`) et le cercle respire en 8 s (immobile en mode calme). « Arrêter pour aujourd'hui » ramène au choix du profil.
- Fin de séance : une grande étoile, « Bravo pour ta séance ! », les étoiles gagnées, la semaine du lundi au dimanche et « J'ai fini pour aujourd'hui ».
- Icônes : dessinées en traits dans `apps/web/src/components/icons.tsx` (style Lucide, sans dépendance), toujours avec un mot.

## Autres écrans enfant

- **Choix du profil** : grandes cartes avec le prénom et l'avatar du prof choisi. NIP à 4 chiffres si le parent l'a activé (pavé numérique géant).
- **Accueil** : l'avatar salue l'enfant par son prénom (phrase dite par le code, tout de suite) et le tableau montre la météo ; puis l'ouverture guidée, une question à la fois, avec ses boutons.

### Boutons de choix (2 décembre 2026)

Le prof guide ; l'enfant répond en touchant un bouton ou en parlant (`ChoiceCard`, `apps/web/src/components/board.tsx`) :

- La question en gros au-dessus, puis de gros boutons (au moins 80 px de haut) avec une image (emoji) et un mot ; une petite ligne sous le bouton dit la raison d'une proposition (« Ton examen vendredi », « Comme en classe », « On s'y entraîne encore »).
- Au plus 4 boutons en rangée. Pour situer la classe ou choisir un thème : une grille des thèmes de l'année en images (2 ou 3 colonnes, 9 boutons au plus).
- « Touche ta réponse, ou dis-la au micro. » sous les boutons. Touché, le bouton reste en couleur (`--primary`) et les autres pâlissent le temps que le prof réponde ; puis la question suivante remplace la carte.
- Un seul élément actif : la météo d'abord, puis les boutons ; un exercice qui arrive remplace les boutons.
- **Mes étoiles** : collection de badges, série de jours, notions maîtrisées en images.

## Système visuel

### Couleurs

Palette douce, peu saturée, avec des accents réservés aux moments importants. Palette « Lumière douce », retenue le 1er décembre 2026 (voir plus haut) :

| Jeton | Usage | Valeur |
|---|---|---|
| `--bg` | Fond de page (jamais blanc pur) | `#F7F5F0` |
| `--surface` | Tableau, cartes | `#FFFFFF` |
| `--ink` | Texte principal | `#1F2933` |
| `--ink-soft` | Texte secondaire | `#52606D` |
| `--primary` | Action principale, éléments du prof | `#3B7DD8` |
| `--success` | Réussite (bordures, icônes) | `#2F9E6E` |
| `--success-ink` | Texte de réussite | `#1D6B49` |
| `--success-bg` | Fond de « ✓ Juste ! » | `#E3F4EC` |
| `--almost` | « Presque ! » (bordures, icônes ; jamais de rouge) | `#E8833A` |
| `--almost-ink` | Texte « Presque ! » | `#9A4708` |
| `--almost-bg` | Fond de « Presque ! » | `#FCEBDD` |
| `--reward` | Étoiles, célébrations | `#F5B83D` |
| `--focus` | Contour de focus clavier | `#7B61FF` |
| `--hl` | Mot surligné dans les sous-titres | `#FCE3A0` |
| `--prof-bg` | Ancien panneau de l'avatar (le prof illustré prend la couleur de son papier) | dégradé `#D9E6F8` → `#EDF2F9` |
| `--line` | Bordures, étapes à venir | `#DEDAD1` |

`--success` et `--almost` n'atteignent pas 4,5:1 sur le blanc : le texte utilise leur variante `-ink` (6,5:1 et 6,4:1), définie dans `apps/web/src/app/globals.css`, comme tous les jetons de ce tableau (les derniers sont arrivés avec l'écran de séance final, phase 4, étape 7).

- Contraste du texte : au moins 4,5:1 (WCAG AA) partout, viser 7:1 pour les textes de lecture.
- Un thème sombre est optionnel ; le thème clair est la référence.

### Typographie

- **Lexend** pour l'interface (conçue pour faciliter la lecture).
- **Andika** pour les textes de lecture et les exercices de français (lettres très lisibles, « a » à une seule boucle comme à l'école).
- Taille du texte : 20 à 24 px pour les consignes, 28 px et plus pour l'élément principal du tableau.
- Interligne 1,5 ; au plus 60 caractères par ligne.
- Option d'espacement des lettres augmenté dans les préférences de l'enfant.

Les deux polices sont sous licence SIL OFL et peuvent être auto-hébergées.

### Formes et espacement

- Coins arrondis généreux (16 à 24 px).
- Cibles cliquables d'au moins 48 px, idéalement 56 à 64 px pour les boutons principaux.
- Beaucoup d'espace vide autour de l'élément actif.
- Icônes Lucide, toujours accompagnées d'un mot.

### Mouvement et son

- Animations courtes et utiles seulement (apparition d'un élément, célébration de 1,5 s maximum). La célébration d'une réussite est sans son (choix du parent).
- Rien ne bouge en continu à côté du tableau, sauf l'avatar (mouvements subtils).
- `prefers-reduced-motion` et le **mode calme** du profil réduisent animations et sons.
- Sons doux, optionnels, volume réglable.

### Notation québécoise à l'écran

- Virgule décimale : `3,5`.
- Espace comme séparateur de milliers : `12 450`.
- Argent : `2,50 $` (symbole après le nombre). Monnaie canadienne seulement : 5 ¢, 10 ¢, 25 ¢, 1 $, 2 $ et billets ; pas de pièce de 1 ¢.
- Heure : `14 h 30`.

## Espace parent

- **Tableau de bord** : dernière séance de chaque enfant, temps passé, notions travaillées, points d'attention.
- **Profils** : création, modification et suppression (définitive, confirmée par le prénom, mémoire comprise) des profils enfants (voir [comptes-securite.md](comptes-securite.md)). À la création, une étape « Choisis ton prof » est faite par l'enfant : deux grandes cartes (avatar femme, avatar homme), chacune avec un bouton haut-parleur qui fait dire au prof une courte phrase de présentation. L'enfant réécoute autant qu'il veut, puis touche sa carte préférée.
- **Progression** : maîtrise par notion du programme, avec historique.
- **Mémoire** : ce que le prof retient de chaque enfant, consultable et corrigeable.
- **Devoirs** : téléversement de photos de devoirs ou du plan de travail de la semaine.
- **Réglages IA** : modèle et effort de raisonnement par tâche (voir [ia-modeles.md](ia-modeles.md)).
- **Voix et avatar** : choix de la voix fr-CA, vitesse, test d'écoute.
- **Programme** : années scolaires disponibles et leur statut de validation.

Accès protégé : retour à l'espace parent = mot de passe redemandé si la dernière authentification date de plus de 10 minutes.

## Accessibilité

- Navigation complète au clavier, focus toujours visible.
- Rôles ARIA corrects (composants Radix).
- Tout texte peut être lu à voix haute.
- Rien n'est transmis uniquement par la couleur (toujours une icône ou un mot en plus).

## Technologies

Tailwind CSS, shadcn/ui (basé sur Radix), Motion (animations), Lucide (icônes), polices auto-hébergées.

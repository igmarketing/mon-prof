# Programme scolaire du Québec

**Règle absolue : rien n'est inventé.** Chaque objectif enseigné par Mon Prof vient d'un document officiel du ministère de l'Éducation du Québec, avec la référence exacte (document, version, page). Le but : que les exercices suivent ce que l'enfant apprend à l'école, pour ne pas le mélanger.

## Portée actuelle

- **3e et 4e année du primaire** (2e cycle), en **français** et en **mathématique**.
- Les autres années seront ajoutées plus tard. Ajouter une année = valider sa colonne dans les données existantes et sa liste de mots, **sans modifier le code**.

## Versions retenues

| Matière | Document de référence | Statut officiel |
|---|---|---|
| Français | **Programme d'études actualisé** : *Français, langue d'enseignement*, primaire (PDF de 175 pages, août 2026) | Approuvé à l'été 2026 ; offert à titre informatif en 2026-2027 ; **obligatoire dès 2027-2028** |
| Mathématique | Programme de formation de l'école québécoise : *Mathématique*, primaire + **Progression des apprentissages** + Cadre d'évaluation | En vigueur. Aucun programme actualisé n'est annoncé sur la page du ministère (vérifié le 1er décembre 2026). |

**Choix du parent : le programme actualisé de français dès maintenant.** En 2026-2027, la classe suit probablement encore l'ancien programme ; les pondérations du bulletin de 2026-2027 s'appliquent d'ailleurs à l'ancien. Les photos de devoirs servent à rester aligné sur ce qui se fait en classe (voir plus bas).

## Sources officielles

### Français (programme actualisé)

- Page du ministère : <https://www.quebec.ca/education/prescolaire-primaire-et-secondaire/programmes-formations-evaluation/programme-formation-ecole-quebecoise/primaire/francais-langue-enseignement>
- Programme d'études actualisé (PDF, 5,69 Mo) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/primaire/programmes/PFEQ-Programme-francais-langue-enseignement-primaire.pdf>
- Feuillet d'information (PDF) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/Feuillet-programme-francais-langue-enseignement.pdf>

Le programme actualisé est un document unique qui contient tout ce qu'il nous faut :

| Partie | Pages | Utilité pour Mon Prof |
|---|---|---|
| Compétences (communiquer oralement, lire, écrire), attentes de fin de cycle, savoir-faire | 34 à 58 | Ce qu'on attend de l'enfant à la fin du 2e cycle |
| **Ressources langagières et culturelles**, avec **tableaux par année (1re à 6e)** | 59 à 124 | Le cœur des données : grammaire du texte et de la phrase (groupes syntaxiques, classes de mots, accords, conjugaison), lexique, code graphique, conscience langagière, geste graphomoteur, éléments verbaux et non verbaux |
| Cadre d'évaluation des apprentissages (intégré) | 125 à 136 | Critères d'évaluation, pour les mini-examens |
| Annexe 2 : stratégies | 141 | Stratégies de lecture et d'écriture à enseigner |
| Annexe 3 : cartes conceptuelles de grammaire | 145 | Base des visuels de grammaire |
| Annexe 4 : raisonnement grammatical complet | 149 | Modèle de la démarche que le prof fait verbaliser |
| **Annexe 5 : liste orthographique** | 150 | Mots prescrits par année : **3e année 400 (+ 50 au choix de l'enseignant), 4e année 500 (+ 50)** |
| Annexe 6 : correspondances phonèmes-graphèmes | 157 | Orthographe, sons |
| Annexe 8 : verbes et temps à enseigner aux 2e et 3e cycles | 173 | Conjugaison |

Les numéros de page sont ceux du PDF (la pagination imprimée diffère de 6).

**Légende des tableaux par année** : `→` appropriation, un symbole distinct pour la consolidation, `҉` réutilisation. Les lettres O, L et É indiquent la ou les compétences concernées (communiquer **o**ralement, **l**ire, **é**crire).

### Mathématique

- Page du ministère : <https://www.quebec.ca/education/prescolaire-primaire-et-secondaire/programmes-formations-evaluation/programme-formation-ecole-quebecoise/primaire/mathematique>
- Programme d'études (PDF, 400 Ko) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/primaire/programmes/PFEQ-mathematique-primaire.pdf>
- Progression des apprentissages (PDF, 1,67 Mo) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/primaire/progressions-apprentissages/PFEQ-progression-apprentissages-mathematique-primaire.pdf>
- Cadre d'évaluation des apprentissages (PDF, 233 Ko) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/cadres-evaluation/primaire/francais/PFEQ-cadre-evaluation-mathematique-primaire.pdf>

La Progression des apprentissages en mathématique présente aussi ses savoirs par année (arithmétique, géométrie, mesure, statistique, probabilité), avec sa propre légende et le vocabulaire et les symboles à introduire.

### Traçabilité

L'URL, la date et l'empreinte SHA-256 de chaque PDF utilisé sont consignées dans `curriculum/sources.yaml`. Les PDF eux-mêmes ne sont pas versionnés dans le dépôt. Si le ministère publie une nouvelle version d'un document, l'empreinte change : les données concernées repassent en validation.

## Structure des données

Les tableaux officiels donnent, pour chaque élément, son statut **dans chaque année**. On conserve donc chaque élément une seule fois, avec sa progression complète :

```
curriculum/
├── sources.yaml                             # Documents officiels : titre, version, URL, SHA-256
└── qc/
    └── primaire/
        ├── francais-actualise-2026/
        │   ├── grammaire-phrase.yaml
        │   ├── grammaire-texte.yaml
        │   ├── lexique.yaml
        │   ├── code-graphique.yaml
        │   ├── ...
        │   └── orthographe.yaml             # Liste orthographique, mots par année
        └── mathematique-pda/
            ├── arithmetique.yaml
            ├── geometrie.yaml
            ├── mesure.yaml
            └── statistique-probabilite.yaml
```

Format d'un élément (exemple de **format** seulement ; les valeurs entre chevrons sont remplies à partir du document officiel) :

```yaml
- id: fr.accords.<identifiant-stable>
  numero: "<numérotation du document, ex. 2.5.3.4>"
  section: "<section telle qu'écrite>"
  sous_section: "<sous-section telle qu'écrite>"
  enonce: "<énoncé copié mot pour mot, exemples officiels compris>"
  progression:              # statut par année, exactement comme dans le tableau
    3e: <appropriation | consolidation | reutilisation>
    4e: <appropriation | consolidation | reutilisation>
  competences: [<O>, <L>, <É>]
  source:
    document: francais-actualise-2026
    page: <numéro de page du PDF>
  validation:
    3e: a_valider           # devient « valide » après relecture par le parent
    4e: a_valider
```

- `enonce` est une **citation exacte**. Les reformulations destinées à l'enfant sont générées à partir de l'énoncé, jamais l'inverse.
- `progression` permet au prof de savoir ce qui est nouveau pour l'enfant (appropriation), ce qu'il doit solidifier (consolidation) et ce qu'il est censé réutiliser seul. Il ne présente jamais comme acquis ce que le programme place encore en appropriation.
- Les colonnes des autres années peuvent être saisies dès maintenant ; seules les années validées sont utilisées avec les enfants.
- Un schéma (Zod, exporté en JSON Schema) valide chaque fichier dans les tests.

## Processus d'extraction et de validation

1. Télécharger les documents officiels et consigner URL, version et SHA-256 dans `sources.yaml`.
2. Extraire les tableaux, section par section (lecture assistée par IA autorisée), **énoncés recopiés mot pour mot avec la page**.
3. **Vérifier chaque ligne visuellement contre l'image de la page.** Piège connu : l'extraction automatique du texte du PDF perd le symbole de consolidation. Les statuts par année ne doivent jamais être déduits du texte extrait seul.
4. Faire passer la validation automatique : schéma, identifiants uniques, chaque élément a une source et une page, chaque statut fait partie de la légende.
5. Faire relire par le parent, année par année (`a_valider` → `valide`).
6. Charger en base au démarrage ; seules les données `valide` sont utilisées avec les enfants.

Si un énoncé est ambigu ou illisible dans le document : **on demande, on ne devine pas.**

## S'aligner sur ce qui se fait en classe

Les tableaux disent *quoi* apprendre dans l'année, pas *dans quel ordre* ni *quelle semaine*. Chaque école a son rythme, et en 2026-2027 la classe peut encore suivre l'ancien programme de français. Pour s'aligner :

- Le parent téléverse une photo du **plan de travail** ou des **devoirs de la semaine**.
- La tâche `correction` lit la photo et en extrait les notions et les mots de vocabulaire.
- Les notions sont rattachées aux éléments du programme ; le prof les met en priorité dans les séances de la semaine.
- Ce que l'école enseigne mais qui ne correspond à aucun élément connu est **signalé au parent** au lieu d'être deviné.

## Remédiation

La 3e année sert aussi de base de remédiation pour un enfant de 4e année : grâce aux tableaux par année, le prof sait quelle notion de 3e année consolider avant de revenir à la notion de 4e. Pour l'enfant qui a repris une année, c'est fait sans jamais le lui faire remarquer.

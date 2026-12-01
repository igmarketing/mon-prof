# Programme scolaire du Québec

**Règle absolue : rien n'est inventé.** Chaque objectif enseigné par Mon Prof vient d'un document officiel du ministère de l'Éducation du Québec, avec la référence exacte (document, version, page). Le but : que les exercices suivent ce que l'enfant apprend à l'école, pour ne pas le mélanger.

## Portée actuelle

- **4e année du primaire** (2e année du 2e cycle), en **français** et en **mathématique**.
- Les autres années seront ajoutées plus tard. Ajouter une année = ajouter des fichiers de données validés, **sans modifier le code**.

## Sources officielles

| Document | Ce qu'on en tire |
|---|---|
| Programme de formation de l'école québécoise (PFEQ) : Français, langue d'enseignement (primaire) | Compétences, cadre général |
| Progression des apprentissages au primaire : Français, langue d'enseignement | Connaissances et stratégies **par année** |
| PFEQ : Mathématique (primaire) | Compétences, cadre général |
| Progression des apprentissages au primaire : Mathématique | Savoirs **par année** (arithmétique, géométrie, mesure, statistique, probabilité), symboles et vocabulaire |
| Liste orthographique à l'usage des enseignantes et des enseignants | Mots à apprendre **par année** |
| Cadres d'évaluation des apprentissages | Ce qui est évalué en fin d'année |

Points d'entrée :

- Français : <https://www.quebec.ca/education/prescolaire-primaire-et-secondaire/programmes-formations-evaluation/programme-formation-ecole-quebecoise/primaire/francais-langue-enseignement>
- Mathématique : <https://www.quebec.ca/education/prescolaire-primaire-et-secondaire/programmes-formations-evaluation/programme-formation-ecole-quebecoise/primaire/mathematique>
- Liste orthographique (document de référence) : <https://www.education.gouv.qc.ca/fileadmin/site_web/documents/education/jeunes/pfeq/Liste-orthographique-document-reference.pdf>

L'URL exacte, la date de publication et l'empreinte SHA-256 de chaque PDF utilisé sont consignées dans `curriculum/sources.yaml`. Les PDF eux-mêmes ne sont pas versionnés dans le dépôt.

## Changements de programme à surveiller

- **Nouveau programme de français** : en mise à l'essai dans 55 classes, **obligatoire à partir de 2027-2028** (report d'un an annoncé en février 2026). En 2026-2027, la 4e année suit l'ancien programme, **sauf si la classe de l'enfant participe à la mise à l'essai** : à vérifier auprès de l'école.
- **Liste orthographique révisée** : devient obligatoire en même temps que le nouveau programme. Elle comprend 2 700 mots répartis de la 1re à la 6e année.
- Conséquence : chaque année scolaire d'un enfant est liée à une **version de programme**. La 4e année de 2027-2028 utilisera la nouvelle version en français.

## Structure des données

```
curriculum/
├── sources.yaml                          # Documents officiels : titre, version, URL, SHA-256
└── qc/
    └── primaire/
        └── 4e/
            └── <version-programme>/
                ├── mathematique.yaml
                ├── francais.yaml
                └── orthographe.yaml      # Mots de la liste orthographique pour cette année
```

Format d'un objectif (exemple de **format** seulement ; les valeurs entre chevrons sont remplies à partir du document officiel) :

```yaml
- id: math.arithmetique.<identifiant-stable>
  matiere: mathematique
  domaine: "<domaine tel qu'écrit dans la Progression des apprentissages>"
  sous_domaine: "<sous-domaine tel qu'écrit>"
  enonce: "<énoncé copié mot pour mot>"
  attente: en_apprentissage   # ou autonome_fin_annee, ou reinvestissement (selon la légende du document)
  limites: "<bornes précisées par le document, s'il y en a>"
  vocabulaire: ["<termes et symboles à introduire selon le document>"]
  prealables: ["<id d'objectifs d'années précédentes, quand ils existeront>"]
  source:
    document: pda-mathematique
    page: <numéro>
  statut: a_valider           # devient « valide » après relecture par le parent
```

- `enonce` est une **citation exacte**. Les reformulations destinées à l'enfant sont générées à partir de l'énoncé, jamais l'inverse.
- `attente` reprend la légende de la Progression des apprentissages. Le document distingue ce que l'élève apprend avec l'intervention de l'enseignant, ce qu'il fait seul à la fin de l'année et ce qu'il réutilise. Le prof en tient compte : il ne présente pas comme acquis ce que le programme place encore « en apprentissage ».
- Un schéma (Zod, exporté en JSON Schema) valide chaque fichier dans les tests.

## Processus pour ajouter une année ou une matière

1. Télécharger les documents officiels et consigner URL, version et SHA-256 dans `sources.yaml`.
2. Extraire les objectifs de l'année (lecture assistée par IA autorisée), **énoncés recopiés mot pour mot avec la page**.
3. Faire passer la validation automatique : schéma, identifiants uniques, chaque objectif a une source et une page.
4. Faire relire le fichier par le parent (statut `a_valider` → `valide`).
5. Charger en base au démarrage ; seules les données `valide` sont utilisées avec les enfants.

Si un énoncé est ambigu ou illisible dans le document : **on demande, on ne devine pas.**

## S'aligner sur ce qui se fait en classe

La Progression des apprentissages dit *quoi* apprendre dans l'année, pas *dans quel ordre* ni *quelle semaine*. Chaque école a son rythme. Pour s'aligner :

- Le parent téléverse une photo du **plan de travail** ou des **devoirs de la semaine**.
- La tâche `correction` lit la photo et en extrait les notions et les mots de vocabulaire.
- Les notions sont rattachées aux objectifs du programme ; le prof les met en priorité dans les séances de la semaine.
- Ce qui ne correspond à aucun objectif connu est signalé au parent au lieu d'être deviné.

## Remédiation

Un enfant en difficulté a souvent besoin de revenir sur une notion d'une année précédente. Le champ `prealables` le permet dès que les années précédentes sont ajoutées. Recommandation : extraire aussi la **3e année** (même cycle, mêmes tableaux de la Progression des apprentissages) pour servir de base de remédiation, même si elle n'est pas offerte comme année complète.

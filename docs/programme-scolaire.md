# Programme scolaire du Québec

**Règle absolue : rien n'est inventé.** Chaque objectif enseigné par Mon Prof vient d'un document officiel du ministère de l'Éducation du Québec, avec la référence exacte (document, version, page). Le but : que les exercices suivent ce que l'enfant apprend à l'école, pour ne pas le mélanger.

## Portée actuelle

- **3e et 4e année du primaire** (2e cycle), en **français** et en **mathématique**.
- Les autres années seront ajoutées plus tard. Ajouter une année = valider sa colonne dans les données existantes et sa liste de mots, puis vérifier les thèmes de l'année ; presque sans modifier le code. Ajouter une matière demande du code : voir [Ajouter une année ou une matière](#ajouter-une-année-ou-une-matière).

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
| **Annexe 5 : liste orthographique** | 150 | Mots prescrits par année : **3e année 400 (+ 50 au choix de l'enseignant), 4e année 500 (+ 50)**. Le PDF ne contient pas les mots : il renvoie à **Usito** (voir plus bas) |
| Annexe 6 : correspondances phonèmes-graphèmes | 157 | Orthographe, sons |
| Annexe 8 : verbes et temps à enseigner aux 2e et 3e cycles | 173 | Conjugaison |

Les numéros de page sont ceux du PDF (la pagination imprimée diffère de 6).

**Légende des tableaux par année** (p. 84 et p. 27) : `→` appropriation, `★` consolidation, `҉` réutilisation. Une case `★→` (étoile puis flèche) : « l’appropriation et la consolidation ont lieu au cours d’une même année » (p. 27). Les lettres O, L et É sous le symbole indiquent la ou les compétences concernées (communiquer **o**ralement, **l**ire, **é**crire) ; elles peuvent changer d'une année à l'autre (ex. `★ L` en 2e, puis `★→ LÉ` en 3e quand l'écriture s'ajoute).

**Liste orthographique (annexe 5)** : chaque lien « liste complète » du PDF (p. 151 à 156) ouvre une recherche filtrée dans [Usito](https://usito.usherbrooke.ca/mots) (dictionnaire de l'Université de Sherbrooke), liste du MEQ `MEQ_LISTE_PRIMAIRE_03` pour la 3e année, `_04` pour la 4e. Usito donne une entrée par mot **et par classe** (« adulte » adjectif et nom) et ajoute les graphies rectifiées (« boite » à côté de « boîte ») : 454 entrées en 3e (388 graphies distinctes hors rectifications) et 555 en 4e (491). Ces nombres ne recoupent pas exactement les 400 et 500 mots prescrits de la p. 150 : la façon de compter du ministère (homographes, classes) n'est pas précisée. Les listes sont gardées telles qu'Usito les affiche.

**Formes conjuguées** (phase 4, étape 3, choix du parent le 1er décembre 2026) : l'annexe 8 dit quels verbes et quels temps enseigner chaque année, mais pas les formes. Elles sont copiées des pages d'Usito de chaque verbe (`conjugaisons.yaml`), pour les verbes et les temps que l'annexe 8 associe à la 3e ou à la 4e année : avoir, être et aimer (3e), manger et commencer (4e), aux huit temps de l'indicatif enseignés (présent, passé composé, imparfait, plus-que-parfait, futur simple, futur antérieur, conditionnel présent et passé), avec le participe passé. Chaque page a été relue par un sous-agent indépendant (497 valeurs comparées caractère par caractère) ; l'empreinte des formes de chaque verbe est vérifiée par `pnpm curriculum:validate`.

### Mathématique

- Page du ministère : <https://www.quebec.ca/education/prescolaire-primaire-et-secondaire/programmes-formations-evaluation/programme-formation-ecole-quebecoise/primaire/mathematique>
- Programme d'études (PDF, 400 Ko) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/primaire/programmes/PFEQ-mathematique-primaire.pdf>
- Progression des apprentissages (PDF, 1,67 Mo) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/primaire/progressions-apprentissages/PFEQ-progression-apprentissages-mathematique-primaire.pdf>
- Cadre d'évaluation des apprentissages (PDF, 233 Ko) : <https://cdn-contenu.quebec.ca/cdn-contenu/education/pfeq/cadres-evaluation/primaire/francais/PFEQ-cadre-evaluation-mathematique-primaire.pdf>

La Progression des apprentissages en mathématique (6 octobre 2009) présente aussi ses savoirs par année (arithmétique, géométrie, mesure, statistique, probabilité), avec le vocabulaire et les symboles à introduire. **Sa légende est différente** (p. 5) : `→` « L’élève apprend à le faire avec l’intervention de l’enseignante ou de l’enseignant », `★` « L’élève le fait par lui-même à la fin de l’année scolaire », **case bleue** (sans symbole) « L’élève réutilise cette connaissance ». Les en-têtes de section donnent parfois des bornes par cycle (ex. nombres naturels inférieurs à 1000 / 100 000 / 1 000 000 ; décimaux jusqu'aux centièmes au 2e cycle).

### Traçabilité

L'URL, la date et l'empreinte SHA-256 de chaque PDF utilisé sont consignées dans `curriculum/sources.yaml`, avec le texte exact des légendes. Les PDF eux-mêmes ne sont pas versionnés dans le dépôt (`curriculum/pdf/` est ignoré par git). `pnpm curriculum:validate` recalcule l'empreinte des PDF déposés dans `curriculum/pdf/` : si le ministère publie une nouvelle version d'un document, l'empreinte change et les données concernées repassent en validation. Pour les listes Usito, `orthographe.yaml` garde l'URL exacte et l'empreinte des lignes affichées (`mot|RO|classe|genre|nombre`) ; un test refuse toute modification de la liste.

## Structure des données

Les tableaux officiels donnent, pour chaque élément, son statut **dans chaque année**. On conserve donc chaque élément une seule fois, avec sa progression complète :

```
curriculum/
├── sources.yaml                             # Documents officiels (titre, version, URL, SHA-256) et légendes
├── pdf/                                     # PDF téléchargés localement (ignoré par git)
└── qc/
    └── primaire/
        ├── francais-actualise-2026/
        │   ├── genres-formes-supports.yaml          # p. 60 à 79
        │   ├── grammaire-texte.yaml                 # p. 80 à 83
        │   ├── grammaire-phrase.yaml                # p. 84 à 104
        │   ├── lexique.yaml                         # p. 105 à 109
        │   ├── code-graphique.yaml                  # p. 110 à 115
        │   ├── conscience-langagiere.yaml           # p. 116 et 117
        │   ├── geste-graphomoteur.yaml              # p. 118 et 119
        │   ├── elements-verbaux-paraverbaux-non-verbaux.yaml  # p. 120 à 122
        │   ├── outils-soutien-apprentissage.yaml    # p. 123 et 124
        │   ├── verbes-temps.yaml                    # annexe 8, p. 173
        │   ├── conjugaisons.yaml                    # formes conjuguées d'Usito (verbes de l'annexe 8, 3e et 4e)
        │   └── orthographe.yaml                     # annexe 5 : listes Usito de 3e et 4e année
        └── mathematique-pda/
            ├── arithmetique.yaml                    # p. 5 à 13
            ├── geometrie.yaml                       # p. 14 à 16
            ├── mesure.yaml                          # p. 17 à 19
            └── statistique-probabilite.yaml         # p. 20 à 22
```

Toutes les colonnes (1re à 6e) sont saisies ; seules les années validées sont utilisées avec les enfants. Chaque fichier porte son état de validation **par année** (relecture par fichier, pas par élément) :

```yaml
type: progression
document: francais-actualise-2026      # id dans sources.yaml
legende: francais-actualise-2026       # id de la légende dans sources.yaml
matiere: francais
domaine: "Grammaire de la phrase"
validation:
  3e: a_valider                        # devient « valide » après relecture par le parent
  4e: a_valider
notes:                                 # notes de bas de page citées par les éléments
  "6": "La formule et cela se passe est également très courante. …"
elements:
  - id: fr.grammaire-phrase.phrase.2.2.3
    tableau: "Phrase"
    numero: "2.2.3"
    enonce: "Elle peut être formée de phrases syntaxiques liées par une virgule (juxtaposition) ou une conjonction comme et ou ou (coordination) (ex. : J’ai mangé un sandwich et j’ai bu du lait.)"
    termes: ["phrases syntaxiques", "virgule", "conjonction", "et"]   # mots en gras dans le PDF
    page: 84                           # page du PDF
    progression:                       # exactement comme dans le tableau
      3e: {statut: appropriation, competences: ["L"]}
      4e: {statut: consolidation, competences: ["L"]}
      5e: {statut: appropriation_et_consolidation, competences: ["L", "É"]}
      6e: {statut: consolidation, competences: ["L", "É"]}
```

- Statuts du français : `appropriation` (→), `consolidation` (★), `appropriation_et_consolidation` (★→), `reutilisation` (҉). Les éléments sans `progression` sont les lignes de titre (ex. « 2.2 Une phrase graphique peut être formée de plus d’une phrase syntaxique »).
- En mathématique (`matiere: mathematique`), la progression suit la légende du PDA : `avec_intervention` (→), `seul_fin_annee` (★), `reutilisation` (case bleue). Les numéros combinent section, numéro et lettre (`A.11.a`) ; les blocs « Vocabulaire / Symboles » ont `genre: vocabulaire` avec les listes `vocabulaire` et `symboles` ; les en-têtes de section gardent `bornes_par_cycle`.
- `verbes-temps.yaml` (annexe 8) : pour chaque verbe, l'année associée à chaque colonne (`"3e"`, `"3e-4e"`, `"4e"`, `"5e"`, `"6e"`) ; `null` = case grise, non enseigné. Chaque colonne de l'indicatif regroupe un temps simple et le temps composé correspondant.
- `orthographe.yaml` : par année, les entrées d'Usito (`mot`, `classe`, `genre`, `nombre`, `ro: true` pour une graphie rectifiée), l'URL exacte et l'empreinte de la liste.
- `conjugaisons.yaml` : par verbe, l'URL de la page Usito, la date de consultation, et pour chaque temps sa colonne de l'annexe 8, les six pronoms tels qu'Usito les affiche (`je` ou `j'`, `il`, `ils`) et les six formes ; le participe passé ; l'empreinte des formes. Le code vérifie que chaque verbe et chaque colonne existent dans l'annexe 8, sans case grise.
- `frenchDataForGrade()` donne aux exercices de français les mots de la liste de l'année et les formes des verbes et des temps que l'annexe 8 associe à l'année ou aux années précédentes (« 3e-4e » compte dès la 3e), seulement si les fichiers sont validés pour l'année.
- `enonce` est une **citation exacte** (les appels de note sont retirés et rapportés dans `notes`). Les reformulations destinées à l'enfant sont générées à partir de l'énoncé, jamais l'inverse.
- `progression` permet au prof de savoir ce qui est nouveau pour l'enfant (appropriation), ce qu'il doit solidifier (consolidation) et ce qu'il est censé réutiliser seul. Il ne présente jamais comme acquis ce que le programme place encore en appropriation.
- `packages/curriculum` valide chaque fichier avec Zod et vérifie la cohérence : documents et légendes connus, pages existantes, identifiants uniques, parent de chaque numéro présent, notes définies, empreinte des listes de mots. `elementsForGrade()` ne renvoie que les éléments des fichiers validés pour l'année demandée.

## Thèmes de l'année (pour guider l'enfant)

Depuis le 2 décembre 2026, le prof **guide** l'enfant : il lui propose quoi pratiquer et lui demande ce qu'il fait en classe, toujours avec des boutons (voir [tdah-pedagogie.md](tdah-pedagogie.md#le-prof-guide--louverture-et-le-choix-du-jour)). Un enfant ne choisit pas parmi 549 objectifs : il choisit parmi des **thèmes** simples, avec une image.

- Définis dans `packages/curriculum/src/themes.ts` (`THEMES`) : un identifiant court (`fractions`), la matière, un libellé pour l'enfant (« Les fractions »), un emoji, et des **préfixes d'identifiants d'objectifs officiels** (un tableau du programme ou une de ses sections : `ma.arithmetique.sens-et-ecriture-des-nombres.B` prend `…B.3`, pas `…B3`).
- **Seuls le libellé et l'image sont à nous.** Un thème ne contient que les objectifs officiels validés de l'année qui commencent par ses préfixes (`themesForCatalog()`) ; un thème sans objectif pour l'année n'est pas offert. Un objectif peut appartenir à deux thèmes (ex. « reconnaître l'opération à effectuer » : additions et multiplications). Des objectifs restent hors thème (l'oral, le geste d'écriture, les outils de soutien) : le prof les trouve avec `chercher_objectifs`.
- 8 thèmes en mathématique (les grands nombres, additions et soustractions, multiplications et divisions, fractions, nombres décimaux, géométrie, mesure, diagrammes et hasard) et 8 en français (orthographe des mots, féminin et pluriel, classes de mots, accords, conjugaison, phrase et ponctuation, vocabulaire, lire et écrire des textes).
- Testés contre les vraies données (`themes.test.ts`) : identifiants uniques, libellés de 32 caractères au plus, chaque préfixe trouve au moins un élément réel du programme, chaque thème est offert en 3e et en 4e année avec des objectifs de sa matière.
- Ils servent à : la grille de boutons de l'ouverture (ce qu'il fait en classe, ce qui est difficile, le sujet d'un examen, le choix du thème) ; la section « Programme de l'année » du contexte du prof (chaque thème avec ses objectifs, ceux qui ont des exercices du code d'abord) ; `enregistrer_examen` et `noter_ecole`, qui acceptent des thèmes (le code les remplace par leurs objectifs validés) ; ce que l'enfant dit de l'école (table `school_notes`, qui garde les identifiants de thèmes).

## Processus d'extraction et de validation

1. Télécharger les documents officiels et consigner URL, version et SHA-256 dans `sources.yaml`.
2. Extraire les tableaux, section par section, **énoncés recopiés mot pour mot avec la page**. Fait en décembre 2026 avec PyMuPDF, à partir des caractères bruts de chaque cellule :
   - Français : le symbole de consolidation est le caractère `U+F0AB` d'une police Wingdings, que l'extraction de texte ordinaire affiche comme un blanc ; l'extraction « tableau » mélange aussi certaines ligatures (« s’artci ulent »). Les rangées sont repérées par les traits du tableau ; deux méthodes de détection indépendantes donnent les mêmes statuts sur les 629 rangées qu'elles trouvent toutes les deux.
   - Mathématique : les flèches et les étoiles sont des **images**, classées par comparaison avec celles de la légende ; la réutilisation est une **couleur de fond**. Les 680 images de symboles du document sont rattachées chacune à une seule case.
   - Liste orthographique : copiée de la page Usito affichée, puis comparée à l'empreinte SHA-256 calculée dans la page (identique).
3. **Vérifier chaque ligne visuellement contre l'image de la page.** Fait pour toutes les pages (français p. 60 à 124 et 173, mathématique p. 5 à 22) ; les deux écarts trouvés (un mot coupé, un bloc de vocabulaire coupé par un saut de page) ont été corrigés. Les statuts par année ne doivent jamais être déduits du texte extrait seul.
4. Faire passer la validation automatique : `pnpm curriculum:validate` et `pnpm test`.
5. Faire relire par le parent, année par année (`a_valider` → `valide`). Pour la 3e et la 4e année (1er décembre 2026), le parent a délégué cette relecture à la vérification visuelle indépendante de l'étape 3 : les 15 fichiers sont passés à `valide` pour ces deux années. Toute nouvelle donnée (autre année, nouvelle version d'un document) repasse par les étapes 3 à 5.
6. Charger au démarrage de l'app (en mémoire, `objectivesForGrade()` de `packages/curriculum`) ; seules les données `valide` sont utilisées avec les enfants. Chaque objectif arrive au prof avec son énoncé exact, les titres parents (sans eux, « par bonds » ne veut rien dire), la borne du cycle quand le tableau en donne une, la page et le texte de la légende pour l'année.

Particularités conservées telles quelles dans les énoncés (c'est le texte du PDF) : le tiret de la p. 85 est le caractère `─`, et quelques symboles phonétiques utilisent `Ʒ` et `ε` plutôt que `ʒ` et `ɛ`.

Si un énoncé est ambigu ou illisible dans le document : **on demande, on ne devine pas.**

## S'aligner sur ce qui se fait en classe

Les tableaux disent *quoi* apprendre dans l'année, pas *dans quel ordre* ni *quelle semaine*. Chaque école a son rythme, et en 2026-2027 la classe peut encore suivre l'ancien programme de français. Le seul repère officiel dans l'année, ce sont les trois bulletins. **On n'invente pas de calendrier** : la date du jour sert à connaître l'année scolaire et les jours avant un examen, jamais à deviner où la classe est rendue. Pour s'aligner :

- **Le prof le demande à l'ouverture de la séance** (2 décembre 2026) : les examens qui s'en viennent (à chaque séance), ce qu'ils font en classe en maths et en français (aux 10 jours environ), ce qui est difficile pour l'enfant. Les réponses sont des thèmes de l'année, touchés au tableau ou dits au micro, gardés avec leur date (table `school_notes`) ; le parent les voit et peut les retirer dans « Suivi ». C'est ce qui permet au prof de proposer ce que la classe voit en ce moment, sans jamais le deviner.
- L'enfant (ou le parent) **annonce un examen** au prof (« J'ai un examen mercredi sur… »), avec une photo de la feuille s'il en a une. Le prof rattache les notions aux objectifs validés de l'année (le code vérifie chaque identifiant) et l'examen est enregistré avec sa date ; jusqu'à l'examen, le prof pratique surtout ces notions. Phase 4, étape 1 (voir [tdah-pedagogie.md](tdah-pedagogie.md#préparer-un-examen)).
- Le parent téléverse une photo du **plan de travail** ou des **devoirs de la semaine**.
- La tâche `correction` lit la photo et en extrait les notions et les mots de vocabulaire.
- Les notions sont rattachées aux éléments du programme ; le prof les met en priorité dans les séances de la semaine.
- Ce que l'école enseigne mais qui ne correspond à aucun élément connu est **signalé au parent** au lieu d'être deviné.

## Ajouter une année ou une matière

### Une nouvelle année (ex. 5e année)

1. Extraire et valider sa colonne dans les fichiers existants, et sa liste orthographique (étapes 1 à 5 plus haut) ; `pnpm curriculum:validate`.
2. **Thèmes** : ajouter l'année à la boucle du test « offerts en 3e et en 4e année » de `packages/curriculum/src/themes.test.ts`. Un thème vide pour cette année n'est simplement pas offert ; si le test exige qu'il le soit, l'adapter année par année plutôt que d'inventer un contenu. Regarder les objectifs de l'année qui ne tombent dans aucun thème (ex. de nouvelles sections au 3e cycle : pourcentages, nombres entiers) et, s'il le faut, ajouter un préfixe ou un thème (libellé simple, préfixes officiels), toujours testé.
3. Les bornes par cycle, les statuts et les exercices du code (`packages/exercises`, familles par objectif) suivent les données ; vérifier les niveaux des exercices pour l'année.
4. Rejouer `pnpm tutor:eval` avec un enfant de cette année (`EVAL_CHILDREN`, `packages/tutor/src/eval.ts`) : l'ouverture et le choix du jour doivent proposer des thèmes de son année.

### Une nouvelle matière (ex. science et technologie)

Le code suppose aujourd'hui deux matières. Pour en ajouter une :

1. **Données** : ses fichiers dans `curriculum/` (avec `sources.yaml`), un schéma et un chargement dans `packages/curriculum` (`schema.ts`, `load.ts`, `objectives.ts` : `matiere` de `Objective`), validés comme les autres.
2. **Thèmes** : ses thèmes dans `themes.ts` (le type `matiere` de `ThemeDef`), testés.
3. **Base** : `SUBJECTS` dans `packages/db/src/constants.ts` (énumération `subject`, utilisée par `exams` et `school_notes`), puis `pnpm db:generate` pour la migration.
4. **Prof** (`packages/tutor`) : `MATIERES` (`state.ts`) ; dans `opening.ts`, `MATIERE_MOT`, `MATIERE_ICONE`, `MATIERES_ORDRE` et les boutons écrits pour deux matières (« Oui, en français / en maths » des examens et des difficultés, « Les maths / Le français » du choix de la matière, `profChoiceOptions`) : avec trois matières ou plus, passer à des boutons construits à partir de la liste des matières ; `MATIERE_LABEL` et la boucle de `renderProgramme` (`context.ts`) ; `MATIERE_COURTE` et la boucle de `renderSchoolNotes` (`learner.ts`).
5. **Consignes** (`packages/tutor/consignes`) et documentation : elles parlent de « français et mathématique » (rôle du prof, recentrage, refus de ce qui n'est pas de l'école).
6. **Espace parent** : `SUBJECT_LABEL` de « Suivi », et les étiquettes de l'écran de séance (`describeTool`).
7. **Exercices et visuels** propres à la matière, s'il y en a (sinon, le prof explique avec des visuels sans exercice du code).
8. Rejouer tous les tests et `pnpm tutor:eval`, avec des scénarios d'ouverture qui incluent la nouvelle matière.

## Remédiation

La 3e année sert aussi de base de remédiation pour un enfant de 4e année : grâce aux tableaux par année, le prof sait quelle notion de 3e année consolider avant de revenir à la notion de 4e. Pour l'enfant qui a repris une année, c'est fait sans jamais le lui faire remarquer.

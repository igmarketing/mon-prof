# Mémoire du prof

Objectif : que chaque enfant ait **son** prof, qui le connaît de mieux en mieux au fil du temps. La mémoire est unique par enfant, séparée par année scolaire pour le contenu scolaire, et elle s'entretient toute seule.

## Deux mémoires complémentaires

| | Mémoire narrative | Mémoire structurée |
|---|---|---|
| Où | **Hindsight** | **PostgreSQL** |
| Contenu | Qui est l'enfant, comment il apprend, la relation, ses erreurs typiques, ce qui marche | Maîtrise de chaque objectif du programme, révisions à prévoir, résultats |
| Calculée par | L'IA (extraction et consolidation automatiques) | Le code (règles et algorithme FSRS) |
| Sert à | Personnaliser le ton, les exemples, les stratégies | Choisir quoi réviser et quoi enseigner |

La maîtrise d'une notion ne doit jamais dépendre d'une interprétation de l'IA : elle est calculée à partir des réponses vérifiées.

## Hindsight

Projet open source (licence MIT) de Vectorize : <https://github.com/vectorize-io/hindsight>.

- **Banques isolées** : les souvenirs d'une banque ne sont pas visibles depuis une autre.
- **retain** : on envoie un contenu ; Hindsight en extrait des faits, des entités et des liens dans le temps.
- **recall** : recherche combinée (sens, mots-clés, liens, temps), puis reclassement.
- **reflect** : raisonnement sur la banque pour répondre à une question.
- **Observations** : consolidées automatiquement en arrière-plan, dédupliquées, raffinées plutôt qu'écrasées.
- **Modèles mentaux** : réponses permanentes et tenues à jour à une question sur la banque. Leur lecture est instantanée (aucun appel à l'IA), idéale pour démarrer une séance sans délai.
- Connexion native au forfait ChatGPT (fournisseur `chatgpt`), avec réglage de l'effort de raisonnement.

### Banques par enfant

| Banque | Durée de vie | Contenu |
|---|---|---|
| `enfant-<id>-profil` | Toute la scolarité | Personnalité, intérêts, ce qui l'aide ou le décourage, façon d'apprendre, rituels et moments partagés avec le prof, humeur habituelle |
| `enfant-<id>-<annee>` (ex. `enfant-7f3a-2026-2027`) | Une année scolaire | Notions travaillées, erreurs récurrentes, stratégies efficaces par notion, devoirs de la semaine, résultats commentés |

- Les identifiants de banque utilisent des identifiants opaques, jamais le prénom.
- **La relation passe d'une année à l'autre** (banque profil) ; le contenu scolaire reste séparé par année.
- Hindsight ne cherche pas dans plusieurs banques à la fois : l'app interroge les deux banques et combine les résultats.

### Modèles mentaux à définir

Banque profil :

- « Comment cet enfant apprend-il le mieux ? »
- « Qu'est-ce qui le motive ? Qu'est-ce qui le décourage ? »
- « De quoi aime-t-il parler ? »
- « Quels rituels et quelles expressions partage-t-il avec son prof ? »
- « Vers quoi a-t-il tendance à dériver, et qu'est-ce qui le ramène au travail ? »

Banque de l'année :

- « Forces et difficultés actuelles en mathématique »
- « Forces et difficultés actuelles en français »
- « Erreurs récurrentes et stratégies qui fonctionnent »

### Cycle de vie

1. **Début de séance** : lecture des modèles mentaux (instantané) + recherche ciblée sur la notion du jour.
2. **Pendant la séance** : recherche ponctuelle si la conversation change de sujet (sans bloquer le prof). Les observations notées par le prof (`noter_observation`) sont mises de côté.
3. **Fin de séance** : envoi (`retain`) du résumé de séance et des observations, avec un contexte qui identifie clairement qui parle (le prof et l'enfant). Étiquettes : matière, objectifs, date.
4. **En arrière-plan** : Hindsight consolide les observations et met à jour les modèles mentaux.
5. **Nouvelle année scolaire** : création d'une nouvelle banque d'année, ensemencée avec un résumé des notions non maîtrisées de l'année précédente. La banque profil continue.

### Réglages Hindsight (variables d'environnement)

Les noms exacts sont à confirmer avec la documentation de la version installée.

| Variable | Valeur prévue | Pourquoi |
|---|---|---|
| `HINDSIGHT_API_LLM_PROVIDER` | `chatgpt` | Utilise le forfait ChatGPT |
| `HINDSIGHT_API_LLM_REASONING_EFFORT` | `high` | Choix du parent |
| `HINDSIGHT_API_LLM_CHATGPT_HOME` | dossier sur un volume privé | Identifiants ChatGPT propres à Hindsight |
| `HINDSIGHT_API_DATABASE_URL` | base `hindsight` sur le PostgreSQL du projet | La base intégrée n'est pas recommandée en production |
| `HINDSIGHT_API_EMBEDDINGS_ONNX_MODEL_ID` | `intfloat/multilingual-e5-small` | Le modèle par défaut est orienté anglais |
| `HINDSIGHT_API_TEXT_SEARCH_EXTENSION_NATIVE_LANGUAGE` | `french` | Recherche par mots-clés adaptée au français |
| `HINDSIGHT_API_LLM_OUTPUT_LANGUAGE` | français | Souvenirs et réflexions en français |

- Chaque banque a une mission en français (`retain_mission`, `reflect_mission`) qui décrit ce qu'il faut retenir.
- L'interface d'administration de Hindsight (port 9999) et son API (port 8888) restent **internes** au réseau Docker, jamais exposées sur Internet.

## Mémoire structurée (PostgreSQL)

- Table `mastery` : une ligne par enfant, année et objectif du programme.
- Répétition espacée avec **FSRS** (bibliothèque `ts-fsrs`, MIT) : chaque exercice vérifié met à jour l'état et la date de la prochaine révision.
- Niveaux de maîtrise affichés au parent : non vue, en apprentissage, en consolidation, maîtrisée, à revoir.
- Le réchauffement de début de séance pioche dans les révisions dues.
- **Faits de progrès** : le code compare les résultats dans le temps (avant / maintenant, premières réussites sans indice, séries, notions qui changent de niveau) et les fournit au prof, qui les cite à l'enfant. Le prof ne cite aucun progrès qui ne vient pas de là.

## Contrôle par le parent

- Consultation des modèles mentaux et des souvenirs de chaque banque depuis l'espace parent.
- Correction ou suppression d'un souvenir erroné.
- Ajout de notes (ex. « Il a eu une journée difficile à l'école aujourd'hui »), envoyées dans la banque profil.

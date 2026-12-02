# Mémoire du prof

Objectif : que chaque enfant ait **son** prof, qui le connaît de mieux en mieux au fil du temps. La mémoire est unique par enfant, séparée par année scolaire pour le contenu scolaire, et elle s'entretient toute seule.

## Deux mémoires complémentaires

| | Mémoire narrative | Mémoire structurée |
|---|---|---|
| Où | **Hindsight** | **PostgreSQL** (table `mastery`) |
| Contenu | Qui est l'enfant, comment il apprend, la relation, ses erreurs typiques, ce qui marche | Maîtrise de chaque objectif du programme, révisions à prévoir, résultats |
| Calculée par | L'IA (extraction et consolidation automatiques) | Le code (règles et algorithme FSRS) |
| Sert à | Personnaliser le ton, les exemples, les stratégies | Choisir quoi réviser et quoi enseigner |

La maîtrise d'une notion ne dépend jamais d'une interprétation de l'IA : elle est calculée à partir des réponses vérifiées. Et le prof ne cite jamais un progrès ou un résultat tiré de la mémoire narrative : seulement les faits de progrès du code.

## Hindsight

Projet open source (licence MIT) de Vectorize : <https://github.com/vectorize-io/hindsight>, documentation sur <https://hindsight.ai/oss/>. Version utilisée : **1.3.0** (24 novembre 2026), image `ghcr.io/vectorize-io/hindsight-api:1.3.0` (l'API seulement, sans interface d'administration). L'API est sous `/v1/default` ; le client de l'app (`apps/web/src/server/memory/hindsight.ts`) valide chaque réponse avec Zod. Ses routes ont été vérifiées contre le vrai serveur (spécification OpenAPI servie par Hindsight) le 1er décembre 2026.

- **Banques isolées** : les souvenirs d'une banque ne sont pas visibles depuis une autre.
- **retain** (`POST /banks/{id}/memories`) : on envoie un contenu ; Hindsight en extrait des faits, des entités et des liens dans le temps. Un même `document_id` remplace le document précédent : un envoi répété ne crée pas de doublon.
- **recall** (`POST /banks/{id}/memories/recall`) : recherche combinée (sens, mots-clés, liens, temps), puis reclassement. Aucun appel au modèle.
- **Observations** : consolidées automatiquement après chaque envoi, dédupliquées, raffinées plutôt qu'écrasées.
- **Modèles mentaux** (`/banks/{id}/mental-models`) : réponses tenues à jour à une question sur la banque. Leur lecture est instantanée (10 ms mesurés), idéale pour démarrer une séance sans délai. Ils se refont tout seuls après chaque consolidation (`refresh_after_consolidation`).
- Connexion native au forfait ChatGPT (fournisseur `chatgpt`), **séparée de celle de l'app** (voir [deploiement.md](deploiement.md), étape 5).

### Banques par enfant

| Banque | Durée de vie | Contenu |
|---|---|---|
| `enfant-<id>-profil` | Toute la scolarité | Personnalité, intérêts, ce qui l'aide ou le décourage, façon d'apprendre, rituels et moments partagés avec le prof, humeur habituelle |
| `enfant-<id>-<annee>` (ex. `enfant-<id>-2026-2027`) | Une année scolaire | Notions travaillées, erreurs récurrentes, stratégies efficaces par notion, devoirs de la semaine, résultats commentés |

- Les identifiants de banque utilisent l'identifiant opaque du profil (UUID), jamais le prénom.
- **La relation passe d'une année à l'autre** (banque profil) ; le contenu scolaire reste séparé par année.
- Hindsight ne cherche pas dans plusieurs banques à la fois : l'app interroge les deux banques et combine les résultats.
- Chaque banque a sa mission en français (`retain_mission`, `reflect_mission`, dans `packages/tutor/src/memory.ts`) : ce qu'il faut retenir et ce qu'il faut ignorer (la banque profil ignore les exercices ; la banque de l'année ignore la vie personnelle). Les missions interdisent de déduire un diagnostic, un trait négatif ou une comparaison avec d'autres enfants.
- Les banques et leurs modèles mentaux sont créés par l'app au premier besoin (`ChildMemory.ensureBanks`), une fois par démarrage du serveur.

### Modèles mentaux

Banque profil :

- « Sa façon d'apprendre » : comment cet enfant apprend-il le mieux ?
- « Ce qui motive ou décourage » : qu'est-ce qui le motive ? Qu'est-ce qui le décourage ?
- « Ses sujets préférés » : de quoi aime-t-il parler ?
- « Rituels et expressions partagés » : quels rituels et quelles expressions partage-t-il avec son prof ?
- « Ses détours, et ce qui ramène au travail » : vers quoi a-t-il tendance à dériver, et qu'est-ce qui le ramène au travail ?

Banque de l'année :

- « Mathématique : forces et difficultés »
- « Français : forces et difficultés »
- « Erreurs récurrentes et stratégies qui fonctionnent »

Un modèle encore vide (« aucune information ») n'est pas montré au prof.

### Cycle de vie

1. **Début de séance** (premier tour) : lecture des modèles mentaux des deux banques (1,5 s au plus ; si Hindsight ne répond pas, la séance continue sans souvenirs). Le résultat est gardé avec la séance (colonne `tutoring_sessions.memory`) : il reste stable dans le préfixe en cache du modèle.
2. **Pendant la séance** : quand la notion en cours change, l'app cherche des souvenirs de l'année sur cette notion **après** le tour (l'enfant n'attend pas) ; ils entrent au contexte au tour suivant (3 au plus par notion, une seule recherche par notion). Le prof peut aussi appeler `rappeler_memoire` quand l'enfant parle d'une séance passée. Les observations notées par le prof (`noter_observation`) sont gardées avec la séance.
3. **Fin de séance** (`terminer_seance`, « Arrêter pour aujourd'hui » ou « Changer de profil », ou séance sans activité depuis 20 minutes, reprise par le passage régulier aux 10 minutes) : envoi (`retain`) aux deux banques d'un texte de séance (`sessionDigest`) :
   - un résumé calculé par le code : date et durée, élève (prénom, fille ou garçon, année), prof, météo de l'humeur, étapes faites et étoiles, réponses vérifiées par notion ;
   - puis la conversation où chacun est nommé (« Prof : », « Élève : »), avec les exercices au tableau, le verdict du code (« juste » ou « pas encore juste », et l'erreur reconnue, jamais la bonne réponse), les visuels, les pauses bouge, les détours et les notes du prof.

   L'envoi est **synchrone**, en arrière-plan : si Hindsight n'a pas sa connexion ChatGPT (il répond HTTP 500) ou ne répond pas, la séance reste à envoyer et part au passage suivant (toutes les 10 minutes, et au début de la séance suivante de l'enfant). Seul un refus du contenu lui-même compte comme essai raté (5 au plus). Les séances d'avant la phase 5 (essais du parent) ne sont pas envoyées.
4. **En arrière-plan** : Hindsight consolide les observations et met à jour les modèles mentaux. Un modèle dont la mise à jour a raté (modèle injoignable) est relancé par l'app après le prochain envoi réussi.
5. **Nouvelle année scolaire** : quand la banque d'une nouvelle année est créée, l'app y envoie la liste des notions de l'année d'avant qui n'étaient pas maîtrisées (calculée par le code, table `mastery`). La banque profil continue.

### Réglages Hindsight (variables d'environnement)

Vérifiés dans la configuration de Hindsight 1.3.0 et dans un conteneur réel.

| Variable | Valeur | Pourquoi |
|---|---|---|
| `HINDSIGHT_API_LLM_PROVIDER` | `chatgpt` | Utilise le forfait ChatGPT |
| `HINDSIGHT_API_LLM_MODEL` | `${HINDSIGHT_LLM_MODEL:-gpt-6.1-terra}` | Réglage de l'admin (défaut : le modèle choisi par le parent) |
| `HINDSIGHT_API_LLM_REASONING_EFFORT` | `${HINDSIGHT_LLM_EFFORT:-high}` | Choix du parent |
| `HINDSIGHT_API_LLM_CHATGPT_HOME` | `/home/hindsight/.cache/chatgpt` (volume `hindsight-data`) | Identifiants ChatGPT propres à Hindsight |
| `HINDSIGHT_API_LLM_OUTPUT_LANGUAGE` | `French` | Faits, observations et modèles mentaux en français (réglage du serveur, pas par banque) |
| `HINDSIGHT_API_DATABASE_URL` | base `hindsight` sur le PostgreSQL du projet | La base intégrée n'est pas recommandée en production |
| `HINDSIGHT_API_EMBEDDINGS_PROVIDER` / `…_LOCAL_MODEL` | `local` / `hindsight-ai/hs-embed-1` | Multilingue (français compris), 384 dimensions, sur le processeur. Le modèle par défaut (`bge-small-en`) est orienté anglais ; `intfloat/multilingual-e5-small`, prévu au départ, demande ONNX, absent des images officielles |
| `HINDSIGHT_API_RERANKER_PROVIDER` / `…_LOCAL_MODEL` | `local` / `hindsight-ai/hs-rerank-1` | Reclassement multilingue, français compris |
| `HINDSIGHT_API_TEXT_SEARCH_EXTENSION` / `…_NATIVE_LANGUAGE` | `native` / `french` | Recherche par mots-clés adaptée au français (à fixer avant toute donnée) |
| `HINDSIGHT_API_TENANT_EXTENSION` / `…_TENANT_API_KEY` | extension `ApiKeyTenantExtension` / `${HINDSIGHT_API_KEY}` | L'API exige une clé (`Authorization: Bearer`), même sur le réseau interne |
| `HINDSIGHT_API_WORKER_ID` | `mon-prof-1` | Identifiant stable : les tâches en attente survivent à un redémarrage |

- Le modèle d'embeddings se choisit **avant** de stocker quoi que ce soit (en changer demande `hindsight-admin reembed`).
- L'API de Hindsight (port 8888) reste **interne** au réseau Docker, jamais exposée sur Internet. L'image utilisée n'a pas d'interface d'administration.

## Mémoire structurée (PostgreSQL)

- Table `mastery` : une ligne par enfant, année scolaire et objectif pratiqué (« non vue » = pas de ligne). Les exercices gardent leur année scolaire (`exercises.school_year_id`).
- Répétition espacée avec **FSRS** (bibliothèque `ts-fsrs` 5.4.2, MIT ; la version 6 demande Node 24) : rétention visée 90 %, intervalle de 365 jours au plus, sans étapes en minutes (une révision par jour).
- **Une révision par objectif et par jour** : le premier exercice de la journée sur une notion mesure ce que l'enfant a retenu ; les suivants, le même jour, sont de la pratique. Note : juste du premier coup, « Good » ; juste au deuxième essai, « Hard » ; sinon (ratée, ou réussie avec des indices), « Again ». Une question de mini-examen compte comme un exercice.
- Chaque ligne est **recalculée en rejouant toutes les réponses de l'année** sur l'objectif (`replayMastery`, `packages/tutor/src/mastery.ts`) : après chaque réponse vérifiée, au début de chaque séance et au démarrage du serveur. Le résultat ne dépend pas de l'ordre des enregistrements et se corrige tout seul.
- Niveaux montrés au parent (Suivi) et utilisés par le prof, selon la stabilité FSRS (jours avant que la probabilité de s'en souvenir passe sous 90 %) :

| Niveau | Règle |
|---|---|
| Non vue | Aucune réponse cette année |
| En apprentissage | Stabilité de moins de 4 jours |
| En consolidation | De 4 à 20 jours |
| Maîtrisée | 21 jours ou plus |
| À revoir | Déjà consolidée (4 jours ou plus), révision due |

- **Révisions dues** : les objectifs offerts dont la révision est due, les plus en retard d'abord (5 au plus), dans le contexte du prof (« Où il en est ») et parmi les propositions du choix du jour (« Une petite révision »).
- **Forces et difficultés** (2 décembre 2026, `packages/tutor/src/learner.ts`) : à partir des réponses vérifiées des 30 derniers jours et de la maîtrise, le code repère ce qui est difficile (au moins 3 exercices et moins de la moitié du premier coup, ou une notion oubliée deux fois) et ce qu'il réussit bien (80 % du premier coup, ou consolidée). Le prof s'en sert pour proposer le choix du jour ; ce n'est jamais l'IA qui en décide.
- **Ce qu'il dit de l'école** (table `school_notes`) : ce qu'il fait en classe et ce qui est difficile pour lui, demandé à l'ouverture de la séance. C'est sa parole, à côté de la maîtrise calculée : les deux sont montrées au prof, séparément.
- **Réchauffement** : d'abord les révisions dues réussies la dernière fois (un succès rapide, au niveau 1), puis, pour compléter, les objectifs réussis du premier coup un autre jour.
- **Faits de progrès** : le code compare les résultats dans le temps (avant / maintenant, premières réussites, séries, jours de pratique) et, depuis la phase 5, les notions qui montent de niveau aujourd'hui (« « Tables » est passée de « en apprentissage » à « en consolidation » aujourd'hui »). Le prof ne cite aucun progrès qui ne vient pas de là.

## Contrôle par le parent

Espace parent → « Mémoire » (`/parent/enfants/<id>/memoire`) :

- Les résumés (modèles mentaux) de chaque banque, avec leur date de mise à jour, et un bouton « Refaire les résumés ».
- Les souvenirs de chaque banque (les 60 plus récents), chacun avec « Retirer » : le souvenir est retiré (état `invalidated` chez Hindsight, archivé, donc récupérable par l'administrateur).
- « Une note pour le prof » (ex. « Il a eu une journée difficile à l'école aujourd'hui »), envoyée à la banque profil. Si Hindsight n'a pas sa connexion ChatGPT, la page le dit.

Espace parent → « Suivi » : la maîtrise des notions (niveau, réponses justes, dernière pratique, prochaine révision).

Supprimer le profil d'un enfant supprime aussi **toutes ses banques** (`DELETE /v1/default/banks/{bank_id}`, définitif), avant la base : si Hindsight ne répond pas, rien n'est supprimé. Détails : [comptes-securite.md](comptes-securite.md#supprimer-un-profil).

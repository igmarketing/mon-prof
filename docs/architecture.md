# Architecture

Ce document décrit les composants de Mon Prof, comment ils communiquent et les décisions techniques prises. Les détails par domaine sont dans les autres fichiers de `docs/`.

## Vue d'ensemble

```mermaid
flowchart LR
  subgraph Laptop["Laptop de l'enfant (navigateur)"]
    UI["Interface enfant<br/>React"]
    AV["Prof illustré<br/>images superposées, HTML/CSS"]
    MIC["Micro<br/>(appuyer pour parler)"]
  end
  subgraph VPS["VPS (Coolify, Docker)"]
    WEB["web : Next.js<br/>UI + API + orchestrateur du prof"]
    PG[("PostgreSQL + pgvector")]
    HS["Hindsight<br/>mémoire narrative"]
    SP["speech : Python<br/>Whisper (STT) + Pocket TTS (secours)"]
  end
  OAI["OpenAI Responses API<br/>forfait ChatGPT (Sign in with ChatGPT)"]
  AZ["Azure Speech F0<br/>voix fr-CA"]

  UI <-->|SSE + POST| WEB
  MIC --> UI
  UI --- AV
  WEB --> SP
  WEB <--> PG
  WEB <--> HS
  HS --> PG
  HS --> OAI
  WEB --> OAI
  WEB --> AZ
```

| Composant | Rôle | Techno |
|---|---|---|
| `web` | Interface enfant, interface parent (admin), API, orchestrateur du prof, appels IA et voix | Next.js (App Router), React, TypeScript |
| `postgres` | Données de l'app (comptes, profils, programme, progression, séances) + base séparée pour Hindsight | PostgreSQL + extension pgvector |
| `hindsight` | Mémoire narrative évolutive par enfant et par année (phase 5) | Image Docker officielle `hindsight-api` 1.3.0 |
| `speech` | Reconnaissance de la voix de l'enfant (Whisper) et voix de secours (Pocket TTS) | Python, faster-whisper, Pocket TTS |
| Navigateur | Prof illustré animé (yeux, bouche, expressions), lecture audio, synchro des lèvres, micro | React, Web Audio |

Aucun composant n'a besoin d'une carte graphique : l'IA passe par le forfait ChatGPT, l'avatar est rendu sur le laptop.

## Déroulement d'un tour de parole

1. L'enfant appuie sur le bouton micro, parle, relâche. Le navigateur envoie l'audio à `web`.
2. `web` transmet l'audio à `speech` (Whisper) et reçoit le texte. Le texte s'affiche à l'écran ; l'enfant peut le corriger.
3. L'orchestrateur du prof construit la requête : personnalité du prof, profil de l'enfant, souvenirs (Hindsight), notion en cours (programme), plan de séance, règles TDAH, historique, outils disponibles.
4. La réponse d'OpenAI arrive en flux (streaming). Le texte est découpé en phrases.
5. Chaque phrase est envoyée à Azure (voix fr-CA). L'audio, les positions de bouche (visèmes) et les frontières de mots reviennent et sont relayés au navigateur.
6. Le navigateur joue l'audio, anime la bouche de l'avatar, surligne les mots affichés au fur et à mesure.
7. Si le prof appelle un outil (`afficher_visuel`, `proposer_exercice`, etc.), `web` valide les paramètres (Zod) et envoie l'élément à afficher sur le « tableau ».
8. La réponse de l'enfant (clic, texte, voix ou dessin) est **vérifiée par le code**, puis le résultat est renvoyé au prof.
9. Après chaque réponse vérifiée : mise à jour de la maîtrise de la notion (FSRS, PostgreSQL). En fin de séance : envoi de la séance à Hindsight (résumé du code et conversation), en arrière-plan (voir [memoire.md](memoire.md)).

### Transport

- Navigateur → serveur : requêtes `POST` (audio, réponses, actions).
- Serveur → navigateur : flux **SSE** (Server-Sent Events) qui transporte les deltas de texte, les références audio par phrase, les visèmes, les éléments du tableau et les changements d'état.
- Raison : les route handlers de Next.js gèrent bien le SSE sans serveur personnalisé ; on évite un serveur WebSocket à part. Si la latence l'exige plus tard, on pourra ajouter un serveur WebSocket dédié.
- Prototype (phase 1) : l'audio MP3 de chaque phrase voyage directement dans l'événement SSE `sentence` (base64, environ 25 Ko par phrase), avec ses visèmes et ses mots. Simple et assez rapide ; le cache audio (phase 4) pourra servir des URL à la place.

### Budget de latence (objectif)

| Étape | Cible |
|---|---|
| Whisper (énoncé de 3 à 8 s) | ≤ 2 s |
| Premier mot du modèle | variable selon l'effort de raisonnement |
| Première phrase synthétisée par Azure | ≤ 0,5 s |

L'effort de raisonnement par défaut est « high ». Il augmente le délai avant la première phrase. C'est pour ça que le modèle et l'effort se règlent **par type de tâche** (voir [ia-modeles.md](ia-modeles.md)). Pendant l'attente, l'avatar joue une animation de réflexion. Il ne reste jamais figé.

## Structure du dépôt (prévue)

```
mon-prof/
├── apps/
│   └── web/                  # Next.js : UI enfant, UI parent, API, orchestrateur
├── packages/
│   ├── tutor/                # Orchestration du prof : prompts, outils, règles TDAH
│   ├── curriculum/           # Schéma, chargement et validation du programme
│   ├── visuals/              # Visuels (SVG, étapes) et manipulations au tableau (voir visuels-interactions.md)
│   ├── exercises/            # Générateurs d'exercices et vérification déterministe
│   └── db/                   # Schéma Drizzle, migrations
├── services/
│   └── speech/               # Python : Whisper (STT) + Pocket TTS (voix de secours)
├── curriculum/
│   └── qc/primaire/          # Données du programme par année (YAML) avec sources officielles
├── docker/                   # Dockerfiles et docker-compose
├── docs/                     # Cette documentation
├── CLAUDE.md
└── README.md
```

Gestionnaire de paquets : **pnpm** (workspaces). Node.js : version LTS active.

## Modèle de données (aperçu)

Schéma Drizzle dans [`packages/db/src/schema.ts`](../packages/db/src/schema.ts), migrations SQL dans `packages/db/drizzle` (appliquées au démarrage de `web`). Les tables marquées ✅ existent (phase 2, ou phase 4 pour les séances, les alertes et les examens) ; les autres viendront avec leur phase.

| Table | Contenu principal |
|---|---|
| `users` ✅ | Comptes parents (admin) : nom d'utilisateur (minuscules), hash Argon2id, rôle, mot de passe temporaire à changer |
| `install_tokens` ✅ | Empreinte du jeton d'installation, tant qu'aucun compte n'existe |
| `auth_sessions` ✅ | Sessions (jeton haché, expiration, dernière saisie du mot de passe pour le mode parent, profil enfant ouvert sur l'appareil) |
| `children` ✅ | Profil enfant : prénom, sexe, date de naissance, parcours (années reprises), TDAH, durée de séance et pauses, ce qui aide ou décourage, intérêts, prof choisi (`tutor_character`, parmi six), voix et accords (`tutor_avatar`) et nom du prof qui en découlent, NIP haché optionnel, préférences (JSON validé par Zod) |
| `school_years` ✅ | Une année scolaire d'un enfant : niveau (ex. 4e), année civile (2026-2027), version du programme par matière, active ou non (une seule active par enfant) |
| (pas de table du programme) | Les objectifs sont lus en mémoire depuis `curriculum/` au démarrage (`objectivesForGrade()`, données validées seulement) ; les tables gardent leurs identifiants (ex. `ma.arithmetique.sens-et-ecriture-des-nombres.B.3`). Les **thèmes de l'année** (regroupements pour l'enfant, par préfixes d'identifiants officiels) sont du code, testé contre les données (`themesForCatalog()`, voir [programme-scolaire.md](programme-scolaire.md#thèmes-de-lannée-pour-guider-lenfant)) |
| `mastery` ✅ | Maîtrise par enfant, année scolaire et objectif (phase 5) : état FSRS (échéance, stabilité, difficulté, répétitions, oublis), dernière note, réponses et réussites, dernière pratique. Recalculée par le code en rejouant les réponses vérifiées |
| `tutoring_sessions` ✅ | Séances : enfant, début, dernière activité, fin, état tenu par le code (JSON validé par Zod : détours, pauses, erreurs et réussites de suite, notion en cours, exercice en cours avec sa bonne réponse et, pour une dictée, le mot à dire ; plan de séance en 7 étapes, étoiles, défi éclair, météo de l'humeur et signaux de décrochage ; ouverture guidée et boutons au tableau avec ce que chacun veut dire). Phase 5 : la mémoire lue pour la séance (`memory`, JSON validé par Zod), et son envoi à Hindsight (`memory_retained_at`, `memory_attempts`) |
| `session_events` ✅ | Ce qui se passe pendant une séance, dans l'ordre : messages de l'enfant et du prof, outils exécutés, verdict du code pour chaque réponse (phase 5, sans la bonne réponse), observations pour la mémoire (exercices, réponses et indices viendront) |
| `parent_alerts` ✅ | Alertes au parent : sujet sensible, contenu inapproprié répété, notion d'examen sans objectif ; lue ou non |
| `exams` ✅ | Examens annoncés : matière, date, description, objectifs vérifiés, notions sans objectif (un par jour et par matière) |
| `exercises` ✅ | Exercices générés par le code (phase 4, étapes 2 et 3, mathématique et français) : année scolaire (phase 5), objectif, famille, niveau, graine, thème, énoncé et bonne réponse. La vérification se fait avec la réponse gardée dans l'état de la séance (les données de français peuvent changer entre deux versions du programme) |
| `mini_exams` ✅ | Mini-examens terminés (phase 4, étape 6) : enfant, séance, examen préparé s'il y en a un, objectifs, résultat de chaque question (JSON), réussites et total |
| `school_notes` ✅ | Ce que l'enfant dit de l'école, noté à l'ouverture guidée (2 décembre 2026, migration `0005`) : en classe en ce moment, difficile ou facile pour lui ; matière, thèmes de l'année, objectifs, ses mots, date. La plus récente par sorte et matière compte ; le parent peut en retirer une (« Suivi ») |
| `attempts` ✅ | Réponses de l'enfant, vérifiées par le code : juste ou non, numéro d'essai, pavé, écrit ou voix. Base des faits de progrès |
| `homework_uploads` | Photos de devoirs ou plans de travail, et notions extraites |
| `ai_task_settings` ✅ | Modèle, effort et mode Fast par tâche (`conversation`, `generation`, `correction`, `bilan`) |
| `app_settings` ✅ | Autres réglages globaux en JSON validé par Zod : voix (`voice`), reconnaissance vocale (`speech`) |

L'extension pgvector est offerte par l'image PostgreSQL, mais pas encore activée dans la base de l'app : aucune table n'en a besoin pour l'instant (Hindsight l'active dans sa propre base). Les tests utilisent PGlite (PostgreSQL en mémoire) avec les vraies migrations.

## Décisions techniques

| Sujet | Décision | Raison |
|---|---|---|
| Langage | TypeScript partout, sauf le service `speech` en Python | Un seul langage pour l'app ; Whisper et Pocket TTS sont en Python |
| Framework web | Next.js (App Router) | UI + API dans un seul service, streaming SSE natif |
| UI | Tailwind CSS, shadcn/ui (Radix), Motion, Lucide | Composants accessibles, design moderne, animations contrôlées |
| Base de données | PostgreSQL + pgvector, ORM Drizzle | Requis par Hindsight, migrations typées |
| Authentification | Implémentation maison minimale (Argon2id avec `@node-rs/argon2` + sessions en base), actions serveur de Next | Un ou deux comptes parents seulement, contrôle total, pas de dépendance lourde |
| IA | OpenAI Responses API avec les jetons « Sign in with ChatGPT » | Seul coût : le forfait ChatGPT Pro |
| Voix | Azure Speech (palier gratuit F0), voix fr-CA ; secours Pocket TTS | Vraies voix québécoises, gratuites |
| Reconnaissance vocale | **Azure fr-CA** (choix du parent, 1er décembre 2026) ; faster-whisper sur le VPS en relais automatique (`large-v3-turbo`) | Azure : plus rapide et entraîné sur le français du Canada, 5 h gratuites par mois, une requête à la fois. Whisper : gratuit et illimité, quand Azure refuse |
| Profs | Six illustrations en papier découpé générées avec Codex (portrait + 14 variantes de bouche et d'yeux), découpées par `tools/avatars/`, animées en HTML/CSS | Qualité d'un livre pour enfants, inatteignable en SVG fait main ; VRoid (manga) et MakeHuman (jeu vidéo) écartés par le parent ; aucune bibliothèque 3D à charger |
| Visuels | Composants SVG et HTML animés, générés par code à partir de spécifications JSON, pour toutes les matières | Exacts à 100 %, instantanés, gratuits |
| Mémoire | Hindsight (narratif) + PostgreSQL (maîtrise, révisions FSRS) | Hindsight gère l'évolution des souvenirs ; la maîtrise doit être calculée, pas devinée |
| Mot de passe oublié | Commande dans le conteneur (terminal Coolify), pas de courriel | Un ou deux comptes parents : un service de courriel ajouterait de la complexité pour rien |
| Tests | Vitest (unitaires), Playwright (bout en bout) | Standard de l'écosystème |

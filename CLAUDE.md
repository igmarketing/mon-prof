# CLAUDE.md : Mon Prof

Professeur virtuel propulsé par IA pour des enfants du primaire au **Québec**, **adapté au TDAH**. Un prof illustré (papier découpé) qui parle avec une voix québécoise explique, montre des exemples, fait faire des exercices et des mini-examens, et se souvient de chaque enfant. Utilisé sur un laptop, auto-hébergé sur un VPS (Coolify). Dépôt **public** sur GitHub.

Utilisateurs : les deux enfants du propriétaire (les deux ont un TDAH ; l'un est en 4e année avec des difficultés en français et en mathématique). Portée actuelle : **3e et 4e année, français et mathématique**. Français : **programme actualisé** (approuvé en 2026, obligatoire en 2027-2028). Mathématique : PFEQ + Progression des apprentissages en vigueur.

## Règles non négociables

1. **Programme officiel seulement.** Aucun objectif, mot de vocabulaire ou notion inventé. Chaque objectif vient d'un document du ministère de l'Éducation du Québec, avec la page. En cas de doute : demander, ne pas deviner. → [docs/programme-scolaire.md](docs/programme-scolaire.md)
2. **TDAH d'abord.** Toute fonctionnalité visible par un enfant respecte la liste de vérification de [docs/tdah-pedagogie.md](docs/tdah-pedagogie.md) : explications simples, un exemple avant chaque règle, une chose à la fois, rétroaction immédiate et jamais punitive. **Le prof guide, l'enfant choisit** : l'enfant n'a jamais à dire au prof quoi faire ; chaque question de choix a ses boutons, jamais de question ouverte (ouverture guidée, `packages/tutor/src/opening.ts`). **Le visuel d'abord** : l'enfant comprend très mal par le texte seul ; chaque explication a un visuel au tableau, le prof en crée un dès que l'enfant bloque ou le demande, et on en ajoute le plus possible, dans toutes les matières.
3. **Français québécois.** Interface et prof en français du Québec. Notation : virgule décimale (`3,5`), espace pour les milliers (`12 450`), argent `2,50 $`, monnaie canadienne (pas de pièce de 1 ¢), `14 h 30`. Vocabulaire scolaire québécois (« 4e année », « 2e cycle », « plan de travail »). Jamais de termes propres à la France (CE2, CM1, euros, « collège » pour le secondaire, « petit-déjeuner » pour « déjeuner »).
4. **Les maths sont calculées par le code.** Le modèle choisit les paramètres d'un exercice ; le code calcule la réponse et vérifie celle de l'enfant.
5. **Les visuels sont dessinés par code** (composants SVG ou HTML animés, à partir de spécifications JSON validées), en mathématique comme en français. Pas de génération d'images par IA. **Seule exception : les illustrations des six profs**, générées avec Codex puis découpées et animées par le code. → [docs/visuels-interactions.md](docs/visuels-interactions.md), [docs/voix-avatar.md](docs/voix-avatar.md#les-profs-illustrés)
6. **Dépôt public.** Jamais de secrets (clés, jetons, identifiants ChatGPT, `.env`) ni de données d'enfants (profils, conversations, photos, voix) dans le dépôt ou les journaux.
7. **Contraintes de « Sign in with ChatGPT »** pour tout appel au modèle : `POST /v1/responses` avec `store: false` et `stream: true` ; jamais `temperature`, `max_output_tokens`, `top_p`, `previous_response_id`, `metadata`, `user` ni les autres champs refusés ; pas de rôle `system` (utiliser `instructions` ou `developer`). → [docs/ia-modeles.md](docs/ia-modeles.md)
8. **Jamais d'identifiant de modèle codé en dur.** Le modèle et l'effort de raisonnement viennent des réglages par tâche (`conversation`, `generation`, `correction`, `bilan`), modifiables par l'admin. Défaut : GPT-6.1 Terra, effort `high`.
9. **Mémoire** : Hindsight pour le narratif (banque `profil` permanente + une banque par année scolaire) ; PostgreSQL pour la maîtrise des objectifs (FSRS). La maîtrise n'est jamais déduite par l'IA. → [docs/memoire.md](docs/memoire.md)
10. **Le prof ne mentionne jamais** un redoublement, l'âge ou une comparaison avec d'autres enfants, et ne dit jamais « c'est facile ».
11. **Le prof est attachant et garde le cap.** Personnalité chaleureuse et patiente, encouragements précis et sincères ; un détour hors sujet est accueilli brièvement, puis il ramène l'enfant au travail sans gronder ; il n'aide à rien d'autre que l'école. Les progrès qu'il cite viennent du code, jamais de l'imagination du modèle. → [docs/prof-personnalite.md](docs/prof-personnalite.md)

## Stack

- **web** : Next.js (App Router), React, TypeScript strict, Tailwind CSS, shadcn/ui, Motion, Lucide, Drizzle ORM, Zod.
- **Profs** : six illustrations en papier découpé (générées avec Codex, retouchées en variantes de bouche et d'yeux), découpées par `tools/avatars/` (Blender + numpy) et animées en HTML/CSS (`PuppetProf`, `PuppetStage`). L'enfant choisit son prof ; chaque prof a son nom.
- **Voix** : Azure Speech F0, voix fr-CA standard (`fr-CA-SylvieNeural` pour la femme, `fr-CA-ThierryNeural` pour l'homme ; voix HD possibles en réglage) ; secours Pocket TTS. La voix est un réglage, jamais codée en dur.
- **Reconnaissance vocale** : faster-whisper (service Python `speech`).
- **Données** : PostgreSQL + pgvector ; Hindsight (Docker) avec le fournisseur `chatgpt`.
- **Pas de service de courriel** : mot de passe oublié = commande `pnpm admin:reset-password` dans le conteneur.
- **Tests** : Vitest, Playwright. **Paquets** : pnpm (workspaces). **Déploiement** : Docker Compose sur Coolify.

Détails et raisons : [docs/architecture.md](docs/architecture.md).

## Structure du dépôt

```
apps/web/            Next.js : UI enfant, UI parent, API, orchestrateur
packages/tutor/      Prompts, outils, règles TDAH du prof
packages/curriculum/ Schéma et chargement du programme
packages/visuals/    Visuels et interactions pédagogiques (maths et français)
packages/exercises/  Générateurs d'exercices, vérification des réponses
packages/db/         Schéma Drizzle, migrations
services/speech/     Python : Whisper + Pocket TTS
curriculum/          Données du programme (YAML) + sources.yaml
docker/              Dockerfiles, docker-compose
docs/                Documentation de conception
tools/avatars/       Découpe des illustrations des profs (Blender + numpy)
```

## Commandes

Disponibles (à la racine) :

- `pnpm dev` : serveur de développement sur <http://127.0.0.1:3000> (prototype : `/proto`, connexion requise). Au premier lancement, le jeton d'installation s'affiche dans le terminal.
- `pnpm db:up` / `pnpm db:down` : PostgreSQL de développement dans Docker (lit `.env`) ; `pnpm db:migrate` ; `pnpm db:generate` après un changement de `packages/db/src/schema.ts`
- `pnpm memory:up` : Hindsight de développement (mémoire narrative, `HINDSIGHT_API_KEY` dans `.env`) ; `pnpm memory:login` : sa connexion au forfait ChatGPT, séparée de celle de l'app (`--out <fichier>` pour le VPS)
- `pnpm admin:reset-password <utilisateur>` : mot de passe temporaire, sans courriel (aussi dans le conteneur `web`)
- `pnpm test` : tests unitaires (Vitest ; base PGlite en mémoire pour les tests qui touchent PostgreSQL)
- `pnpm lint` et `pnpm typecheck`
- `pnpm chatgpt:login` : connexion au forfait ChatGPT (sur un laptop) ; `--out <fichier> --host-id <urn>` pour le VPS
- `pnpm chatgpt:check` : modèles offerts, appel en streaming, délai (`--model`, `--effort`, `--tier priority` pour le mode Fast, `--runs 5` pour une médiane, `--image`, `--refresh`)
- `pnpm tts:check` : synthèse Azure avec visèmes et mots (`--voice`, `--rate`, `--text`)
- `pnpm tutor:eval` : scénarios d'essai du prof contre le vrai modèle, règles vérifiées par le code (`--only <ids>`, `--ton` pour la note du ton, `--voix` pour le délai avec la synthèse, `--runs 3`)
- `pnpm curriculum:validate` : validation des données du programme (`curriculum/`) et, si les PDF sont dans `curriculum/pdf/`, de leur empreinte
- Whisper : `docker build -f docker/speech.Dockerfile -t mon-prof-speech services/speech`, puis `docker run --rm -p 127.0.0.1:8100:8100 -v mon-prof-whisper-models:/models mon-prof-speech`

Prévues :

- `pnpm test:e2e` : tests de bout en bout (Playwright)

Next.js 16 : lire `apps/web/node_modules/next/dist/docs/` avant d'écrire du code Next (API différentes ; « middleware » s'appelle maintenant `proxy`).

## Conventions

- **Code** (identifiants, noms de fichiers, commits) en anglais. **Interface, textes du prof, documentation et commentaires** en français québécois.
- TypeScript strict, pas de `any`. Toute donnée externe (réponse du modèle, appel d'outil, fichier YAML, formulaire) est validée par Zod.
- Composants accessibles (clavier, focus visible, ARIA) ; respecter `prefers-reduced-motion` et le mode calme.
- Les textes destinés à l'enfant sont courts (15 mots maximum par phrase) et accordés selon le sexe de l'enfant.
- Une décision de conception qui change → mettre à jour le fichier concerné dans `docs/` dans le même changement.
- Tester en priorité : vérification des réponses, générateurs d'exercices, validation du programme, authentification.

## Documentation

| Fichier | Sujet |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Composants, flux, modèle de données, décisions |
| [docs/tdah-pedagogie.md](docs/tdah-pedagogie.md) | Pédagogie TDAH, structure de séance, langage du prof |
| [docs/prof-personnalite.md](docs/prof-personnalite.md) | Rôle et personnalité du prof, consignes en couches, encouragements, recentrage, décrochage |
| [docs/design-ui.md](docs/design-ui.md) | Interface, système visuel, écrans |
| [docs/visuels-interactions.md](docs/visuels-interactions.md) | Catalogue des visuels et interactions (maths et français) |
| [docs/ia-modeles.md](docs/ia-modeles.md) | Connexion ChatGPT, modèles par tâche, outils, garde-fous |
| [docs/voix-avatar.md](docs/voix-avatar.md) | Voix fr-CA, Whisper, profs illustrés, synchro des lèvres, expressions |
| [docs/memoire.md](docs/memoire.md) | Hindsight, banques, maîtrise FSRS |
| [docs/programme-scolaire.md](docs/programme-scolaire.md) | Sources officielles, format, thèmes de l'année, ajout d'une année ou d'une matière |
| [docs/comptes-securite.md](docs/comptes-securite.md) | Installation, comptes, profils enfants, secrets |
| [docs/deploiement.md](docs/deploiement.md) | Coolify, services, variables, connexions |
| [docs/feuille-de-route.md](docs/feuille-de-route.md) | Phases et état d'avancement |

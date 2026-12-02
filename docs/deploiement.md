# Déploiement (VPS + Coolify)

## Serveur cible

- VPS : 12 vCPU AMD EPYC 9645, 31 Go de RAM, environ 750 Go libres, **sans carte graphique**.
- Coolify installé ; déploiement en **Docker Compose** depuis le dépôt GitHub public.
- Nom de domaine avec **HTTPS** (certificat géré par Coolify). Obligatoire : le navigateur refuse l'accès au micro sans HTTPS.

## Services

| Service | Image | Mémoire estimée | Exposé sur Internet |
|---|---|---|---|
| `web` | Construite depuis `docker/web.Dockerfile` | 0,5 à 1 Go | Oui (via le proxy de Coolify) |
| `postgres` | `pgvector/pgvector:0.8.2-pg17` | 1 à 2 Go | Non |
| `hindsight-db` | `pgvector/pgvector:0.8.2-pg17` (crée la base `hindsight` et pgvector, puis s'arrête) | — | Non |
| `hindsight` | `ghcr.io/vectorize-io/hindsight-api:1.3.0` (API seulement, modèles d'embeddings et de reclassement sur le processeur ; image de 6,4 Go) | 2,4 Go mesurés au repos | Non |
| `speech` | Construite depuis `docker/speech.Dockerfile` (contexte `services/speech`) | 2 à 4 Go selon le modèle Whisper | Non |

Total estimé : moins de 10 Go de RAM. Le VPS a une large marge.

Toutes les images sont **épinglées à une version précise** (jamais `latest` en production).

Fichiers : [`docker/docker-compose.yml`](../docker/docker-compose.yml) (`web`, `postgres`, `hindsight-db`, `hindsight`, `speech`) et [`docker/web.Dockerfile`](../docker/web.Dockerfile). L'image `web` garde l'espace de travail complet pour que `pnpm admin:reset-password` fonctionne dans le conteneur ; elle tourne avec l'utilisateur `node` et se vérifie par `/api/sante` (app et base).

En développement, [`docker/docker-compose.dev.yml`](../docker/docker-compose.dev.yml) lance PostgreSQL sur 127.0.0.1 (`pnpm db:up`) ; Hindsight s'ajoute avec `pnpm memory:up` (profil `memoire`, port 8888 sur 127.0.0.1, `HINDSIGHT_API_KEY` dans `.env`), puis `pnpm memory:login`. Dans `.env` de l'app : `HINDSIGHT_URL=http://127.0.0.1:8888` et la même `HINDSIGHT_API_KEY`. Sans `HINDSIGHT_URL`, le prof travaille sans mémoire narrative.

## Volumes

| Volume | Contenu |
|---|---|
| `pgdata` | Données PostgreSQL (app + Hindsight) |
| `app-data` | Identifiants ChatGPT de l'app (`0600`), photos de devoirs, cache audio |
| `hindsight-data` | Monté sur `/home/hindsight/.cache` : identifiants ChatGPT de Hindsight (`chatgpt/`), modèles téléchargés (`huggingface/`) |
| `speech-models` | Modèles Whisper et Pocket TTS, voix de référence privées |

## Variables d'environnement

| Variable | Service | Rôle |
|---|---|---|
| `POSTGRES_PASSWORD` | postgres, web | Mot de passe de la base (lettres et chiffres seulement : il entre dans `DATABASE_URL`) |
| `DATABASE_URL` | web | Connexion PostgreSQL (construite par le compose à partir de `POSTGRES_PASSWORD`) |
| `DB_MIGRATIONS_DIR` | web | Facultatif ; par défaut `packages/db/drizzle` |
| `CURRICULUM_DIR` | web | Facultatif ; par défaut `curriculum/` à la racine du dépôt |
| `TUTOR_CONSIGNES_DIR` | web | Facultatif ; par défaut `packages/tutor/consignes` |
| `APP_URL` | web | URL publique de l'app |
| `APP_DATA_DIR` | web | Dossier du volume `app-data` |
| `AZURE_SPEECH_KEY` | web | Clé Azure Speech (palier F0) |
| `AZURE_SPEECH_REGION` | web | Région de la ressource Azure |
| `HINDSIGHT_URL` | web | URL interne de Hindsight (`http://hindsight:8888` dans le compose) ; absente = pas de mémoire narrative |
| `HINDSIGHT_API_KEY` | web, hindsight | Clé de l'API de Hindsight (longue chaîne au hasard, lettres et chiffres) ; obligatoire en production |
| `HINDSIGHT_LLM_MODEL` | hindsight | Facultatif : modèle de la mémoire (défaut `gpt-6.1-terra`) |
| `HINDSIGHT_LLM_EFFORT` | hindsight | Facultatif : effort de raisonnement de la mémoire (défaut `high`) |
| `SPEECH_URL` | web | URL interne du service `speech` (ex. `http://speech:8100`) |
| `CHATGPT_CREDENTIALS_FILE` | web | Facultatif ; par défaut `$APP_DATA_DIR/chatgpt/credentials.json` |
| `HINDSIGHT_API_*` | hindsight | Voir [memoire.md](memoire.md) |
| `WHISPER_MODEL` | speech | Modèle chargé au démarrage (défaut `large-v3-turbo`) |
| `WHISPER_ALLOWED_MODELS` | speech | Modèles que le parent peut choisir (défaut `small,medium,large-v3-turbo`) |
| `WHISPER_COMPUTE_TYPE` | speech | Défaut `int8` |
| `WHISPER_BEAM_SIZE` | speech | Défaut `1` (le plus rapide) |

Le fichier [`.env.example`](../.env.example) documente ces variables, sans aucune valeur secrète.

## Mise en place, étape par étape

### 1. Azure Speech (voix)

1. Créer un compte Azure (pays : Canada), puis une ressource **Speech services** au palier **Free F0**. Pas « Azure AI services » (multiservice) ni « Azure AI Foundry » : ils n'ont pas de palier gratuit.
2. Région : **Canada Central** (`canadacentral`). Elle offre les voix fr-CA standard et HD.
3. Copier la clé et la région dans les variables `AZURE_SPEECH_KEY` et `AZURE_SPEECH_REGION` (fichier `.env` local, ignoré par git, et variables Coolify).
4. Compte d'essai gratuit : avant la fin des 30 jours, passer au paiement à l'utilisation, sinon l'abonnement est désactivé. La ressource F0 reste gratuite.

### 2. Déploiement dans Coolify

1. Nouvelle ressource « Docker Compose » pointant sur le dépôt GitHub public. **Base directory : `/docker`**, **Docker Compose location : `/docker-compose.yml`**. Coolify lance Compose dans le dossier de base : avec `/`, le `context: ..` du service `web` sortirait du dépôt et le déploiement échoue. N'importer aucune variable de `.env.example` (son `DATABASE_URL` vise le laptop) : le compose construit lui-même l'adresse de la base.
2. Renseigner les variables d'environnement : `POSTGRES_PASSWORD`, `APP_URL`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `HINDSIGHT_API_KEY`.
3. Associer le domaine au service `web` (port 3000), et à lui seul. Pour une app privée d'enfants, le marquer non indexable.
4. Déployer. Au démarrage, `web` applique les migrations ; s'il n'y arrive pas (base injoignable), il s'arrête et Coolify le relance.

### 3. Création du compte administrateur

1. Ouvrir les journaux du service `web` dans Coolify et copier le **jeton d'installation**. Un nouveau jeton est créé à chaque démarrage tant qu'aucun compte n'existe : prendre le dernier.
2. Aller sur l'URL de l'app : la page `/installation` s'affiche.
3. Créer le compte (voir [comptes-securite.md](comptes-securite.md)).

### 4. Connexion ChatGPT de l'app

La connexion OAuth revient vers `127.0.0.1`, donc elle doit se faire sur un ordinateur avec un navigateur. La connexion sur le laptop est confirmée au prototype (1er décembre 2026). Procédure pour le VPS :

1. Le VPS crée son propre identifiant d'hôte au premier démarrage (`app-data/chatgpt/host.json`, forme `urn:uuid:…`). L'espace parent l'affiche. **On ne copie jamais celui du laptop.**
2. Sur le laptop : `pnpm chatgpt:login --fresh --out vps-credentials.json --host-id <identifiant du VPS>`. Le navigateur s'ouvre, on se connecte avec le compte ChatGPT Pro. Le script vérifie le jeton d'identité et la permission `chatgpt.tokens.use.direct`.
3. Dans l'espace parent, page « Connexion ChatGPT » (`/parent/chatgpt`), téléverser ce fichier. La page refuse un fichier créé pour un autre hôte, sans jeton de renouvellement ou sans la permission `chatgpt.tokens.use.direct`, puis fait un essai (liste des modèles). Le serveur le range dans `app-data/chatgpt/credentials.json` avec les permissions `0600`, puis s'occupe lui-même des renouvellements.
4. Supprimer `vps-credentials.json` du laptop : les jetons de renouvellement sont à usage unique, deux machines ne doivent jamais renouveler les mêmes.

Pour reconnecter le VPS plus tard (jetons refusés), refaire les étapes 2 à 4 sans `--fresh` en partant du fichier existant, pour garder le même identifiant client.

### 5. Connexion ChatGPT de Hindsight

Connexion **séparée** de celle de l'app (les jetons de renouvellement tournent : deux services ne partagent jamais le même fichier). Le rappel OAuth de Hindsight écoute sur `127.0.0.1:1455` **dans le processus qui fait la connexion** : elle se fait donc sur le laptop, avec le CLI officiel (`hindsight-admin`, paquet Python `hindsight-api-slim`, lancé par `uvx`), jamais dans le conteneur.

Sur le laptop (développement) : `pnpm memory:up`, puis `pnpm memory:login`. Le navigateur s'ouvre ; après la connexion, le script installe les identifiants dans le conteneur `mon-prof-dev-hindsight-1`, le redémarre, et efface la copie du laptop.

Pour le VPS :

1. Sur le laptop : `pnpm memory:login --out hindsight-vps.json` (connexion, puis fichier d'identifiants ; la copie de travail du laptop est effacée).
2. Terminal Coolify du service `hindsight` : `cat > /tmp/chatgpt.json`, coller le contenu du fichier, Entrée puis Ctrl-D ; ensuite `hindsight-admin chatgpt login --from-file /tmp/chatgpt.json && rm /tmp/chatgpt.json`.
3. Redémarrer le service `hindsight` dans Coolify : Hindsight vérifie sa connexion au démarrage. `hindsight-admin chatgpt status` affiche le compte et l'expiration (sans les jetons).
4. Effacer `hindsight-vps.json` du laptop.

Tant que Hindsight n'a pas sa connexion, l'app fonctionne : les séances terminées attendent et partent dès qu'il est prêt (voir [memoire.md](memoire.md)).

### Mot de passe oublié

Terminal Coolify du service `web` : `pnpm admin:reset-password <nom_utilisateur>` (voir [comptes-securite.md](comptes-securite.md)).

## Sauvegardes

- Sauvegarde quotidienne de PostgreSQL avec la fonction de sauvegarde planifiée de Coolify (vers un stockage S3 compatible si disponible).
- Sauvegarde du volume `app-data` (identifiants, photos) et des voix de référence.
- Test de restauration au moins une fois avant l'utilisation réelle par les enfants.

## Mises à jour

- Les migrations de base de données s'appliquent au démarrage du service `web` (Drizzle, dossier `packages/db/drizzle`). Nouvelle migration : modifier `packages/db/src/schema.ts`, puis `pnpm db:generate`.
- Mettre à jour Hindsight : changer la version épinglée (dans les deux fichiers compose et dans `apps/web/scripts/memory-login.ts`), lire les notes de version, sauvegarder avant. Le client de l'app suit l'API 1.3 : vérifier ses routes contre `/openapi.json` du nouveau serveur.

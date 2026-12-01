# Déploiement (VPS + Coolify)

## Serveur cible

- VPS : 12 vCPU AMD EPYC 9645, 31 Go de RAM, environ 750 Go libres, **sans carte graphique**.
- Coolify installé ; déploiement en **Docker Compose** depuis le dépôt GitHub public.
- Nom de domaine avec **HTTPS** (certificat géré par Coolify). Obligatoire : le navigateur refuse l'accès au micro sans HTTPS.

## Services

| Service | Image | Mémoire estimée | Exposé sur Internet |
|---|---|---|---|
| `web` | Construite depuis `docker/web.Dockerfile` | 0,5 à 1 Go | Oui (via le proxy de Coolify) |
| `postgres` | `pgvector/pgvector` (version épinglée) | 1 à 2 Go | Non |
| `hindsight` | `ghcr.io/vectorize-io/hindsight` (version épinglée, image complète) | 1,5 à 2 Go | Non |
| `speech` | Construite depuis `docker/speech.Dockerfile` (contexte `services/speech`) | 2 à 4 Go selon le modèle Whisper | Non |

Total estimé : moins de 10 Go de RAM. Le VPS a une large marge.

Toutes les images sont **épinglées à une version précise** (jamais `latest` en production).

## Volumes

| Volume | Contenu |
|---|---|
| `pgdata` | Données PostgreSQL (app + Hindsight) |
| `app-data` | Identifiants ChatGPT de l'app (`0600`), photos de devoirs, cache audio |
| `hindsight-data` | Identifiants ChatGPT de Hindsight, modèles téléchargés |
| `speech-models` | Modèles Whisper et Pocket TTS, voix de référence privées |

## Variables d'environnement

| Variable | Service | Rôle |
|---|---|---|
| `DATABASE_URL` | web | Connexion PostgreSQL |
| `APP_URL` | web | URL publique de l'app |
| `APP_DATA_DIR` | web | Dossier du volume `app-data` |
| `AZURE_SPEECH_KEY` | web | Clé Azure Speech (palier F0) |
| `AZURE_SPEECH_REGION` | web | Région de la ressource Azure |
| `HINDSIGHT_URL` | web | URL interne de Hindsight (ex. `http://hindsight:8888`) |
| `SPEECH_URL` | web | URL interne du service `speech` (ex. `http://speech:8100`) |
| `CHATGPT_CREDENTIALS_FILE` | web | Facultatif ; par défaut `$APP_DATA_DIR/chatgpt/credentials.json` |
| `PROTOTYPE_PASSWORD` | web | Prototype de la phase 1 seulement ; sans valeur, il est désactivé en production |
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

1. Nouvelle ressource « Docker Compose » pointant sur le dépôt GitHub public.
2. Renseigner les variables d'environnement.
3. Associer le domaine au service `web`.
4. Déployer.

### 3. Création du compte administrateur

1. Ouvrir les journaux du service `web` dans Coolify et copier le **jeton d'installation**.
2. Aller sur l'URL de l'app : la page `/installation` s'affiche.
3. Créer le compte (voir [comptes-securite.md](comptes-securite.md)).

### 4. Connexion ChatGPT de l'app

La connexion OAuth revient vers `127.0.0.1`, donc elle doit se faire sur un ordinateur avec un navigateur. La connexion sur le laptop est confirmée au prototype (1er décembre 2026). Procédure pour le VPS :

1. Le VPS crée son propre identifiant d'hôte au premier démarrage (`app-data/chatgpt/host.json`, forme `urn:uuid:…`). L'espace parent l'affiche. **On ne copie jamais celui du laptop.**
2. Sur le laptop : `pnpm chatgpt:login --fresh --out vps-credentials.json --host-id <identifiant du VPS>`. Le navigateur s'ouvre, on se connecte avec le compte ChatGPT Pro. Le script vérifie le jeton d'identité et la permission `chatgpt.tokens.use.direct`.
3. Dans l'espace parent, page « Connexion ChatGPT », téléverser ce fichier. Le serveur le range dans `app-data/chatgpt/credentials.json` avec les permissions `0600`, puis s'occupe lui-même des renouvellements.
4. Supprimer `vps-credentials.json` du laptop : les jetons de renouvellement sont à usage unique, deux machines ne doivent jamais renouveler les mêmes.

Pour reconnecter le VPS plus tard (jetons refusés), refaire les étapes 2 à 4 sans `--fresh` en partant du fichier existant, pour garder le même identifiant client.

### 5. Connexion ChatGPT de Hindsight

Connexion **séparée** de celle de l'app :

1. Sur le laptop : `hindsight-admin chatgpt login`, qui produit un fichier d'identifiants.
2. Copier ce fichier dans le conteneur `hindsight`, puis, depuis le terminal Coolify du conteneur : `hindsight-admin chatgpt login --from-file <fichier>`.
3. Sur le laptop : `hindsight-admin chatgpt logout --local-only`, puisque les jetons de renouvellement tournent.

### Mot de passe oublié

Terminal Coolify du service `web` : `pnpm admin:reset-password <nom_utilisateur>` (voir [comptes-securite.md](comptes-securite.md)).

## Sauvegardes

- Sauvegarde quotidienne de PostgreSQL avec la fonction de sauvegarde planifiée de Coolify (vers un stockage S3 compatible si disponible).
- Sauvegarde du volume `app-data` (identifiants, photos) et des voix de référence.
- Test de restauration au moins une fois avant l'utilisation réelle par les enfants.

## Mises à jour

- Les migrations de base de données s'appliquent au démarrage du service `web`.
- Mettre à jour Hindsight : changer la version épinglée, lire les notes de version, sauvegarder avant.

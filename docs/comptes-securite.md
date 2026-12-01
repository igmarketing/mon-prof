# Comptes, profils et sécurité

## Premier démarrage : création du compte administrateur

Au premier lancement, tant qu'aucun compte n'existe, toutes les pages redirigent vers `/installation`.

1. Au démarrage, si aucun compte n'existe, le serveur génère un **jeton d'installation** à usage unique et l'écrit dans les journaux du conteneur (visibles dans Coolify). Raison : l'app est sur Internet ; sans ce jeton, n'importe qui tombant sur la page avant le parent pourrait créer le compte.
2. La page `/installation` demande :
   - le jeton d'installation ;
   - le nom d'utilisateur ;
   - le mot de passe (12 caractères minimum) et sa confirmation.
3. La création se fait dans une transaction qui vérifie qu'aucun compte n'existe encore. Le jeton est ensuite invalidé.
4. Le parent est connecté et arrive à la création du premier profil enfant.

D'autres comptes parents pourront être ajoutés depuis l'espace parent.

## Authentification

- Mots de passe hachés avec **Argon2id**.
- Sessions : jeton aléatoire de 32 octets, stocké **haché** (SHA-256) en base. Cookie `httpOnly`, `Secure`, `SameSite=Lax`.
- Durée : 30 jours glissants sur l'appareil de l'enfant, pour qu'il n'ait pas à attendre le parent.
- **Mode parent protégé** : l'accès à l'espace parent redemande le mot de passe si la dernière authentification date de plus de 10 minutes.
- Limitation des tentatives sur la connexion, l'installation et la saisie du NIP.
- Protection CSRF sur toutes les actions qui modifient des données ; en-têtes de sécurité (CSP, etc.).

## Mode enfant

- Le parent se connecte une fois sur le laptop. L'app affiche ensuite le **choix du profil** (grandes cartes).
- **NIP à 4 chiffres optionnel** par enfant (pour que chaque enfant ouvre seulement son profil). Haché comme un mot de passe.
- Un enfant n'a pas accès à l'espace parent ni au profil de l'autre enfant.

## Profil d'un enfant

| Champ | Obligatoire | Utilité |
|---|---|---|
| Prénom | oui | Le prof l'appelle par son prénom |
| Sexe | oui | **Accords grammaticaux** du prof (« Tu es prêt / prête ? ») et pronoms |
| Date de naissance | oui | Âge pour adapter le ton et les exemples ; le prof souhaite bon anniversaire |
| Niveau et année scolaire | oui | Ex. 4e année, 2026-2027 ; détermine le programme (3e ou 4e année pour l'instant) |
| Parcours scolaire | non | Année(s) reprise(s). Le prof en tient compte pour la confiance en soi et la remédiation, **sans jamais en parler** à l'enfant |
| TDAH | oui (par défaut : oui) | Active les réglages ci-dessous |
| Durée de séance et fréquence des pauses | oui (valeurs par défaut) | Structure des séances |
| Ce qui l'aide / ce qui le décourage | non | Transmis au prof et à la mémoire |
| Intérêts | non | Exemples personnalisés (la mémoire les enrichit ensuite) |
| Avatar du prof | oui | **Femme ou homme**, choisi **par l'enfant** après avoir écouté les deux voix (voir [voix-avatar.md](voix-avatar.md)) |
| Nom du prof | oui | Choisi à la création, ne change plus ensuite (pour la relation) |
| NIP | non | Accès au profil |
| Préférences | non | Mode calme, vitesse de la voix, taille du texte, espacement des lettres |

Pourquoi un champ « parcours » plutôt que déduire de l'âge : l'âge seul ne dit pas pourquoi un enfant est dans un niveau donné. Le champ explicite évite que l'IA fasse des suppositions.

## Mot de passe oublié

Il n'y a **pas de service de courriel**. La réinitialisation se fait par une commande dans le conteneur `web`, depuis le terminal de Coolify :

```bash
pnpm admin:reset-password <nom_utilisateur>
```

- Elle génère un mot de passe temporaire, affiché une seule fois dans le terminal.
- Ce mot de passe doit être changé à la connexion suivante.
- Toutes les sessions existantes du compte sont fermées.

Raison : avec un ou deux comptes parents, un service de courriel ajouterait de la configuration et du code pour presque rien.

## Secrets et dépôt public

Le dépôt est **public** (exigence du programme « Sign in with ChatGPT »). Donc :

- **Jamais** de secret dans le dépôt : clés Azure, identifiants ChatGPT, fichiers `.env`.
- **Jamais** de données d'enfant dans le dépôt : profils, conversations, photos de devoirs, enregistrements de voix.
- Les secrets passent par les variables d'environnement de Coolify ; les identifiants ChatGPT sont des fichiers `0600` sur un volume privé.
- La clé Azure reste sur le serveur. Pour la reconnaissance vocale en direct, le navigateur reçoit seulement un jeton Azure de 10 minutes, remis à un utilisateur connecté.
- `.gitignore` exclut `.env*` (sauf `.env.example`), `data/`, `secrets/` et les fichiers d'identifiants.
- Les journaux ne contiennent ni jetons, ni mots de passe, ni contenu de conversation complet.

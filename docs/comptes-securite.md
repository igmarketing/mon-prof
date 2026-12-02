# Comptes, profils et sécurité

## Premier démarrage : création du compte administrateur

Au premier lancement, tant qu'aucun compte n'existe, toutes les pages redirigent vers `/installation`.

1. Au démarrage, si aucun compte n'existe, le serveur génère un **jeton d'installation** à usage unique et l'écrit dans les journaux du conteneur (visibles dans Coolify, ou dans le terminal de `pnpm dev`). Seule son empreinte SHA-256 est gardée en base (`install_tokens`) ; chaque démarrage remplace l'ancien jeton. Raison : l'app est sur Internet ; sans ce jeton, n'importe qui tombant sur la page avant le parent pourrait créer le compte.
2. La page `/installation` demande :
   - le jeton d'installation ;
   - le nom d'utilisateur ;
   - le mot de passe (12 caractères minimum) et sa confirmation.
3. La création se fait dans une transaction qui verrouille la table des comptes et vérifie qu'aucun compte n'existe encore. Le jeton est ensuite invalidé. Le nom d'utilisateur est gardé en minuscules (3 à 32 caractères : lettres sans accents, chiffres, `.`, `_`, `-`).
4. Le parent est connecté et arrive à la création du premier profil enfant.

D'autres comptes parents pourront être ajoutés depuis l'espace parent (pas encore d'écran : un seul compte pour l'instant).

## Authentification

- Mots de passe hachés avec **Argon2id** (19 Mio, 2 passes, 1 fil : recommandation de l'OWASP). Un compte inexistant prend le même temps de vérification, pour ne pas révéler les noms d'utilisateur.
- Sessions : jeton aléatoire de 32 octets, stocké **haché** (SHA-256) en base (`auth_sessions`). Témoin `monprof_session`, `httpOnly`, `Secure` (en production), `SameSite=Lax`.
- Durée : 30 jours glissants sur l'appareil de l'enfant, pour qu'il n'ait pas à attendre le parent. La base prolonge la session au plus une fois par jour ; le proxy prolonge le témoin à chaque page.
- **Mode parent protégé** : l'accès à l'espace parent redemande le mot de passe si la dernière authentification date de plus de 10 minutes. Ouvrir le profil d'un enfant, ou toucher « Quitter l'espace parent », le verrouille tout de suite.
- Limitation des tentatives (en mémoire, un seul conteneur) : connexion, 10 échecs par 15 minutes par adresse IP et par compte ; installation, 10 par 15 minutes par adresse IP ; mot de passe de l'espace parent, 5 par 15 minutes ; NIP, 5 par 5 minutes par enfant.
- Protection CSRF sur toutes les actions qui modifient des données : les actions serveur de Next comparent l'origine à l'hôte, et le proxy refuse les requêtes API (`POST`, `PUT`…) venant d'une autre origine. En-têtes de sécurité (CSP, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS en production) dans `next.config.ts`. La CSP permet aussi `wss://*.stt.speech.microsoft.com` : la reconnaissance Azure en direct s'ouvre depuis le navigateur, avec un jeton de 10 minutes (la clé reste sur le serveur).
- L'écran de séance de l'enfant (`/enfant`) exige une session et un profil d'enfant choisi ; il utilise les routes du prototype. Seuls le prénom, le nom et l'avatar du prof et le mode calme de l'enfant vont au navigateur.
- Le prototype (`/proto` et ses routes, dont `/api/prof/tour`) exige une session ; changer ses réglages exige l'espace parent déverrouillé. La page « Suivi » d'un enfant (alertes, examens) et ses actions exigent l'espace parent déverrouillé.
- Changer son mot de passe ferme les sessions des autres appareils.

## Mode enfant

- Le parent se connecte une fois sur le laptop. L'app affiche ensuite le **choix du profil** (grandes cartes).
- **NIP à 4 chiffres optionnel** par enfant (pour que chaque enfant ouvre seulement son profil). Haché comme un mot de passe (Argon2id). Saisie sur un grand pavé numérique ; message d'erreur doux (« Ce n'est pas le bon NIP. Essaie encore ! »).
- Un enfant n'a pas accès à l'espace parent ni au profil de l'autre enfant.

## Profil d'un enfant

| Champ | Obligatoire | Utilité |
|---|---|---|
| Prénom | oui | Le prof le salue par son prénom, puis lui dit « tu » ; il garde le prénom pour les moments qui comptent (voir [prof-personnalite.md](prof-personnalite.md)) |
| Sexe | oui | **Accords grammaticaux** du prof (« Tu es prêt / prête ? ») et pronoms |
| Date de naissance | oui | Âge pour adapter le ton et les exemples ; le prof souhaite bon anniversaire |
| Niveau et année scolaire | oui | Ex. 4e année, 2026-2027 ; détermine le programme (3e ou 4e année pour l'instant). Table `school_years` : une année active par enfant ; les années passées sont gardées |
| Parcours scolaire | non | Année(s) reprise(s). Le prof en tient compte pour la confiance en soi et la remédiation, **sans jamais en parler** à l'enfant |
| TDAH | oui (par défaut : oui) | Active les réglages ci-dessous |
| Durée de séance et fréquence des pauses | oui (valeurs par défaut) | Structure des séances ; la fréquence se compte en minutes de travail (l'accueil ne compte pas) |
| Pauses bouge | oui (cochée par défaut) | Décochée : séances sans pause bouge (colonne `move_breaks`, migration `0007`) |
| Ce qui l'aide / ce qui le décourage | non | Transmis au prof et à la mémoire |
| Intérêts | non | Exemples personnalisés (la mémoire les enrichit ensuite) |
| Prof | oui | Un des **six profs illustrés**, choisi **par l'enfant** après avoir vu leur portrait et écouté chacun se présenter (voir [voix-avatar.md](voix-avatar.md#les-six-profs)) |
| Nom du prof | — | Celui du prof choisi (Camille, Émilie, Rosalie, Félix, Olivier, Mathieu) ; le parent ne le saisit pas |
| NIP | non | Accès au profil |
| Préférences | non | Mode calme, vitesse de la voix, taille du texte, espacement des lettres |

Valeurs par défaut : TDAH oui, séance de 20 minutes, pause bouge toutes les 8 minutes de travail (la pause doit revenir avant la fin de la séance, sauf si les pauses sont désactivées). En base, le sexe est `female` ou `male`, le prof un des six identifiants (`tutor_character`), sa voix (`femme` ou `homme`) et son nom en découlent, le parcours une liste d'années reprises (0 = maternelle). Changer de prof dans l'écran de modification change aussi son nom : seulement si l'enfant le demande, pour que la relation se construise.

Pourquoi un champ « parcours » plutôt que déduire de l'âge : l'âge seul ne dit pas pourquoi un enfant est dans un niveau donné. Le champ explicite évite que l'IA fasse des suppositions.

### Supprimer un profil

Espace parent → « Supprimer » (au bas de « Modifier le profil », `/parent/enfants/<id>#supprimer`). Le parent ouvre la confirmation, puis écrit le prénom de l'enfant (majuscules et accents ne comptent pas). La suppression est **définitive** et efface tout ce qui touche l'enfant (`apps/web/src/server/children/delete.ts`) :

1. **La mémoire d'abord** : toutes ses banques Hindsight (profil, chaque année, et toute autre banque `enfant-<id>-…` trouvée dans la liste de Hindsight). Si Hindsight ne répond pas, **rien n'est supprimé** et la page le dit : on ne laisse jamais des souvenirs d'enfant sans profil.
2. **La base, en cascade** : années scolaires, séances et leurs événements, exercices et réponses, maîtrise, mini-examens, examens, notes d'école, alertes du parent. Le profil choisi dans une session de connexion est oublié.
3. Un second passage dans Hindsight, au cas où une séance s'y envoyait pendant la suppression.

Sans mémoire connectée (`HINDSIGHT_URL` absent), seule la base est effacée.

## Mot de passe oublié

Il n'y a **pas de service de courriel**. La réinitialisation se fait par une commande dans le conteneur `web`, depuis le terminal de Coolify :

```bash
pnpm admin:reset-password <nom_utilisateur>
```

- Elle génère un mot de passe temporaire (4 groupes de 4 caractères, ex. `k7mx-2qhd-v9tr-c4np`), affiché une seule fois dans le terminal.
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
- Les journaux ne contiennent ni jetons, ni mots de passe, ni données d'enfant. Les conversations avec le prof, les alertes au parent, les observations et les examens annoncés vont **en base seulement** (tables `session_events`, `parent_alerts`, `exams`) ; l'orchestrateur du prof n'écrit rien dans la console, et un test vérifie qu'un tour complet (outils et erreurs compris) n'y laisse aucune de ces données. Les photos envoyées au prof ne sont pas gardées.

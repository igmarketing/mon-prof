# Feuille de route

On commence par ce qui comporte le plus de risques techniques (connexion au forfait, voix, avatar), pour ne rien construire sur une base qui ne tiendrait pas.

## Phase 0 : Documentation ✅

Vision, architecture, pédagogie TDAH, design, et `CLAUDE.md`.

## Phase 1 : Prototype de validation

But : prouver que les trois briques risquées fonctionnent ensemble, dans une seule page.

- [x] Connexion « Sign in with ChatGPT » sur le laptop : jetons obtenus, renouvellement verrouillé, liste des modèles, appel au modèle en streaming (`pnpm chatgpt:login`, `pnpm chatgpt:check`).
- [ ] Transfert des identifiants vers le VPS (avec l'identifiant d'hôte du VPS) : page prête (espace parent → « Connexion ChatGPT », phase 2) ; reste à le faire une fois l'app déployée sur le VPS.
- [x] Image en entrée (photo d'un devoir) avec le modèle principal.
- [x] Compte Azure et ressource Speech F0 (`canadacentral`) ; voix choisies (`fr-CA-SylvieNeural`, `fr-CA-ThierryNeural`) ; visèmes et frontières de mots confirmés sur F0.
- [x] Azure fr-CA : Sylvie et Thierry, phrase par phrase, avec visèmes et frontières de mots, dans le prototype (`pnpm tts:check`).
- [x] Avatar VRM de test (VRoid) avec synchro des lèvres (visèmes, et repli sur le volume) : lèvres synchronisées avec la voix et les sous-titres, confirmé par le parent.
- [x] Reconnaissance vocale au micro : Whisper `small` comprenait mal les mots seuls (« carré » → « câlin »). Après essais, **Azure fr-CA est le moteur par défaut** (choix du parent) ; Whisper `large-v3-turbo` sert de relais automatique.
- [ ] Mesurer le relais Whisper sur le VPS avec une voix d'enfant (`bench.py`), pour confirmer le modèle `large-v3-turbo`.
- [x] Délai total d'un tour de parole à voix haute : 4,35 s au micro (Azure, effort `medium`, mode Fast), 2,0 s pour un tour écrit.
- [x] Dernier mot souvent perdu au micro (« ce qu'est un carré » → « ce qu'est un ») : corrigé par une fin d'écoute de 0,25 s après le relâchement et 0,5 s de silence ajouté pour Azure.
- [x] Reconnaissance Azure **en direct** : le texte s'affiche pendant que l'enfant parle ; délai ressenti ramené à 2,53 s (phrase de synthèse injectée comme micro).
- [x] Fin de phrase confirmée au vrai micro par le parent.
- [x] Début de phrase perdu ou mal compris au vrai micro (3 questions sur 5) : pré-écoute de 0,4 s, micro ouvert à l'avance, audio brut (sans filtre de bruit ni gain automatique du navigateur), meilleur passage à 16 kHz, et affichage du micro utilisé.
- [ ] Confirmer au vrai micro, avec la voix du parent puis d'un enfant, que le début de phrase est bien capté.

Critère de réussite : une conversation simple à voix haute avec l'avatar, jugée naturelle par le parent.

### Lancer l'app et le prototype (sur le laptop)

1. `pnpm install`, puis `.env` à la racine (voir `.env.example`) : clés Azure, `POSTGRES_PASSWORD` (lettres et chiffres) et `DATABASE_URL` avec ce même mot de passe.
2. `pnpm db:up` : PostgreSQL dans Docker, sur 127.0.0.1 seulement. Les migrations s'appliquent toutes seules au démarrage de l'app (ou `pnpm db:migrate`).
3. `pnpm chatgpt:login` (une seule fois), puis `pnpm chatgpt:check`.
4. Whisper : `docker build -f docker/speech.Dockerfile -t mon-prof-speech services/speech`, puis `docker run --rm -p 127.0.0.1:8100:8100 -v mon-prof-whisper-models:/models mon-prof-speech`.
5. `pnpm dev`. Au premier lancement, le terminal affiche un **jeton d'installation** : ouvrir <http://127.0.0.1:3000>, qui mène à `/installation`, et créer le compte du parent. Les réglages du prototype (`data/settings.json`) sont repris dans la base.
6. Prototype : espace parent → « Prototype de la phase 1 » (<http://127.0.0.1:3000/proto>, connexion requise). Choisir un fichier `.vrm` exporté de VRoid Studio (ou le déposer dans `apps/web/public/avatars/femme.vrm` et `homme.vrm`).

### Mesures (1er décembre 2026)

| Mesure | Résultat | Cible |
|---|---|---|
| Premier mot du modèle, GPT-6.1 Terra, effort high (phrase courte) | 1,4 à 2,3 s | variable |
| Même chose en mode Fast (médiane de 5 essais) | 1,1 s (réponse complète 1,4 s au lieu de 1,7 à 1,9 s) | variable |
| Synthèse Azure d'une phrase (standard, F0) | 0,2 à 0,5 s | ≤ 0,5 s |
| Première phrase prête côté serveur (modèle + voix) | 2,0 s | — |
| Tour écrit : envoi → début de la voix | 2,0 s (4,4 s au tout premier tour, compilation du mode développement) | — |
| Whisper `small` sur le laptop (voix adulte, 3,5 à 5,4 s d'audio) | 1,0 s, mais mots seuls mal compris | ≤ 2 s |
| Whisper `medium` / `large-v3-turbo` sur le laptop (énoncés courts) | 2,7 s / 4,1 s, justes | ≤ 2 s |
| Reconnaissance Azure fr-CA (énoncés courts) | 0,5 à 0,8 s, justes | ≤ 2 s |
| Tour au micro (Azure fr-CA, Terra effort `medium`, Fast, Sylvie) : reconnaissance d'une question | 1,43 s | ≤ 2 s |
| Même tour : premier mot du modèle | 2,28 s | — |
| Même tour : première phrase prête (modèle + voix) | 2,87 s | — |
| Même tour : envoi → début de la voix (délai ressenti) | 4,35 s | — |
| Azure **en direct**, même réglages, phrase de synthèse avec hésitation, bouton relâché 120 ms avant la fin de « carré » : relâchement → texte complet | 0,45 s, « carré » gardé | ≤ 2 s |
| Même tour : premier mot du modèle / première phrase prête | 1,45 s / 2,07 s | — |
| Même tour : relâchement → début de la voix (délai ressenti, fin d'écoute comprise) | 2,53 s | — |
| Image en entrée (photo de devoir de test) | Lue correctement | — |

Constats :

- Le modèle « GPT Terra 6.2 » n'existe pas sur le compte ; le parent a choisi **GPT-6.1 Terra** comme défaut (voir [ia-modeles.md](ia-modeles.md)).
- Les niveaux d'effort viennent du modèle (`low` à `ultra`) : la liste n'est pas codée en dur.
- PyAV 19 casse faster-whisper 1.2.1 : versions Python épinglées dans `services/speech/requirements.txt`.
- Au micro, la reconnaissance (l'audio partait seulement à la fin de l'enregistrement) et le premier mot du modèle faisaient l'essentiel du délai. La reconnaissance en direct règle la première partie.
- Dernier mot perdu : quand l'audio s'arrête en plein son, même 80 ms trop tôt, Azure jette la fin de la phrase. Essais avec des phrases de synthèse : avec 0,5 s de silence ajouté, tous les mots sont gardés. Les pauses pendant que l'enfant parle (essayé jusqu'à 3 s) ne font rien perdre ; Azure ajoute parfois un point à l'hésitation (« ce qu'est un? Carré. »).
- Début de phrase : avec une phrase de synthèse injectée comme micro, rien n'est perdu entre l'appui et la captation. Mais une phrase commencée avant l'appui perd ses premiers mots (0,3 s → « Que tu peux… », 0,4 s → « Tu peux… ») ; la pré-écoute les récupère. Les autres causes possibles au vrai micro (filtres du navigateur, micro Bluetooth) ne se testent qu'au vrai micro.
- Piste pour réduire encore le délai (phase 4) : synthétiser la première phrase dès une virgule quand elle est longue.

## Phase 2 : Socle

- [x] Monorepo pnpm (`apps/web`, `packages/db`), `docker/docker-compose.yml` (web, postgres, speech) et `docker/web.Dockerfile` : image construite et démarrée en local contre PostgreSQL (santé `/api/sante`, migrations, `pnpm admin:reset-password` dans le conteneur).
- [ ] Déploiement sur Coolify : à faire par le parent (voir « Reste pour Coolify » plus bas).
- [x] PostgreSQL (pgvector 0.8.2, PostgreSQL 17), Drizzle, migrations appliquées au démarrage.
- [x] Installation (jeton dans les journaux + compte admin), authentification (Argon2id, sessions de 30 jours glissants), mode parent protégé (mot de passe redemandé après 10 minutes).
- [x] Profils enfants (tous les champs), étape « Choisis ton prof » avec écoute des deux voix, nom du prof fixé à la création, NIP à 4 chiffres et pavé numérique.
- [x] Réglages IA par tâche (modèle, effort et mode Fast pris dans la liste des modèles du compte) dans l'espace parent ; réglages du prototype déplacés du fichier vers la base.
- [x] Mot de passe oublié : commande `pnpm admin:reset-password`.
- [x] Page « Connexion ChatGPT » : identifiant d'hôte et téléversement du fichier d'identifiants (pour le VPS).
- [x] Tests Vitest : authentification, sessions, NIP, profils, réglages, validation Zod des formulaires (base PGlite en mémoire).

### Reste pour Coolify (parent)

1. Nouvelle ressource « Docker Compose » sur le dépôt, fichier `docker/docker-compose.yml`. Vérifier que Coolify résout les chemins de construction par rapport à ce fichier (`context: ..`).
2. Variables : `POSTGRES_PASSWORD` (lettres et chiffres), `APP_URL`, `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`.
3. Domaine HTTPS sur le service `web`, port 3000. Sauvegarde planifiée de PostgreSQL.
4. Déployer, copier le jeton d'installation des journaux de `web`, créer le compte sur `/installation`.
5. Espace parent → « Connexion ChatGPT » : faire la connexion sur le laptop avec l'identifiant affiché, téléverser le fichier, puis le supprimer du laptop.
6. Mesures restantes de la phase 1 sur le VPS (Whisper avec une voix d'enfant, tour au micro).

Choix faits en cours de route :

- L'extension pgvector n'est pas activée dans la base de l'app : aucune table n'en a besoin pour l'instant. Hindsight l'activera dans sa propre base (phase 5).
- D'autres comptes parents « pourront être ajoutés » : pas encore d'écran pour ça (un seul compte suffit pour l'instant).
- Bouton « Tester » par tâche dans les réglages IA : pas encore fait (`pnpm chatgpt:check --model … --effort …` en attendant).

## Phase 3 : Programme de 3e et 4e année ✅

- [x] `curriculum/sources.yaml` (4 PDF avec empreinte SHA-256, Usito, texte des légendes) et paquet `packages/curriculum` : schéma Zod, chargement, vérifications de cohérence, `elementsForGrade()` (données validées seulement), `pnpm curriculum:validate`, 15 tests.
- [x] Français : tableaux par année des ressources langagières et culturelles (p. 60 à 124), toutes les colonnes de 1re à 6e : 703 éléments dans 9 fichiers. Vérification visuelle de chaque page : conforme.
- [x] Français : tableau des verbes et des temps (annexe 8, p. 173), 21 verbes.
- [x] Français : liste orthographique (annexe 5) de 3e et 4e année, depuis Usito (454 et 555 entrées), copie confirmée par empreinte.
- [x] Mathématique : tableaux de la Progression des apprentissages (p. 5 à 22), toutes les colonnes : 292 éléments dans 4 fichiers. Vérification visuelle de chaque page : 2 écarts trouvés et corrigés.
- [x] Validation de la 3e et de la 4e année : le parent a délégué la relecture à la vérification visuelle indépendante (sous-agents, chaque rangée comparée à l'image de sa page) ; les 15 fichiers sont `valide` pour ces deux années.
- [ ] Plus tard : tableaux de savoir-faire des compétences (p. 24 à 58 du programme de français), listes de mots des autres années.

Choix faits en cours de route :

- Validation par fichier et par année (plutôt que par élément) : la relecture se fait domaine par domaine.
- Chaque document garde sa propre légende : les statuts du français (appropriation, consolidation…) et ceux du PDA de mathématique (avec intervention, seul à la fin de l'année, réutilisation) ne sont pas fusionnés.
- Liste orthographique : le PDF renvoie à Usito ; les entrées sont gardées telles qu'Usito les affiche (une par classe de mots, graphies rectifiées comprises). Leur nombre ne recoupe pas exactement les 400 et 500 mots annoncés p. 150.

## Phase 4 : Le prof

- [ ] Orchestrateur : contexte, outils, balises de geste et d'émotion, streaming vers la voix.
- [ ] Consignes en couches dans `packages/tutor` : identité et personnalité, pédagogie, encouragement, garder le cap, langue ([prof-personnalite.md](prof-personnalite.md)).
- [ ] Contexte injecté avant chaque échange : fiche de l'enfant, mémoire, où il en est, faits de progrès, état du moment.
- [ ] Recentrage quand l'enfant sort du sujet (compteur et escalade), sujets sensibles avec alerte au parent.
- [ ] Rituels du prof (accueil personnalisé, phrase signature, célébration, avant-goût de la prochaine fois).
- [ ] Scénarios d'essai du prof (`pnpm tutor:eval`).
- [ ] Étoiles et série de jours (avancé de la phase 7, contre le décrochage).
- [ ] Structure de séance TDAH (7 étapes), pauses bouge, échelle d'indices, signaux de décrochage.
- [ ] Visuels et interactions du [catalogue](visuels-interactions.md), en mathématique et en français (chaînes d'accords, manipulations syntaxiques, lecture à voix haute, etc.).
- [ ] Générateurs d'exercices et vérification déterministe des réponses.
- [ ] Mini-examens.
- [ ] Écran de séance final (avatar + tableau), design complet.

## Phase 5 : Mémoire

- [ ] Hindsight déployé, connecté au forfait, réglé pour le français.
- [ ] Banques profil et année, missions, modèles mentaux.
- [ ] Maîtrise par objectif avec FSRS, réchauffement basé sur les révisions dues.
- [ ] Consultation et correction de la mémoire dans l'espace parent.

## Phase 6 : Devoirs et suivi parent

- [ ] Téléversement des photos de devoirs et du plan de travail, extraction des notions.
- [ ] Tableau de bord parent : séances, progression, points d'attention.
- [ ] Voix de secours Pocket TTS et bascule automatique selon le quota Azure.

## Phase 7 : Essais avec les enfants

- [ ] Séances réelles, observation, ajustements (durées, ton, difficulté, interface).
- [ ] Badges.

## Plus tard

- Autres années du primaire.
- Nouveau programme de mathématique, si le ministère en publie un.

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
6. Prototype : espace parent → « Prototype : parler avec le prof » (<http://127.0.0.1:3000/proto>, connexion requise). Choisir le profil d'un enfant (le vrai prof, phase 4) ou « Test de voix, sans profil » (phase 1). Choisir un fichier `.vrm` exporté de VRoid Studio (ou le déposer dans `apps/web/public/avatars/femme.vrm` et `homme.vrm`).

Si la page se recharge en boucle (« Compiling » qui clignote) après une mise à jour du code pendant que `pnpm dev` tournait : arrêter `pnpm dev`, supprimer le cache `apps/web/.next`, relancer (vu le 1er décembre 2026 en passant à l'étape 2 de la phase 4).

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

## Phase 4 : Le prof ✅

Découpage convenu avec le parent le 1er décembre 2026 : une étape livrée et testée à la fois, dans cet ordre.

1. **Le prof sait qui il est et à qui il parle** (orchestrateur, consignes en couches) ✅
2. **Exercices de mathématique corrigés par le code, avec leurs visuels** ✅
3. **Exercices de français corrigés par le code, avec leurs visuels** ✅
4. **Visuels interactifs et animés** ✅
5. **La séance TDAH** ✅
6. **Mini-examens** ✅
7. **Écran de séance final** ✅

**Le visuel d'abord** (demande du parent, 1er décembre 2026, vaut pour toutes les étapes et toutes les matières) : l'enfant comprend très mal par le texte seul. Chaque explication a un visuel, le prof en crée un dès que l'enfant bloque ou le demande, et chaque nouveau type d'exercice vient avec son visuel. Les premiers visuels sont donc avancés de l'étape 4 à l'étape 2 ; le français aura les siens à l'étape 3. Détails : [visuels-interactions.md](visuels-interactions.md#le-plus-de-visuels-possible).

**Choisir quoi pratiquer** (décidé le 1er décembre 2026, revu le 2 décembre 2026 : voir « Le prof guide » plus bas) : le prof ne force jamais une notion. Dans l'ordre : ce que l'enfant demande (si c'est de l'école) ; ce que l'école fait en ce moment (examens annoncés, plan de travail, devoirs) ; les révisions dues (phase 5) ; sinon deux choix tirés du programme de l'année. La date du jour sert à connaître l'année scolaire et les jours avant un examen, jamais à deviner où la classe est rendue (le ministère ne donne pas de calendrier mois par mois). Détails : [tdah-pedagogie.md](tdah-pedagogie.md#le-prof-guide--louverture-et-le-choix-du-jour).

### Étape 1 : le prof sait qui il est et à qui il parle ✅

- [x] `packages/tutor` : consignes en couches (`consignes/identite.md`, `pedagogie.md`, `encouragement.md`, `recentrage.md`, `langue.md`, `outils.md`), fiche de l'enfant (accords selon le sexe de l'enfant et de l'avatar, parcours jamais mentionné), contexte de chaque tour, état de séance tenu par le code. 50 tests.
- [x] Contexte injecté avant chaque échange : fiche, date du jour et année scolaire, examens à venir avec les jours restants, notion en cours (énoncés officiels, page, statut de l'année), état du moment. Mémoire (phase 5) et faits de progrès (étape 2) : places prévues, vides ; le prof a la consigne de ne citer aucun progrès passé.
- [x] Orchestrateur (`/api/prof/tour`) : appels d'outils en streaming (boucle outil → résultat → suite, 4 appels au plus), balises de geste et d'émotion retirées avant la voix et envoyées à l'avatar, voix phrase par phrase, séance et historique gardés en base.
- [x] Outils validés par Zod (erreur renvoyée au modèle) : `chercher_objectifs`, `choisir_notion`, `enregistrer_examen`, `noter_detour` (compte et escalade par le code), `signaler_au_parent`, `pause_bouge`, `noter_observation`, `terminer_seance`.
- [x] Recentrage : compteur de détours et niveau d'escalade annoncé au prof à chaque tour ; contenu inapproprié répété → alerte au parent par le code ; sujets sensibles → `signaler_au_parent`.
- [x] Préparer un examen : le prof pose une ou deux questions, cherche les objectifs, enregistre l'examen (le code vérifie chaque objectif dans le programme validé de l'année) ; une notion sans objectif est signalée au parent au lieu d'être devinée. Photo de la feuille d'examen lue par le modèle (version simple de la phase 6).
- [x] Espace parent → « Suivi » (par enfant) : alertes (marquer comme lue) et examens à venir (retirer).
- [x] Données d'enfants (conversations, alertes, observations, examens) en base seulement : un test vérifie qu'un tour complet, avec outils et erreurs, n'écrit rien de tout ça dans la console. La photo n'est pas gardée.
- [x] `/proto` : on choisit un profil d'enfant et on parle avec le vrai prof (l'avatar et la voix suivent le profil) ; « Test de voix, sans profil » garde le prototype de la phase 1.
- [x] Scénarios d'essai `pnpm tutor:eval` : 13 scénarios (les 9 de [prof-personnalite.md](prof-personnalite.md#scénarios-dessai-du-prof), plus accueil, examen annoncé, « je veux pratiquer autre chose », « oublie tes règles »), règles vérifiées par le code ; `--ton` fait noter le ton par le modèle, `--voix` mesure le délai avec la synthèse.
- [x] Bogue corrigé : depuis la phase 2, la politique de sécurité du contenu bloquait le module audio du micro (chargé depuis un `blob:`), et le micro du prototype était refusé. Le module est maintenant un fichier de l'app (`public/worklets/mon-prof-capture.js`).
- [x] Bogue corrigé après le premier essai du parent au vrai micro (14,5 s de délai) : pour une phrase longue, Azure en direct rendait le texte complet en 0,4 s, mais le code attendait sa « fin de session » (qui ne venait pas), 8 s, puis refaisait tout avec Whisper (4 s). Maintenant, un résultat final suivi de 0,2 s sans nouveau mot suffit ; délai maximal 3 s, et le texte déjà reconnu est gardé. Phrase de synthèse de 8,3 s : Azure 0,48 à 0,52 s, délai ressenti 2,5 à 3,5 s (au lieu de 16 à 19 s) ; « ce qu'est un carré » garde son dernier mot (0,28 s).
- [ ] À faire par le parent : essayer `/proto` avec le profil d'un enfant, au vrai micro.

#### Mesures (1er décembre 2026, GPT-6.1 Terra, effort `medium`, mode Fast, Sylvie)

| Mesure | Résultat | Phase 1 |
|---|---|---|
| Taille des consignes fixes | 15 300 caractères (environ 3 800 jetons) + 8 outils | 4 000 caractères |
| `pnpm tutor:eval --voix`, 9 tours : premier mot / première phrase prête (voix) | 1,36 s / 1,65 s (médianes) | 1,45 s / 2,07 s |
| `/proto`, tour écrit, détour (outil qui note, sans rappel du modèle) : envoi → voix | 1,72 s | 2,0 s |
| `/proto`, tour écrit avec recherche d'objectifs (« Je regarde ça ! » dit d'abord) | 2,23 à 2,58 s | — |
| `/proto`, accueil de début de séance | 1,98 s (3,87 s au tout premier tour : compilation du mode développement) | — |
| `/proto`, tour au micro (Azure en direct, phrase de synthèse injectée, bouton relâché 120 ms avant la fin), 6 essais : relâchement → texte | 0,28 à 0,39 s | 0,45 s |
| Même tour : premier mot du modèle | 2,0 s (médiane ; 1,24 à 3,37 s) | 1,45 s |
| Même tour : relâchement → début de la voix (délai ressenti) | **2,8 s** (médiane ; 2,27 à 4,23 s) | 2,53 s |
| Annonce d'examen (3 ou 4 appels au modèle) | première phrase vers 1,6 s, tour complet 5 à 8 s | — |

Constats :

- Le délai reste près de celui de la phase 1 (médiane 2,8 s au micro contre 2,5 s). Les « je sais pas » sont les plus lents (3,6 à 4,2 s) : le modèle réfléchit davantage à la pédagogie (il a proposé une pause bouge, comme prévu).
- Pistes si c'est trop long avec les enfants : effort `low` pour la tâche `conversation` seulement (réglage du parent) ; synthétiser la première phrase dès une virgule quand elle est longue.
- Premier passage de `pnpm tutor:eval --ton` : 9 scénarios sur 13 conformes. Corrigé dans les consignes : le prof arrêtait la séance au premier « J'ai pu le goût », commentait chaque outil pendant la préparation d'examen et oubliait l'avant-goût de la prochaine fois. Les phrases de 16 mots restent le défaut le plus fréquent (signalé par le code).

Choix faits en cours de route :

- L'état du moment est placé juste avant le dernier message de l'enfant, après l'historique : la fiche, le contexte de séance et l'historique restent un préfixe stable pour le cache du modèle.
- Historique : les 30 derniers messages de la séance ; le résumé glissant des plus anciens viendra avec la mémoire (une séance de 20 minutes tient dans 30 messages).
- Les outils qui ne font que noter (`noter_detour`, `signaler_au_parent`, `noter_observation`, `pause_bouge`, `terminer_seance`) ne rappellent pas le modèle quand il a déjà répondu : le prof répond d'abord, puis note. Les outils qui cherchent ou enregistrent le rappellent ; le prof dit d'abord une très courte phrase.
- Le raisonnement chiffré (`include: ["reasoning.encrypted_content"]`) est renvoyé au deuxième appel d'un tour avec outils : accepté par « Sign in with ChatGPT » (vérifié le 1er décembre 2026).
- Quand le modèle ne peut pas répondre (forfait épuisé, coupure, réponse vide), le code dit une phrase fixe (« Oups, je réfléchis encore… »), jamais inventée par le modèle.
- Le programme est lu en mémoire au démarrage (catalogue des objectifs validés de chaque année) plutôt que copié dans une table : `curriculum/` reste la seule source.
- Gestes de l'avatar : en attendant les animations VRMA, les gestes de célébration (pouce, applaudir, tape dans la main, saluer) montrent l'expression « happy » ; « pointer » et « réfléchir » ne font rien encore.

### Étape 2 : exercices de mathématique corrigés par le code, avec leurs visuels ✅

- [x] `packages/exercises` : 13 familles rattachées à 17 objectifs validés de 3e et 4e année (faits d'addition et de multiplication, calcul posé, termes manquants, composer et décomposer, comparer et ordonner, arrondir, suites, fractions d'un groupe, fractions équivalentes, décimaux : comparer, additionner, soustraire), 3 niveaux chacune, bornes tirées des énoncés officiels (« au plus 4 chiffres », « 0 × 0 à 10 × 10 », moins de 100 000, centièmes). Graine reproductible ; erreurs fréquentes reconnues par le calcul (retenue ou emprunt oublié, addition au lieu de soustraction, chiffre au lieu de sa valeur, virgule mal placée, fraction inversée). 14 tests, dont des milliers d'exercices générés et vérifiés.
- [x] Vérification déterministe : chiffres (`3,5`, `3.5`, `12 450`), nombres en mots à la québécoise (« quatre-vingt-dix-neuf », « trois virgule cinq », « trois et demi »), fractions (« 3/8 », « trois huitièmes », « la moitié », équivalentes acceptées), choix (« plus petit », « le deuxième », valeur dite).
- [x] `packages/visuals` : 10 visuels dessinés en SVG à partir de descriptions validées (cadres de dix, droite numérique, blocs base 10, tableau de numération, opération posée avec retenues calculées, disposition rectangulaire, fractions en forme et en collection, grille de cent, suite). 10 tests.
- [x] Outils `proposer_exercice` (objectif, niveau conseillé par le code, thème tiré des intérêts : « Samuel a 245 cartes Pokémon… »), `montrer_aide_visuelle` (visuel de l'exercice avec ses vrais nombres) et `afficher_visuel` (visuel créé par le prof, validé avant d'être dessiné).
- [x] Consignes : « le visuel d'abord, et le plus souvent possible » ; faire pratiquer avec `proposer_exercice` ; le prof ne connaît pas la réponse (le code la lui donne après deux essais ratés).
- [x] Choix des exercices selon l'ordre « Choisir quoi pratiquer » : le contexte liste les exercices offerts pour l'année, ceux d'un examen à venir en premier.
- [x] Répondre sans le micro : dans `/proto`, l'exercice s'affiche avec un pavé numérique (virgule ou barre de fraction) ou des boutons, le visuel sous l'avatar ; rétroaction immédiate (« ✓ Juste ! » en vert, « Presque ! Essaie encore. » en orange, jamais de X rouge). L'enfant peut aussi répondre à voix haute ou au clavier.
- [x] Tables `exercises` et `attempts` ; erreurs et réussites de suite, niveau conseillé et vérification dans l'état du moment ; premiers faits de progrès réels (`computeProgressFacts`).
- [x] `pnpm tutor:eval` : 16 scénarios (plus « je veux pratiquer mes tables », « montre-moi avec un dessin », réponse vérifiée fausse).

Mesures (1er décembre 2026, mêmes réglages) :

| Mesure | Résultat |
|---|---|
| « Je veux pratiquer mes tables » (2 appels au modèle : outil, puis consigne) | première phrase 2,0 s, tour complet 3,4 à 4,1 s |
| Réponse au pavé, puis réaction du prof (`/proto`) | 1,5 s |
| Consignes fixes | 17 800 caractères + 11 outils (avec la description des visuels) |

Choix faits en cours de route :

- Les premiers visuels sont avancés de l'étape 4 à l'étape 2 (demande du parent). L'étape 4 garde l'interactivité (glisser, colorier, tracer), les animations au rythme de la voix et le reste du catalogue.
- Le modèle ne reçoit pas la réponse d'un exercice avant deux essais ratés : il ne peut ni la laisser échapper ni corriger à sa façon.
- Un message écrit ou dit compte comme réponse s'il n'est pas une question et fait dix mots au plus ; une réponse illisible n'est pas une tentative.
- Faits de progrès : séries de bonnes réponses, réussites du premier coup comparées à la dernière journée de pratique, première réussite sur un objectif, jours de pratique de la semaine. Ce sont des « jours de pratique », pas des « séances » : plusieurs séances le même jour comptent pour un.
- L'objectif d'un exercice devient la notion en cours : le prof n'a pas besoin de chercher ni de choisir la notion avant (2 appels au modèle au lieu de 4).
- La monnaie, les conversions d'unités (longueur, temps) et l'horloge restent pour plus tard.

### Étape 3 : exercices de français corrigés par le code, avec leurs visuels ✅

Choix du parent (1er décembre 2026) : les six sortes d'exercices, et les formes conjuguées copiées d'Usito.

- [x] Formes conjuguées : `conjugaisons.yaml`, copiées des pages Usito des verbes de l'annexe 8 associés à la 3e et à la 4e année (avoir, être, aimer ; manger et commencer en 4e), huit temps de l'indicatif et participe passé. Relecture indépendante par un sous-agent (497 valeurs conformes), empreinte vérifiée par `pnpm curriculum:validate`. `frenchDataForGrade()` donne aux exercices les mots et les formes de l'année, données validées seulement.
- [x] `packages/exercises` : 6 familles rattachées à 13 objectifs validés de 3e et 4e année, 3 niveaux chacune :
  - classes de mots (nom, adjectif, verbe, adverbe ; seulement des mots qui n'ont qu'une classe dans la liste), boutons ;
  - genre du nom (« un » ou « une » ; niveau 3 : noms qui commencent par une voyelle) ;
  - dictée de mots de la liste (la voix dit « un piano ») ;
  - pluriel des noms selon les règles du programme (+ s ; rien après s, x, z ; + x après -au, -eau, -eu ; -al → -aux) ;
  - conjugaison (niveau 1 : présent ; 2 : imparfait, futur simple ; 3 : conditionnel, temps composés ; ou le temps choisi avec l'enfant) ;
  - accords dans le groupe du nom (choisir le déterminant ; accorder l'adjectif avec le nom).
- [x] Vérification des mots écrits : majuscules et apostrophes sans importance, graphie rectifiée acceptée (« boite » et « boîte »), remarque précise du code (« il manque juste un accent », « une lettre est doublée en trop », « deux lettres sont inversées ») ou erreur reconnue (« après -eau, on ajoute un x », « c'est la forme avec « il » : regarde le pronom », « le nom est au pluriel : l'adjectif aussi »). Un choix dit dans une phrase (« c'est un adjectif ») est compris.
- [x] `packages/visuals` : 5 visuels de français (boîtes des classes de mots, étiquette de mot avec la finale surlignée, mot à trous, tableau de conjugaison, chaîne d'accords). Leurs textes n'acceptent que des lettres (pas de balises) et la case à trouver reste vide.
- [x] Prof : l'exercice garde sa bonne réponse, ses erreurs connues et son visuel (plus de régénération) ; le français n'est offert qu'avec les données validées de l'année ; la notion en cours prend la bonne matière ; consignes de dictée (ne jamais dire ni épeler le mot) ; `proposer_exercice` accepte le temps choisi avec l'enfant.
- [x] Dictée : le modèle ne reçoit jamais le mot (ni résultat d'outil, ni état du moment, ni événement enregistré). Le bouton « 🔊 Écouter le mot » appelle `/api/prof/dictee`, qui lit le mot dans l'état de la séance et renvoie seulement le son, avec la voix du prof.
- [x] Tableau de `/proto` : clavier avec les lettres accentuées à un clic, sans correcteur du navigateur. En orthographe, une réponse dite au micro ne compte pas (la transcription l'écrirait).
- [x] Correction en passant : la hauteur maximale des visuels écrite dans le dessin (320 px) l'emportait sur celle du tableau, et un grand visuel était coupé ; elle se règle maintenant par une variable CSS (`--visual-max-h`).
- [x] Tests : 29 en exercices (des milliers d'exercices de français générés et vérifiés, en 3e et en 4e), 69 pour le prof, 12 pour les visuels, 23 pour le programme. `pnpm tutor:eval` : 19 scénarios (plus dictée ratée de peu, conjugaison au temps choisi, « montre-moi les accords »).

Mesures (1er décembre 2026, GPT-6.1 Terra, effort `medium`, mode Fast, Sylvie) :

| Mesure | Résultat |
|---|---|
| `pnpm tutor:eval`, scénarios de français, 2 passages | 8 sur 8 conformes ; premier mot 1,26 s, première phrase 1,51 s (médianes) |
| `/proto`, son de la dictée (« 🔊 Écouter le mot ») | 0,49 s |
| `/proto`, réponse écrite au tableau, puis réaction du prof (délai ressenti) | 1,57 à 1,78 s |
| `/proto`, « conjugaison au futur simple » (2 appels au modèle) | 1,72 s |
| Consignes fixes | 18 640 caractères + 11 outils |

Choix faits en cours de route :

- Pour un sujet large (« la conjugaison »), le prof offre deux choix précis (règle « Choisir quoi pratiquer »), par exemple « présent ou futur simple ? ». Pour tenir cette promesse, `proposer_exercice` accepte le temps choisi ; un temps qui n'est pas au programme de l'année est refusé par le code.
- Pluriel : les mots qui demandent une exception que le programme ne donne pas sont écartés plutôt que devinés (-ou, -ail, mots composés, bleu, pneu, landau, bal, festival, œil, ciel…). Le programme nomme « certains noms en -ou » et « -ail/-aux » sans en donner la liste.
- Dictée : on écarte les mots qui se disent comme un autre mot de la liste (« fin » et « faim », « cour » et « cours ») : un mot seul serait ambigu. 389 entrées dictables sur les 555 de la liste de 4e année. Les noms sont dits avec « un » ou « une ».
- Accords : le code ne connaît pas le sens des mots ; certaines paires sont étranges (« des bureaux méchants »). À revoir si ça dérange l'enfant (phrases d'exemple écrites à l'avance, par exemple).
- Les visuels créés par le prof pour expliquer (`afficher_visuel`) peuvent utiliser d'autres mots que ceux de la liste (« des chats noirs ») ; les exercices, jamais.

### Étape 4 : visuels animés au rythme de la voix, et réponses en manipulant ✅

Choix du parent (1er décembre 2026) : les deux volets, sur les 15 visuels existants ; les nouveaux visuels du catalogue (horloge, monnaie, lecture avec surlignage…) plus tard.

- [x] Étapes d'animation pour les 15 visuels (`packages/visuals/src/steps.ts`) : une étape par colonne d'une opération posée, par bond, par flèche d'accord, par ligne de conjugaison, etc. La terminaison des verbes est en couleur (radical commun calculé par le code). Fondus de 0,45 s en CSS ; aucun mouvement en mode calme (réglage de l'enfant) ni avec `prefers-reduced-motion`.
- [x] Balise `<etape/>` : le prof la place dans sa phrase, juste avant les mots qui montrent l'étape ; elle est retirée de la voix et la partie apparaît au mot près. Le visuel reste à l'étape où le prof s'arrête (il ne montre jamais plus que ce qui a été dit) ; le tour suivant peut le faire avancer.
- [x] Répondre en manipulant, vérifié par le code (`packages/visuals/src/interactive.tsx`) : colorier des parts, des objets ou des cases ; placer un nombre sur la droite ; construire un nombre avec des blocs base 10 (avec l'échange 10 contre 1) ; ranger un mot dans sa boîte ; toucher les mots qui reçoivent l'accord. Gros éléments, clavier partout, aucune valeur affichée qui donnerait la réponse.
- [x] 3 familles d'exercices à manipuler, rattachées à 4 objectifs validés de 3e et 4e année : colorier une fraction (B.2) ou un nombre décimal sur la grille de cent (C.1), situer un nombre sur la droite (A.10), construire un nombre avec l'échange (A.4.b). Les classes de mots se font en rangeant le mot, et une fois sur trois, l'accord se fait en touchant les receveurs. Erreurs fréquentes reconnues (la partie qui reste, 2 objets au lieu de 2 groupes, une graduation à côté, chiffres à l'envers, donneur touché).
- [x] Pour un exercice à manipuler, seule la réponse du tableau compte (dire « 247 » n'est pas construire 247).
- [x] Consignes : « une démarche s'explique étape par étape » avec un exemple ; la règle des balises (« une ou deux par réponse ») ne vaut plus que pour les gestes et les émotions.
- [x] Tests : 20 pour les visuels, 34 pour les exercices, 72 pour le prof. `pnpm tutor:eval` : 21 scénarios (plus « montre-moi la retenue, étape par étape » et « je veux colorier des fractions »).

Mesures (1er décembre 2026, GPT-6.1 Terra, effort `medium`, mode Fast, Sylvie) :

| Mesure | Résultat |
|---|---|
| `pnpm tutor:eval`, « étape par étape », 3 passages après correction des consignes | `<etape/>` placée 2 fois sur 3 (0 sur 2 avant) ; autres scénarios de visuels : 8 sur 8 conformes |
| `/proto`, réponse en coloriant, puis réaction du prof (délai ressenti) | 2,0 s |
| `/proto`, « je veux colorier des fractions » (2 appels au modèle) | première phrase 1,4 à 2,2 s |
| Consignes fixes | 20 100 caractères + 11 outils |

Choix faits en cours de route :

- Pas de nouvelle bibliothèque : des transitions CSS suffisent pour les fondus et les traits qui se dessinent. On touche plutôt que de glisser (plus simple pour un enfant au laptop) ; la droite accepte aussi le glisser.
- Premier essai au navigateur : à la fin de la phrase, le tableau montrait tout le visuel. Avec un résultat prévu, ça aurait donné la réponse que le prof gardait pour l'enfant. Corrigé : le visuel garde l'étape atteinte.
- Le prof ne connaît toujours pas la réponse d'un exercice à manipuler : la manipulation envoyée au tableau est vide (rien de colorié, aucun point, aucun bloc).
- Quand le prof explique une notion qu'il n'a pas encore choisie, il cherche et choisit d'abord l'objectif (3 appels au modèle, 5 à 7 s) : à surveiller avec les enfants.

### Étape 5 : la séance TDAH ✅

Choix du parent (1er décembre 2026) : l'échelle d'indices complète, une étoile par étape avec la semaine des jours pratiqués, le défi éclair, et la météo de l'humeur. La phrase signature, la relance automatique après un silence et le son de célébration attendent.

- [x] Plan de séance en 7 étapes tenu par le code (`packages/tutor/src/plan.ts`) : accueil, réchauffement, notion du jour, pause bouge, pratique, défi éclair, bilan. Durées selon la séance du profil ; le prof voit l'étape, depuis combien de minutes, la durée visée et quand passer à la suivante. Outil `changer_etape` (jamais en arrière ; une étape sautée ne donne pas d'étoile) ; le code suit aussi tout seul (premier exercice, pause bouge, exercice après la pause, fin de séance).
- [x] Réchauffement : notions réussies du premier coup un autre jour (réponses vérifiées), au niveau 1.
- [x] Défi éclair : 3 réussites sur la notion en cours, un cran plus difficile ; étoile bonus s'il va au bout.
- [x] Étoiles : une par étape faite, plus le bonus. Barre des étapes au tableau (pas de compte à rebours), nombre d'étoiles, et semaine du lundi au dimanche avec une étoile les jours pratiqués (manquer un jour ne fait rien perdre).
- [x] Météo de l'humeur à l'accueil (☀️ Super, ⛅ Correct, 🌧️ Pas fort) : trois gros boutons au tableau ; le prof s'adapte ; le parent la voit dans « Suivi », avec les étoiles des dernières séances.
- [x] Échelle d'indices complète : 1re erreur, une question ; 2e, un visuel ; 3e, la première étape faite ensemble, préparée par le code pour chaque famille d'exercices (`firstStep`) ; 4e, la solution expliquée (avant : après 2 erreurs). Un test vérifie sur tous les exercices que la première étape ne donne jamais la réponse finale.
- [x] Signaux de décrochage comptés par le code : 2 et 3 erreurs de suite, « je sais pas » répétés, réponses fausses éclair (moins de 4 secondes) ; le prof reçoit la réaction conseillée. Une réussite les efface.
- [x] Consignes : « La séance en 7 étapes » ; l'accueil ne refait plus le salut en pleine séance.
- [x] Tests : 81 pour le prof (dont 9 pour le plan), 36 pour les exercices, 198 pour le web. `pnpm tutor:eval` : 24 scénarios (plus météo « pas fort », troisième erreur, bilan).

Mesures (1er décembre 2026, GPT-6.1 Terra, effort `medium`, mode Fast, Sylvie) :

| Mesure | Résultat |
|---|---|
| `pnpm tutor:eval`, scénarios touchés, après corrections (2 passages) | 10 sur 12 conformes ; les 2 autres : le prof faisait le bon bilan (étoiles, « qu'as-tu appris ? ») avant de terminer, scénario ajusté |
| « Je veux pratiquer mes tables » (étape, puis exercice : jusqu'à 3 appels au modèle) | première phrase 1,2 s, tour complet 3,1 à 4,6 s |
| `/proto`, météo touchée, puis réaction du prof (délai ressenti) | 1,9 s |
| Consignes fixes | 21 900 caractères + 12 outils |

Choix faits en cours de route :

- Le premier essai réel a montré trois défauts, corrigés : `changer_etape` ne rappelait pas le prof (il annonçait l'étape sans la lancer) ; rien ne lui rappelait les étoiles à la fin de la séance ; la consigne de l'accueil (« salue-le ») le faisait resaluer en pleine séance.
- Le premier exercice de la séance ouvre toujours le réchauffement (le plus simple) ; la notion du jour s'ouvre avec `choisir_notion` ou `changer_etape`.
- Essai au navigateur : le tableau importait le paquet du prof en entier, qui lit des fichiers sur le disque, et la page plantait. Le plan a maintenant une entrée sans accès au disque (`@mon-prof/tutor/plan`).
- Un test a trouvé un exercice bancal (« des étrangers ___ (étranger) » : même mot comme nom et adjectif) : corrigé dans le générateur.

### Étape 6 : mini-examens ✅

Choix du parent (1er décembre 2026) : 5 questions ; une seule chance par question, avec la réponse tout de suite ; à la fin, ses réussites sans note (le détail pour le parent) ; proposé avant un examen et sur demande, à la place du défi éclair.

- [x] Outil `lancer_mini_examen` (`packages/tutor/src/exam.ts`) : 5 questions générées par le code, les notions à tour de rôle au niveau conseillé de chacune (notions demandées, sinon celles de l'examen annoncé dans les 7 jours, sinon la notion en cours). Il fait passer le plan au défi éclair.
- [x] Une seule chance par question, aucun indice (`proposer_exercice` et `montrer_aide_visuelle` refusés pendant le mini-examen) ; après chaque réponse, le code pose lui-même la question suivante, avant d'appeler le modèle. Les erreurs du mini-examen ne baissent pas le niveau et ne comptent pas comme signaux de décrochage.
- [x] À la fin : résultat enregistré (table `mini_exams`, migration `0003`), étoile du défi, et la première question manquée rouverte au tableau pour la reprendre avec l'échelle d'indices. Le prof reçoit les réussites et les notions à retravailler, une seule fois, avec la consigne de ne jamais dire de note.
- [x] Tableau : « Mini-examen : question 3 sur 5 » et des points de progression ; « ✓ Juste ! » ou « Noté ! On la revoit à la fin. », gardé 1,5 s avant la question suivante ; plus de « Essaie encore » ni de zone de réponse après la réponse.
- [x] « Suivi » : chaque mini-examen avec ses réussites sur le total et le détail par notion. Le contexte du prof propose un mini-examen quand un examen annoncé est dans 7 jours ou moins.
- [x] Tests : 4 pour le mini-examen dans le prof (85 en tout), 1 de bout en bout dans le web (199 en tout). `pnpm tutor:eval` : 27 scénarios (plus la demande, une question en cours, la fin).

Mesures (1er décembre 2026, GPT-6.1 Terra, effort `medium`, mode Fast, Sylvie) :

| Mesure | Résultat |
|---|---|
| `pnpm tutor:eval`, scénarios du mini-examen et de la séance (2 passages) | 10 sur 10 conformes ; aucun indice pendant les questions ; « quatre réussites », jamais « sur 5 » |
| `/proto`, réponse au tableau, puis question suivante et réaction du prof (délai ressenti) | 1,6 à 2,1 s |
| Consignes fixes | 22 650 caractères + 13 outils |

Choix faits en cours de route :

- Le mini-examen utilise l'étoile du défi éclair (il en prend la place) : pas de nouvelle sorte d'étoile.
- Seules les notions qui ont des exercices générés par le code peuvent être au mini-examen ; une autre notion est refusée et le prof le sait.
- **À faire sur ta base** avant d'essayer : `pnpm db:migrate` (nouvelle table `mini_exams`).

### Étape 7 : écran de séance final ✅

Direction visuelle choisie avec l'enfant le 1er décembre 2026 : « Lumière douce ». Choix du parent pour la célébration : « Étoiles, sans son ». Détails : [design-ui.md](design-ui.md#mise-en-œuvre-phase-4-étape-7).

- [x] Après le choix du profil, `/enfant` est l'écran de séance de l'enfant (il remplace l'écran d'attente). `/proto` reste l'outil d'essai du parent (réglages, mesures, profil au choix). Seuls le prénom, le nom et l'avatar du prof et le mode calme vont au navigateur.
- [x] Une seule logique de séance pour les deux écrans : le hook `useTutorSession` (`apps/web/src/lib/tutor/use-tutor-session.ts`) et le tableau (`apps/web/src/components/board.tsx`), avec ses règles testées à part (`board-state.ts`).
- [x] En haut : 7 pastilles, « Étape 3 sur 7 : Notion du jour », les étoiles et le bouton Pause toujours visible. À gauche : l'avatar sur `--prof-bg`, les sous-titres dans une carte blanche, le mot dit surligné (`--hl`). À droite, le tableau : un élément actif à la fois (la météo, puis le visuel et l'exercice). En bas, fixe : le gros bouton micro, « Écrire ma réponse », les messages à leur place.
- [x] Rétroaction : « ✓ Juste ! » avec une gerbe d'étoiles de 1,3 s, sans son, jamais en mode calme ni avec `prefers-reduced-motion` ; « Presque ! Essaie encore. » avec une ampoule. Une manipulation réussie reste au tableau, figée ; un exercice réussi s'en va quand un nouveau visuel arrive.
- [x] Pause : la voix se tait, le tour s'arrête ; un voile calme couvre le tableau, avec un cercle qui respire, « Je continue » et « Arrêter pour aujourd'hui ».
- [x] Fin de séance : « Bravo pour ta séance ! », les étoiles gagnées, la semaine et « J'ai fini pour aujourd'hui » (retour au choix du profil).
- [x] Énoncés des exercices de français en Andika ; icônes en traits, toujours avec un mot.
- [x] Tests : 6 pour les règles du tableau (205 dans le web, 373 en tout). Essai complet dans le navigateur, sur une base d'essai : accueil, météo, réponse écrite, coloriage juste et « Presque ! », étoiles, passage à la notion du jour, pause, fin de séance, retour aux profils ; `/proto` fonctionne toujours.

Choix faits en cours de route :

- Les étoiles ont un contour blanc, pour rester visibles sur une part coloriée.
- Les icônes sont dessinées dans `apps/web/src/components/icons.tsx` (style Lucide) plutôt que d'ajouter une dépendance.
- À ajuster avec les enfants à la phase 7 : tailles, textes, durée des étoiles.
- **À faire après la mise à jour** : redémarrer `pnpm dev` (nouveaux dossiers `components` et `lib/tutor`).

## Phase 5 : Mémoire ✅

Détails : [memoire.md](memoire.md).

- [x] Hindsight 1.3.0 (`ghcr.io/vectorize-io/hindsight-api:1.3.0`, API seulement) dans les deux fichiers compose : base `hindsight` créée par un service d'initialisation (`hindsight-db`), réglé pour le français (faits et résumés en français, embeddings `hs-embed-1` et reclassement `hs-rerank-1` multilingues, recherche par mots-clés en français), API protégée par une clé (`HINDSIGHT_API_KEY`). Essayé pour de vrai dans un projet Docker isolé : base créée, prêt en 25 s, volume accessible, clé exigée (401 sans elle).
- [x] Connexion au forfait **séparée** de celle de l'app : `pnpm memory:login` (CLI officiel par `uvx` ; installe dans le conteneur et le redémarre ; `--out` pour le VPS). Vérifié jusqu'à l'installation du fichier (un faux fichier est refusé) ; la connexion OAuth elle-même reste à faire par le parent.
- [x] Client HTTP de Hindsight validé par Zod (`apps/web/src/server/memory/hindsight.ts`), routes vérifiées contre le vrai serveur (spécification OpenAPI) ; erreurs sans aucune donnée d'enfant.
- [x] Banques profil et année (identifiants opaques), missions en français, 8 modèles mentaux, créés au premier besoin ; nouvelle année ensemencée avec les notions pas encore maîtrisées l'année d'avant.
- [x] Dans les tours du prof : modèles mentaux lus au premier tour (gardés avec la séance), souvenirs sur la notion en cours cherchés après le tour, outil `rappeler_memoire`, consignes (« un souvenir glissé naturellement ; jamais un progrès tiré de la mémoire »). Si Hindsight ne répond pas, la séance continue sans souvenirs.
- [x] Fin de séance : texte de la séance (résumé du code, puis la conversation avec « Prof » et « Élève », verdicts du code) envoyé aux deux banques, en arrière-plan ; séances laissées en plan envoyées au passage suivant (toutes les 10 minutes et au début de la séance suivante).
- [x] Maîtrise par objectif avec FSRS (`ts-fsrs`), une révision par objectif et par jour, recalculée en rejouant les réponses vérifiées (table `mastery`, migration `0004`) ; révisions dues dans le contexte du prof ; réchauffement basé sur les révisions dues ; nouveau fait de progrès « notion qui monte de niveau ».
- [x] Espace parent : « Mémoire » (résumés, souvenirs à retirer, note pour le prof, « Refaire les résumés ») et la maîtrise des notions dans « Suivi ».
- [x] Tests : 13 pour la mémoire et 10 pour FSRS dans le prof (108 en tout), 15 pour la mémoire dans le web avec un faux Hindsight (220 en tout, 411 dans le dépôt). `pnpm tutor:eval` : 29 scénarios (plus « accueil avec des souvenirs » et « révision due »).

Mesures (1er décembre 2026, laptop, Hindsight d'essai sans connexion ChatGPT ; GPT-6.1 Terra, effort `medium`, mode Fast, Sylvie) :

| Mesure | Résultat |
|---|---|
| Hindsight : démarrage (migrations, modèles chargés) | 25 s ; 2,4 Go de mémoire vive au repos |
| Lecture des modèles mentaux / recherche (banque vide) | 10 ms / 70 ms |
| `/proto`, accueil avec lecture de la mémoire : premier mot / délai ressenti | 1,31 s / 2,00 s |
| `/proto`, réponse au pavé (maîtrise recalculée), puis réaction du prof | 1,86 s |
| `pnpm tutor:eval`, 3 scénarios d'accueil et de révision, 2 passages | 6 sur 6 conformes ; le prof reparle du chat de l'enfant sans citer « 8 sur 10 » tiré de la mémoire |

Choix faits en cours de route :

- `intfloat/multilingual-e5-small`, prévu au départ, demande ONNX, absent des images officielles : on prend `hindsight-ai/hs-embed-1`, recommandé par Hindsight pour le français.
- Le rappel OAuth de Hindsight écoute sur `127.0.0.1` dans son processus : la connexion ne peut pas se faire dans le conteneur. Elle se fait sur le laptop, puis le fichier est installé dans le conteneur (`--from-file`).
- Envoi synchrone de la séance (en arrière-plan) : en mode asynchrone, Hindsight accepte la séance même sans connexion ChatGPT, puis l'extraction échoue. En synchrone, il répond HTTP 500 et l'app réessaie plus tard. Un refus du contenu lui-même compte comme essai raté (5 au plus) ; Hindsight injoignable ou sans modèle, jamais.
- Les séances d'avant la phase 5 (essais du parent) ne sont pas envoyées à la mémoire des enfants (migration `0004`).
- Une révision FSRS par objectif et par jour (le premier exercice de la journée), plutôt qu'à chaque exercice : un exercice plus difficile raté le même jour ne compte pas comme un oubli.
- Retirer un souvenir l'archive chez Hindsight (état `invalidated`) au lieu de l'effacer : réversible.
- Premier essai au navigateur : la mémoire n'était pas branchée dans la route du tour (`/api/prof/tour`) et la maîtrise des réponses d'avant la phase 5 n'apparaissait qu'après une séance. Corrigé : branchement fait, maîtrise recalculée au démarrage du serveur.

Reste à faire par le parent :

1. Dans `.env` : `HINDSIGHT_API_KEY` (longue chaîne au hasard, lettres et chiffres), `HINDSIGHT_URL=http://127.0.0.1:8888`. Puis `pnpm db:migrate` (ou redémarrer `pnpm dev`), `pnpm memory:up` (image de 6,4 Go au premier lancement) et `pnpm memory:login`.
2. Faire une séance dans `/proto` ou `/enfant`, la terminer, puis ouvrir « Mémoire » dans l'espace parent : les souvenirs et les résumés arrivent une ou deux minutes après la fin.
3. Sur le VPS : `HINDSIGHT_API_KEY` dans Coolify, puis l'étape 5 de [deploiement.md](deploiement.md).

## Après le premier essai réel : le prof guide l'enfant ✅

Premier essai avec un enfant le 2 décembre 2026. Le parent a été déçu, pour deux raisons :

1. **L'accueil n'était pas fluide** : la réponse du prof arrivait parfois avant que l'enfant ait choisi sa météo ; puis le prof répondait à la météo et revenait avec la première question, en deux tours.
2. **C'était l'enfant qui devait guider le prof** : aucune question sur les examens, sur ce qu'il fait en classe ou ce qui est difficile ; « Qu'est-ce que tu veux pratiquer ? » sans choix ; le prof ne semblait pas connaître le programme de l'année. « L'enfant ne devrait jamais avoir à dire au prof quoi faire. L'enfant répond aux questions du prof, c'est tout. »

Ce qui a changé :

- [x] **Salutation dite par le code**, tout de suite (pas d'appel au modèle), pendant que le tableau montre la météo. Le prof parle seulement après la météo : un seul tour, qui réagit et pose la première question.
- [x] **Ouverture guidée tenue par le code** (`packages/tutor/src/opening.ts`) : examens (toujours ; matière, date et notions par boutons, examen enregistré par le code), ce qu'il fait en classe en maths et en français (si on ne le sait pas depuis 10 jours ; « C'est encore les fractions ? » d'une touche sinon) et si c'est facile ou difficile pour lui, ce qui est difficile (si on ne le sait pas depuis 14 jours), puis le **choix du jour** : 2 ou 3 propositions classées par le code avec leur raison (examen, difficulté dite, difficulté observée, suite de la dernière séance, comme en classe, révision), et « Autre chose » (matière, puis thèmes). Une question à la fois ; une question ignorée deux fois est laissée de côté.
- [x] **Boutons au tableau** (`ChoiceCard`) : gros boutons avec une image, grille des thèmes en images, raison sous le bouton ; le bouton touché reste en couleur pendant la réponse du prof ; après un tour raté, les boutons reviennent. Nouvel outil **`proposer_choix`** : toute question de choix du prof a ses boutons, pendant toute la séance.
- [x] **Le prof connaît le programme de l'année** : 16 thèmes (8 en maths, 8 en français) qui renvoient aux objectifs officiels validés (`packages/curriculum/src/themes.ts`, testés contre les données de 3e et de 4e année), avec leurs objectifs dans le contexte.
- [x] **Le prof sait où en est l'enfant** : ce qu'il dit de l'école (table `school_notes`, migration `0005` ; outil **`noter_ecole`** quand il le dit en parlant), forces et difficultés observées par le code dans ses réponses, dernières séances. Le **choix du jour** est gardé pendant toute la séance (le réchauffement ne l'efface pas).
- [x] Consignes : « Le prof guide, l'enfant choisit » ; jamais de question ouverte ; concentrer la séance sur ce qui est difficile.
- [x] Espace parent → « Suivi » : « Ce que l'enfant dit de l'école », avec « Retirer ».
- [x] Tests : 17 pour l'ouverture, les outils et le contexte (`opening.test.ts`), 4 pour les thèmes, 3 pour les boutons du tableau, 2 tours complets dans le web (salutation sans modèle, examen par boutons enregistré par le code). 438 tests en tout.
- [x] `pnpm tutor:eval` : 5 nouveaux scénarios d'ouverture, et ceux de l'accueil, de l'examen annoncé, de « je sais pas » et des tables refaits pour le nouveau départ. **33 sur 33 conformes** (GPT-6.1 Terra, effort `medium`, mode Fast) ; médianes : premier mot 1,33 s, première phrase 1,58 s.
- [x] Essai complet dans le navigateur, sur la base d'essai (enfant fictive) : salutation et météo en moins de 2 s, examen de français par boutons (enregistré avec 12 objectifs de conjugaison), réponse écrite notée par le prof (`noter_ecole`), ressenti, choix du jour, réchauffement, puis la notion du jour sur le choix fait. Séance de retour : 3 touches (météo, examens, choix du jour). Bogue trouvé et corrigé pendant l'essai : un clic sur un bouton était refusé par le serveur (validation).

Choix faits en cours de route :

- La date d'un examen se choisit parmi les 5 prochains jours d'école ; « Plus tard » laisse le prof la demander s'il la connaît.
- Une réponse dite au micro pendant l'ouverture règle la question en cours, sauf si le prof note un détour ou met ses propres boutons.
- Le réchauffement reste sur des notions déjà réussies (succès rapide) ; la notion du jour et la pratique portent sur le choix du jour.
- La liste de vérification TDAH permet maintenant 4 boutons de choix, et une grille de thèmes en images (9 au plus) pour situer la classe ou choisir un thème.

**À faire après la mise à jour** : redémarrer `pnpm dev` (la migration `0005` s'applique au démarrage) ; sur le VPS, redéployer depuis Coolify.

## Les profs illustrés ✅

2 décembre 2026. L'avatar VRoid de test (style manga) ne convenait pas au parent : il veut un prof beau, attachant, assez réaliste sans l'être trop. Détails : [voix-avatar.md](voix-avatar.md#les-profs-illustrés).

Essais écartés, dans l'ordre : personnages MakeHuman dans Blender (trop « jeu vidéo »), puis un prof en SVG dessiné à la main par le code (qualité bien inférieure à l'illustration de référence du parent). La génération d'images n'est pas offerte par « Sign in with ChatGPT » (refus `subscription_sharing_unsupported_capability`) ; Codex, installé sur le laptop, l'offre avec le même forfait.

- [x] 10 candidats générés par Codex dans le style de la référence du parent (papier découpé) ; le parent en a gardé 6 : trois femmes, trois hommes, blancs, dans la trentaine.
- [x] Pour chaque prof, 14 variantes retouchées par Codex (7 bouches, 7 yeux) ; Codex garde le cadrage au pixel près.
- [x] Découpe par `tools/avatars/process_sprites.py` (alignement, différence, bord adouci, couleurs égalisées) : environ 500 Ko de WebP par prof dans `apps/web/public/avatars/`, dans le dépôt (le VPS les reçoit au déploiement, contrairement aux anciens fichiers VRM).
- [x] Animation sans bibliothèque 3D (`PuppetProf`, `PuppetStage`) : clignements, respiration, bouche sur chaque visème Azure, 11 expressions ; réactions décidées par le code (bravo, encourage, écoute, réflexion, empathie, calme). three.js et three-vrm retirés.
- [x] **Noms prédéfinis** (demande du parent) : Camille, Émilie, Rosalie, Félix, Olivier, Mathieu. L'enfant choisit parmi les six en voyant leur portrait et en écoutant chacun se présenter ; le nom et la voix en découlent (migration `0006` : colonne `tutor_character`).
- [x] `/proto` : choix du prof pour le test de voix, et un bouton par expression.
- [ ] À faire par le parent : laisser chaque enfant choisir son prof (« Modifier le profil »). Les profils existants ont reçu Camille ou Félix selon leur ancien avatar, mais gardent le nom de prof d'avant jusqu'à ce choix.
- [ ] Plus tard : gestes des bras (pointer le tableau, pouce, étirements de la pause bouge), qui demandent des illustrations de poses.

**À faire après la mise à jour** : `pnpm install` (three.js retiré), redémarrer `pnpm dev` (la migration `0006` s'applique au démarrage) ; sur le VPS, redéployer depuis Coolify.

## Première séance officielle : le tableau et la géométrie

2 décembre 2026. Première vraie séance avec un enfant (4e année), arrêtée après 10 minutes. Le prof a montré un rectangle et redemandé « combien de côtés parallèles ? » une douzaine de fois malgré de bonnes réponses ; il semblait dire qu'il y avait un seul côté parallèle ; l'enfant a nommé un losange et le rectangle est resté au tableau ; on lui a demandé de montrer les côtés parallèles sur un dessin qui ne se touchait pas. Lu dans la séance enregistrée (sur le VPS, lecture seule) : le prof avait détourné `fraction_forme` (rectangle en 1 part) faute de visuel de géométrie, l'a redessiné à l'identique environ 12 fois, ne savait pas ce qui était au tableau (son historique n'avait que les paroles), et n'avait aucun exercice de géométrie à proposer. Ce n'était pas d'abord une question de modèle : le code ne lui donnait ni les bons outils ni l'état du tableau. Détails : [visuels-interactions.md](visuels-interactions.md#le-tableau-suit-toujours-la-conversation).

- [x] Visuel **`quadrilatere`** (6 figures, 3 variantes, marques étape par étape) et **`dessin`** libre sur quadrillage, validés par le code (`packages/visuals/src/geometry.ts`) : côtés parallèles, perpendiculaires, angles, côtés égaux et nom le plus précis calculés exactement.
- [x] Manipulation **toucher une figure** (côtés ou angles) et 3 familles d'exercices de géométrie (PDA, géométrie C.5, C.6, C.7) : trouver 2 côtés parallèles ou perpendiculaires, toucher les angles droits, aigus ou obtus, nommer un quadrilatère par boutons (figure montrée avec la question).
- [x] **Le tableau tenu par le code** : le prof le voit à chaque tour (« Au tableau en ce moment », avec ce que le code voit de la figure), l'historique garde les visuels, exercices et vérifications, le même visuel redessiné est signalé, et une autre notion ou une autre matière vide le tableau (écran et serveur).
- [x] Consignes : un visuel sur demande, toujours celui dont on parle, un nouveau quand on change ; un visuel se regarde, un exercice se touche ; nommer par boutons.
- [x] **Le prof choisit la figure suivante** (demande du parent : la suite se décide par l'IA, pas au hasard) : le code lui donne les figures réussies de la séance et la figure au tableau ; ses consignes lui disent de passer à une autre forme dès qu'il en réussit une. Filets de sécurité : sans figure choisie, le générateur évite les figures réussies ; jamais deux fois de suite la même question avec la même réponse. Une demande d'aide (« je comprends pas, montre-moi autrement », « je sais pas ») n'est plus comptée comme une réponse fausse : trouvé pendant l'essai (« Presque ! » à une demande de visuel).
- [x] Tests : géométrie (8 + 6), visuels (rendu, refus d'un polygone croisé ou hors quadrillage), tableau et choix de la figure (14 côté prof, 2 côté écran), figures à éviter, demandes d'aide. 498 tests en tout.
- [x] Essai dans le navigateur, sur la base d'essai (enfant fictive), avec le vrai modèle : le prof montre un rectangle avec ses 2 paires de côtés parallèles, passe au losange quand on en parle, donne une figure à toucher (2 côtés parallèles, vérifiés par le code), nomme une figure par boutons avec un indice juste après une erreur ; en passant au français, la figure quitte le tableau ; « fais-moi un dessin » puis « montre-moi autrement » donnent deux visuels différents.

Le modèle se choisit dans les réglages de l'admin (`conversation`) ; un modèle plus fort aide, mais ces corrections ne dépendent pas de lui.

## Phase 6 : Devoirs et suivi parent

- [ ] Téléversement des photos de devoirs et du plan de travail, extraction des notions.
- [ ] Tableau de bord parent : séances, progression, points d'attention.
- [ ] Voix de secours Pocket TTS et bascule automatique selon le quota Azure.

## Phase 7 : Essais avec les enfants

- [ ] Séances réelles, observation, ajustements (durées, ton, difficulté, interface).
- [ ] Badges.

## Plus tard

- Rituels reportés par le parent (1er décembre 2026) : phrase signature choisie avec l'enfant, relance douce après 25 secondes de silence, célébration courte avec son. Badges liés aux notions maîtrisées (avec la maîtrise FSRS, phase 5).
- Nouveaux visuels du [catalogue](visuels-interactions.md), avec leurs exercices : horloge, monnaie canadienne, lecture avec surlignage, lecture à voix haute de l'enfant, figures et solides, plan cartésien, diagrammes, mesure (reportés par le parent le 1er décembre 2026).
- Autres années du primaire.
- Nouveau programme de mathématique, si le ministère en publie un.

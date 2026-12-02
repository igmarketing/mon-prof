# IA : connexion, modèles et orchestration du prof

## Connexion au forfait ChatGPT (« Sign in with ChatGPT »)

Mon Prof n'utilise **pas de clé API OpenAI**. Il utilise le forfait ChatGPT Pro du parent grâce au programme « Sign in with ChatGPT » d'OpenAI, volet *ChatGPT plan usage pour applications open source*. La documentation d'OpenAI couvre explicitement le cas d'une application open source auto-hébergée sur une machine virtuelle distante. **C'est pour ça que le dépôt doit être public.**

Documentation officielle : <https://developers.openai.com/siwc/token-sharing-open-source> (le programme est en *preview* : les règles peuvent changer).

### Authentification

- OAuth avec PKCE. Rappel (callback) sur `127.0.0.1` : la connexion se fait donc dans le navigateur d'un ordinateur local, pas sur le VPS.
- Portées demandées : `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`. L'app doit vérifier que `chatgpt.tokens.use.direct` est bien accordée.
- Première connexion : enregistrement dynamique (`client_id=dynamic_agent_client`), sans secret client ni clé de partenaire.
- Le VPS a un identifiant d'hôte stable et opaque (`ext_agent_host_id`, ex. `urn:uuid:…`), persistant.
- Sur un serveur sans navigateur (notre cas), la procédure documentée : faire la connexion sur le laptop, puis transférer le fichier d'identifiants protégé vers le VPS. Ensuite, **c'est le VPS qui gère les renouvellements**. La procédure pas à pas est dans [deploiement.md](deploiement.md).
- Stockage : fichier sur un volume privé, écrit de façon atomique, permissions `0600`. Jamais en base, jamais dans les journaux, jamais dans le dépôt.
- Renouvellement : `POST https://auth.openai.com/api/accounts/oauth/token` avec `grant_type=refresh_token`, le `client_id` enregistré, le `refresh_token` et `resource=https://api.openai.com/v1`. **Un seul renouvellement à la fois** (verrou) : les jetons de renouvellement sont à usage unique.
- Erreurs `invalid_grant` ou `refresh_token_reused` : effacer les jetons et refaire la connexion (bannière dans l'espace parent).
- **L'app et Hindsight ont chacun leur propre connexion.** S'ils partageaient le même fichier, leurs renouvellements entreraient en conflit.

### Appels au modèle

- `POST https://api.openai.com/v1/responses` avec `Authorization: Bearer <access_token>`.
- Obligatoires : `store: false` et `stream: true`.
- Pas de `previous_response_id` : l'historique est renvoyé dans `input` à chaque appel.
- Pas de message `role: "system"` : utiliser `instructions` ou des messages `developer`.
- Champs refusés (ne jamais les envoyer) : `background`, `conversation`, `max_output_tokens`, `max_tool_calls`, `metadata`, `moderation`, `multi_agent`, `prompt`, `prompt_cache_retention`, `safety_identifier`, `temperature`, `top_logprobs`, `top_p`, `truncation`, `user`.
- Effort de raisonnement : `reasoning: { effort: "<valeur>" }`.
- Outils : outils de type fonction (function calling) acceptés. Vérifié le 1er décembre 2026 avec le prof (phase 4) :
  - les outils sont envoyés avec `strict: false` : le schéma JSON guide le modèle, et c'est Zod qui décide (un appel invalide est refusé et l'erreur lui est renvoyée) ;
  - comme rien n'est stocké (`store: false`), le deuxième appel d'un tour renvoie tout : l'appel de fonction (`function_call`, sans identifiant), son résultat (`function_call_output`) et le raisonnement chiffré, obtenu avec `include: ["reasoning.encrypted_content"]` (champ accepté).
- Images en entrée : acceptées quand le modèle les supporte (confirmé avec le modèle principal choisi).
- **Non disponibles** par cette voie : génération d'images, file search, Code Interpreter, MCP hébergé, audio en entrée, transcription. C'est pour ça que la voix passe par Azure et Whisper, et que les visuels sont dessinés par code.
- Liste des modèles : `GET https://api.openai.com/v1/models`, en gardant les entrées où `visibility == "list"`.

### Erreurs à gérer

| Erreur | Comportement |
|---|---|
| `subscription_sharing_usage_limit_exceeded` (HTTP 429) | Le prof annonce une pause gentiment à l'enfant ; bannière pour le parent. Aucun basculement silencieux vers une autre facturation. |
| Jeton expiré | Renouvellement automatique (verrouillé), puis nouvel essai |
| Renouvellement impossible | Bannière parent « Reconnecter ChatGPT » |
| Valeur d'effort refusée par le modèle | Erreur affichée dans les réglages au moment du test |
| Coupure du flux | Nouvel essai une fois, si le prof n'a encore rien dit et qu'aucun outil n'a été exécuté ; sinon le prof dit « Oups, je réfléchis encore… » et l'enfant peut relancer |

Ces phrases de secours (« Oups, je réfléchis encore. Tu peux me le redire ? », « Mon cerveau a besoin d'une petite pause… ») sont écrites dans le code (`apps/web/src/server/tutor/orchestrator.ts`), pas générées par le modèle. Elles servent aussi quand le modèle ne dit rien.

## Modèle et effort par tâche (contrôlés par l'admin)

Le parent choisit, dans l'espace parent (« Réglages IA », `/parent/reglages`), **le modèle et l'effort de raisonnement pour chaque type de tâche**. Les choix sont stockés dans PostgreSQL (table `ai_task_settings` ; voix et reconnaissance vocale dans `app_settings`). Au premier démarrage avec la base, les réglages du prototype (`data/settings.json`) y sont repris :

| Tâche | Ce qu'elle couvre | Défaut |
|---|---|---|
| `conversation` | Le prof en direct avec l'enfant | GPT-6.1 Terra, effort high |
| `generation` | Plans de séance, exercices, mini-examens, explications préparées | GPT-6.1 Terra, effort high |
| `correction` | Réponses ouvertes, dictées, analyse des photos de devoirs | GPT-6.1 Terra, effort high |
| `bilan` | Résumés de séance, rapport au parent, notes pour la mémoire | GPT-6.1 Terra, effort high |

Choix du parent le 1er décembre 2026, après mesure au prototype (une phrase courte, premier mot) : GPT-6.1 Terra en effort high, 1,8 s ; GPT-6.2-Astra en high, 2,0 s ; GPT-6.2-Sol en high, 2,7 à 4,3 s (1,3 à 1,6 s en low ou medium). Tous les modèles offerts acceptent texte et image.

- La liste des modèles vient **en direct** de `/v1/models` (cache d'une heure, bouton « Actualiser »). Un nouveau modèle apparaît sans modification du code. Elle donne aussi, pour chaque modèle, les niveaux d'effort acceptés (`supported_reasoning_levels`, par exemple `low`, `medium`, `high`, `xhigh`, `max`, `ultra`) : l'écran de réglages n'offre que ceux-là, rien n'est codé en dur.
- Le modèle par défaut est désigné par son **nom affiché** (« GPT-6.1 Terra ») tant que l'admin n'a rien choisi ; son identifiant vient de la liste.
- **Mode rapide (« Fast »)**, réglable par tâche : certains modèles offrent un niveau de service plus rapide (champ `service_tiers` de la liste, par exemple `{ id: "priority", name: "Fast", description: "1.5x speed" }` pour GPT-6.1 Terra). Activé, l'app envoie `service_tier` avec cet identifiant ; si le modèle n'en offre pas, le réglage est ignoré. **Activé par défaut pour `conversation`**, désactivé pour les autres tâches. Mesure du 1er décembre 2026 (Terra, effort high, 5 essais × 2) : premier mot 1,06 à 1,15 s au lieu de 1,16 à 1,30 s ; réponse complète 1,42 à 1,44 s au lieu de 1,71 à 1,92 s. Pour Terra, OpenAI ne mentionne pas d'utilisation accrue du forfait (contrairement à GPT-6.2-Sol : « increased usage »).
- L'identifiant exact du modèle par défaut est fixé au premier démarrage à partir de cette liste. **Aucun identifiant de modèle n'est codé en dur** ailleurs que dans la valeur par défaut des réglages.
- Bouton « Tester » par tâche : envoie une courte requête et affiche le délai avant le premier mot. *Pas encore fait* : en attendant, `pnpm chatgpt:check --model <slug> --effort <niveau>`.
- Les réglages sont relus à chaque requête (cache de 30 s) : un changement s'applique sans redémarrage.
- Si le modèle choisi disparaît de la liste : bannière pour le parent (écran « Réglages IA ») et utilisation du modèle par défaut, sinon du premier modèle de la liste. L'enfant n'est jamais bloqué. L'enregistrement refuse un modèle absent de la liste ou un effort que le modèle n'accepte pas.
- Le modèle et l'effort utilisés par Hindsight se règlent à part, par variables d'environnement (`HINDSIGHT_LLM_MODEL`, `HINDSIGHT_LLM_EFFORT` ; voir [memoire.md](memoire.md)).

L'effort « high » allonge le délai de réponse en conversation. Si l'enfant attend trop, on baisse seulement la tâche `conversation` ; le reste garde « high ».

## Orchestration du prof

### Contexte envoyé au modèle (dans cet ordre)

L'ordre est stable pour profiter de la mise en cache automatique des préfixes : ce qui change le moins vient en premier. Le détail des couches (fichiers de consignes dans `packages/tutor`, données injectées) est dans [prof-personnalite.md](prof-personnalite.md#consignes-en-couches).

1. **Consignes fixes** (champ `instructions`, fichiers de `packages/tutor/consignes`) : identité et personnalité du prof, pédagogie TDAH ([tdah-pedagogie.md](tdah-pedagogie.md)), règles d'encouragement, règles pour garder le cap (détours, sujets sensibles), langue et oral, usage des outils. Les définitions des outils suivent, elles aussi identiques d'un appel à l'autre.
2. **Fiche de l'enfant** (message `developer`) : prénom, sexe (pour les accords), âge, niveau, nom et sexe du prof (avatar), parcours (redoublement : à prendre en compte, jamais à mentionner), profil TDAH, durée de séance et pauses, intérêts, ce qui l'aide ou le décourage.
3. **Mémoire** (phase 5) : modèles mentaux Hindsight lus au premier tour de la séance, puis souvenirs de l'année sur la notion en cours (cherchés après un tour, ajoutés au suivant). Gardée avec la séance : stable dans le préfixe en cache. Le prof s'en sert pour personnaliser, jamais pour citer un progrès (voir [memoire.md](memoire.md)).
4. **Où il en est** : date du jour et année scolaire ; examens à venir avec les jours restants et leurs objectifs ; **faits de progrès** calculés par le code (dont les notions qui montent de niveau) ; **révisions dues** (maîtrise FSRS, phase 5) ; devoirs de la semaine.
5. **Notion en cours** : objectifs du programme choisis (outil `choisir_notion`, ou l'objectif du dernier exercice), avec leur énoncé officiel, les titres parents, la page, le statut de l'année et les limites (ex. « nombres naturels inférieurs à 100 000 » au 2e cycle). Puis les **exercices offerts** : les objectifs validés de l'année pour lesquels le code génère des exercices, ceux d'un examen à venir en premier.
6. **Plan de séance** et étape actuelle.
7. **Historique de la séance** : les 30 derniers messages de l'enfant et du prof (résumé glissant des plus anciens : avec la mémoire). Entre eux, des notes du code sur le tableau (« visuel montré : … », « exercice posé : … », « réponse vérifiée par le code : JUSTE ») : le prof sait ce qu'il a déjà montré (depuis le 2 décembre 2026 ; voir [visuels-interactions.md](visuels-interactions.md#le-tableau-suit-toujours-la-conversation)).
8. **État du moment** (calculé par le code à chaque tour, placé juste avant le dernier message de l'enfant) : heure, minutes écoulées, dernière pause bouge, erreurs et réussites de suite, nombre de détours et niveau du prochain, dernières formules d'encouragement utilisées, et **ce qui est au tableau** (tenu par le code ; pour une figure, ce que le code en voit : côtés parallèles, angles, nom juste). Puis l'**exercice en cours** : consigne, tableau, essais, la vérification du code pour la dernière réponse (JUSTE ou PAS ENCORE JUSTE, et l'erreur reconnue, ex. « retenue oubliée »), le niveau conseillé, et l'indice à donner selon l'échelle d'indices (une question, puis un visuel, puis la première étape préparée par le code) ; après quatre essais ratés seulement, la bonne réponse pour expliquer la solution. Depuis la phase 4, étape 5 : l'étape du plan de séance (depuis combien de minutes, visée, quand passer à la suivante), les étoiles, le défi éclair, la météo de l'humeur et les signaux de décrochage comptés par le code (« je sais pas » répétés, réponses fausses éclair).
9. **Dernier message de l'enfant** (avec la photo, s'il y en a une), ou la consigne d'accueil en début de séance.

Les sections 2 à 7 ne changent pas d'un tour à l'autre (l'historique s'allonge seulement par la fin) : elles restent dans le préfixe gardé en cache.

### Personnalité et comportement

Rôle, personnalité, rituels, encouragements, recentrage quand l'enfant sort du sujet, sujets sensibles et prévention du décrochage : voir [prof-personnalite.md](prof-personnalite.md).

- Six profs illustrés au choix (trois femmes, trois hommes), même personnalité pédagogique. Chaque prof a son nom ; l'enfant choisit son prof et le garde, pour que la relation se construise.
- Le prof garde ses rituels et ses expressions d'une séance à l'autre (stockés dans la mémoire du profil).
- Il se souvient des intérêts, des réussites passées, des blagues partagées, et s'en sert.

### Ce que le prof dit vs ce qu'il affiche

- Le texte produit par le modèle est **parlé**. Il doit donc être écrit pour l'oreille : « trois quarts », pas « 3/4 » ; « deux dollars cinquante », pas « 2,50 $ ».
- La notation écrite va au **tableau**, par les outils.
- Le modèle peut insérer des balises de geste et d'émotion dans le texte : émotions `joie`, `calme`, `surprise`, `tristesse` (`<emotion nom="joie"/>`) ; gestes `saluer`, `pointer`, `pouce`, `reflechir`, `applaudir`, `tape_main` (`<geste nom="pointer"/>`). Le serveur les retire du flux, même coupées entre deux morceaux, avant la synthèse vocale, et les rattache à leur phrase pour l'avatar (`packages/tutor/src/speech.ts`). Les balises inconnues sont ignorées.
- **Étapes du tableau** (phase 4, étape 4) : `<etape/>`, placée juste avant les mots qui montrent la partie suivante d'un visuel (« <etape/>Les unités : 7 plus 5, ça fait 12 »). Comme les gestes, elle est retirée de la voix et rattachée au mot qui la suit ; au moment où ce mot est dit, le visuel montre son étape suivante. Le code décide ce qu'est une étape pour chaque visuel (`visualSteps`, `VISUAL_STEPS`) et le dit au modèle dans la description de `afficher_visuel`. L'orchestrateur marque le visuel du tour comme animé s'il a vu une balise ; sans balise, il s'affiche d'un coup. Le visuel reste à l'étape où le prof s'arrête : il ne montre jamais plus que ce qui a été dit.

### Outils disponibles (function calling)

| Outil | Rôle | Depuis |
|---|---|---|
| `chercher_objectifs` | Cherche, par mots-clés, les objectifs du programme validé de l'année de l'enfant | Phase 4, étape 1 |
| `choisir_notion` | Fixe la notion en cours ; le code rend les énoncés officiels et les garde dans le contexte. Une autre notion ou une autre matière vide le tableau (vieux visuel, exercice pas réussi de l'ancienne notion) | Phase 4, étape 1 ; tableau le 2 décembre 2026 |
| `enregistrer_examen` | Enregistre un examen annoncé (date, matière, objectifs ou thèmes de l'année, notions sans objectif) ; le code vérifie chaque objectif et avertit le parent des notions sans objectif. Par les boutons de l'ouverture, le code l'enregistre lui-même | Phase 4, étape 1 ; thèmes le 2 décembre 2026 |
| `noter_detour` | Signale que l'enfant sort du sujet (avec la catégorie) ; le code tient le compte et adapte l'escalade (voir [prof-personnalite.md](prof-personnalite.md)) | Phase 4, étape 1 |
| `signaler_au_parent` | Sujet sensible (tristesse, peur, intimidation, quelqu'un lui fait du mal, santé) : alerte visible dans l'espace parent. Le contenu inapproprié répété est signalé par le code lui-même | Phase 4, étape 1 |
| `pause_bouge` | Déclenche une pause active guidée par l'avatar | Phase 4, étape 1 (guidée par la voix ; animations à l'étape 5) |
| `noter_observation` | Note un fait utile pour la mémoire (envoyé à Hindsight avec la séance) | Phase 4, étape 1 ; envoyé à la mémoire depuis la phase 5 |
| `terminer_seance` | Termine la séance (au revoir : un progrès réel, un avant-goût) ; le bilan viendra avec la mémoire | Phase 4, étape 1 |
| `proposer_exercice` | Demande un exercice pour un objectif des « exercices offerts », au niveau conseillé et, au besoin, avec un thème tiré des intérêts de l'enfant (mathématique) ou le temps choisi avec l'enfant (conjugaison) ; ou la figure dont on parle (géométrie) ; **le code génère l'exercice, l'affiche (pavé, boutons, clavier ou manipulation : colorier, placer, construire, ranger, toucher des mots, toucher les côtés ou les angles d'une figure) et calcule la réponse**, que le modèle ne reçoit pas. Seule façon de rendre le tableau touchable | Phase 4, étape 2 (mathématique) ; étape 3 (français) ; étape 4 (manipulations) ; géométrie le 2 décembre 2026 |
| `montrer_aide_visuelle` | Dessine le visuel d'aide de l'exercice en cours (mêmes nombres ou mêmes mots, sans la réponse) | Phase 4, étape 2 |
| `afficher_visuel` | Dessine au tableau un visuel créé par le prof ; le code valide la description (Zod) avant de la dessiner, le garde comme visuel du tableau et rend ce qu'il voit d'une figure ; un visuel identique à celui du tableau est signalé. `dessin` : formes libres pour toute idée sans type prévu. Types et usages : [visuels-interactions.md](visuels-interactions.md#visuels-disponibles) | Phase 4, étape 2 (10 types en mathématique) ; étape 3 (5 types en français) ; `quadrilatere` et `dessin` le 2 décembre 2026 |
| `changer_etape` | Fait avancer le plan de séance (réchauffement, notion du jour, pause bouge, pratique, défi éclair, bilan), jamais en arrière ; l'étape quittée donne une étoile, une étape sautée non. Le code suit aussi tout seul (premier exercice, pause bouge, exercice après la pause, fin de séance). Rappelle le modèle pour qu'il lance l'étape | Phase 4, étape 5 ✅ |
| `lancer_mini_examen` | Lance un mini-examen de 5 questions générées et corrigées par le code (notions demandées, sinon celles de l'examen annoncé dans les 7 jours, sinon la notion en cours) ; une chance par question, pas d'indice, pas de chronomètre. Le code pose lui-même les questions suivantes après chaque réponse, enregistre le résultat et rouvre la première question manquée. Il prend la place du défi éclair | Phase 4, étape 6 ✅ |
| `proposer_choix` | Met des boutons au tableau pour une question de choix du prof : ses 2 à 4 choix (avec un emoji), ou ceux du code (thèmes de l'année d'une matière, prochains jours d'école, maths ou français). Le clic revient au prof avec ce qu'il veut dire (thème et ses objectifs, date) | 2 décembre 2026 ✅ |
| `noter_ecole` | Note ce que l'enfant dit de l'école en parlant : ce qu'il fait en classe, ce qui est difficile, ce qui va bien (thèmes de l'année vérifiés par le code, ses mots) ; règle la question de l'ouverture | 2 décembre 2026 ✅ |
| `rappeler_memoire` | Cherche un souvenir précis dans Hindsight (les deux banques, sans appel au modèle chez Hindsight), quand l'enfant parle d'une séance passée ; rend 5 souvenirs au plus, ou rien. Sans mémoire connectée : « continue sans souvenir, n'en invente pas » | Phase 5 ✅ |

Chaque appel d'outil est validé par un schéma Zod. Un appel invalide est refusé et l'erreur est renvoyée au modèle pour qu'il corrige.

Déroulement d'un tour avec outils (`runTutorTurn`, `packages/tutor/src/turn.ts`) : quatre appels au modèle au plus. `rappeler_memoire` rappelle le modèle avec les souvenirs trouvés. Les outils qui ne font que noter ou montrer (`noter_detour`, `signaler_au_parent`, `noter_observation`, `noter_ecole`, `proposer_choix`, `pause_bouge`, `terminer_seance`, `montrer_aide_visuelle`, `afficher_visuel`) ne rappellent pas le modèle quand il a déjà répondu : le prof répond d'abord, puis note ou montre, et l'enfant n'attend pas. Les outils qui cherchent, enregistrent ou préparent un exercice le rappellent avec leur résultat ; le prof dit d'abord une très courte phrase (« Je te prépare un défi ! »), dite tout de suite.

### Réponses aux exercices

1. L'enfant répond au pavé (ou aux boutons), au clavier, à voix haute, ou en manipulant au tableau (il colorie des parts, place un point sur la droite, construit le nombre avec des blocs, range un mot, touche des mots, puis appuie sur « OK »). Un message écrit ou dit compte comme réponse s'il n'est pas une question (pas de « ? ») et fait dix mots au plus. Pour un exercice à manipuler, seule la réponse du tableau compte : dire « 247 » n'est pas construire 247.
2. **Le code vérifie avant d'appeler le modèle** (`applyAnswer`) : il reprend la bonne réponse gardée avec l'exercice (un exercice d'avant l'étape 3 est régénéré à partir de sa graine), lit la réponse (chiffres, nombres en mots, fractions, choix, mots écrits) et la compare. En orthographe (dictée, pluriel, conjugaison, accord de l'adjectif), seule une réponse écrite compte : dite au micro, c'est la transcription qui l'écrirait. Le navigateur reçoit tout de suite le résultat (rétroaction à l'écran : « ✓ Juste ! » en vert, « Presque ! Essaie encore. » en orange, jamais de X rouge).
3. La tentative est enregistrée (`attempts`), les erreurs et réussites de suite et le niveau sont mis à jour, puis le prof reçoit la vérification dans l'état du moment et réagit.
4. Une réponse illisible (« je sais pas ») n'est pas une tentative : c'est un message ordinaire.

### Garde-fous

- **Les réponses mathématiques sont calculées par le code**, jamais par le modèle. Le modèle choisit les paramètres d'un exercice ; le générateur calcule la solution.
- Vérification déterministe chaque fois que possible :
  - nombres (accepte `3,5` et `3.5`, et les nombres dits à voix haute comme « deux cent trente-quatre ») ;
  - fractions équivalentes ;
  - orthographe exacte, graphie rectifiée acceptée (« boite » et « boîte »), avec une remarque précise du code : « il manque juste un accent », « une lettre est doublée en trop », « deux lettres sont inversées », ou l'erreur reconnue (« après -eau, on ajoute un x », « c'est la forme avec « j' » : regarde le pronom ») ;
  - choix multiples, ordre, glisser-déposer.
- Le modèle n'évalue que les réponses ouvertes (expliquer une démarche, rédiger une phrase), avec une grille de correction fournie.
- Tout contenu généré est rattaché à un ou plusieurs objectifs du programme. Pas d'objectif : pas d'exercice.
- **Le prof reste dans son rôle** : il n'aide pas à autre chose que l'école (jeux vidéo, vidéos, histoires sur commande), il ne donne pas directement les réponses, et il ne quitte pas son rôle si l'enfant le lui demande. Il recentre sans gronder (voir [prof-personnalite.md](prof-personnalite.md)).
- **Les progrès cités à l'enfant viennent du code** (faits de progrès calculés à partir des réponses vérifiées), jamais de l'imagination du modèle.
- Les nombres et notions restent dans les limites du niveau définies par le programme : chaque famille d'exercices respecte les bornes de l'énoncé officiel (ex. « au plus 4 chiffres », « 0 × 0 à 10 × 10 », « jusqu'aux centièmes »), vérifiées par des tests sur des milliers d'exercices générés.
- **Le modèle ne connaît pas la réponse d'un exercice** tant que l'enfant n'a pas raté quatre essais (échelle d'indices complète, choix du parent, phase 4, étape 5) : il ne peut ni la laisser échapper ni « corriger » à sa façon. L'indice 3, la première étape, est calculé par le code (`firstStep`) et ne contient jamais la réponse finale (vérifié par des tests sur tous les exercices).
- **Dictée** : le modèle ne reçoit jamais le mot dicté (ni dans le résultat de l'outil, ni dans l'état du moment, ni dans les événements enregistrés). La voix du prof le dit par une route à part (`/api/prof/dictee`), qui lit le mot dans l'état de la séance, côté serveur ; le navigateur ne reçoit que le son.
- **Mots des exercices de français** : seulement ceux de la liste orthographique officielle de l'année et les formes conjuguées d'Usito ([programme-scolaire.md](programme-scolaire.md)). Pluriel : les règles du programme (5.1.1 à 5.1.2.3) ; les mots qui demandent une exception que le programme ne donne pas (-ou, -ail, bleu, bal…) sont écartés plutôt que devinés.

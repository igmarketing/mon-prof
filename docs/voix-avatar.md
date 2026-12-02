# Voix, reconnaissance vocale et profs illustrés

## Les six profs

À la création du profil, **l'enfant choisit son prof parmi six** (trois femmes et trois hommes), en voyant leur portrait et en écoutant chacun se présenter (« Salut ! Moi, c'est Camille… »). Il peut réécouter autant qu'il veut, puis il touche celui qu'il préfère. **Chaque prof a son nom**, le même pour tous les enfants : le parent ne le choisit pas. Changer de prof (dans « Modifier le profil ») change aussi le nom ; à éviter, sauf si l'enfant le demande, pour que la relation se construise.

| Prof | Nom | Allure |
|---|---|---|
| `femme-tresse` | Camille | Tresse blonde, lunettes rondes, cardigan rouge |
| `femme-bandeau` | Émilie | Cheveux bruns ondulés, bandeau jaune, chandail sarcelle |
| `femme-chignon` | Rosalie | Chignon roux avec un crayon, cardigan moutarde |
| `homme-boucles` | Félix | Boucles brunes, lunettes, crayon sur l'oreille |
| `homme-noeud` | Olivier | Cheveux blonds, lunettes rondes, nœud papillon |
| `homme-barbe` | Mathieu | Cheveux et barbe roux, chemise à carreaux |

Les noms et le sexe de chaque prof sont dans `packages/db/src/constants.ts` (`TUTOR_CHARACTER_INFO`). Le sexe du prof donne la voix et les accords (« ta prof », « ton prof ») : la colonne `tutor_avatar` (`femme` ou `homme`) suit toujours le prof choisi (`tutor_character`).

| Voix | Voix Azure par défaut | Autre voix possible (réglage) |
|---|---|---|
| Femme | `fr-CA-SylvieNeural` | `fr-CA-Sylvie:DragonHDLatestNeural` (Sylvie HD) |
| Homme | `fr-CA-ThierryNeural`, choisie par le parent après un test d'écoute | `fr-CA-Thierry:DragonHDLatestNeural` (Thierry HD), `fr-CA-AntoineNeural`, `fr-CA-JeanNeural` |

Pourquoi les voix standard par défaut : le débit se règle directement dans Azure (important pour le TDAH) et leur consommation du quota gratuit est connue.

Voix fr-CA du catalogue Azure (vérifié le 1er décembre 2026) : Sylvie, Thierry, Antoine et Jean en standard ; Sylvie et Thierry en HD (Dragon HD). Aucune autre voix féminine fr-CA.

La voix est un **réglage** de l'espace parent (stocké en base), jamais une valeur codée en dur.

### Voix HD (Dragon HD) : ce qu'on a testé

Test fait le 1er décembre 2026 avec la ressource F0 en `canadacentral` (SDK Speech 1.53) :

- Les voix HD **fonctionnent sur le palier F0** et renvoient les **visèmes** et les **frontières de mots**, comme les voix standard.
- Le débit (`<prosody rate>`) **n'est pas pris en charge** par les voix HD (doc Microsoft) ; au test, `-15 %` n'a presque rien changé. Pour ralentir une voix HD, le navigateur joue l'audio plus lentement (`playbackRate`, avec `preservesPitch`) ; les visèmes et les mots suivent le temps du média, donc restent synchronisés. Les pauses (`<break>`) fonctionnent.
- Le rendu HD varie un peu d'une synthèse à l'autre ; le cache audio garde la première version.
- Non confirmé : si un caractère HD compte comme un caractère standard dans les 500 000 gratuits. À surveiller avec le compteur et la métrique « Synthesized Characters » du portail Azure. Sur F0, rien n'est facturé dans tous les cas.
- Si une voix HD pose problème, on bascule sur la voix standard de même nom (réglage, sans changer de code).

## Synthèse vocale : Azure Speech

- Palier **gratuit F0** : 500 000 caractères par mois en voix neuronales standard. Rendu à la limite, Azure arrête de répondre jusqu'au mois suivant. **Aucune facturation possible sur F0.**
- Au-delà, il faudrait passer au palier payant S0, à environ 15 $ US par million de caractères (prix observé en octobre 2026). Le palier payant n'inclut pas les 500 000 caractères gratuits.
- Estimation : environ 900 caractères par minute de parole. 30 minutes de séance par jour au total, dont environ la moitié parlée par le prof, donne environ 400 000 caractères par mois.

### Fonctionnement

- Appels faits **par le serveur** (la clé Azure ne va jamais au navigateur), avec le SDK Speech officiel.
- Synthèse **phrase par phrase** pendant que le modèle écrit, pour réduire le délai.
- SSML : débit légèrement ralenti par défaut (réglable), courtes pauses après les questions. Avec une voix HD, le ralentissement se fait à la lecture dans le navigateur (voir plus haut).
- Événements récupérés : **visèmes** (pour la bouche) et **frontières de mots** (pour surligner les sous-titres).
- **Cache audio** des phrases qui reviennent souvent (« Bravo ! », « On recommence ? »), indexé par texte + voix + débit.
- **Dictée** (phase 4, étape 3) : le bouton « 🔊 Écouter le mot » du tableau appelle `/api/prof/dictee`, qui synthétise « un piano » avec la voix et le débit du prof de l'enfant. Le mot est lu dans l'état de la séance, côté serveur : il n'est jamais envoyé au navigateur en texte. Un mot de la liste ne coûte qu'une fois par voix (cache en mémoire).
- **Compteur de caractères** mensuel en base, affiché au parent. À 95 % du quota, bascule automatique sur la voix de secours jusqu'au mois suivant.
- Le palier F0 limite aussi le nombre de requêtes par minute (valeur à confirmer) : on regroupe par phrase, jamais par mot.

## Voix de secours : Pocket TTS (sur le VPS)

- Modèle de Kyutai, pensé pour fonctionner sur processeur, supporte le français et le clonage de voix à partir d'un court fichier WAV.
- Deux voix de référence à enregistrer : une femme et un homme au **parler québécois neutre**, **avec le consentement des personnes enregistrées**.
- Ces enregistrements sont **privés** : volume du VPS (`/data/voices/`), jamais dans le dépôt public.
- La fidélité de l'accent sera validée au prototype.
- Pas de visèmes : la bouche est animée à partir du volume de l'audio (voir plus bas).

## Reconnaissance vocale : Azure fr-CA, Whisper en relais

- Moteur par défaut : **Azure Speech en fr-CA** (choix du parent le 1er décembre 2026, après essais au micro).
- Relais : **`faster-whisper`** dans le service `speech`, modèle `large-v3-turbo`, utilisé automatiquement quand Azure refuse (quota atteint, deux enfants en même temps).
- Le parent change le moteur (Whisper ou Azure fr-CA) et le modèle Whisper (`small`, `medium`, `large-v3-turbo`) dans ses réglages, sans redémarrage. Le service garde en mémoire les modèles déjà chargés ; un nouveau modèle se charge au premier usage (jusqu'à une minute).
- Langue forcée en français ; on lui fournit en indice les mots de l'exercice en cours, ce qui améliore la reconnaissance.
- **Bouton « Parle au prof »** : un clic commence l'écoute et un deuxième clic envoie ; ou bien l'enfant maintient le bouton (ou la barre d'espace) et relâche pour envoyer (seuil : 0,4 s). Un appui de moins de 0,3 s est ignoré sans message. 30 secondes maximum. Parler coupe la voix du prof.
- **Début de la parole** : le micro reste ouvert (ouvert dès l'arrivée sur la page si la permission est déjà accordée) et garde en mémoire les **0,4 s qui précèdent l'appui**. À l'appui, cette pré-écoute est ajoutée au début, car on commence souvent à parler en appuyant. Sans elle, une phrase commencée 0,4 s trop tôt devenait « Tu peux m'aider avec les fractions? ». Pas de pré-écoute quand l'enfant coupe la parole au prof, pour ne pas reprendre sa voix. Cet audio reste dans le navigateur et n'est envoyé qu'après un appui.
- **Fin de la parole** : l'écoute continue 0,25 s après le relâchement (on relâche souvent pendant la dernière syllabe), puis 0,5 s de silence est ajouté avant la reconnaissance. Raison : quand l'audio s'arrête en plein son, Azure jette la fin de la phrase (« ce qu'est un carré » devenait « ce qu'est un »). Ce n'est pas une limite de pause : tant que le bouton est maintenu, l'enfant peut s'arrêter aussi longtemps qu'il veut.
- **Azure en direct** : l'audio part vers Azure pendant que l'enfant parle, et ses mots s'affichent au fur et à mesure. Au relâchement, il ne reste qu'à confirmer la fin (environ 0,3 s pour une phrase courte, 0,5 s pour une longue). La fin est confirmée par la fin de session d'Azure, ou dès qu'un résultat final arrive après le relâchement sans nouveau mot pendant 0,2 s : pour une phrase longue, avec des pauses, Azure n'envoie pas toujours sa fin de session (essais du 1er décembre 2026 : texte complet en 0,38 s, mais 8 s d'attente, puis Whisper). Au plus 3 s : au-delà, on garde le texte déjà reconnu, et Whisper ne sert que si Azure n'a rien reconnu. Le navigateur se connecte à Azure avec un **jeton de 10 minutes** remis par le serveur (`/api/proto/speech-token`) ; la clé Azure ne quitte jamais le serveur. Si Azure échoue (quota, deux enfants en même temps, réseau), l'audio gardé dans le navigateur est envoyé à Whisper.
- Le texte reconnu s'affiche ; l'enfant peut le corriger ou répondre autrement (clic, clavier, dessin).
- Les nombres dits à voix haute sont convertis par le vérificateur de réponses (« trois et demi » → 3,5).
- Le micro exige une page en **HTTPS** (fourni par Coolify).
- Le navigateur capte le micro en **16 kHz mono** (processeur audio `AudioWorklet`, fichier `apps/web/public/worklets/mon-prof-capture.js` : la politique de sécurité du contenu refuse les scripts chargés depuis un `blob:`) : format lu par Azure en direct, et envoyé en WAV à Whisper. Le contexte audio est créé à 16 kHz pour que le navigateur ré-échantillonne lui-même (Chrome, Edge, Safari) ; Firefox refuse, et un filtre passe-bas maison prend le relais (sans filtre, les aigus des « s » et des « ch » se replient dans la parole).
- **Audio brut** : pas de filtre de bruit ni de gain automatique du navigateur, comme le recommandent les guides de reconnaissance vocale (Google Cloud, Deepgram) : ces traitements retirent des indices dont le modèle a besoin. L'annulation d'écho reste active (voix du prof dans les haut-parleurs du portable). Le prototype permet de réactiver les filtres pour comparer.
- **Micro conseillé** : celui du portable, ou un casque branché par fil ou USB. Un micro Bluetooth passe en mode « mains libres » (qualité téléphone, 8 ou 16 kHz) et la reconnaissance en souffre ; le prototype affiche le micro utilisé et avertit dans ce cas.
- Indice de contexte : la dernière phrase du prof est envoyée avec l'audio (`initial_prompt` pour Whisper, liste de phrases pour Azure).

La reconnaissance de la voix d'enfants est moins précise que celle d'adultes. C'est une raison de plus pour toujours offrir une autre façon de répondre.

### Comparaison Whisper et Azure fr-CA

Au prototype, Whisper `small` a mal compris des mots seuls dits par le parent (« carré » → « câlin », « sentences » → « centaines »). D'où le passage à `large-v3-turbo`, et l'option **Azure Speech en fr-CA** (modèle entraîné sur le français du Canada), plus rapide. Le réglage « Comparer Whisper et Azure » lance les deux moteurs sur le même enregistrement.

- Palier F0 : **5 heures d'audio gratuites par mois** en reconnaissance en temps réel, et **une seule requête à la fois** (limite non ajustable). Sources : page de prix et page des quotas d'Azure Speech, consultées le 1er décembre 2026.
- Liste de phrases (mots attendus de l'exercice) prise en charge en temps réel.
- Estimation : quelques minutes de parole de l'enfant par séance, soit environ 1 à 3 heures par mois pour deux enfants.
- Si Azure refuse (quota atteint ou deux enfants en même temps), Whisper prend le relais (déjà en place dans le prototype).

Banc d'essai sur le laptop (16 processeurs, int8), 6 énoncés courts générés par Azure (« Carré. », « Sentences. », « C'est un carré. », « Les centaines. », « Trois cent quarante-deux. », « Je pense que c'est un triangle. ») :

| Moteur | Délai médian | Mots seuls « carré » et « sentences » | Phrases |
|---|---|---|---|
| Whisper `small` | 0,9 s | Ratés (« Carille », « Santance ») | Justes |
| Whisper `medium` | 2,7 s | Justes | Justes |
| Whisper `large-v3-turbo` | 4,1 s | Justes | Justes |
| Azure fr-CA | 0,5 à 0,8 s | Justes | Justes |

Le `beam_size` 5 n'améliore rien ici et ralentit un peu. Dans l'application (envoi compris), `large-v3-turbo` prend environ 3,7 s par énoncé court sur le laptop. Pourquoi c'est long même pour un mot : Whisper traite toujours une fenêtre de 30 secondes, donc le coût dépend surtout de la taille du modèle, pas de la durée de la phrase. Ces fichiers sont une voix adulte propre : le vrai test reste la voix des enfants au micro, et la mesure sur le processeur du VPS.

## Les profs illustrés

Décidé avec le parent le 2 décembre 2026, après deux essais écartés : un avatar 3D VRoid (style manga) et des personnages MakeHuman (trop « jeu vidéo »). Les profs sont des **illustrations en papier découpé 2D**, de la qualité d'un livre pour enfants, animées par le code.

### Création des illustrations (Codex)

Les illustrations sont **générées par IA avec Codex** (outil de génération d'images, avec le forfait ChatGPT du parent ; la connexion « Sign in with ChatGPT » de l'app ne le permet pas). C'est la seule exception à la règle « pas d'images IA » : les visuels du tableau restent dessinés par le code. Les fichiers de travail (consignes, portraits, variantes) restent hors du dépôt, dans `data/avatars/`.

1. **Portrait de base** : de face, regard vers l'enfant, bouche fermée avec un léger sourire, bras le long du corps, fond crème uni. Le style est donné par une image de référence du parent (papier découpé).
2. **14 variantes** du même portrait, retouchées par Codex : 7 bouches (`a`, `e`, `i`, `o`, `u`, `f`, `sourire`) et 7 yeux avec sourcils (`fermes`, `mi`, `rieurs`, `surpris`, `doux`, `haut`, `clin`). Codex garde le cadrage au pixel près.
3. **Découpe** (`tools/avatars/process_sprites.py`, dans Blender pour numpy et l'écriture WebP) : chaque variante est alignée sur le portrait (échelle et décalage), comparée à lui, et seule la partie qui change est gardée, avec un bord adouci et les couleurs égalisées. Sortie : `apps/web/public/avatars/<prof>/` (portrait et morceaux en WebP, environ 500 Ko par prof) et `apps/web/src/lib/avatar/puppet/sprites.json` (boîtes des yeux et de la bouche). `tools/avatars/preview_sprites.py` montre des combinaisons pour vérifier qu'aucune couture ne se voit.

Pour ajouter ou refaire un prof : `tools/avatars/generate.sh portrait <prof> <image-de-style>`, puis `tools/avatars/generate.sh variantes <prof>` (consignes dans `tools/avatars/prompts/`, Codex de l'app indiqué par `CODEX`), relancer la découpe, puis changer `SPRITES_VERSION` (`sprites.ts`) pour que les navigateurs reprennent les nouvelles images. Un nouveau prof s'ajoute aussi à `TUTOR_CHARACTERS` (avec une migration de l'énumération `tutor_character`).

### Animation (`PuppetProf` et `PuppetStage`)

- Le portrait, avec par-dessus toutes les variantes des yeux et de la bouche, cachées ; le code montre la bonne à chaque instant (aucune image n'est chargée pendant la séance).
- **Clignements** toutes les 2,5 à 6 s (mi-clos, fermés, mi-clos ; parfois deux de suite).
- **Respiration et léger balancement** du buste par une transformation CSS ; rien ne bouge en mode calme ni avec `prefers-reduced-motion` (les expressions et les clignements restent).
- Le cadre montre la tête et les épaules, ancré en haut ; le panneau prend la couleur du papier du portrait.

### Synchronisation des lèvres

1. **Avec Azure** : chaque visème (0 à 21) donne une des 7 bouches (`VISEME_MOUTH` dans `apps/web/src/lib/avatar/puppet/expressions.ts`, testé) ; une bouche reste au moins 45 ms (pas de scintillement). Silence et « p b m » : bouche fermée.
2. **Sans visèmes** (voix de secours) : la bouche suit le volume de l'audio (Web Audio `AnalyserNode`).

Les visèmes et les frontières de mots fr-CA sont confirmés (Sylvie et Thierry, F0). Le navigateur lit la position dans l'audio avec `audio.currentTime` (temps du média) : les visèmes et le mot surligné restent synchronisés même quand la lecture est ralentie pour une voix HD.

### Expressions et réactions

Onze expressions, chacune une paire yeux + bouche, avec une petite inclinaison ou un mouvement du buste : chaleureux (au repos), joie, bravo, rire, surprise, réflexion, écoute, encourage, clin d'œil, empathie, calme. Le parent peut les essayer dans `/proto`.

**Le visage réagit tout de suite, sur décision du code** (jamais du modèle) :

| Moment | Expression |
|---|---|
| L'enfant parle ou le micro transcrit | Écoute (tête penchée, petits hochements) |
| Le modèle prépare sa réponse | Réflexion (regard vers le haut) |
| Réponse vérifiée juste | Bravo (yeux rieurs, grand sourire, petit bond) |
| Réponse pas encore juste | Encourage (sourcils doux, sourire) ; jamais de tristesse |
| Météo « Pas fort » / « Super » | Empathie / joie |
| Pause | Calme |

Le modèle insère aussi des balises (`<emotion nom="joie"/>`, `<geste nom="pouce"/>`) dans son texte. Le serveur les retire avant la voix et les envoie avec leur place dans la phrase ; le navigateur les joue au début du mot qui suit (voir [ia-modeles.md](ia-modeles.md)).

| Balise | Expression |
|---|---|
| `emotion` : `joie`, `calme`, `surprise`, `tristesse` | joie, écoute (les yeux mi-clos du « calme » sont gardés pour la pause), surprise, empathie |
| `geste` : `saluer` | joie |
| `geste` : `pouce`, `applaudir`, `tape_main` | bravo |
| `geste` : `pointer`, `reflechir` | encourage, réflexion |

Les gestes des bras (pointer le tableau, pouce levé, étirements de la pause bouge) demanderaient des illustrations de poses : plus tard.

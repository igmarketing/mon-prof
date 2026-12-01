# Voix, reconnaissance vocale et avatar

## Les deux avatars

À la création du profil, **l'enfant choisit son prof en écoutant les deux voix** : chaque avatar se présente avec la même courte phrase, l'enfant peut réécouter autant qu'il veut, puis il touche celui qu'il préfère. Le parent donne ensuite un nom au prof (avec l'enfant). Chaque avatar a sa voix québécoise.

| Avatar | Voix Azure par défaut | Autre voix possible (réglage) |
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

## Avatar 3D

### Création (VRoid Studio)

- Deux personnages créés avec **VRoid Studio** (gratuit), style dessin animé chaleureux, allure de prof sympathique.
- Export au format **VRM** : `apps/web/public/avatars/femme.vrm` et `homme.vrm`.
- Expressions requises dans le fichier exporté :
  - bouche : `aa`, `ih`, `ou`, `ee`, `oh` ;
  - clignement : `blink` ;
  - émotions : `happy`, `relaxed`, `surprised`, `sad` (utilisée avec parcimonie).
- Taille visée : moins de 20 Mo par avatar (textures réduites si nécessaire).
- Exporter de préférence en **VRM 1.0** : le format 0.x n'a pas l'expression `surprised`. Les deux formats fonctionnent ; la pose de repos détecte elle-même le sens de rotation des bras, qui diffère entre 0.x et 1.0.

### Rendu

- three.js + **@pixiv/three-vrm** (MIT), qui lit directement les expressions des fichiers VRoid.
- Gestes avec des animations VRMA (**@pixiv/three-vrm-animation**) : saluer, pointer le tableau, pouce levé, réfléchir, applaudir, étirements pour les pauses bouge. Vérifier la licence de toute animation téléchargée.
- Mouvements au repos générés par code : respiration, clignements aléatoires (toutes les 2 à 6 s), regard vers l'enfant, légers mouvements de tête.
- L'avatar n'est jamais figé : pendant que le modèle réfléchit, il joue l'animation « réfléchir ».
- Mode léger (résolution réduite, sans ombres) pour les laptops plus faibles. Objectif : 60 images par seconde.

### Synchronisation des lèvres

1. **Avec Azure** : les visèmes (identifiants de 0 à 21) sont convertis vers les 5 voyelles VRM (`aa`, `ih`, `ou`, `ee`, `oh`) selon une table de correspondance, avec lissage (montée 55 ms, descente 80 ms). Table et lissage : `apps/web/src/lib/avatar/lip-sync.ts` (testés).
2. **Sans visèmes** (voix de secours) : analyse du volume de l'audio dans le navigateur (Web Audio `AnalyserNode`) pour estimer l'ouverture de la bouche.

Les visèmes et les frontières de mots fr-CA sont confirmés (Sylvie et Thierry, F0). Le navigateur lit la position dans l'audio avec `audio.currentTime` (temps du média) : les visèmes et le mot surligné restent synchronisés même quand la lecture est ralentie pour une voix HD.

Au chargement d'un modèle, le prototype liste les expressions requises qui manquent dans le fichier VRM.

### Émotions et gestes

Le modèle insère des balises (`<emotion nom="joie"/>`, `<geste nom="pointer"/>`) dans son texte. Le serveur les retire avant la voix et les envoie à l'avatar avec leur phrase et leur place dans la phrase ; le navigateur les joue au début du mot qui suit (voir [ia-modeles.md](ia-modeles.md)).

| Balise | Avatar (phase 4, étape 1) |
|---|---|
| `emotion` : `joie`, `calme`, `surprise`, `tristesse` | Expressions VRM `happy`, `relaxed`, `surprised`, `sad` : montée de 0,25 s, tenue de 1,2 s (1,5 s au plus), retour au neutre ; plus faibles en mouvements réduits, tristesse toujours légère |
| `geste` : `saluer`, `pouce`, `applaudir`, `tape_main` | En attendant les animations VRMA : expression `happy` |
| `geste` : `pointer`, `reflechir` | Rien encore (animations VRMA à venir) |

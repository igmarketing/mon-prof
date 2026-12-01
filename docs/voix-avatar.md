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
- **Compteur de caractères** mensuel en base, affiché au parent. À 95 % du quota, bascule automatique sur la voix de secours jusqu'au mois suivant.
- Le palier F0 limite aussi le nombre de requêtes par minute (valeur à confirmer) : on regroupe par phrase, jamais par mot.

## Voix de secours : Pocket TTS (sur le VPS)

- Modèle de Kyutai, pensé pour fonctionner sur processeur, supporte le français et le clonage de voix à partir d'un court fichier WAV.
- Deux voix de référence à enregistrer : une femme et un homme au **parler québécois neutre**, **avec le consentement des personnes enregistrées**.
- Ces enregistrements sont **privés** : volume du VPS (`/data/voices/`), jamais dans le dépôt public.
- La fidélité de l'accent sera validée au prototype.
- Pas de visèmes : la bouche est animée à partir du volume de l'audio (voir plus bas).

## Reconnaissance vocale : Whisper (sur le VPS)

- `faster-whisper` dans le service `speech`. Modèle réglable (`large-v3-turbo` si le délai le permet, sinon `medium` ou `small`).
- Langue forcée en français ; on lui fournit en indice les mots de l'exercice en cours, ce qui améliore la reconnaissance.
- **Appuyer pour parler** : l'enfant maintient le bouton (ou la barre d'espace), 30 secondes maximum.
- Le texte reconnu s'affiche ; l'enfant peut le corriger ou répondre autrement (clic, clavier, dessin).
- Les nombres dits à voix haute sont convertis par le vérificateur de réponses (« trois et demi » → 3,5).
- Le micro exige une page en **HTTPS** (fourni par Coolify).

La reconnaissance de la voix d'enfants est moins précise que celle d'adultes. C'est une raison de plus pour toujours offrir une autre façon de répondre.

## Avatar 3D

### Création (VRoid Studio)

- Deux personnages créés avec **VRoid Studio** (gratuit), style dessin animé chaleureux, allure de prof sympathique.
- Export au format **VRM** : `apps/web/public/avatars/femme.vrm` et `homme.vrm`.
- Expressions requises dans le fichier exporté :
  - bouche : `aa`, `ih`, `ou`, `ee`, `oh` ;
  - clignement : `blink` ;
  - émotions : `happy`, `relaxed`, `surprised`, `sad` (utilisée avec parcimonie).
- Taille visée : moins de 20 Mo par avatar (textures réduites si nécessaire).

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

Le modèle insère des balises (`<emotion nom="joie"/>`, `<geste nom="pointer"/>`) dans son texte. Le serveur les retire avant la voix et les envoie à l'avatar au bon moment dans la phrase (voir [ia-modeles.md](ia-modeles.md)).

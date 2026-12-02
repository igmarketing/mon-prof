# Pédagogie adaptée au TDAH

Les deux enfants qui utiliseront Mon Prof ont un TDAH. **Ce document a priorité sur toute autre considération de design.** Toute fonctionnalité visible par un enfant doit respecter la liste de vérification à la fin.

Le point de départ du projet : lire des astuces avant de faire les devoirs ne suffisait pas, même avec les explications sous les yeux. L'enfant a besoin que quelqu'un **lui explique, lui montre des exemples et fasse avec lui**. Le prof virtuel existe pour ça.

La personnalité du prof, ses encouragements, sa façon de garder le cap quand l'enfant sort du sujet et la prévention du décrochage sont décrits dans [prof-personnalite.md](prof-personnalite.md).

## Principes

1. **Montrer avant d'expliquer.** Toujours un exemple concret avant la règle. Jamais un bloc de théorie.
2. **Je fais, on fait, tu fais.** Le prof fait un exemple à voix haute, puis un exemple *avec* l'enfant, puis l'enfant essaie seul. C'est le modèle de l'enseignement explicite.
3. **Une seule chose à la fois.** Une consigne, une question, un élément principal à l'écran.
4. **Court.** Au plus 3 phrases courtes (environ 20 secondes de parole) avant de redonner la parole à l'enfant.
5. **Multisensoriel, et le visuel d'abord.** Chaque notion est entendue (voix), vue (visuel au tableau) et manipulée (cliquer, glisser, dessiner, dire). Le visuel passe avant tout (demande du parent, 1er décembre 2026) : l'enfant comprend très difficilement en lisant ou en écoutant seulement. Chaque explication et chaque nouvelle notion ont un visuel ; dès que l'enfant dit « je comprends pas », « montre-moi », hésite ou se trompe, le prof en montre un. Le plus de visuels possible, en mathématique comme en français (voir [visuels-interactions.md](visuels-interactions.md)).
6. **Rétroaction immédiate et précise.** L'enfant sait tout de suite si c'est réussi, et pourquoi.
7. **Succès fréquents.** Viser environ 80 % de réussite : assez facile pour rester motivé, assez difficile pour apprendre. La difficulté s'ajuste en continu.
8. **Bouger fait partie du travail.** Des pauses actives sont prévues, pas tolérées.
9. **Routine prévisible.** Chaque séance suit la même structure ; l'enfant sait toujours où il en est.
10. **Le prof guide, l'enfant choisit.** C'est le prof qui mène, comme un enseignant qui annonce le programme de la journée ; l'enfant n'a jamais à lui dire quoi faire. Mais il choisit parmi des propositions précises, toujours en boutons au tableau (« On prépare ton examen de vendredi, ou on continue les fractions ? »). Jamais de question ouverte comme « Qu'est-ce que tu veux faire ? ».
11. **L'effort est félicité, pas le talent.** « Tu as persévéré » plutôt que « Tu es bon ».

## Structure d'une séance

Durée par défaut : 20 à 25 minutes. Elle se règle dans le profil de chaque enfant.

| Étape | Durée | Contenu |
|---|---|---|
| 1. Accueil | 1 à 3 min | Salutation, météo de l'humeur (3 choix en images), puis l'ouverture guidée : examens, ce qu'il fait en classe, ce qui est difficile, choix du jour (boutons) |
| 2. Réchauffement | 2-3 min | 2 ou 3 questions de révision prévues par la répétition espacée : succès rapide pour démarrer |
| 3. Notion du jour | 5-7 min | Je fais → on fait → tu fais, avec un visuel au tableau |
| 4. Pause bouge | 1 min | Mouvement guidé par l'avatar (étirements, sauts, respiration) |
| 5. Pratique | 5-7 min | Exercices courts, difficulté adaptative |
| 6. Défi | 2-3 min | Mini-jeu ou défi lié à la notion |
| 7. Bilan | 1 min | L'enfant dit ce qu'il a appris, étoiles gagnées, au revoir |

Une barre de progression en étapes (pas un compte à rebours) montre en tout temps où on en est. Une pause bouge s'insère environ toutes les 8 à 10 minutes **de travail**, ou plus tôt si l'enfant décroche.

**Le moment de la pause bouge est décidé par le code** (`packages/tutor/src/breaks.ts`, corrigé à la demande du parent le 2 décembre 2026 : elle arrivait après le premier exercice, parce que le prof suivait l'ordre des étapes). Le compteur part à la fin de l'accueil (les questions de l'ouverture ne comptent pas), puis repart à chaque pause ; la fréquence vient du profil (« Pause bouge toutes les … minutes »). L'état du moment dit au prof « pas encore, dans environ N min » ou « c'est le temps ». Le code refuse `pause_bouge` et `changer_etape` vers la pause avant l'heure, sauf s'il décroche (signaux du code), s'il la demande (« pause », « bouger » dans ses mots ou le bouton touché), au 3e détour, ou par une journée « pas fort » après la moitié du temps. Si la pause n'est pas due à la fin de la notion du jour, le plan passe à la pratique et la pause vient plus tard : l'étape « Pause bouge » compte quand même comme faite (son étoile). Pendant la pause, le tableau montre un bouton **« ✅ C'est fait ! »** : l'enfant n'a pas à parler pour dire qu'il a fini. Le parent peut **désactiver les pauses bouge** dans le profil : l'étape disparaît de la barre (6 étapes) et le code refuse toute pause.

Depuis la phase 4, étape 5, le code tient ce plan (`packages/tutor/src/plan.ts`) : l'étape en cours, son début, les étapes faites et le défi éclair. Les étapes « souples » (réchauffement, notion, pratique, défi) s'allongent avec la durée de séance du profil. Le prof passe à l'étape suivante avec `changer_etape` (jamais en arrière) ; le code suit aussi tout seul : le premier exercice ouvre le réchauffement, la pause bouge ouvre la pause, un exercice après la pause ouvre la pratique, la fin de séance fait le bilan. Le plan guide sans forcer : le prof raccourcit ou saute une étape si l'enfant est fatigué ou en plein élan.

- **Accueil** : la salutation est dite par le code, tout de suite, pendant que le tableau demande la météo de l'humeur (☀️ Super, ⛅ Correct, 🌧️ Pas fort). Le prof (le modèle) parle seulement une fois la météo choisie : sa réponse n'arrive jamais avant le choix de l'enfant, et il n'y a pas deux réponses de suite (corrigé après le premier essai réel, 2 décembre 2026). Le prof s'adapte à la météo (« pas fort » : douceur, deux choix faciles, tâches plus courtes, pause plus tôt) ; le parent la voit dans « Suivi ». Puis vient l'ouverture guidée (plus bas).
- **Réchauffement** : des révisions dues déjà réussies la dernière fois (répétition espacée FSRS, phase 5), puis des notions réussies du premier coup un autre jour, au niveau 1.
- **Défi éclair** : 3 réussites sur la notion en cours, un cran plus difficile que le niveau conseillé ; une étoile bonus s'il va au bout.

## Le prof guide : l'ouverture et le choix du jour

Après le premier essai réel avec un enfant (2 décembre 2026), le parent a demandé que **le prof guide l'enfant, et jamais l'inverse** : « l'enfant ne sait pas quoi dire au début ; c'est le prof qui doit guider l'enfant ; il doit toujours offrir plusieurs choix que l'enfant peut facilement choisir avec un simple clic, ou parler pour proposer autre chose ». Le prof ne force toujours pas une notion précise, mais il propose, et l'enfant choisit parmi ses propositions.

### Ce que le prof sait

- **Le programme de l'année**, par thèmes : 8 en mathématique (les grands nombres, additions et soustractions, multiplications et divisions, fractions, nombres décimaux, géométrie, mesure, diagrammes et hasard) et 8 en français (orthographe des mots, féminin et pluriel, classes de mots, accords, conjugaison, phrase et ponctuation, vocabulaire, lire et écrire des textes). Seuls le libellé et l'image sont à nous : chaque thème renvoie aux objectifs officiels validés de l'année (`packages/curriculum/src/themes.ts`). Le prof reçoit chaque thème avec ses objectifs (énoncés abrégés, ceux qui ont des exercices du code d'abord).
- **Ce que l'enfant dit de l'école** : ce qu'il fait en classe en maths et en français, ce qui est difficile pour lui, ce qui va bien (table `school_notes`, avec la date).
- **Ses forces et ses difficultés observées** par le code dans ses réponses vérifiées des 30 derniers jours : difficile = au moins 3 exercices et moins de la moitié réussis du premier coup, ou une notion oubliée deux fois ; réussit bien = 80 % du premier coup, ou une notion consolidée (FSRS).
- **Ses dernières séances** : ce qu'on a pratiqué et combien de réussites du premier coup.

### L'ouverture guidée (code : `packages/tutor/src/opening.ts`)

Le code tient l'ordre des questions et prépare leurs boutons ; le prof les pose avec sa voix et réagit aux réponses. Une question à la fois ; chaque bouton touché est noté par le code lui-même (pas besoin du modèle pour enregistrer un examen ou ce qu'il voit en classe) ; s'il répond en parlant, le prof le note avec ses outils (`enregistrer_examen`, `noter_ecole`).

1. **La météo** de l'humeur.
2. **Les examens, toujours** : « As-tu un examen bientôt ? » (oui en français, oui en maths, non, je ne sais pas). S'il en a un : la date (les 5 prochains jours d'école, plus tard, je ne sais pas), puis les notions (les thèmes de la matière) ; le code enregistre l'examen avec les objectifs du thème. Un examen déjà connu est rappelé (« As-tu un autre examen bientôt ? »).
3. **Ce qu'il fait en classe**, en maths puis en français, si on ne le sait pas depuis 10 jours : une grille des thèmes de la matière, en images. Si on le savait déjà, une seule touche : « C'est encore les fractions en classe ? ». Puis : « Les fractions, c'est comment pour toi ? » (ça va bien, un peu difficile, difficile).
4. **Ce qui est difficile pour lui**, si on ne le sait pas depuis 14 jours : oui en maths, oui en français, non ça va ; puis le thème.
5. **Le choix du jour** : 2 ou 3 propositions classées par le code, chacune avec sa raison sous le bouton, puis « Autre chose » (la matière, puis la grille des thèmes). Ordre : un examen dans les 14 jours (« Ton examen vendredi ») ; ce qu'il dit difficile ; ce que le code voit difficile (« On s'y entraîne encore ») ; la suite de la dernière séance (« On continue ») ; ce qu'il voit en classe (« Comme en classe ») ; une révision due (« Une petite révision »). Un seul choix par thème.

À la première séance, l'ouverture compte environ 6 touches ; ensuite, d'habitude 3 (météo, examens, choix du jour), avec les questions sur la classe environ toutes les deux semaines. Une question montrée deux fois sans réponse (l'enfant parle d'autre chose) est laissée de côté. Si l'enfant demande lui-même quelque chose d'école, le prof accepte : l'ouverture se termine dès que le travail commence. À la fin, le prof annonce le plan en une phrase et lance le réchauffement.

**Tout au long de la séance**, chaque question de choix du prof a ses boutons (outil `proposer_choix` : « Une pause ou plus facile ? », « Présent ou futur ? »). L'enfant touche ou répond en parlant ; il n'a jamais à inventer quoi faire.

**Se concentrer sur ce qui est difficile** : un examen proche passe avant tout ; ensuite ce que l'enfant trouve difficile et ce que le code voit difficile, doucement, avec des visuels et des succès fréquents. Ce qu'il réussit bien sert au réchauffement et aux défis.

La date du jour sert à connaître l'année scolaire et le nombre de jours avant un examen. Le ministère ne donne pas de calendrier mois par mois (les tableaux disent quoi apprendre dans l'année, pas quand) : le prof ne devine jamais où la classe est rendue, il le **demande**. Le parent voit dans « Suivi » ce que l'enfant a dit de l'école et peut retirer ce qui est mal compris.

### Préparer un examen

1. L'enfant (ou le parent) dit au prof « J'ai un examen mercredi sur… ». Il peut aussi montrer une photo de sa feuille d'examen ou de révision.
2. Le prof pose une ou deux questions courtes pour préciser la date et les notions.
3. Le prof cherche les objectifs correspondants ; le code vérifie que chacun existe dans le programme validé de l'année, puis enregistre l'examen en base avec sa date et ses notions.
4. Une notion qui ne correspond à aucun objectif (possible en français : la classe suit peut-être encore l'ancien programme) est **signalée au parent** au lieu d'être devinée. Le prof aide quand même avec ce que l'enfant apporte.
5. À chaque échange, le prof connaît la date du jour et les examens à venir avec les jours restants. Il propose un petit plan (une courte séance aujourd'hui, une autre demain) et, jusqu'à l'examen, il pratique surtout ces notions.

Le parent voit les examens annoncés dans l'espace parent (« Suivi ») et peut en retirer un.

### Mini-examens

Phase 4, étape 6 (choix du parent, 1er décembre 2026). Dans la semaine d'un examen annoncé, ou quand l'enfant le demande, le prof propose un mini-examen à la place du défi éclair :

- **5 questions** générées et corrigées par le code, sur les notions de l'examen (ou celles demandées), sans chronomètre ; « Question 3 sur 5 » et des points de progression au tableau.
- **Une seule chance par question, pas d'indice.** La réponse vient tout de suite : « ✓ Juste ! » ou « Noté ! On la revoit à la fin. » (jamais de X rouge). Le code passe seul à la question suivante.
- **À la fin, des réussites, jamais une note** : « 4 réussites ! », une étoile pour l'avoir fait jusqu'au bout, ce qu'il réussit bien et la notion à retravailler. Puis le prof reprend la première question manquée, rouverte au tableau, avec l'échelle d'indices.
- Le parent voit dans « Suivi » le résultat de chaque mini-examen (réussites sur le total) et le détail par notion.

## Expliquer une notion

Format obligatoire pour toute nouvelle notion :

1. **Un exemple concret**, idéalement lié aux intérêts de l'enfant (sa mémoire les connaît).
2. **La règle en une phrase**, avec des mots de son âge.
3. **Un exemple fait ensemble**, l'enfant fait une étape.
4. **Un essai seul**, tout de suite.

Le visuel au tableau accompagne chaque étape. Le prof pointe ce dont il parle (geste de l'avatar + surbrillance au tableau) ; une démarche apparaît étape par étape, au mot près (`<etape/>`, phase 4, étape 4) : une seule chose nouvelle à la fois, et rien de plus que ce qui a été dit.

## Quand l'enfant se trompe ou bloque

Échelle d'indices, toujours dans cet ordre :

1. **Indice 1** : une question qui oriente (« Regarde le chiffre des dizaines. Qu'est-ce que tu vois ? »).
2. **Indice 2** : un visuel (celui de l'exercice, avec ses vrais nombres, ou un visuel créé par le prof) ou un exemple semblable plus simple.
3. **Indice 3** : la première étape faite ensemble (préparée par le code : la colonne des unités d'une addition, le radical d'un verbe, la finale d'un nom…, jamais la réponse finale).
4. **Solution expliquée**, puis immédiatement un exercice semblable pour finir sur une réussite. Le code donne la solution au prof après la 4e erreur seulement, et lui dit à chaque tour quelle marche de l'échelle donner.

Signaux à surveiller et réactions :

| Signal | Réaction |
|---|---|
| 2 erreurs de suite | Simplifier (plus petits nombres, moins d'étapes) |
| 3 erreurs de suite | Changer de représentation (autre visuel, manipulation) |
| Silence de 20 à 30 s | Relance douce, reformuler la consigne autrement |
| Mots de découragement (« je suis nul », « c'est trop dur ») | Reconnaître l'émotion, recadrer sans minimiser, offrir un choix : pause ou plus facile |
| Réponses au hasard, très rapides | Ralentir, proposer une pause bouge |
| Fin de séance prévue mais l'enfant est en plein succès | Terminer sur ce succès, ne pas prolonger |
| L'enfant sort du sujet | Réponse brève et chaleureuse, puis retour à la tâche ; escalade au 2e et au 3e détour (mini-objectif, puis pause bouge) |
| « J'ai pu le goût », demande d'arrêter | Reconnaître, proposer un tout petit objectif ou une pause ; sinon finir sur une réussite, sans culpabiliser |

Le code compte lui-même les erreurs de suite (2 : il baisse le niveau conseillé ; 3 : il dit au prof de changer de représentation), les « je sais pas » répétés et les réponses fausses données en moins de 4 secondes, et les donne au prof avec la réaction conseillée. Une réussite efface les signaux.

Les erreurs ne sont jamais présentées comme des échecs : pas de X rouge, pas de son négatif. On utilise « Presque ! » avec une couleur chaude et un indice.

## Langage du prof

- Tutoiement, ton chaleureux, énergique mais calme. Humour léger bienvenu.
- Phrases de 15 mots maximum. Vocabulaire d'un enfant de 9-10 ans.
- Verbes d'action explicites : « Clique sur… », « Dis-moi… », « Glisse… ».
- **Accords selon le sexe de l'enfant** (« Tu es prêt ? » / « Tu es prête ? »). C'est une des raisons d'être du champ sexe dans le profil.
- Français québécois naturel, sans régionalismes de France (voir [CLAUDE.md](../CLAUDE.md)).
- Le prof ne prétend pas être un humain s'il est questionné directement. Il reste un personnage attachant, comme un personnage de dessin animé que l'enfant aime retrouver.

### Phrases interdites

- « C'est facile », « C'est simple », « C'est de base », « Tu devrais savoir ça ».
- Toute comparaison avec d'autres enfants, avec l'âge ou avec le niveau scolaire.
- Toute mention d'un redoublement. Le profil sert au prof à adapter son approche, jamais à en parler.
- « Non » sec, « Faux », « Mauvaise réponse ».

## Récompenses et motivation

- **Dès la phase 4** (avancé de la phase 7 pour prévenir le décrochage), avec des encouragements fondés sur des faits de progrès réels ([prof-personnalite.md](prof-personnalite.md)).
- Étoiles gagnées pour chaque étape complétée (effort), pas seulement pour les bonnes réponses. Fait en phase 4, étape 5 : une étoile par étape de séance faite (7 au plus), plus le bonus du défi éclair ; montrées sur la barre des étapes, et une semaine du lundi au dimanche avec une étoile les jours pratiqués.
- Collection de badges dans le profil, liés à des notions maîtrisées ou à la persévérance.
- Série de jours consécutifs **sans punition** : manquer une journée ne fait rien perdre (la semaine montre seulement les jours pratiqués, jamais un jour « raté »).
- Célébrations courtes (1,5 s maximum) : l'avatar sourit, petit son, animation discrète.
- Pas de récompenses aléatoires de type loterie, pas de mécaniques qui poussent à rester plus longtemps.

## Profil TDAH de chaque enfant

Réglé par le parent dans le profil, transmis au prof et à la mémoire :

- Durée cible d'une séance et fréquence des pauses bouge.
- « Ce qui l'aide » et « Ce qui le décourage » (texte libre).
- Moments où il est le plus disponible (ex. « plus concentré après une collation »).
- Mode calme (moins d'animations et de sons).

La mémoire du prof enrichit ce portrait au fil des séances ; le parent peut le consulter et le corriger.

## Liste de vérification (toute fonctionnalité visible par l'enfant)

- [ ] Une seule action principale à l'écran ; au plus 4 boutons de choix (une grille de thèmes en images, 9 au plus, seulement pour situer la classe ou choisir un thème).
- [ ] L'enfant n'a jamais à dire au prof quoi faire : chaque question de choix a ses boutons, jamais de question ouverte.
- [ ] Tout texte peut être lu à voix haute (icône haut-parleur).
- [ ] Les consignes font moins de 15 mots chacune.
- [ ] Un exemple précède toute explication.
- [ ] Un visuel accompagne chaque explication ; l'enfant peut en demander un à tout moment.
- [ ] La rétroaction est immédiate, précise et jamais punitive.
- [ ] L'enfant peut répondre autrement qu'en tapant (clic, voix, dessin).
- [ ] Aucun compte à rebours stressant ; la progression est montrée en étapes.
- [ ] Aucune animation qui bouge en continu à côté de la zone de travail.
- [ ] Le mode calme et `prefers-reduced-motion` sont respectés.
- [ ] Les accords (masculin/féminin) suivent le profil.
- [ ] Rien ne compare l'enfant à son âge, son niveau ou d'autres enfants.
- [ ] Les progrès montrés à l'enfant sont réels (calculés par le code).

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
10. **Choix et autonomie.** Offrir 2 options quand c'est possible (« On commence par les fractions ou par la dictée ? »).
11. **L'effort est félicité, pas le talent.** « Tu as persévéré » plutôt que « Tu es bon ».

## Structure d'une séance

Durée par défaut : 20 à 25 minutes. Elle se règle dans le profil de chaque enfant.

| Étape | Durée | Contenu |
|---|---|---|
| 1. Accueil | 1 min | Salutation personnalisée (grâce à la mémoire), météo de l'humeur (3 choix en images) |
| 2. Réchauffement | 2-3 min | 2 ou 3 questions de révision prévues par la répétition espacée : succès rapide pour démarrer |
| 3. Notion du jour | 5-7 min | Je fais → on fait → tu fais, avec un visuel au tableau |
| 4. Pause bouge | 1 min | Mouvement guidé par l'avatar (étirements, sauts, respiration) |
| 5. Pratique | 5-7 min | Exercices courts, difficulté adaptative |
| 6. Défi | 2-3 min | Mini-jeu ou défi lié à la notion |
| 7. Bilan | 1 min | L'enfant dit ce qu'il a appris, étoiles gagnées, au revoir |

Une barre de progression en étapes (pas un compte à rebours) montre en tout temps où on en est. Une pause bouge s'insère environ toutes les 8 à 10 minutes, ou plus tôt si l'enfant décroche.

Depuis la phase 4, étape 5, le code tient ce plan (`packages/tutor/src/plan.ts`) : l'étape en cours, son début, les étapes faites et le défi éclair. Les étapes « souples » (réchauffement, notion, pratique, défi) s'allongent avec la durée de séance du profil. Le prof passe à l'étape suivante avec `changer_etape` (jamais en arrière) ; le code suit aussi tout seul : le premier exercice ouvre le réchauffement, la pause bouge ouvre la pause, un exercice après la pause ouvre la pratique, la fin de séance fait le bilan. Le plan guide sans forcer : le prof raccourcit ou saute une étape si l'enfant est fatigué ou en plein élan.

- **Accueil** : la météo de l'humeur (☀️ Super, ⛅ Correct, 🌧️ Pas fort) est demandée au tableau ; le prof s'y adapte (« pas fort » : douceur, deux choix faciles, tâches plus courtes, pause plus tôt) ; le parent la voit dans « Suivi ».
- **Réchauffement** : des révisions dues déjà réussies la dernière fois (répétition espacée FSRS, phase 5), puis des notions réussies du premier coup un autre jour, au niveau 1.
- **Défi éclair** : 3 réussites sur la notion en cours, un cran plus difficile que le niveau conseillé ; une étoile bonus s'il va au bout.

## Choisir quoi pratiquer

Le prof ne force jamais l'enfant à travailler une notion précise (demande du parent, 1er décembre 2026). La structure de la séance reste la même ; ce qu'on y pratique se choisit dans cet ordre :

1. **Ce que l'enfant demande**, si c'est de l'école (français ou mathématique).
2. **Ce que l'école fait en ce moment** : examens annoncés, plan de travail, devoirs de la semaine. Un examen proche passe avant le reste.
3. **Les révisions dues** (répétition espacée FSRS calculée par le code, phase 5 ; voir [memoire.md](memoire.md)).
4. Sinon, **deux choix** tirés du programme de l'année (« On fait des fractions ou de l'orthographe ? »). Si l'enfant nomme un sujet large (« la conjugaison »), le prof lui offre deux choix précis.

La date du jour sert à connaître l'année scolaire et le nombre de jours avant un examen. Le ministère ne donne pas de calendrier mois par mois (les tableaux disent quoi apprendre dans l'année, pas quand) : le prof ne devine jamais où la classe est rendue.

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

- [ ] Une seule action principale à l'écran ; au plus 3 choix.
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

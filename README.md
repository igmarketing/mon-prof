# Mon Prof

**Un professeur virtuel propulsé par l'IA, conçu pour le système scolaire du Québec et adapté aux enfants qui ont un TDAH.**

Mon Prof est un avatar 3D qui parle avec une voix québécoise naturelle. Il explique les notions avec des mots simples, montre des exemples au tableau, fait des exercices *avec* l'enfant, prépare des mini-examens et se souvient de chaque enfant d'une séance à l'autre. Tout suit le **Programme de formation de l'école québécoise**, pour que l'enfant ne soit jamais mélangé entre ce qu'il voit à l'école et ce qu'il fait à la maison.

> **État du projet : phase 5, mémoire.** Le prototype (phase 1), le socle (phase 2), le programme de 3e et 4e année (phase 3) et le prof (phase 4 : exercices et visuels corrigés par le code, séance TDAH, mini-examens, écran de séance) sont en place. La phase 5 ajoute la mémoire de chaque enfant (Hindsight) et la maîtrise des notions par répétition espacée (FSRS). Restent le déploiement sur le VPS et les essais avec les enfants. Voir la [feuille de route](docs/feuille-de-route.md).

## Pourquoi ce projet

Ce projet est né d'un constat de parent : donner à un enfant qui a un TDAH des astuces à lire avant ses devoirs ne suffit pas, même quand les explications sont sous ses yeux. Il a besoin de quelqu'un qui **lui explique, lui montre des exemples et fait avec lui**. Quand les parents travaillent le soir, ce quelqu'un manque.

Mon Prof veut combler ce manque : un prof patient, toujours disponible, qui connaît le programme québécois et qui apprend à connaître l'enfant.

## Fonctionnalités prévues

- **Un prof qui parle et qui bouge** : avatar 3D (femme ou homme, au choix de l'enfant), voix québécoise naturelle, lèvres synchronisées, gestes et expressions.
- **On lui parle à voix haute** : l'enfant appuie sur un bouton et répond oralement ; il peut aussi cliquer, écrire ou dessiner.
- **Un tableau interactif, en maths comme en français** : fractions, blocs base 10, monnaie canadienne et figures géométriques ; mais aussi chaînes d'accords animées, manipulations de phrases, mots qui se construisent, lecture à voix haute avec surlignage. Visuels dessinés par code, donc toujours exacts. Voir le [catalogue](docs/visuels-interactions.md).
- **Exercices et mini-examens** générés selon le programme ; les réponses mathématiques sont calculées et vérifiées par le code, pas par l'IA.
- **Une mémoire propre à chaque enfant**, qui évolue avec lui : ses intérêts, sa façon d'apprendre, ses erreurs typiques, ses progrès. La relation avec le prof continue d'une année à l'autre.
- **Aligné sur la classe** : le parent prend en photo le plan de travail ou les devoirs de la semaine, et le prof s'en sert pour cibler les séances.
- **Plusieurs enfants, plusieurs années scolaires** : chaque enfant a son profil, son prof et sa progression.
- **Espace parent** : progression par notion, résumés de séance, mémoire du prof consultable, réglages de l'IA.

## Adapté au TDAH

La pédagogie TDAH est la priorité de conception, pas un ajout :

- séances courtes et toujours structurées de la même façon, avec des **pauses bouge** prévues ;
- **un exemple avant chaque explication**, puis « je fais, on fait, tu fais » ;
- une seule consigne et un seul élément à l'écran à la fois ;
- rétroaction immédiate, jamais punitive (« Presque ! » plutôt qu'un X rouge) ;
- indices progressifs avant la solution ;
- interface calme, lisible, avec un mode calme qui réduit animations et sons.

Détails : [docs/tdah-pedagogie.md](docs/tdah-pedagogie.md).

## Programme québécois

Le contenu est construit à partir des documents officiels du ministère de l'Éducation du Québec. Chaque objectif enseigné cite sa source et sa page. **Rien n'est inventé.**

- **Français** : le programme actualisé de *Français, langue d'enseignement* (obligatoire dès 2027-2028), avec sa liste orthographique.
- **Mathématique** : le Programme de formation de l'école québécoise et sa Progression des apprentissages.

Niveaux disponibles au départ : **3e et 4e année du primaire** (français et mathématique). D'autres années seront ajoutées.

Détails : [docs/programme-scolaire.md](docs/programme-scolaire.md).

## Comment ça fonctionne

```mermaid
flowchart LR
  E["Enfant<br/>(laptop, navigateur)"] <--> W["Mon Prof<br/>(Next.js sur un VPS)"]
  W --> IA["OpenAI<br/>(forfait ChatGPT)"]
  W --> V["Azure Speech<br/>(voix fr-CA)"]
  W --> M["Hindsight<br/>(mémoire)"]
  W --> S["Whisper<br/>(reconnaissance vocale)"]
```

- **IA** : le forfait ChatGPT du parent, par le programme « Sign in with ChatGPT » d'OpenAI pour les applications open source. Aucune clé API payante.
- **Voix** : voix neuronales québécoises d'Azure Speech (palier gratuit).
- **Mémoire** : [Hindsight](https://github.com/vectorize-io/hindsight), auto-hébergé.
- **Reconnaissance vocale** : Whisper, auto-hébergé.
- **Avatar** : modèles VRM créés avec VRoid Studio, rendus avec three.js.

Architecture complète : [docs/architecture.md](docs/architecture.md).

## Ce qu'il faut pour l'utiliser

- Un abonnement **ChatGPT** (Pro recommandé) pour l'IA.
- Un compte **Azure** gratuit pour la voix (palier F0).
- Un serveur avec **Docker** (par exemple un VPS avec Coolify) et un nom de domaine en HTTPS.

Aucune carte graphique n'est nécessaire.

Installation : [docs/deploiement.md](docs/deploiement.md).

## Documentation

| Sujet | Fichier |
|---|---|
| Architecture | [docs/architecture.md](docs/architecture.md) |
| Pédagogie TDAH | [docs/tdah-pedagogie.md](docs/tdah-pedagogie.md) |
| Personnalité et comportement du prof | [docs/prof-personnalite.md](docs/prof-personnalite.md) |
| Design de l'interface | [docs/design-ui.md](docs/design-ui.md) |
| Visuels et interactions | [docs/visuels-interactions.md](docs/visuels-interactions.md) |
| IA et modèles | [docs/ia-modeles.md](docs/ia-modeles.md) |
| Voix et avatar | [docs/voix-avatar.md](docs/voix-avatar.md) |
| Mémoire | [docs/memoire.md](docs/memoire.md) |
| Programme scolaire | [docs/programme-scolaire.md](docs/programme-scolaire.md) |
| Comptes et sécurité | [docs/comptes-securite.md](docs/comptes-securite.md) |
| Déploiement | [docs/deploiement.md](docs/deploiement.md) |
| Feuille de route | [docs/feuille-de-route.md](docs/feuille-de-route.md) |

## Avertissements

- Mon Prof est un outil d'aide aux devoirs. Il ne remplace ni l'enseignant ni les professionnels qui accompagnent l'enfant.
- Ce projet n'est affilié ni au ministère de l'Éducation du Québec, ni à OpenAI, ni à Microsoft.

## Licence

[MIT](LICENSE)

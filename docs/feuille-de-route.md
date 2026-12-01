# Feuille de route

On commence par ce qui comporte le plus de risques techniques (connexion au forfait, voix, avatar), pour ne rien construire sur une base qui ne tiendrait pas.

## Phase 0 : Documentation ✅

Vision, architecture, pédagogie TDAH, design, et `CLAUDE.md`.

## Phase 1 : Prototype de validation

But : prouver que les trois briques risquées fonctionnent ensemble, dans une seule page.

- [ ] Connexion « Sign in with ChatGPT » : obtenir les jetons, les transférer au serveur, renouveler, appeler le modèle principal en streaming, lister les modèles.
- [ ] Image en entrée (photo d'un devoir) avec le modèle principal.
- [x] Compte Azure et ressource Speech F0 (`canadacentral`) ; voix choisies (`fr-CA-SylvieNeural`, `fr-CA-ThierryNeural`) ; visèmes et frontières de mots confirmés sur F0.
- [ ] Azure fr-CA : Sylvie et Thierry, phrase par phrase, avec visèmes et frontières de mots, dans le prototype.
- [ ] Avatar VRM de test (VRoid) avec synchro des lèvres (visèmes, et repli sur l'analyse du volume).
- [ ] Whisper sur le VPS : délai mesuré avec une voix d'enfant.
- [ ] Mesure du délai total d'un tour de parole avec l'effort « high ».

Critère de réussite : une conversation simple à voix haute avec l'avatar, jugée naturelle par le parent.

## Phase 2 : Socle

- [ ] Monorepo pnpm, Docker Compose, déploiement Coolify.
- [ ] PostgreSQL, Drizzle, migrations.
- [ ] Installation (jeton + compte admin), authentification, mode parent protégé.
- [ ] Profils enfants (tous les champs), choix de l'avatar et du nom du prof, NIP.
- [ ] Réglages IA par tâche (modèle et effort) dans l'espace parent.
- [ ] Mot de passe oublié : commande `pnpm admin:reset-password`.

## Phase 3 : Programme de 3e et 4e année

- [ ] `sources.yaml` et schéma de validation.
- [ ] Français : tableaux par année du programme actualisé (ressources langagières et culturelles), colonnes 3e et 4e vérifiées visuellement.
- [ ] Français : liste orthographique (annexe 5), mots de 3e et 4e année.
- [ ] Mathématique : tableaux de la Progression des apprentissages, colonnes 3e et 4e.
- [ ] Relecture et validation par le parent, année par année.

## Phase 4 : Le prof

- [ ] Orchestrateur : contexte, outils, balises de geste et d'émotion, streaming vers la voix.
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
- [ ] Badges, étoiles, série de jours.

## Plus tard

- Autres années du primaire.
- Nouveau programme de mathématique, si le ministère en publie un.

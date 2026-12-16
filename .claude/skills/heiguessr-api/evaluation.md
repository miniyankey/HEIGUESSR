# Critères d'évaluation ArchiOWeb et état d'avancement

Légende : ✅ fait · 🟡 partiel / sur une branche non mergée · ❌ à faire.
Mettre à jour ce fichier quand un critère avance.

## REST API (Express + MongoDB)

| Critère | État | Comment on y répond |
| --- | --- | --- |
| Inscription | ✅ | `POST /auth/register` (validation en 422) |
| Authentification | ✅ | `POST /auth/login` → JWT |
| ≥ 2 autres types de ressources, liés entre eux | ✅ | `Floor` → `Upload`, `Spot` → `Floor` / `Upload`, `Game` → `User` / `Spot` ; à venir `Guess` → `Game` |
| Au moins un type lié aux utilisateurs | ✅ | `Spot.createdBy`, `Upload.owner`, `Game.host` / `Game.players` ; à venir `Guess.player` |
| CRUD minimal utilisable par une app mobile | 🟡 | floors ✅, spots ✅, games 🟡 (créer, lister, afficher, démarrer, supprimer faits ; rejoindre / quitter à venir) ; guesses |
| Liste paginée | ✅ | `GET /spots`, `GET /games` ; à venir `GET /leaderboard` |
| Liste avec filtres optionnels | ✅ | `GET /floors?building=&letter=`, `GET /spots?floor=&building=`, `GET /games?status=&code=` |
| Agrégation MongoDB | ❌ | `GET /users/:id/stats`, `GET /leaderboard` (`$group` sur `Guess`) |
| Authentification JWT sur opérations sensibles | 🟡 | `authenticate` / `authenticateAdmin` ; à appliquer à chaque nouvelle route |
| Autorisations cohérentes avec le domaine | 🟡 | rôle admin en place : `/uploads`, `/spots` et l'écriture de `/floors` réservés aux admins ; joueurs seuls pour voir une partie (`requireGamePlayer`, 403 sinon) ✅ ; host seul pour démarrer / supprimer (`requireGameHost`, 403 sinon) ✅ ; à venir : joueurs seuls pour guess |
| ≥ 1 opération limitant un utilisateur authentifié | ✅ | `/uploads` réservé aux admins (403 pour un joueur) ; aussi `PATCH /games/:id` réservé au host, `/spots` réservé aux admins |
| Composante temps réel intégrée | 🟡 | wsmini sur `/api/v1/ws`, un canal par partie réservé à ses joueurs (`realtime/games.js`) ; `game.started` et `game.deleted` publiés par les routes REST ✅ ; à venir : joueurs, rounds, guesses |
| Fonctionnalité mobile (bonus) | 🟡 | images (Cloudinary, upload direct) |

## Infrastructure

| Critère | État | Notes |
| --- | --- | --- |
| Code sur GitHub | ✅ | `miniyankey/HEIGUESSR` |
| Déployé sur Render | ❌ | un web service à la racine du dépôt : build `npm run build`, start `npm start` (API + client compilé), variables d'env dans Render, HTTP + WS sur `PORT` |

## Documentation

| Critère | État | Notes |
| --- | --- | --- |
| Doc complète (chemins, params, en-têtes, corps, validations, réponses + codes) | 🟡 | `api/openapi.yaml` + Swagger UI sur `/api-docs` : `/auth`, `/users/me`, `/uploads`, `/floors`, `/spots` et `/games` (créer, lister, afficher, démarrer, supprimer) faits, événements WebSocket décrits dans l'introduction. Documenter chaque nouvelle route (401/403/404/409/422, pas 500) |

## Tests automatisés

| Critère | État | Notes |
| --- | --- | --- |
| ≥ 75 % de couverture, tests de qualité | 🟡 | `npm test` avec seuil 75 % (≈ 96 % actuellement) ; à maintenir pour chaque ressource |
| Tous les types d'opérations (create, read, list, update, delete) | 🟡 | CRUD complet testé pour `/floors` et `/spots` ; `/games` : créer, lister, afficher, démarrer (`PATCH`), supprimer ; événements WS testés dans `realtime.test.js` ; un fichier de test par router |
| Cas d'erreur, pas seulement le happy path | 🟡 | 401, 403, 404, 409, 422 pour chaque route |
| Un test = une opération REST | 🟡 | fixtures créées via les modèles, pas via l'API |
| Reproductible (`npm test` plusieurs fois) | ✅ | `mongodb-memory-server`, collections vidées, Cloudinary/WS mockés |

## Qualité d'implémentation

| Critère | État | Notes |
| --- | --- | --- |
| Méthodes, en-têtes et codes HTTP appropriés | 🟡 | 422 uniformisé pour la validation ; 201 + `Location` fait pour `/floors`, `/spots` et `POST /games` ; 204 fait pour `/floors`, `/spots` et `DELETE /games/:id` |
| Hiérarchie d'URL cohérente | ❌ | ressources au pluriel, sous-ressources imbriquées |
| Code asynchrone correct | 🟡 | Express 5 gère les rejets ; `await` partout |
| Erreurs async gérées dans les routes | ✅ | Express 5 + `middlewares/errors.js` (Mongoose → 404/409/422) |
| Pas de duplication excessive (middlewares) | 🟡 | erreurs, pagination et `middlewares/resources.js` (chargement, liste blanche, query) centralisés ; `middlewares/games.js` (`loadGame`, `requireGamePlayer`, `requireGameHost`) ; à garder pour les nouvelles routes |
| Validations des entrées (Mongoose) | 🟡 | `User`, `Floor`, `Spot`, `Game` ok ; `Guess` à faire |
| Existence des ressources liées validée | 🟡 | `referenceTo` : `Floor.plan`, `Spot.floor`, `Spot.image`, `Game.host`, `Game.players`, `Game.rounds.spot` ✅ ; à venir `Guess.floor` |

## Dettes connues

- `POST /uploads` : une erreur Cloudinary autre que 404 donne une 500 sans message utile.

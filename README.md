# AlchiPASS v2

Pointage des heures et contrôle des EPI. Réécriture modulaire et sécurisée de la v1.

## Démarrer

Node 24 ou plus (TypeScript exécuté directement, sans build).

```sh
npm install
npm run dev        # http://127.0.0.1:3000/api/sante
npm run creer-admin -- <identifiant>   # crée l'administrateur, ou réinitialise son mot de passe
npm run demo       # simulation : sites réels, 8 salariés fictifs, 2 semaines de pointages (base sans salarié)
npm run build      # interfaces, servies sur http://localhost:3000/admin/, /mobile/ et /kiosque/
npm run dev:admin  # ou dev:mobile, dev:kiosque : interface en développement (le serveur doit tourner)
npm run typecheck
npm test
```

Configuration : copier `apps/server/.env.example` en `apps/server/.env`.

Déploiement avec Docker et nginx, sauvegarde et restauration : [deploiement/README.md](deploiement/README.md).

## Décisions

- Un serveur central pour les trois sites, une borne RFID par site.
- Les collecteurs pointent leurs pauses depuis leur téléphone, hors du réseau local : le serveur
  est donc joignable depuis Internet, uniquement en HTTPS derrière un proxy.
- Monolithe modulaire. Chaque module de `src/modules/` sépare `routes.ts` (HTTP, droits),
  `service.ts` (métier) et `repository.ts` (SQL). Un module n'appelle un autre que par son service.
- Toute route est refusée par défaut, sauf `/api/sante` et la connexion.
- Un pointage n'est jamais modifié ni supprimé : les corrections sont des lignes tracées à part.
- Les jours sont calculés en `Europe/Paris`.
- Aucune donnée, aucun mot de passe ni PIN n'est repris de la v1, sauf le nom des trois sites.

## Authentification

- **Gestion** (`ADMIN`, `RH`) : identifiant et mot de passe, session de 12 h (5 min sur une borne).
- **Salariés** : numéro de salarié et PIN à 6 chiffres tiré au sort, remis par les RH.
  Depuis une borne, session de 5 min ; à distance, collecteurs uniquement, 7 jours.
- **Bornes** : `Authorization: Bearer <jeton>`, affiché une seule fois à la création, révocable.
- Cinq échecs bloquent l'accès 15 min. Mots de passe et PIN sont hachés (scrypt), les jetons aussi (SHA-256).
- Les modules se montent dans `app.ts` après `exigerRole()` ; chaque route précise ensuite ses rôles.

## Pointages

- Enchaînement imposé : arrivée, pauses (début puis fin), départ. L'heure est celle du serveur, sauf
  pour un pointage fait hors ligne : le téléphone indique depuis combien de temps il attend (16 h au
  plus), et il est marqué « hors ligne » pour les RH.
- Sur une borne, tout est possible. À distance : début et fin de pause des collecteurs uniquement.
- Un poste compte pour le jour de son arrivée, même s'il passe minuit. Au-delà de 16 h sans
  départ, il est signalé en anomalie et le salarié peut de nouveau pointer son arrivée.
- L'arrivée et le retour de pause exigent de déclarer gilet, bottes et casque, sur la borne ou le
  téléphone. Un équipement manquant est enregistré et signalé aux RH, mais ne bloque pas le pointage.
- Les RH corrigent en annulant, ajoutant ou remplaçant une ligne, avec un motif. Des triggers
  SQL interdisent de modifier ou supprimer un pointage ou une correction.

## Casques RFID et badges

- Chaque jour, les RH attribuent un casque à chaque salarié. De nuit, l'attribution vaut jusqu'au départ.
- La borne lit la puce (`POST /api/casques/identifier`) pour savoir qui se présente ; le salarié confirme
  avec son PIN (`POST /api/auth/pin`). La puce seule ne suffit pas : elle se copie et un casque se prête.
- Un badge ADMIN ou RH désigne un compte ; le mot de passe reste exigé (`POST /api/auth/connexion`).
  Sur une borne, la session de gestion dure 5 min.
- Évolution possible : des badges à Secure Element, dont la puce prouve son authenticité par
  défi-réponse. Cette preuve pourrait alors remplacer le mot de passe à la borne.
- Un casque ne se supprime pas, il passe à `DEFECTUEUX` ou `INACTIF`.

## Planning et signalements

- Le planning est daté : chaque semaine se remplit à part, les précédentes restent consultables.
  Un jour est travaillé (avec horaires, la fin pouvant tomber le lendemain), en congé ou en absence.
- Copier une semaine reprend les horaires des salariés actifs, sans les congés et sans écraser
  les jours déjà remplis.
- Les motifs d'absence ne sont pas enregistrés : ce sont des données sensibles.
- Un salarié signale un équipement à remplacer, les RH peuvent le faire pour lui et clôturent la demande.

## Écarts, avis et notifications

- `GET /api/planning/ecarts` compare le planning aux pointages : retard, départ anticipé (au-delà
  de 5 min), absence, travail hors planning, pointage incohérent.
- Après son départ, le salarié peut donner un avis (note de 1 à 5 et commentaire), un par poste.
- Le serveur crée les notifications toutes les 30 s : avant l'arrivée (10 min) et les pauses (5 min), au retour
  de pause et au départ pour les collecteurs ; demande d'avis pour tous. Les opérateurs n'ont pas de rappel : ils
  ne se connectent que sur une borne.

## Application mobile

- Page web installable (`/mobile/`), réservée aux collecteurs. Elle exige HTTPS, sauf sur `localhost`.
- Sans réseau, elle s'ouvre et garde les pauses pointées, puis les envoie dans l'ordre au retour du réseau.
  Chaque envoi porte une clé unique : le renvoyer ne crée pas de doublon.
- Rappels sur téléphone : définir `CONTACT_PUSH` dans `.env`. Sur iPhone, l'application doit d'abord être
  ajoutée à l'écran d'accueil. Les messages passent, chiffrés, par Google, Apple ou Mozilla.
- `apps/commun` contient le code partagé par les interfaces.

## Kiosque

- Page `/kiosque/`, affichée en plein écran par la borne. À l'installation, y coller le jeton créé dans
  Administration, Configuration, Bornes.
- Casque ou badge, puis PIN ou mot de passe, action, EPI. Sans casque : numéro de salarié et PIN.
  Retour à l'accueil après 30 s sans activité.
- La puce arrive comme une frappe au clavier (identifiant en hexadécimal puis Entrée), ce que font les lecteurs USB.
  Le pavé numérique fonctionne aussi : chiffres, Entrée, Échap.
- Sans réseau, le casque suffit : la borne garde les pointages et les envoie au retour du réseau. Le serveur les
  crée s'ils sont cohérents, et les RH les vérifient tous (page Pointages), car aucun PIN n'a été demandé.

## Migrations

`apps/server/src/migrations/NNN_nom.sql`, numérotées sans trou et appliquées au démarrage.
Ne jamais modifier une migration déjà déployée : en ajouter une.

## Avancement

- [x] 1. Socle : serveur, migrations, tests, CI
- [x] 2. Auth : sessions, rôles, PIN, jetons de borne
- [x] 3. Pointages
- [x] 4. Autres modules, kiosque, admin, mobile hors ligne
  - [x] Sites, salariés, contrôle des EPI
  - [x] Casques RFID et badges de gestion
  - [x] Planning, signalements
  - [x] Avis de fin de journée, écarts avec le planning, notifications dans l'application
  - [x] Interface admin
  - [x] Application mobile des collecteurs, hors ligne, avec notifications push
  - [x] Interface kiosque
- [x] 5. Borne Raspberry Pi (`apps/borne`) et mode secours sans réseau
- [ ] 6. Déploiement et sauvegardes
  - [x] Image Docker, nginx, sauvegarde et restauration
  - [ ] Serveur de test (VM du lab)
  - [ ] VPS de production

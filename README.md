# AlchiPASS v2

Pointage des heures et contrôle des EPI. Réécriture modulaire et sécurisée de la v1.

## Démarrer

Node 24 ou plus (TypeScript exécuté directement, sans build).

```sh
npm install
npm run dev        # http://127.0.0.1:3000/api/sante
npm run creer-admin -- <identifiant>   # crée l'administrateur, ou réinitialise son mot de passe
npm run typecheck
npm test
```

Configuration : copier `apps/server/.env.example` en `apps/server/.env`.

## Décisions

- Un serveur central pour les trois sites, une borne RFID par site.
- Les collecteurs pointent leurs pauses depuis leur téléphone, hors du réseau local : le serveur
  est donc joignable depuis Internet, uniquement en HTTPS derrière un proxy.
- Monolithe modulaire. Chaque module de `src/modules/` sépare `routes.ts` (HTTP, droits),
  `service.ts` (métier) et `repository.ts` (SQL). Un module n'appelle un autre que par son service.
- Toute route est refusée par défaut, sauf `/api/sante` et la connexion.
- Un pointage n'est jamais modifié ni supprimé : les corrections sont des lignes tracées à part.
- Les jours sont calculés en `Europe/Paris`.
- Aucune donnée, aucun mot de passe ni PIN n'est repris de la v1.

## Authentification

- **Gestion** (`ADMIN`, `RH`) : identifiant et mot de passe, session de 12 h.
- **Salariés** : numéro de salarié et PIN à 6 chiffres tiré au sort, remis par les RH.
  Depuis une borne, session de 5 min ; à distance, collecteurs uniquement, 7 jours.
- **Bornes** : `Authorization: Bearer <jeton>`, affiché une seule fois à la création, révocable.
- Cinq échecs bloquent l'accès 15 min. Mots de passe et PIN sont hachés (scrypt), les jetons aussi (SHA-256).
- Les modules se montent dans `app.ts` après `exigerRole()` ; chaque route précise ensuite ses rôles.

## Pointages

- Enchaînement imposé : arrivée, pauses (début puis fin), départ. L'heure est celle du serveur.
- Sur une borne, tout est possible. À distance : début et fin de pause des collecteurs uniquement.
- Un poste compte pour le jour de son arrivée, même s'il passe minuit. Au-delà de 16 h sans
  départ, il est signalé en anomalie et le salarié peut de nouveau pointer son arrivée.
- L'arrivée et le retour de pause exigent de déclarer gilet, bottes et casque, sur la borne ou le
  téléphone. Un équipement manquant est enregistré et signalé aux RH, mais ne bloque pas le pointage.
- Les RH corrigent en annulant, ajoutant ou remplaçant une ligne, avec un motif. Des triggers
  SQL interdisent de modifier ou supprimer un pointage ou une correction.

## Migrations

`apps/server/src/migrations/NNN_nom.sql`, numérotées sans trou et appliquées au démarrage.
Ne jamais modifier une migration déjà déployée : en ajouter une.

## Avancement

- [x] 1. Socle : serveur, migrations, tests, CI
- [x] 2. Auth : sessions, rôles, PIN, jetons de borne
- [x] 3. Pointages
- [ ] 4. Autres modules, kiosque, admin, mobile hors ligne
  - [x] Sites, salariés, contrôle des EPI
  - [ ] Casques RFID et badges, planning, signalements
  - [ ] Interfaces kiosque, admin et mobile hors ligne
- [ ] 5. Borne Python avec file d'attente locale
- [ ] 6. Déploiement et sauvegardes

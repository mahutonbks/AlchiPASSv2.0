# Déploiement

Une machine Ubuntu, Docker Compose pour l'application, nginx sur l'hôte pour le HTTPS. Le lab et le VPS ne
diffèrent que par le fichier `.env`. Les commandes se lancent depuis la racine du dépôt.

## Installation

```sh
cp .env.example .env && chmod 600 .env      # puis adapter les valeurs
sudo install -d -m 700 -o "$USER" /var/backups/alchipass
docker compose up -d --build --wait
docker compose exec app node src/creer-admin.ts <identifiant>   # affiche le mot de passe une seule fois
```

Pour une simulation, sur une base vide : `docker compose exec app node src/demo.ts`.

`.env` ne contient aujourd'hui aucun mot de passe : les clés de notification sont créées dans la base, et les mots de
passe y sont hachés. **Ce sont donc la base et ses sauvegardes qu'il faut protéger.**

## nginx

Le certificat doit porter le domaine dans son champ `subjectAltName`. Après chaque changement de `DOMAINE`, `PORT` ou
du certificat dans `.env` :

```sh
set -a; . ./.env; set +a
envsubst '$DOMAINE $CERTIFICAT $CLE_CERTIFICAT $PORT' < deploiement/nginx.conf.modele \
  | sudo tee /etc/nginx/sites-available/alchipass >/dev/null
sudo ln -sf ../sites-available/alchipass /etc/nginx/sites-enabled/alchipass
sudo nginx -t && sudo systemctl reload nginx
```

`envsubst` vient du paquet `gettext-base`.

## ufw et fail2ban

- ufw : ouvrir SSH, 80 et 443, rien d'autre. Le port de l'application n'écoute que sur `127.0.0.1`.
- nginx limite les connexions à 30 par minute et par adresse. fail2ban peut bannir celles qui insistent, avec
  `/etc/fail2ban/jail.d/alchipass.local` :

```ini
[nginx-limit-req]
enabled = true
backend = auto
logpath = /var/log/nginx/error.log
# Adresses des sites : bannir une borne empêcherait tout un site de pointer.
ignoreip = 127.0.0.1/8 ::1
```

## Certificat du lab

Chaque appareil doit résoudre `alchipass.lab` et faire confiance à la CA. Sans cela, ni mode hors ligne ni notifications.

- **Borne** (Chromium sous Linux a son propre magasin), avec le paquet `libnss3-tools` :
  `mkdir -p ~/.pki/nssdb && certutil -d sql:$HOME/.pki/nssdb -A -t C,, -n lab -i ca.crt`
- **Android** : Paramètres, Sécurité, installer un certificat CA.
- **iPhone** : installer le profil, puis l'activer dans Général, Informations, Réglages des certificats.

Les rappels sur téléphone demandent aussi que la VM puisse joindre Internet en HTTPS.

## Sauvegarde

```sh
deploiement/sauvegarder.sh
```

La copie est cohérente sans arrêter l'application, et contrôlée avant d'être gardée. Chaque jour à 3 h, avec
`/etc/cron.d/alchipass` (adapter l'utilisateur, membre du groupe `docker`, et le chemin) :

```
0 3 * * * UTILISATEUR /opt/alchipass/deploiement/sauvegarder.sh 2>&1 | logger -t alchipass-sauvegarde
```

Résultat : `journalctl -t alchipass-sauvegarde`. Ces fichiers restent sur la même machine : les copier aussi ailleurs,
chiffrés, car ils contiennent les données des salariés.

## Restauration

```sh
deploiement/restaurer.sh /var/backups/alchipass/alchipass-AAAAMMJJTHHMMSSZ.db.gz
```

- L'application s'arrête quelques secondes. Une sauvegarde abîmée est refusée et la base actuelle reste en place.
- L'ancienne base est gardée dans le volume, dossier `avant-restauration-…`. La supprimer une fois le résultat vérifié :
  `docker compose exec app sh -c 'rm -r /donnees/avant-restauration-*'`
- Tout revient à l'état de la sauvegarde : refaire les changements de mot de passe et de PIN, les désactivations de
  compte et les révocations de borne survenus depuis.

## Mise à jour

```sh
deploiement/sauvegarder.sh && git pull && docker compose up -d --build --wait
```

Une ancienne version refuse une base plus récente : pour revenir en arrière, reprendre l'ancien commit, lancer
`docker compose build`, puis restaurer la sauvegarde.

Ne jamais lancer `docker compose down -v` : `-v` supprime la base.

## Passer du lab au VPS

1. Installer comme ci-dessus, avec le domaine public et son certificat dans `.env`.
2. Partir d'une base vide, ou restaurer une sauvegarde du lab si ses données sont à garder.
3. Les navigateurs rangent leurs données par domaine : recoller le jeton dans chaque borne et réinstaller
   l'application mobile. Le faire quand bornes et téléphones n'ont plus de pointage en attente d'envoi.

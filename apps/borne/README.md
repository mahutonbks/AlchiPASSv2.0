# Borne Raspberry Pi

Le navigateur affiche `/kiosque/`. Ce programme lit le RC522 et le pavé 4×4, et les présente au
navigateur comme un clavier. Il n'a ni réseau, ni jeton, ni donnée. Avec un lecteur USB de type clavier
et un écran tactile, il est inutile.

## Câblage

| RC522 | GPIO | Broche | | Pavé | GPIO |
|---|---|---|---|---|---|
| SDA | 8 | 24 | | Rangées 1 à 4 | 17, 27, 22, 5 |
| SCK | 11 | 23 | | Colonnes 1 à 4 | 6, 13, 19, 26 |
| MOSI | 10 | 19 | | | |
| MISO | 9 | 21 | | | |
| RST | 25 | 22 | | | |
| 3.3V | – | 1 | | | |
| GND | – | 6 | | | |

Alimenter le RC522 en **3,3 V**, jamais en 5 V. Le README de la v1 indiquait RST sur le GPIO 22, déjà pris par le
pavé : vérifier ce fil. Autre broche possible avec `Environment=BROCHE_RST=…` dans le service.

Pavé : chiffres, `#` valide, `*` efface, `D` annule.

## Installation

Raspberry Pi OS avec bureau. Activer le SPI (`sudo raspi-config nonint do_spi 0`), puis depuis ce dossier :

```sh
sudo apt install python3-spidev python3-evdev python3-gpiozero python3-lgpio
sudo useradd --system --no-create-home alchipass-borne
sudo install -d /opt/alchipass-borne && sudo cp -r alchipass_borne /opt/alchipass-borne/
sudo cp 99-alchipass-borne.rules /etc/udev/rules.d/
echo uinput | sudo tee /etc/modules-load.d/uinput.conf
sudo cp alchipass-borne.service /etc/systemd/system/
sudo systemctl enable alchipass-borne
sudo reboot
```

Lancer le navigateur à l'ouverture de session, avec l'adresse HTTPS du serveur :

```sh
chromium --kiosk --noerrdialogs --disable-session-crashed-bubble https://SERVEUR/kiosque/
```

Coller une fois le jeton de la borne (Administration, Configuration, Bornes).

## Panne de réseau

La borne continue avec le casque seul et envoie les pointages au retour du réseau ; les RH les vérifient
dans Pointages. L'heure vient alors du Raspberry Pi : sur un Pi 5, brancher la pile de l'horloge, sinon une coupure
de courant pendant la panne fausse l'heure.

## Tests

`python -m unittest` dans ce dossier, sans matériel.

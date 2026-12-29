"""Lecture de l'identifiant complet (4, 7 ou 10 octets) d'une puce avec un RC522 en SPI."""

import time
from typing import Callable, Optional, Sequence

# Registres du MFRC522
COMMANDE = 0x01
IRQ = 0x04
ERREUR = 0x06
FIFO = 0x09
NIVEAU_FIFO = 0x0A
TRAME = 0x0D
MODE = 0x11
ANTENNE = 0x14
MODULATION = 0x15
MODE_MINUTEUR = 0x2A
PREDIVISEUR = 0x2B
RECHARGE_HAUT = 0x2C
RECHARGE_BAS = 0x2D
VERSION = 0x37

REPOS, EMETTRE_RECEVOIR, REINITIALISER = 0x00, 0x0C, 0x0F

REVEILLER = 0x52
ARRETER = 0x50
NIVEAUX = (0x93, 0x95, 0x97)
SUITE = 0x88  # premier octet d'un identifiant qui continue au niveau suivant

Transfert = Callable[[Sequence[int]], Sequence[int]]


def crc_a(donnees: Sequence[int]) -> list[int]:
    crc = 0x6363
    for octet in donnees:
        octet ^= crc & 0xFF
        octet = (octet ^ (octet << 4)) & 0xFF
        crc = (crc >> 8) ^ (octet << 8) ^ (octet << 3) ^ (octet >> 4)
    return [crc & 0xFF, crc >> 8]


class Rc522:
    def __init__(self, transfert: Transfert) -> None:
        self._transfert = transfert
        self._ecrire(COMMANDE, REINITIALISER)
        time.sleep(0.05)
        if self._lire(VERSION) in (0x00, 0xFF):
            raise RuntimeError("Lecteur RC522 absent : vérifier le câblage et l'activation du SPI")
        # Abandon après 25 ms sans réponse
        self._ecrire(MODE_MINUTEUR, 0x80)
        self._ecrire(PREDIVISEUR, 0xA9)
        self._ecrire(RECHARGE_HAUT, 0x03)
        self._ecrire(RECHARGE_BAS, 0xE8)
        self._ecrire(MODULATION, 0x40)
        self._ecrire(MODE, 0x3D)
        self._ecrire(ANTENNE, self._lire(ANTENNE) | 0x03)

    def _ecrire(self, registre: int, valeur: int) -> None:
        self._transfert([registre << 1, valeur])

    def _lire(self, registre: int) -> int:
        return self._transfert([(registre << 1) | 0x80, 0])[1]

    def _echanger(self, donnees: Sequence[int], bits_dernier_octet: int = 0) -> Optional[list[int]]:
        """Envoie une trame à la puce ; None sans réponse correcte."""
        self._ecrire(COMMANDE, REPOS)
        self._ecrire(IRQ, 0x7F)
        self._ecrire(NIVEAU_FIFO, 0x80)
        for octet in donnees:
            self._ecrire(FIFO, octet)
        self._ecrire(COMMANDE, EMETTRE_RECEVOIR)
        self._ecrire(TRAME, 0x80 | bits_dernier_octet)
        fin = time.monotonic() + 0.05
        while True:
            irq = self._lire(IRQ)
            if irq & 0x30:  # réponse reçue
                break
            if irq & 0x01 or time.monotonic() > fin:
                return None
        self._ecrire(TRAME, 0)
        if self._lire(ERREUR) & 0x1B:  # débordement, collision, parité ou protocole
            return None
        return [self._lire(FIFO) for _ in range(self._lire(NIVEAU_FIFO))]

    def lire_puce(self) -> Optional[str]:
        """Identifiant en hexadécimal de la puce présente, sinon None."""
        if self._echanger([REVEILLER], bits_dernier_octet=7) is None:
            return None
        identifiant: list[int] = []
        for niveau in NIVEAUX:
            partie = self._echanger([niveau, 0x20])
            if partie is None or len(partie) != 5:
                return None
            if partie[0] ^ partie[1] ^ partie[2] ^ partie[3] != partie[4]:
                return None
            choix = [niveau, 0x70, *partie]
            reponse = self._echanger(choix + crc_a(choix))
            if not reponse:
                return None
            if not reponse[0] & 0x04:
                identifiant += partie[:4]
                arret = [ARRETER, 0]
                self._echanger(arret + crc_a(arret))  # sans réponse, c'est normal
                return bytes(identifiant).hex().upper()
            if partie[0] != SUITE:
                return None
            identifiant += partie[1:4]
        return None

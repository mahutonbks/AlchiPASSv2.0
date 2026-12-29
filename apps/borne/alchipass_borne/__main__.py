"""Pilote de la borne : le lecteur RC522 et le pavé 4×4 deviennent un clavier pour le kiosque."""

import logging
import os
import time
from typing import Sequence

import spidev
from evdev import UInput, ecodes
from gpiozero import Device

from .entrees import Pave, Presence, touches_pave, touches_puce
from .rc522 import Rc522

INTERVALLE_PAVE = 0.02
INTERVALLE_PUCE = 0.2


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    Device.ensure_pin_factory()

    def broche(numero: int):
        return Device.pin_factory.pin(f"GPIO{numero}")

    reset = broche(int(os.environ.get("BROCHE_RST", "25")))
    reset.output_with_state(1)
    time.sleep(0.05)

    spi = spidev.SpiDev()
    spi.open(0, 0)
    spi.max_speed_hz = 1_000_000
    lecteur = Rc522(spi.xfer2)
    presence = Presence()
    pave = Pave(broche)

    noms = [f"KEY_{c}" for c in "0123456789ABCDEF"] + ["KEY_ENTER", "KEY_BACKSPACE", "KEY_ESC"]
    codes = {nom: ecodes.ecodes[nom] for nom in noms}
    clavier = UInput({ecodes.EV_KEY: list(codes.values())}, name="AlchiPASS borne")

    def taper(touches: Sequence[str]) -> None:
        for nom in touches:
            for etat in (1, 0):
                clavier.write(ecodes.EV_KEY, codes[nom], etat)
                clavier.syn()
                time.sleep(0.002)

    logging.info("Lecteur et pavé prêts")
    prochaine_lecture = 0.0
    while True:
        touche = pave.observer()
        if touche:
            taper(touches_pave(touche))
        if time.monotonic() >= prochaine_lecture:
            puce = presence.observer(lecteur.lire_puce())
            if puce:
                taper(touches_puce(puce))
            prochaine_lecture = time.monotonic() + INTERVALLE_PUCE
        time.sleep(INTERVALLE_PAVE)


if __name__ == "__main__":
    main()

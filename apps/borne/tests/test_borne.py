import unittest
from typing import Optional, Sequence

from alchipass_borne import rc522
from alchipass_borne.entrees import COLONNES, RANGEES, TOUCHES, Pave, Presence, touches_pave, touches_puce


class FauxLecteur:
    """RC522 simulé, avec au plus une puce qui répond comme le veut la norme ISO 14443-3."""

    def __init__(self, puce: Optional[str] = None, version: int = 0x92) -> None:
        self.registres = {rc522.VERSION: version}
        self.fifo: list[int] = []
        self.puce = bytes.fromhex(puce) if puce else None
        self.active = False
        self.abimer = False

    def transfert(self, octets: Sequence[int]) -> list[int]:
        registre = (octets[0] >> 1) & 0x3F
        if octets[0] & 0x80:
            if registre == rc522.FIFO:
                return [0, self.fifo.pop(0)]
            if registre == rc522.NIVEAU_FIFO:
                return [0, len(self.fifo)]
            return [0, self.registres.get(registre, 0)]
        valeur = octets[1]
        if registre == rc522.FIFO:
            self.fifo.append(valeur)
        elif registre == rc522.NIVEAU_FIFO and valeur & 0x80:
            self.fifo = []
        else:
            self.registres[registre] = valeur
            if registre == rc522.IRQ:
                self.registres[rc522.IRQ] = 0
            if registre == rc522.TRAME and valeur & 0x80:
                self._emettre(valeur & 0x07)
        return [0, 0]

    def _emettre(self, bits: int) -> None:
        reponse = self._repondre(self.fifo, bits)
        self.fifo = reponse or []
        self.registres[rc522.IRQ] = 0x30 if reponse else 0x01

    def _parties(self) -> list[list[int]]:
        reste, parties = list(self.puce or b""), []
        while len(reste) > 4:
            parties.append([0x88, *reste[:3]])
            reste = reste[3:]
        return [*parties, reste]

    def _repondre(self, trame: list[int], bits: int) -> Optional[list[int]]:
        if self.puce is None:
            return None
        if trame == [0x52] and bits == 7:
            self.active = True
            return [0x44, 0x00]
        if not self.active:
            return None
        if trame[0] == 0x50:
            self.active = False
            return None
        rang = (0x93, 0x95, 0x97).index(trame[0])
        partie = self._parties()[rang]
        controle = partie[0] ^ partie[1] ^ partie[2] ^ partie[3]
        if trame[1] == 0x20:
            return [*partie, controle ^ (1 if self.abimer else 0)]
        corps = [trame[0], 0x70, *partie, controle]
        if trame != corps + rc522.crc_a(corps):
            return None
        return [0x04 if rang < len(self._parties()) - 1 else 0x08, 0, 0]


class TestRc522(unittest.TestCase):
    def test_crc_de_la_norme(self) -> None:
        self.assertEqual(rc522.crc_a([0x00, 0x00]), [0xA0, 0x1E])
        self.assertEqual(rc522.crc_a([0x12, 0x34]), [0x26, 0xCF])
        self.assertEqual(rc522.crc_a([0x50, 0x00]), [0x57, 0xCD])

    def test_identifiants_entiers(self) -> None:
        for puce in ("DEADBEEF", "04A1B2C3D4E5F6", "04A1B2C3D4E5F6070809"):
            lecteur = rc522.Rc522(FauxLecteur(puce).transfert)
            self.assertEqual([lecteur.lire_puce(), lecteur.lire_puce()], [puce, puce])

    def test_sans_puce_ou_lecture_abimee(self) -> None:
        self.assertIsNone(rc522.Rc522(FauxLecteur().transfert).lire_puce())
        faux = FauxLecteur("DEADBEEF")
        faux.abimer = True
        self.assertIsNone(rc522.Rc522(faux.transfert).lire_puce())

    def test_lecteur_absent(self) -> None:
        with self.assertRaisesRegex(RuntimeError, "absent"):
            rc522.Rc522(FauxLecteur(version=0xFF).transfert)


class FauxPave:
    def __init__(self) -> None:
        self.touche: Optional[str] = None
        self.sorties: set[int] = set()

    def broche(self, numero: int) -> "FausseBroche":
        return FausseBroche(self, numero)


class FausseBroche:
    def __init__(self, pave: FauxPave, numero: int) -> None:
        self.pave, self.numero = pave, numero

    def output_with_state(self, state: int) -> None:
        assert state == 0 and not self.pave.sorties, "une seule rangée en sortie"
        self.pave.sorties.add(self.numero)

    def input_with_pull(self, pull: str) -> None:
        self.pave.sorties.discard(self.numero)

    @property
    def state(self) -> int:
        for rangee, touches in zip(RANGEES, TOUCHES):
            for colonne, touche in zip(COLONNES, touches):
                if touche == self.pave.touche and colonne == self.numero and rangee in self.pave.sorties:
                    return 0
        return 1


class TestEntrees(unittest.TestCase):
    def test_puce_signalee_une_fois(self) -> None:
        p = Presence(absences_max=2)
        lectures = ["A", "A", None, "A", "B", None, None, "B"]
        self.assertEqual([p.observer(x) for x in lectures], ["A", None, None, None, "B", None, None, "B"])

    def test_pave_toutes_les_touches_sans_repetition(self) -> None:
        faux = FauxPave()
        pave = Pave(faux.broche)
        for touche in "".join(TOUCHES):
            faux.touche = touche
            self.assertEqual([pave.observer() for _ in range(4)], [None, touche, None, None])
            faux.touche = None
            self.assertEqual([pave.observer() for _ in range(2)], [None, None])

    def test_touches_envoyees(self) -> None:
        self.assertEqual(touches_puce("0A"), ["KEY_0", "KEY_A", "KEY_ENTER"])
        self.assertEqual([touches_pave(t) for t in "7*#DA"],
                         [["KEY_7"], ["KEY_BACKSPACE"], ["KEY_ENTER"], ["KEY_ESC"], []])


if __name__ == "__main__":
    unittest.main()

"""Transforme les lectures brutes en événements : une puce présentée, une touche enfoncée."""

from typing import Callable, Optional, Protocol, Sequence

RANGEES = (17, 27, 22, 5)
COLONNES = (6, 13, 19, 26)
TOUCHES = ("123A", "456B", "789C", "*0#D")


class Presence:
    """Signale une puce une seule fois, jusqu'à ce qu'elle soit retirée."""

    def __init__(self, absences_max: int = 5) -> None:
        self._absences_max = absences_max
        self._presente: Optional[str] = None
        self._absences = 0

    def observer(self, puce: Optional[str]) -> Optional[str]:
        if puce is None:
            # Une lecture ratée ne veut pas dire que la puce est partie.
            self._absences += 1
            if self._absences >= self._absences_max:
                self._presente = None
            return None
        self._absences = 0
        if puce == self._presente:
            return None
        self._presente = puce
        return puce


class Broche(Protocol):
    state: float

    def output_with_state(self, state: int) -> None: ...

    def input_with_pull(self, pull: str) -> None: ...


class Pave:
    def __init__(self, broche: Callable[[int], Broche]) -> None:
        self._rangees = [broche(n) for n in RANGEES]
        self._colonnes = [broche(n) for n in COLONNES]
        for b in self._rangees:
            b.input_with_pull("floating")
        for b in self._colonnes:
            b.input_with_pull("up")
        self._candidate: Optional[str] = None
        self._enfoncee: Optional[str] = None

    def _balayer(self) -> Optional[str]:
        for rangee, touches in zip(self._rangees, TOUCHES):
            # Une seule rangée en sortie à la fois : deux touches ne créent pas de court-circuit.
            rangee.output_with_state(0)
            try:
                for colonne, touche in zip(self._colonnes, touches):
                    if not colonne.state:
                        return touche
            finally:
                rangee.input_with_pull("floating")
        return None

    def observer(self) -> Optional[str]:
        """Touche qui vient d'être enfoncée, confirmée par deux lectures (anti-rebond)."""
        lue = self._balayer()
        stable = lue == self._candidate
        self._candidate = lue
        if not stable or lue == self._enfoncee:
            return None
        self._enfoncee = lue
        return lue


def touches_puce(puce: str) -> Sequence[str]:
    return [f"KEY_{c}" for c in puce] + ["KEY_ENTER"]


def touches_pave(touche: str) -> Sequence[str]:
    """* efface, # valide, D annule ; A, B et C ne servent pas."""
    if touche.isdigit():
        return [f"KEY_{touche}"]
    return {"*": ["KEY_BACKSPACE"], "#": ["KEY_ENTER"], "D": ["KEY_ESC"]}.get(touche, [])

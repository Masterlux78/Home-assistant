"""Afgør ud fra et kamerabillede, om bilen holder på sin plads. Ren billedregning, ingen netadgang."""
import io

import numpy as np
from PIL import Image

GW, GH = 44, 36
REGION = (290 / 640, 70 / 360, 1.0, 356 / 360)  # udsnittet, hvor bilen holder


def aftryk(jpeg: bytes, region=REGION) -> np.ndarray:
    """Kantbillede af udsnittet; kanter ændrer sig langt mindre end lys og farver."""
    im = Image.open(io.BytesIO(jpeg)).convert("L")
    w, h = im.size
    box = (int(region[0] * w), int(region[1] * h), int(region[2] * w), int(region[3] * h))
    g = np.asarray(im.crop(box).resize((GW, GH), Image.Resampling.BOX), dtype=np.float32)
    e = np.zeros_like(g)
    e[1:-1, 1:-1] = np.sqrt(np.hypot(g[1:-1, 2:] - g[1:-1, :-2], g[2:, 1:-1] - g[:-2, 1:-1]))
    return e


def lighed(a: np.ndarray, b: np.ndarray, flyt: int = 3) -> float:
    """Bedste korrelation, når billedet må flyttes nogle felter (bilen holder aldrig helt ens)."""
    m = flyt + 1
    p = a[m:-m, m:-m]
    p = p - p.mean()
    pn = float(np.sqrt((p * p).sum())) + 1e-6
    best = -1.0
    for dy in range(-flyt, flyt + 1):
        for dx in range(-flyt, flyt + 1):
            q = b[m + dy : GH - m + dy, m + dx : GW - m + dx]
            q = q - q.mean()
            best = max(best, float((p * q).sum()) / (pn * (float(np.sqrt((q * q).sum())) + 1e-6)))
    return best


def bedste(e: np.ndarray, refs: list) -> float:
    return max((lighed(np.asarray(r, dtype=np.float32), e) for r in refs), default=0.0)


class Dommer:
    """Husker aftryk af pladsen med og uden bil og kræver flere ens billeder, før den skifter mening."""

    TIL, FRA, ANTAL, MAKS = 0.66, 0.52, 3, 16

    def __init__(self, hjemme=True, med=None, uden=None):
        self.hjemme, self.med, self.uden = hjemme, med or [], uden or []
        self.tvivl, self.tvivl_fra, self.ro, self.score = 0, None, None, None

    def _laer(self, liste, e):
        liste.append(np.round(e, 2).tolist())
        if len(liste) > self.MAKS:
            del liste[1]  # det første aftryk beholdes altid

    def se(self, e: np.ndarray, nu: float):
        """Returnerer tidspunktet for skiftet, når bilen er kørt eller kommet, ellers None."""
        if not self.med:
            if self.hjemme:
                self._laer(self.med, e)
            self.ro = nu
            return None
        m, u = bedste(e, self.med), bedste(e, self.uden)
        self.score = round(m, 2)
        if self.uden and max(m, u) > self.TIL:
            ser_bil = m >= u
        elif m > self.TIL:
            ser_bil = True
        elif m < self.FRA:
            ser_bil = False
        else:
            return None  # for usikkert, fx når nogen går forbi
        if ser_bil == self.hjemme:
            self.tvivl, self.tvivl_fra = 0, None
            self.ro = self.ro or nu
            kendt = m if self.hjemme else u
            if nu - self.ro > 600 and kendt < 0.88:  # nyt lys: lær det, når alt har været roligt længe
                self._laer(self.med if self.hjemme else self.uden, e)
                self.ro = nu
            return None
        self.ro = None
        self.tvivl_fra = self.tvivl_fra or nu
        self.tvivl += 1
        if self.tvivl < self.ANTAL or nu - self.tvivl_fra < 5:
            return None
        fra, self.hjemme, self.tvivl, self.tvivl_fra = self.tvivl_fra, ser_bil, 0, None
        return fra

    def saet(self, hjemme: bool, e: np.ndarray):
        self.hjemme, self.tvivl, self.tvivl_fra, self.ro = hjemme, 0, None, None
        self._laer(self.med if hjemme else self.uden, e)

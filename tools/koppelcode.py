"""Maakt een koppelcode (QR-afbeelding) voor BarBenja uit een gegevensbestand, zodat je op een telefoon
niets hoeft over te typen. Scannen opent de app met `#koppel=...`; de app laat je de code kopiëren en in
de beginscherm-app plakken.

Gebruik:  python tools/koppelcode.py <gegevensbestand> <uitvoer.png>

Het gegevensbestand staat buiten de repo en heeft regels "Project-URL: ...", "Publieke sleutel: ...",
"E-mail: ..." en "Wachtwoord app: ..." (zoals setup_supabase.py het schrijft). Let op: de QR bevat je
wachtwoord; gooi de afbeelding weg na het koppelen.

QR-encoder zonder externe bibliotheek: byte-modus, versie 1-16, foutniveau M (valt terug op L).
"""
import sys
from pathlib import Path

from PIL import Image

APP_URL = "https://benjaminplat.github.io/barbenja/"
PREFIX = "bb1~"

# (ec-codewoorden per blok, [(aantal blokken, datacodewoorden per blok), ...]) per versie en niveau
EC_TABEL = {
    "L": {1: (7, [(1, 19)]), 2: (10, [(1, 34)]), 3: (15, [(1, 55)]), 4: (20, [(1, 80)]), 5: (26, [(1, 108)]),
          6: (18, [(2, 68)]), 7: (20, [(2, 78)]), 8: (24, [(2, 97)]), 9: (30, [(2, 116)]), 10: (18, [(2, 68), (2, 69)]),
          11: (20, [(4, 81)]), 12: (24, [(2, 92), (2, 93)]), 13: (26, [(4, 107)]), 14: (30, [(3, 115), (1, 116)]),
          15: (22, [(5, 87), (1, 88)]), 16: (24, [(5, 98), (1, 99)])},
    "M": {1: (10, [(1, 16)]), 2: (16, [(1, 28)]), 3: (26, [(1, 44)]), 4: (18, [(2, 32)]), 5: (24, [(2, 43)]),
          6: (16, [(4, 27)]), 7: (18, [(4, 31)]), 8: (22, [(2, 38), (2, 39)]), 9: (22, [(3, 36), (2, 37)]),
          10: (26, [(4, 43), (1, 44)]), 11: (30, [(1, 50), (4, 51)]), 12: (22, [(6, 36), (2, 37)]),
          13: (22, [(8, 37), (1, 38)]), 14: (24, [(4, 40), (5, 41)]), 15: (24, [(5, 41), (5, 42)]),
          16: (28, [(7, 45), (3, 46)])},
}
NIVEAU_BITS = {"L": 1, "M": 0, "Q": 3, "H": 2}

# ---- GF(256) en Reed-Solomon ----
EXP = [0] * 512
LOG = [0] * 256
_x = 1
for _i in range(255):
    EXP[_i] = _x
    LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    EXP[_i] = EXP[_i - 255]


def gf_mul(a, b):
    return 0 if a == 0 or b == 0 else EXP[LOG[a] + LOG[b]]


def rs_generator(n):
    g = [1]
    for i in range(n):
        g = [0] + g
        for j in range(len(g) - 1):
            g[j] ^= gf_mul(g[j + 1], EXP[i])
    return g  # laagste graad eerst: g[0] = constante, g[n] = 1


def rs_ec(data, n):
    """Reed-Solomon-restpolynoom (n codewoorden) van `data`."""
    gen = rs_generator(n)[::-1]  # hoogste graad eerst: gen[0] = 1 (x^n), gen[n] = constante
    rest = [0] * n
    for b in data:
        factor = b ^ rest[0]
        rest = rest[1:] + [0]
        for i in range(n):
            rest[i] ^= gf_mul(gen[i + 1], factor)
    return rest


# ---- bits en codewoorden ----
def codewoorden(tekst: bytes, versie: int, niveau: str):
    ec_n, groepen = EC_TABEL[niveau][versie]
    data_cap = sum(a * k for a, k in groepen)
    bits = "0100" + format(len(tekst), "08b" if versie < 10 else "016b") + "".join(format(b, "08b") for b in tekst)
    if len(bits) > data_cap * 8:
        return None
    bits += "0" * min(4, data_cap * 8 - len(bits))
    bits += "0" * (-len(bits) % 8)
    data = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
    pads = [0xEC, 0x11]
    while len(data) < data_cap:
        data.append(pads[len(data) % 2])
    blokken, ecs = [], []
    pos = 0
    for aantal, k in groepen:
        for _ in range(aantal):
            blok = data[pos:pos + k]
            pos += k
            blokken.append(blok)
            ecs.append(rs_ec(blok, ec_n))
    uit = []
    for i in range(max(len(b) for b in blokken)):
        for b in blokken:
            if i < len(b):
                uit.append(b[i])
    for i in range(ec_n):
        for e in ecs:
            uit.append(e[i])
    return uit


# ---- matrix ----
def alignment_posities(versie):
    if versie == 1:
        return []
    n_al = versie // 7 + 2
    stap = 26 if versie == 32 else (versie * 4 + n_al * 2 + 1) // (n_al * 2 - 2) * 2
    maat = versie * 4 + 17
    return [6] + [maat - 7 - i * stap for i in range(n_al - 1)][::-1]


def bouw(versie, niveau, cw):
    maat = versie * 4 + 17
    mod = [[False] * maat for _ in range(maat)]
    func = [[False] * maat for _ in range(maat)]

    def zet(x, y, donker):
        mod[y][x] = donker
        func[y][x] = True

    for i in range(maat):
        zet(6, i, i % 2 == 0)
        zet(i, 6, i % 2 == 0)
    for cx, cy in ((3, 3), (maat - 4, 3), (3, maat - 4)):
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                x, y = cx + dx, cy + dy
                if 0 <= x < maat and 0 <= y < maat:
                    zet(x, y, max(abs(dx), abs(dy)) not in (2, 4))
    al = alignment_posities(versie)
    for i, ay in enumerate(al):
        for j, ax in enumerate(al):
            if (i == 0 and j == 0) or (i == 0 and j == len(al) - 1) or (i == len(al) - 1 and j == 0):
                continue
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    zet(ax + dx, ay + dy, max(abs(dx), abs(dy)) != 1)
    # formaatinfo-plekken reserveren (worden straks gevuld)
    for i in range(9):
        func[8][i] = func[i][8] = True
    for i in range(8):
        func[8][maat - 1 - i] = func[maat - 1 - i][8] = True
    if versie >= 7:
        rem = versie
        for _ in range(12):
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
        vb = versie << 12 | rem
        for i in range(18):
            bit = (vb >> i) & 1 == 1
            a, b = maat - 11 + i % 3, i // 3
            zet(a, b, bit)
            zet(b, a, bit)
    # data plaatsen
    i = 0
    totaal = len(cw) * 8
    rechts = maat - 1
    while rechts >= 1:
        if rechts == 6:
            rechts = 5
        for vert in range(maat):
            for j in range(2):
                x = rechts - j
                omhoog = ((rechts + 1) & 2) == 0
                y = (maat - 1 - vert) if omhoog else vert
                if not func[y][x] and i < totaal:
                    mod[y][x] = (cw[i >> 3] >> (7 - (i & 7))) & 1 == 1
                    i += 1
        rechts -= 2
    return mod, func


MASKERS = [
    lambda i, j: (i + j) % 2 == 0,
    lambda i, j: i % 2 == 0,
    lambda i, j: j % 3 == 0,
    lambda i, j: (i + j) % 3 == 0,
    lambda i, j: (i // 2 + j // 3) % 2 == 0,
    lambda i, j: (i * j) % 2 + (i * j) % 3 == 0,
    lambda i, j: ((i * j) % 2 + (i * j) % 3) % 2 == 0,
    lambda i, j: ((i + j) % 2 + (i * j) % 3) % 2 == 0,
]


def formaat(mod, niveau, masker):
    maat = len(mod)
    data = NIVEAU_BITS[niveau] << 3 | masker
    rem = data
    for _ in range(10):
        rem = (rem << 1) ^ ((rem >> 9) * 0x537)
    bits = (data << 10 | rem) ^ 0x5412
    b = lambda i: (bits >> i) & 1 == 1  # noqa: E731
    for i in range(6):
        mod[i][8] = b(i)
    mod[7][8] = b(6)
    mod[8][8] = b(7)
    mod[8][7] = b(8)
    for i in range(9, 15):
        mod[8][14 - i] = b(i)
    for i in range(8):
        mod[8][maat - 1 - i] = b(i)
    for i in range(8, 15):
        mod[maat - 15 + i][8] = b(i)
    mod[maat - 8][8] = True


def straf(mod):
    maat = len(mod)
    s = 0
    for lijnen in (mod, [list(k) for k in zip(*mod)]):
        for lijn in lijnen:
            run, vorige = 0, None
            for v in lijn + [None]:
                if v == vorige:
                    run += 1
                else:
                    if run >= 5:
                        s += 3 + run - 5
                    run, vorige = 1, v
            t = "".join("1" if v else "0" for v in lijn)
            s += 40 * (t.count("00001011101") + t.count("10111010000"))
    for y in range(maat - 1):
        for x in range(maat - 1):
            if mod[y][x] == mod[y][x + 1] == mod[y + 1][x] == mod[y + 1][x + 1]:
                s += 3
    donker = sum(v for r in mod for v in r)
    k = abs(donker * 20 - maat * maat * 10) // (maat * maat)
    return s + k * 10


def qr(tekst: str):
    data = tekst.encode("utf-8")
    for niveau in ("M", "L"):
        for versie in range(1, 17):
            cw = codewoorden(data, versie, niveau)
            if cw is None:
                continue
            beste = None
            for m in range(8):
                mod, func = bouw(versie, niveau, cw)
                for y in range(len(mod)):
                    for x in range(len(mod)):
                        if not func[y][x] and MASKERS[m](y, x):
                            mod[y][x] = not mod[y][x]
                formaat(mod, niveau, m)
                p = straf(mod)
                if beste is None or p < beste[0]:
                    beste = (p, mod, versie, niveau, m)
            return beste[1], beste[2], beste[3]
    raise SystemExit("tekst te lang voor een QR tot versie 16")


def png(mod, pad: Path, schaal=10, rand=4):
    maat = len(mod)
    n = (maat + 2 * rand) * schaal
    img = Image.new("L", (n, n), 255)
    px = img.load()
    for y in range(maat):
        for x in range(maat):
            if mod[y][x]:
                for dy in range(schaal):
                    for dx in range(schaal):
                        px[(x + rand) * schaal + dx, (y + rand) * schaal + dy] = 0
    img.save(pad)


def lees_gegevens(pad: Path):
    g = {}
    for regel in pad.read_text(encoding="utf-8").splitlines():
        if ":" in regel:
            k, v = regel.split(":", 1)
            g[k.strip()] = v.strip()
    try:
        velden = [g["Project-URL"], g["Publieke sleutel"], g["E-mail"], g["Wachtwoord app"]]
    except KeyError as e:
        raise SystemExit(f"regel ontbreekt in gegevensbestand: {e}")
    for v in velden:
        if "~" in v:
            raise SystemExit("een veld bevat '~'; dat kan niet in een koppelcode")
    return velden


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    velden = lees_gegevens(Path(sys.argv[1]))
    link = f"{APP_URL}#koppel={PREFIX}{'~'.join(velden)}"
    mod, versie, niveau = qr(link)
    png(mod, Path(sys.argv[2]))
    print(f"QR versie {versie}-{niveau}, {len(mod)}x{len(mod)} modules, {len(link)} tekens -> {sys.argv[2]}")


if __name__ == "__main__":
    main()

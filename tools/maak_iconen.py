"""Genereert de app-iconen (PNG + SVG) in icons/. Draaien: python tools/maak_iconen.py

Ontwerp: donker verloop met een zachte lime gloed, een stevige halter met afgeronde schijven en het
monogram "BB" eronder. Getekend op 1024 px en verkleind, zodat de randen glad zijn.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

BG_BOVEN = (29, 33, 41)
BG_ONDER = (10, 12, 15)
ACCENT = (198, 242, 78)
ACCENT_DONKER = (156, 196, 52)
UIT = Path(__file__).resolve().parent.parent / "icons"
FONTS = [r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf", "DejaVuSans-Bold.ttf"]

# Halter in een 100x100-raster: (x, y, b, h, r) per rechthoek, r = hoekradius.
HALTER = [
    (14, 40, 72, 9, 4.5),   # stang
    (16, 26, 10, 37, 3.5),  # buitenste schijf links
    (27, 31, 8, 27, 3),     # binnenste schijf links
    (74, 26, 10, 37, 3.5),  # buitenste schijf rechts
    (65, 31, 8, 27, 3),     # binnenste schijf rechts
]
MONOGRAM = ("BB", 50, 80, 21)  # tekst, x-midden, y-midden, hoogte in rasterpunten


def font(px: int) -> ImageFont.FreeTypeFont:
    for pad in FONTS:
        try:
            return ImageFont.truetype(pad, px)
        except OSError:
            continue
    return ImageFont.load_default(px)


def achtergrond(n: int) -> Image.Image:
    img = Image.new("RGB", (n, n), BG_ONDER)
    d = ImageDraw.Draw(img)
    for y in range(n):
        t = y / (n - 1)
        kleur = tuple(round(a + (b - a) * t) for a, b in zip(BG_BOVEN, BG_ONDER))
        d.line((0, y, n, y), fill=kleur)
    # Zachte lime gloed achter de halter.
    gloed = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    g = ImageDraw.Draw(gloed)
    g.ellipse((n * 0.18, n * 0.14, n * 0.82, n * 0.66), fill=ACCENT + (70,))
    gloed = gloed.filter(ImageFilter.GaussianBlur(n * 0.11))
    img = img.convert("RGBA")
    img.alpha_composite(gloed)
    return img


def teken(grootte: int, marge: float, monogram: bool = True) -> Image.Image:
    n = 1024
    img = achtergrond(n)
    d = ImageDraw.Draw(img)
    schaal = n * (1 - 2 * marge) / 100
    off = n * marge
    for x, y, b, h, r in HALTER:
        x0, y0 = off + x * schaal, off + y * schaal
        # Schaduwrand onder elk vlak voor wat diepte.
        d.rounded_rectangle((x0, y0 + 1.2 * schaal, x0 + b * schaal, y0 + (h + 1.2) * schaal), radius=r * schaal, fill=ACCENT_DONKER)
        d.rounded_rectangle((x0, y0, x0 + b * schaal, y0 + h * schaal), radius=r * schaal, fill=ACCENT)
    if monogram:
        tekst, cx, cy, hoogte = MONOGRAM
        f = font(round(hoogte * schaal * 1.05))
        d.text((off + cx * schaal, off + cy * schaal), tekst, font=f, fill=(236, 240, 244), anchor="mm")
    return img.resize((grootte, grootte), Image.LANCZOS).convert("RGB")


def svg() -> str:
    rects = "".join(
        f'<rect x="{x}" y="{y}" width="{b}" height="{h}" rx="{r}"/>' for x, y, b, h, r in HALTER
    )
    tekst, cx, cy, hoogte = MONOGRAM
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        '<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#1d2129"/><stop offset="1" stop-color="#0a0c0f"/></linearGradient>'
        '<radialGradient id="gloed" cx="0.5" cy="0.4" r="0.45">'
        '<stop offset="0" stop-color="#c6f24e" stop-opacity="0.28"/><stop offset="1" stop-color="#c6f24e" stop-opacity="0"/>'
        '</radialGradient></defs>'
        '<rect width="100" height="100" rx="22" fill="url(#bg)"/>'
        '<rect width="100" height="100" rx="22" fill="url(#gloed)"/>'
        f'<g fill="#c6f24e">{rects}</g>'
        f'<text x="{cx}" y="{cy}" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-weight="700" '
        f'font-size="{hoogte}" fill="#ecf0f4" text-anchor="middle" dominant-baseline="central">{tekst}</text>'
        '</svg>\n'
    )


def main() -> None:
    UIT.mkdir(exist_ok=True)
    teken(192, 0.06).save(UIT / "icon-192.png")
    teken(512, 0.06).save(UIT / "icon-512.png")
    teken(512, 0.16).save(UIT / "icon-maskable-512.png")
    teken(180, 0.08).save(UIT / "apple-touch-icon.png")
    (UIT / "icon.svg").write_text(svg(), encoding="utf-8")


if __name__ == "__main__":
    main()

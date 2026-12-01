"""Genereert de app-iconen (PNG + SVG) in icons/. Draaien: python tools/maak_iconen.py"""
from pathlib import Path

from PIL import Image, ImageDraw

BG = (14, 16, 19)
ACCENT = (198, 242, 78)
UIT = Path(__file__).resolve().parent.parent / "icons"

# Halter in een 100x100-raster: (x, y, b, h) per rechthoek.
VORMEN = [
    (12, 47, 76, 6),   # stang
    (20, 30, 8, 40),   # buitenste schijf links
    (29, 36, 6, 28),   # binnenste schijf links
    (72, 30, 8, 40),   # buitenste schijf rechts
    (65, 36, 6, 28),   # binnenste schijf rechts
]


def teken(grootte: int, marge: float) -> Image.Image:
    img = Image.new("RGB", (grootte, grootte), BG)
    d = ImageDraw.Draw(img)
    schaal = grootte * (1 - 2 * marge) / 100
    off = grootte * marge
    for x, y, b, h in VORMEN:
        x0, y0 = off + x * schaal, off + y * schaal
        d.rounded_rectangle((x0, y0, x0 + b * schaal, y0 + h * schaal), radius=1.6 * schaal, fill=ACCENT)
    return img


def main() -> None:
    UIT.mkdir(exist_ok=True)
    teken(192, 0.06).save(UIT / "icon-192.png")
    teken(512, 0.06).save(UIT / "icon-512.png")
    teken(512, 0.16).save(UIT / "icon-maskable-512.png")
    teken(180, 0.08).save(UIT / "apple-touch-icon.png")
    rects = "".join(
        f'<rect x="{x}" y="{y}" width="{b}" height="{h}" rx="1.6"/>' for x, y, b, h in VORMEN
    )
    (UIT / "icon.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        '<rect width="100" height="100" rx="22" fill="#0e1013"/>'
        f'<g fill="#c6f24e">{rects}</g></svg>\n',
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()

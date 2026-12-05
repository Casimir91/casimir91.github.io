#!/usr/bin/env python3
"""Genera, per ogni classe di Didattica, i file della sua app (PWA):
didattica/<classe>/app.webmanifest, _app-head.html, _metadata.yml e le icone img/classe-<classe>-*.png.
Per aggiungere una classe: una riga in CLASSI, poi `python3 scripts/gen-classe-app.py`.
Le icone richiedono rsvg-convert; se manca, vengono scritti solo gli altri file."""
import json, shutil, subprocess, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
#          cartella    nome       sigla   fondo      segno
CLASSI = [("prima",   "Prima",   "I",    "#1B7F5A", "#FFFFFF"),
          ("seconda", "Seconda", "II",   "#1F5FA8", "#FFFFFF"),
          ("terza",   "Terza",   "III",  "#7B3F98", "#FFFFFF"),
          ("quarta",  "Quarta",  "IV",   "#B4472E", "#FFFFFF"),
          ("tolc",    "TOLC",    "TOLC", "#293133", "#C6F432")]


def stem(x, c, w=48):          # asta romana con grazie, centrata in x
    return (f'<rect x="{x - w / 2}" y="136" width="{w}" height="240" fill="{c}"/>'
            f'<rect x="{x - 44}" y="136" width="88" height="30" fill="{c}"/>'
            f'<rect x="{x - 44}" y="346" width="88" height="30" fill="{c}"/>')


def glyph(sigla, c):
    if sigla == "TOLC":
        return (f'<text x="256" y="302" text-anchor="middle" font-family="DejaVu Sans, Arial" font-weight="bold" '
                f'font-size="124" textLength="350" lengthAdjust="spacingAndGlyphs" fill="{c}">TOLC</text>')
    if sigla == "IV":
        return (stem(138, c)
                + f'<polygon points="206,136 268,136 308,300 348,136 410,136 340,376 276,376" fill="{c}"/>'
                + f'<rect x="194" y="136" width="86" height="30" fill="{c}"/><rect x="336" y="136" width="86" height="30" fill="{c}"/>')
    n = len(sigla)
    return "".join(stem(256 + (i - (n - 1) / 2) * 100, c) for i in range(n))


def svg(sigla, bg, fg, radius):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
            f'<rect width="512" height="512" rx="{radius}" fill="{bg}"/>{glyph(sigla, fg)}</svg>')


def main():
    rsvg = shutil.which("rsvg-convert")
    for slug, nome, sigla, bg, fg in CLASSI:
        d, base = ROOT / "didattica" / slug, f"/didattica/{slug}/"
        icon = lambda s, p="any": {"src": f"../../img/classe-{slug}-{s}.png", "sizes": f"{s.split('-')[-1]}x{s.split('-')[-1]}", "type": "image/png", "purpose": p}
        manifest = {"id": base, "name": f"{nome} · Prof. Rosi", "short_name": nome,
                    "description": f"Lezioni e materiali: {'corso TOLC' if slug == 'tolc' else 'classe ' + nome}.",
                    "lang": "it", "start_url": "index.html?source=pwa", "scope": "./", "display": "standalone",
                    "background_color": "#FFFFFF", "theme_color": "#293133",
                    "icons": [icon("192"), icon("512"), icon("maskable-512", "maskable")]}
        (d / "app.webmanifest").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (d / "_app-head.html").write_text(
            f'<!-- generato da scripts/gen-classe-app.py -->\n'
            f'<link rel="manifest" href="{base}app.webmanifest">\n'
            f'<link rel="apple-touch-icon" data-classe href="/img/classe-{slug}-apple-180.png">\n'
            f'<meta name="mobile-web-app-capable" content="yes">\n'
            f'<meta name="classe-app" content="{base}" data-nome="{nome}">\n'
            f'<script src="/didattica/classe-app.js"></script>\n', encoding="utf-8")
        (d / "_metadata.yml").write_text(
            "# generato da scripts/gen-classe-app.py: l'app di questa classe\n"
            "format:\n  html:\n    include-in-header: _app-head.html\n", encoding="utf-8")
        if not rsvg:
            continue
        with tempfile.TemporaryDirectory() as t:
            for name, size, radius in (("192", 192, 112), ("512", 512, 112), ("maskable-512", 512, 0), ("apple-180", 180, 0)):
                src = Path(t) / "i.svg"
                src.write_text(svg(sigla, bg, fg, radius), encoding="utf-8")
                subprocess.run([rsvg, "-w", str(size), "-h", str(size), str(src), "-o", str(ROOT / "img" / f"classe-{slug}-{name}.png")], check=True)
    if not rsvg:
        print("rsvg-convert non trovato: icone non rigenerate")


if __name__ == "__main__":
    main()

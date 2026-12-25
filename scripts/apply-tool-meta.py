#!/usr/bin/env python3
"""Scrive nell'<head> di ogni tool del Toolbox favicon, apple-touch-icon e anteprima social.

Uso (dalla radice del sito):
    python3 scripts/apply-tool-meta.py            # applica
    python3 scripts/apply-tool-meta.py --check    # mostra cosa cambierebbe, senza scrivere

Il blocco tra <!-- tool-meta:start --> e <!-- tool-meta:end --> e' generato: per cambiare
titolo, descrizione o icona di un tool si modifica TOOLS qui sotto e si rilancia lo script.
E' idempotente. Per un nuovo tool: aggiungere la riga in TOOLS e creare le immagini in img/
(<id>.svg, <id>-32.png, <id>-apple-180.png, <id>-og.png; le genera scripts/gen-tool-icons.py).

Anteprima social: immagine QUADRATA PICCOLA (OG_PX = 256, sotto i 300 px) e twitter:card=summary.
Su WhatsApp compare cosi' la scheda compatta (miniatura quadrata a sinistra, titolo e descrizione
a destra); con immagini da 512 px o piu' WhatsApp mostra invece il quadrato grande sopra al testo.
colors.html e lch.html hanno gia' i loro tag completi e non sono toccati.
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://ermesfrosi.it"
OG_PX = 256   # lato dell'immagine og: sotto i 300 px WhatsApp usa la scheda compatta
SITE = "ermesfrosi.it"
START = "<!-- tool-meta:start (generato da scripts/apply-tool-meta.py: non modificare a mano) -->"
END = "<!-- tool-meta:end -->"

# file -> (prefisso immagini in img/, titolo, descrizione, alt dell'immagine, icone gia' presenti?)
# own_icons=True: il tool ha gia' <link rel="icon"> e apple-touch-icon propri (PWA): si lasciano.
TOOLS = {
    "clock": ("clock", "Clock · Toolbox",
              "Classroom clock and countdown timer in one page: large HH:MM:SS display, presets, visual and audible alarm, animated scenes.",
              "Quadrante di un orologio", False),
    "timer": ("clock", "Timer · Toolbox",
              "Countdown timer with presets and a visual and audible alarm. Ideal for tests and group work.",
              "Quadrante di un orologio", False),
    "calculator": ("calculator", "Calculator · Toolbox",
                   "Scientific calculator with real stacked fractions, radicals and standard form. Works on smartphone.",
                   "Frazione tra parentesi", False),
    "thumb": ("thumb", "Thumb Calculator · Toolbox",
              "A one-hand calculator for phones: hold a key, slide to a hidden one, let go.",
              "Tasti a ventaglio della Thumb Calculator", True),
    "weighted": ("weighted", "Weighted mean · Toolbox",
                 "Term average in a few taps: type each grade, choose its weight, see the calculation.",
                 "Un 7 e un più, come un voto", False),
    "classkit": ("classkit", "Class Kit · Toolbox",
                 "Random groups, a wheel of names and a seating plan from one class list. Names stay on your device.",
                 "Ruota dei nomi con puntatore", False),
    "stats": ("stats", "Grade statistics · Toolbox",
              "Paste a class's grades: mean, median, mode, histogram and which distribution fits.",
              "Istogramma con curva a campana", False),
    "report": ("report", "Folio · reports and notes · Toolbox",
               "Write a lab report or class notes in Markdown, with tables, formulas and graphs sent from other tools. Export to PDF.",
               "Foglio con titolo, righe e un piccolo grafico", False),
    "board": ("ardesia", "Ardesia · Toolbox",
              "A digital whiteboard for the classroom screen: pen, highlighter, lines, vectors (solid, dashed, dotted), 2D and 3D shapes, colour fill, grid, graphs, photos and images (file, paste, camera, crop, opacity), lasso copy and paste, PDF export.",
              "Triangolo rettangolo verde e pi greco", False),
    "graph": ("graph", "Ipazia · graphs · Toolbox",
              "Plot a function and see zeros, extrema and intersections on their own. Sliders for a, b, c.",
              "Assi cartesiani e parabola", False),
    "groovebox": ("groovebox", "Groovebox · Toolbox",
                  "A small rack of electronic instruments: loops, pads, keys and XY effects. The physics of sound, played.",
                  "Griglia di pad della Groovebox", True),
    "arkana": ("arkana", "Arkana · associative cards",
               "22 associative cards for building an argument: draw, think for thirty seconds, speak.",
               "Stella a quattro punte di Arkana", False),
    "alba": ("alba", "Alba · flashcards",
             "Flashcards to study with: tap to turn the card. Six example decks; make your own with an AI, Excel or a CSV. LaTeX formulas.",
             "Disco d'oro eclissato dal basso, il simbolo di Alba", False),
    "wordle": ("wordle", "Physics Wordle · Toolbox",
               "Guess the physics word of the day in six tries: particles, units, scientists, optics.",
               "Tessere verdi, gialle e grigie del Wordle", False),
    "jeopardy": ("jeopardy", "Jeopardy · Toolbox",
                 "A team quiz board for one screen and a host: ready-made games or your own mix of categories, Daily Doubles, a final wager, rules on screen and answer sheets to download.",
                 "Muso di ghepardo, il simbolo di Jeopardy", False),
}

# Tag che lo script sostituisce (una riga ciascuno, come sono scritti nei file).
STRIP = [
    r'<meta\s+name="description"',
    r'<meta\s+property="og:',
    r'<meta\s+name="twitter:',
    r'<link\s+rel="icon"',
    r'<link\s+rel="apple-touch-icon"',
]


def esc(s):
    return s.replace("&", "&amp;").replace('"', "&quot;")


# Descrizione diversa per le anteprime social (og/twitter) rispetto al meta description.
OG_DESC = {"alba": "For Alba, my mentor in physics teaching."}


def block(file_id, prefix, title, desc, alt, own_icons):
    url = f"{BASE}/toolbox/{file_id}.html"
    img = f"{BASE}/img/{prefix}-og.png"
    og_desc = OG_DESC.get(file_id, desc)
    lines = [START, f'<meta name="description" content="{esc(desc)}">']
    if not own_icons:
        lines += [
            f'<link rel="icon" type="image/svg+xml" href="../img/{prefix}.svg">',
            f'<link rel="icon" type="image/png" sizes="32x32" href="../img/{prefix}-32.png">',
            f'<link rel="apple-touch-icon" href="../img/{prefix}-apple-180.png">',
        ]
    lines += [
        '<meta property="og:type" content="website">',
        f'<meta property="og:site_name" content="{SITE}">',
        f'<meta property="og:title" content="{esc(title)}">',
        f'<meta property="og:description" content="{esc(og_desc)}">',
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:image" content="{img}">',
        f'<meta property="og:image:width" content="{OG_PX}">',
        f'<meta property="og:image:height" content="{OG_PX}">',
        f'<meta property="og:image:alt" content="{esc(alt)}">',
        '<meta name="twitter:card" content="summary">',
        f'<meta name="twitter:title" content="{esc(title)}">',
        f'<meta name="twitter:description" content="{esc(og_desc)}">',
        f'<meta name="twitter:image" content="{img}">',
        END,
    ]
    return "\n".join(lines)


def process(file_id, spec, check):
    prefix, title, desc, alt, own = spec
    path = os.path.join(ROOT, "toolbox", f"{file_id}.html")
    text = open(path, encoding="utf-8").read()
    m = re.search(r"<head[^>]*>(.*?)</head>", text, re.S | re.I)
    if not m:
        return f"{file_id}: <head> non trovato"
    head = m.group(1)

    # 1. togli il blocco generato in precedenza
    head = re.sub(re.escape(START) + r".*?" + re.escape(END) + r"\n?", "", head, flags=re.S)
    # 2. togli i tag sostituiti (apple-touch-icon e icon restano se own_icons)
    keep_icons = own
    out = []
    for ln in head.split("\n"):
        s = ln.strip()
        drop = False
        for pat in STRIP:
            if re.match(pat, s, re.I):
                if keep_icons and ("rel=\"icon\"" in s or "apple-touch-icon" in s):
                    continue
                drop = True
        if not drop:
            out.append(ln)
    head = "\n".join(out)
    # 3. inserisci il blocco dopo </title>
    new_block = block(file_id, prefix, title, desc, alt, own)
    head, n = re.subn(r"(</title>)", r"\1\n" + new_block.replace("\\", "\\\\"), head, count=1, flags=re.I)
    if n == 0:
        return f"{file_id}: <title> non trovato"
    new_text = text[:m.start(1)] + head + text[m.end(1):]

    # controllo che le immagini esistano
    missing = []
    for suffix in ([f"{prefix}-og.png"] + ([] if own else [f"{prefix}.svg", f"{prefix}-32.png", f"{prefix}-apple-180.png"])):
        if not os.path.exists(os.path.join(ROOT, "img", suffix)):
            missing.append(suffix)
    status = "invariato" if new_text == text else ("da aggiornare" if check else "aggiornato")
    if not check and new_text != text:
        open(path, "w", encoding="utf-8").write(new_text)
    return f"{file_id}: {status}" + (f"  MANCANO img/: {', '.join(missing)}" if missing else "")


if __name__ == "__main__":
    check = "--check" in sys.argv
    for fid, spec in TOOLS.items():
        print(process(fid, spec, check))

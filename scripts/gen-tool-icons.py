#!/usr/bin/env python3
"""Genera le icone dei tool del Toolbox (SVG sorgente + PNG) nello stile del sito.

Uso (dalla radice del sito; richiede rsvg-convert: brew install librsvg):
    python3 scripts/gen-tool-icons.py                        # palette Acid notte, scrive in img/
    python3 scripts/gen-tool-icons.py --palette scelte.json  # colori scelti nella pagina "Icone dei tool"
    python3 scripts/gen-tool-icons.py --out /tmp/prova       # altra cartella

Per ogni tool (clock, calculator, weighted, classkit, stats, snake, graph, wordle, arkana, alba, ardesia, jeopardy):
  <id>.svg           favicon vettoriale (angoli arrotondati)
  <id>-32.png        favicon bitmap per schede e Safari
  <id>-apple-180.png apple-touch-icon (a tutto campo: iOS applica la sua maschera)
  <id>-og.png        anteprima per WhatsApp/social: 256x256, quadrata, opaca (sotto i 300 px: scheda compatta)
Per Colours (usa i nomi gia' presenti nel sito):
  colors-192.png, colors-512.png, colors-maskable-512.png, colors-apple-180.png, colors-og.png (256)

Thumb, Groovebox, Ardesia, Jeopardy: set PWA (192, 512, maskable, apple, og); Ardesia e Jeopardy anche svg e 32 px (Jeopardy: disegno semplificato). Mosaicus: og + mosaicus-app-192/512.png (da copiare in mosaicus/app/icons/icon-192/512.png; icon.svg si ricolora a mano).
Il Timer e' una scheda di Clock: usa le immagini di Clock.

Ruoli di colore: bg sfondo, acc accento, sec secondario, dim tessere spente, mid linee e tessere medie.
Se non indicati, dim e mid si ricavano da sfondo e secondario; per Colours mid e' a meta' tra acc e sec.
"""
import argparse, json, math, os, subprocess

ap = argparse.ArgumentParser()
ap.add_argument("--out", default=None)
ap.add_argument("--palette", default=None, help="JSON esportato dalla pagina Icone dei tool")
ap.add_argument("--only", nargs="+", default=None, help="genera solo queste icone (es. --only ardesia)")
args = ap.parse_args()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = args.out or os.path.join(ROOT, "img")
os.makedirs(OUT, exist_ok=True)

G = {"bg": "#071D19", "acc": "#C6F432", "sec": "#1A8E7B"}   # Acid notte
AMB = "#F2B84B"
OG_PX = 256        # anteprima social: sotto i 300 px WhatsApp mostra la scheda compatta (miniatura a sinistra)
OWN_BG = {"alba": "#003945"}   # Alba: petrolio di Electro dreams, come la pagina (oro sul petrolio)
IDS = ["clock", "calculator", "weighted", "classkit", "stats", "graph", "wordle", "arkana", "alba", "colors", "thumb", "groovebox", "mosaicus", "report", "ardesia", "jeopardy"]
PWA = ("colors", "thumb", "groovebox", "ardesia", "jeopardy")   # icone con set PWA: 192, 512, maskable, apple, og
FAVICON_TOO = ("ardesia", "jeopardy")   # di questi PWA si scrivono anche <id>.svg e <id>-32.png (le pagine non hanno icone proprie)

PAL = json.load(open(args.palette)) if args.palette else {}
if PAL.get("globale") and not PAL.get("icone"):
    G.update({k: PAL["globale"][k] for k in ("bg", "acc", "sec") if k in PAL["globale"]})


def hx(h):
    return [int(h[i:i + 2], 16) for i in (1, 3, 5)]


def mix(a, b, t):
    A, B = hx(a), hx(b)
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(A, B))


def resolve(i):
    o = (PAL.get("icone") or {}).get(i, {})
    bg = o.get("bg", OWN_BG.get(i, G["bg"]))
    acc, sec = o.get("acc", G["acc"]), o.get("sec", G["sec"])
    mid_default = mix(acc, sec, .5) if i == "colors" else mix(bg, sec, .8)
    return {"bg": bg, "acc": acc, "sec": sec,
            "dim": o.get("dim", mix(bg, sec, .38)), "mid": o.get("mid", mid_default),
            "amb": o.get("amb", AMB)}


def R(x, y, w, h, f, r=18):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{f}"/>'


def Ln(a, b, c, d, s, w):
    return f'<line x1="{a}" y1="{b}" x2="{c}" y2="{d}" stroke="{s}" stroke-width="{w}" stroke-linecap="round"/>'


def wedge(r0, a0, a1, f, bg):
    p = lambda a: (256 + r0 * math.cos(math.radians(a)), 286 + r0 * math.sin(math.radians(a)))
    A, B = p(a0), p(a1)
    return (f'<path d="M256 286 L{A[0]:.1f} {A[1]:.1f} A{r0} {r0} 0 0 1 {B[0]:.1f} {B[1]:.1f} Z" '
            f'fill="{f}" stroke="{bg}" stroke-width="8" stroke-linejoin="round"/>')


def glyph(i, c):
    bg, acc, sec, dim, mid = c["bg"], c["acc"], c["sec"], c["dim"], c["mid"]
    if i == "clock":
        return (f'<circle cx="256" cy="256" r="150" fill="none" stroke="{acc}" stroke-width="30"/>'
                f'{Ln(256,256,256,150,acc,28)}{Ln(256,256,332,296,acc,28)}<circle cx="256" cy="256" r="20" fill="{acc}"/>')
    if i == "calculator":
        paren = 'fill="none" stroke="%s" stroke-width="28" stroke-linecap="round"' % acc
        return (f'<path d="M148 96 C76 170 76 342 148 416" {paren}/><path d="M364 96 C436 170 436 342 364 416" {paren}/>'
                f'{R(208,132,96,96,mid,22)}{Ln(184,256,328,256,acc,24)}{R(208,284,96,96,mid,22)}')
    if i == "weighted":
        return (f'<path d="M118 170 H242 L170 350" fill="none" stroke="{acc}" stroke-width="36" stroke-linecap="round" stroke-linejoin="round"/>'
                f'{Ln(288,262,400,262,sec,36)}{Ln(344,206,344,318,sec,36)}')
    if i == "classkit":
        w = "".join(wedge(156, -90 + 60 * k - 30, -90 + 60 * (k + 1) - 30, col, bg)
                    for k, col in enumerate([acc, dim, mid, dim, mid, dim]))
        return f'{w}<circle cx="256" cy="286" r="34" fill="{bg}"/><polygon points="226,76 286,76 256,134" fill="{acc}"/>'
    if i == "stats":
        b = "".join(R(98 + k * 64, 400 - h, 54, h, acc if k == 2 else mid, 10) for k, h in enumerate([70, 140, 210, 140, 70]))
        return (f'{b}<path d="M92 394 C176 394 196 150 256 150 C316 150 336 394 420 394" fill="none" '
                f'stroke="{sec}" stroke-width="18" stroke-linecap="round"/>')
    if i == "graph":
        return (f'{Ln(96,256,416,256,mid,12)}{Ln(256,96,256,416,mid,12)}'
                f'<path d="M140 110 Q256 470 372 110" fill="none" stroke="{acc}" stroke-width="28" stroke-linecap="round"/>'
                f'<circle cx="314" cy="245" r="26" fill="{sec}" stroke="{bg}" stroke-width="8"/>')
    if i == "snake":
        return (f'<g transform="translate(-19,-88)" fill="none" stroke-width="42" stroke-linecap="round" stroke-linejoin="round">'
                f'<path d="M118 214 V484 M118 266 C118 190 246 190 246 304 C246 418 118 418 118 342" stroke="{acc}"/>'
                f'<path d="M304 214 L368 380 M432 214 L368 380 L338 470" stroke="{sec}"/></g>')
    if i == "wordle":
        return (f'{R(92,146,100,100,mid,16)}{R(206,146,100,100,c["amb"],16)}{R(320,146,100,100,dim,16)}'
                f'{R(92,266,100,100,acc,16)}{R(206,266,100,100,acc,16)}{R(320,266,100,100,acc,16)}')
    if i == "arkana":
        return (f'<g transform="scale(16)" fill="{acc}"><path d="M15 4Q15 15 26 15Q15 15 15 26Q15 15 4 15Q15 15 15 4Z"/>'
                f'<path d="M25.5 4Q25.5 7 28.5 7Q25.5 7 25.5 10Q25.5 7 22.5 7Q25.5 7 25.5 4Z"/></g>')
    if i == "alba":     # sole eclissato / luna a testa in giu' / caschetto: disco d'oro bucato da un disco
        # del colore dello sfondo, tangente internamente nel punto piu' basso (R=170, r=125)
        return (f'<circle cx="256" cy="256" r="170" fill="#EBC04A"/>'
                f'<circle cx="256" cy="{256 + 170 - 125}" r="125" fill="{bg}"/>')
    if i == "colors":   # tre dischi impilati: il cilindro e' solo suggerito
        def disc(cy, k):
            sd = mix(k, bg, .45)
            return (f'<ellipse cx="256" cy="{cy+40}" rx="150" ry="46" fill="{sd}"/>'
                    f'<rect x="106" y="{cy}" width="300" height="40" fill="{sd}"/>'
                    f'<ellipse cx="256" cy="{cy}" rx="150" ry="46" fill="{k}"/>')
        return disc(336, sec) + disc(236, mid) + disc(136, acc)
    if i == "thumb":    # due pollici sopra, due tessere ai lati, tasto largo sotto
        return (f'<circle cx="206" cy="208" r="42" fill="{acc}"/><circle cx="306" cy="208" r="42" fill="{mid}"/>'
                f'<circle cx="126" cy="272" r="42" fill="{dim}"/><circle cx="386" cy="272" r="42" fill="{dim}"/>{R(178,338,156,98,acc,30)}')
    if i == "groovebox":  # pad 3x3: diagonale in accento, un pad medio, il resto spento
        return "".join(R(116 + (k % 3) * 100, 116 + (k // 3) * 100, 80, 80, acc if k in (0, 4, 8) else (mid if k == 2 else dim), 18) for k in range(9))
    if i == "mosaicus":   # sette esagoni a nido d'ape
        def hexa(cx, cy, r, f):
            pts = " ".join(f"{cx + r * math.cos(math.radians(-90 + 60 * k)):.1f},{cy + r * math.sin(math.radians(-90 + 60 * k)):.1f}" for k in range(6))
            return f'<polygon points="{pts}" fill="{f}" stroke="{f}" stroke-width="10" stroke-linejoin="round"/>'
        return "".join(hexa(256 + dx, 256 + dy, 46, acc) for dx, dy in [(0, 0), (100, 0), (-100, 0), (50, 86.6), (-50, 86.6), (50, -86.6), (-50, -86.6)])
    if i == "report":   # foglio con titolo, due righe e un piccolo grafico (segnaposto da rifinire)
        return (f'<rect x="124" y="80" width="264" height="352" rx="30" fill="none" stroke="{acc}" stroke-width="26"/>'
                f'{Ln(172,150,296,150,acc,24)}{Ln(172,206,340,206,sec,18)}{Ln(172,246,300,246,sec,18)}'
                f'<polyline points="172,380 226,328 276,352 340,288" fill="none" stroke="{acc}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>')
    if i == "ardesia":   # triangolo rettangolo (accento) e pi greco (secondario) a fianco
        return (f'<polygon points="64,392 64,176 240,392" fill="{acc}" stroke="{acc}" stroke-width="16" stroke-linejoin="round"/>'
                f'<g fill="none" stroke="{sec}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round">'
                f'<path d="M276 196 H436"/><path d="M311.2 196 L305.2 384"/><path d="M394.4 196 V332 Q394.4 388 428.4 378"/></g>')
    if i in ("jeopardy", "jeopardy-small"):   # muso di ghepardo: jeoPARDy, ghePARDo. Le righe sotto gli occhi sono due J specchiate
        gold, cream, small = c["amb"], "#FFF0CF", i.endswith("small")   # small: meno macchie e tratti piu' spessi, per la scheda del browser
        two = lambda s: f'{s}<g transform="translate(512 0) scale(-1 1)">{s}</g>'
        spot = lambda x, y, rx, ry, a=0: f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" transform="rotate({a} {x} {y})" fill="{bg}"/>'
        ears = two(f'<circle cx="138" cy="150" r="56" fill="{gold}"/><circle cx="140" cy="154" r="30" fill="{bg}"/>')
        head = (f'<path d="M256 92C356 92 428 156 428 246C428 306 402 350 362 386C332 414 296 428 256 428C216 428 180 414 150 386'
                f'C110 350 84 306 84 246C84 156 156 92 256 92Z" fill="{gold}"/>')
        muzzle = two(f'<ellipse cx="216" cy="356" rx="58" ry="50" fill="{cream}"/>') + f'<ellipse cx="256" cy="394" rx="46" ry="34" fill="{cream}"/>'
        tear = 'M214 250C228 280 228 312 216 338C208 356 194 366 180 368'
        nose = f'<path d="M226 306C226 294 286 294 286 306C286 322 268 338 256 338C244 338 226 322 226 306Z" fill="{bg}"/>'
        if small:
            spots = spot(256, 146, 19, 25) + two(spot(186, 164, 17, 22, -20))
            eyes = two(f'<path d="M124 252C144 200 204 194 228 254C200 292 146 294 124 252Z" fill="{bg}"/><circle cx="178" cy="247" r="27" fill="{acc}"/>')
            tears = two(f'<path d="{tear}" fill="none" stroke="{bg}" stroke-width="30" stroke-linecap="round"/>')
        else:
            spots = spot(256, 126, 13, 17) + spot(256, 182, 11, 14) + two(spot(212, 146, 12, 15, -14) + spot(172, 178, 11, 13, -24)
                    + spot(222, 198, 9, 11) + spot(116, 290, 10, 13) + spot(128, 332, 10, 12, 20))
            eyes = two(f'<path d="M132 250C148 212 200 206 222 252C200 280 152 282 132 250Z" fill="{bg}"/><circle cx="180" cy="245" r="24" fill="{acc}"/>'
                       f'<ellipse cx="180" cy="245" rx="9" ry="15" fill="{bg}"/>')
            tears = two(f'<path d="{tear}" fill="none" stroke="{bg}" stroke-width="20" stroke-linecap="round"/>')
            nose += (f'<path d="M256 336V362M256 362C246 380 228 382 220 376M256 362C266 380 284 382 292 376" fill="none" stroke="{bg}" '
                     f'stroke-width="10" stroke-linecap="round"/>')
        z = 1.2 if small else 1.12
        return f'<g transform="translate(256 258) scale({z}) translate(-256 -258)">{ears}{head}{spots}{muzzle}{eyes}{tears}{nose}</g>'
    raise KeyError(i)


def svg(bg, body, rounded, scale=1.0):
    rx = 112 if rounded else 0
    g = body if scale == 1.0 else f'<g transform="translate(256 256) scale({scale}) translate(-256 -256)">{body}</g>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
            f'<rect width="512" height="512" rx="{rx}" fill="{bg}"/>{g}</svg>')


def render(text, path, size):
    p = subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), "-o", path], input=text.encode(), capture_output=True)
    if p.returncode:
        raise SystemExit(p.stderr.decode())


for i in IDS:
    if args.only and i not in args.only:
        continue
    c = resolve(i)
    body = glyph(i, c)
    P = lambda name: os.path.join(OUT, name)
    if i in PWA:
        sc = {"colors": .72, "jeopardy": .84}.get(i, .75)
        render(svg(c["bg"], body, True), P(f"{i}-192.png"), 192)
        render(svg(c["bg"], body, True), P(f"{i}-512.png"), 512)
        render(svg(c["bg"], body, False, sc), P(f"{i}-maskable-512.png"), 512)
        render(svg(c["bg"], body, False), P(f"{i}-apple-180.png"), 180)
        render(svg(c["bg"], body, False), P(f"{i}-og.png"), OG_PX)
        if i in FAVICON_TOO:
            fav = glyph(i + "-small", c) if i == "jeopardy" else body
            open(P(f"{i}.svg"), "w").write(svg(c["bg"], fav, True))
            render(svg(c["bg"], fav, True), P(f"{i}-32.png"), 32)
    elif i == "mosaicus":
        render(svg(c["bg"], body, False), P("mosaicus-og.png"), OG_PX)
        render(svg(c["bg"], body, True), P("mosaicus-app-192.png"), 192)
        render(svg(c["bg"], body, True), P("mosaicus-app-512.png"), 512)
    else:
        open(P(f"{i}.svg"), "w").write(svg(c["bg"], body, True))
        render(svg(c["bg"], body, True), P(f"{i}-32.png"), 32)
        render(svg(c["bg"], body, False), P(f"{i}-apple-180.png"), 180)
        render(svg(c["bg"], body, False), P(f"{i}-og.png"), OG_PX)
    print("ok", i)

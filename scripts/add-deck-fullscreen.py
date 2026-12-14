#!/usr/bin/env python3
"""Mette il pulsante «schermo intero» in tutti i deck di slide (HTML con reveal.js) di didattica/.

Uso (dalla cartella del repo):
    python3 scripts/add-deck-fullscreen.py            # applica o aggiorna in tutti i deck
    python3 scripts/add-deck-fullscreen.py --check    # solo elenco: quali deck lo hanno, quali no
    python3 scripts/add-deck-fullscreen.py file.html  # solo i file indicati

Lo snippet sta in scripts/deck-fullscreen.html, tra i marcatori deck-fs:start e deck-fs:end.
Se il deck lo ha già, il blocco viene sostituito (si può rilanciare dopo aver cambiato lo snippet);
altrimenti viene inserito prima dell'ultimo </body>. Il resto del file non si tocca (stessi byte).
Un deck è un .html con <div class="reveal"> e RevealNotes.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNIPPET = (ROOT / "scripts" / "deck-fullscreen.html").read_text(encoding="utf-8").strip("\n")
BLOCK = re.compile(r"<!-- deck-fs:start.*?<!-- deck-fs:end -->", re.S)


def is_deck(text):
    return 'class="reveal"' in text and "RevealNotes" in text and "</body>" in text


def patch(text):
    """Restituisce (nuovo testo, 'aggiunto' | 'aggiornato' | 'invariato')."""
    if BLOCK.search(text):
        new = BLOCK.sub(lambda m: SNIPPET, text, count=1)
        return new, ("invariato" if new == text else "aggiornato")
    i = text.rfind("</body>")
    return text[:i] + SNIPPET + "\n" + text[i:], "aggiunto"


def main(argv):
    check = "--check" in argv
    files = [Path(a) for a in argv if not a.startswith("--")]
    if not files:
        files = sorted((ROOT / "didattica").rglob("*.html"))
    tot = {"aggiunto": 0, "aggiornato": 0, "invariato": 0, "non è un deck": 0}
    for f in files:
        with open(f, encoding="utf-8", newline="") as fh:       # newline="": i fine riga restano quelli del file
            text = fh.read()
        if not is_deck(text):
            tot["non è un deck"] += 1
            continue
        if check:
            print(("sì  " if BLOCK.search(text) else "NO  ") + str(f.relative_to(ROOT)))
            continue
        new, what = patch(text)
        tot[what] += 1
        if what != "invariato":
            with open(f, "w", encoding="utf-8", newline="") as fh:
                fh.write(new)
            print(f"{what:10} {f.relative_to(ROOT)}")
    if not check:
        print(tot)


if __name__ == "__main__":
    main(sys.argv[1:])

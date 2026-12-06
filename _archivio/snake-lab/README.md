# Snake Lab (archiviato il 05/12/2026)

Non pubblicato: Quarto ignora le cartelle che iniziano con `_`, e `_quarto.yml` esclude `_archivio/**`.

## Per riattivarlo
1. `snake.html`, `snake.css`, `snake.js`, `snake-blocks.js`, `snake.py` -> `toolbox/`
2. `snake-blocks.test.mjs` -> `tests/`
3. `snake.svg`, `snake-32.png`, `snake-apple-180.png`, `snake-og.png` -> `img/`
4. `card-toolbox.html`: incollare in `toolbox/index.qmd`, sezione Advanced Tools, dentro `tb-grid`
5. `sezione-noise.qmd.txt`: incollare in `libro/noise/index.qmd` prima del riquadro "Words";
   in "Words", alla voce chi-squared, aggiungere "You will meet it in Snake Lab."
6. `_quarto.yml`: aggiungere `- toolbox/snake.py` tra le `resources`
7. `voce-apply-tool-meta.py.txt`: reinserire nel dizionario `TOOLS` di `scripts/apply-tool-meta.py`
8. `scripts/gen-tool-icons.py`: rimettere "snake" nella lista `IDS`

Lo stile dell'anteprima animata (classi `sk-`) e' rimasto in `toolbox/index-cards.css`.

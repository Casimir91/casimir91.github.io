import { parseMarkdown, parseDelimited, guessDelimiter, parseMarkdownTable, cardsFromRows, parseAny,
  segments, formatText, faceHtml, toMarkdown, toCSV, shuffled, unfence } from '../toolbox/alba-engine.js';
import { DECKS } from '../toolbox/alba-decks.js';
let fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(44), '→', JSON.stringify(got), ok ? '' : `   (wanted ${JSON.stringify(want)})`);
};
const fb = (d) => d.cards.map((c) => [c.front, c.back]);

/* Markdown */
const md = `# Cinematica

## Che cos'è la velocità media?
Rapporto tra spostamento e tempo:
$v_m = \\frac{\\Delta x}{\\Delta t}$

## 2. Unità dell'accelerazione
Risposta: $\\mathrm{m/s^2}$
---
## Domanda senza retro

`;
const d = parseMarkdown(md);
eq('md title', d.title, 'Cinematica');
eq('md cards', fb(d), [["Che cos'è la velocità media?", 'Rapporto tra spostamento e tempo:\n$v_m = \\frac{\\Delta x}{\\Delta t}$'],
  ["Unità dell'accelerazione", '$\\mathrm{m/s^2}$'], ['Domanda senza retro', '']]);
eq('md issues', d.issues, [{ line: 10, msg: 'no back' }]);
eq('md line numbers', d.cards.map((c) => c.line), [3, 7, 10]);

const ai = 'Ecco il mazzo che hai chiesto:\n\n```markdown\n# Atomi\n\n## Z\nNumero di protoni\n```\n\nFammi sapere se vuoi altre carte!';
eq('md inside a ``` fence', fb(parseAny(ai)), [['Z', 'Numero di protoni']]);
eq('md fence: title', parseAny(ai).title, 'Atomi');
eq('unfence leaves plain text', unfence('## a\nb'), '## a\nb');
eq('md ### in a back → bold line', parseMarkdown('## a\n### Nota\nx').cards[0].back, '**Nota**\nx');
eq('md CRLF and BOM', fb(parseMarkdown('﻿## a\r\nb\r\n')), [['a', 'b']]);
eq('md preamble ignored', fb(parseMarkdown('Ciao!\n## a\nb')), [['a', 'b']]);

/* delimited */
eq('guess tab', guessDelimiter('a\tb\nc\td'), '\t');
eq('guess ;', guessDelimiter('a;b\nc;"d,e"'), ';');
eq('guess ,', guessDelimiter('a,b\nc,d'), ',');
eq('csv quotes and newline', parseDelimited('"F = ma";"Secondo\nprincipio"\n"a ""b""";c', ';'), [['F = ma', 'Secondo\nprincipio'], ['a "b"', 'c']]);
eq('csv sep= line (Excel)', parseDelimited('sep=;\na;b\n'), [['a', 'b']]);
eq('csv comma inside quotes', parseDelimited('"1,5 kg",massa', ','), [['1,5 kg', 'massa']]);

/* rows → cards */
eq('header dropped', fb(cardsFromRows([['Fronte', 'Retro'], ['a', 'b']])), [['a', 'b']]);
eq('header Domanda/Risposta', fb(cardsFromRows([['Domanda', 'Risposta'], ['a', 'b']])), [['a', 'b']]);
eq('number column skipped', fb(cardsFromRows([['1', 'a', 'b'], ['2', 'c', 'd']])), [['a', 'b'], ['c', 'd']]);
eq('empty column skipped', fb(cardsFromRows([['', 'a', 'b'], ['', 'c', 'd']])), [['a', 'b'], ['c', 'd']]);
eq('empty rows skipped', fb(cardsFromRows([['a', 'b'], ['', ''], ['c', 'd']])), [['a', 'b'], ['c', 'd']]);
eq('missing back reported', cardsFromRows([['a', 'b'], ['c', '']]).issues, [{ line: 2, msg: 'no back' }]);

/* parseAny */
eq('paste from Excel (TSV)', fb(parseAny('Termine\tDefinizione\nMole\tQuantità di sostanza\nZ\tNumero atomico')), [['Mole', 'Quantità di sostanza'], ['Z', 'Numero atomico']]);
eq('paste TSV format', parseAny('a\tb').format, 'tsv');
eq('csv with ;', fb(parseAny('a;b\nc;d', { kind: 'csv' })), [['a', 'b'], ['c', 'd']]);
const mdt = '| Fronte | Retro |\n|---|---|\n| $|x|$ se $x<0$ | $-x$ |\n| a \\| b | riga 1<br>riga 2 |';
eq('markdown table', fb(parseAny(mdt)), [['$|x|$ se $x<0$', '$-x$'], ['a | b', 'riga 1\nriga 2']]);
eq('markdown table format', parseAny(mdt).format, 'md-table');
eq('one column only → no cards', parseAny('a\nb\nc').cards.length, 0);
eq('empty text', parseAny('  \n ').format, 'empty');

/* segments */
const seg = (s) => segments(s).map((g) => g.t === 'text' ? g.v : (g.display ? `[[${g.v}]]` : `[${g.v}]`)).join('|');
eq('inline $', seg('F = $ma$ newton'), 'F = |[ma]| newton');
eq('display $$', seg('a $$x^2$$ b'), 'a |[[x^2]]| b');
eq('\\( \\) and \\[ \\]', seg('\\(a\\) e \\[b\\]'), '[a]| e |[[b]]');
eq('money is not math', seg('costa 5 $ e 6 $'), 'costa 5 $ e 6 $');
eq('closing $ before digit', seg('$5 e $6'), '$5 e $6');
eq('escaped \\$', seg('prezzo \\$3'), 'prezzo $3');
eq('lone $', seg('un $ solo'), 'un $ solo');
eq('two inline', seg('$a$ e $b$'), '[a]| e |[b]');

/* formatting */
eq('escape html', formatText('a < b & <script>'), 'a &lt; b &amp; &lt;script&gt;');
eq('bold and italic', formatText('**gras** e *corsivo*'), '<b>gras</b> e <i>corsivo</i>');
eq('2*3*4 is not italic', formatText('2*3*4'), '2*3*4');
eq('list items', formatText('Tre:\n- uno\n- due'), 'Tre:<br>• uno<br>• due');
eq('face with math', faceHtml('$F$ = **forza**\n', (l, dsp) => `<m${dsp ? ' d' : ''}>${l}</m>`), '<span class="im"><m>F</m></span> = <b>forza</b>');
eq('face: math error → code', faceHtml('$\\bad$', () => { throw new Error('x'); }), '<span class="im"><code>\\bad</code></span>');

/* back out */
const deck = { title: 'T', cards: [{ front: 'a', back: 'b\nc' }, { front: 'd "e"', back: 'f;g' }] };
eq('to markdown and back', fb(parseAny(toMarkdown(deck))), fb(deck));
eq('to csv and back', fb(parseAny(toCSV(deck), { kind: 'csv' })), fb(deck));
eq('csv starts with BOM', toCSV(deck).charCodeAt(0), 0xFEFF);

/* shuffle */
const sh = shuffled(10);
eq('shuffle is a permutation', [...sh].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
eq('shuffle with rand=0', shuffled(4, () => 0), [1, 2, 3, 0]);

/* the six example decks parse cleanly */
for (const k of Object.keys(DECKS)) {
  const p = parseAny(DECKS[k].md);
  eq(`deck ${k}: no issues`, p.issues, []);
  eq(`deck ${k}: has title and ≥ 8 cards`, !!p.title && p.cards.length >= 8, true);
  const bad = p.cards.flatMap((c) => [c.front, c.back]).filter((s) => (s.match(/(?<!\\)\$/g) || []).length % 2);
  eq(`deck ${k}: balanced $`, bad, []);
}

console.log(fail ? `\n${fail} FAILED` : '\nall ok');
process.exit(fail ? 1 : 0);

import { num, toRows, table, series, stats, quantile, hist, histCenter, reading, shape, peaks } from '../toolbox/stats-engine.js';
let fail = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(44), '→', JSON.stringify(got), ok ? '' : `   (wanted ${JSON.stringify(want)})`);
};
const close = (name, got, want, tol = 1e-9) => {
  const ok = Math.abs(got - want) < tol;
  if (!ok) fail++;
  console.log(ok ? 'ok  ' : 'FAIL', name.padEnd(44), '→', got, ok ? '' : `   (wanted ${want})`);
};

/* numbers */
eq('num 6,5', num('6,5'), 6.5);
eq('num 6½', num('6½'), 6.5);
eq('num 7¾', num('7¾'), 7.75);
eq('num .5', num('.5'), 0.5);
eq('num abc', num('abc'), null);
eq('num empty', num(''), null);

/* known statistics: 4 6 6 7 8 9 (n=6) */
const s = stats([6, 9, 4, 7, 6, 8]);
close('mean', s.mean, 6.666666666666667);
close('median', s.median, 6.5);
eq('modes', s.modes, [6]);
close('Q1 (inclusive)', s.q1, 6);
close('Q3 (inclusive)', s.q3, 7.75);
close('sigma population', s.sd, Math.sqrt(((4 - 20/3) ** 2 + 2 * (6 - 20/3) ** 2 + (7 - 20/3) ** 2 + (8 - 20/3) ** 2 + (9 - 20/3) ** 2) / 6));
close('s sample', s.s, s.sd * Math.sqrt(6 / 5));
eq('passing ≥6', s.passing, 5);
close('pass %', s.passPct, 500 / 6);
eq('no mode when all different', stats([5, 6, 7]).modes, []);
eq('two modes', stats([5, 5, 7, 7, 8]).modes, [5, 7]);
close('median odd', stats([3, 9, 5]).median, 5);
close('skew symmetric', stats([4, 5, 6, 7, 8]).skew, 0);
close('quantile .25 of 1..5', quantile([1, 2, 3, 4, 5], 0.25), 2);
eq('outlier 1.5 IQR', stats([6, 6.5, 7, 7, 7.5, 8, 2]).outliers, [2]);

/* tables */
eq('single column', table(toRows('6\n7,5\n8')).tests[0].vals, [6, 7.5, 8]);
eq('one line of grades', table(toRows('6 7 8.5')).tests[0].vals, [6, 7, 8.5]);
let t = table(toRows('Anna 6,5\nLuca 7\nMarta 5.75'));
eq('name + grade', [t.names, t.tests[0].vals], [['Anna', 'Luca', 'Marta'], [6.5, 7, 5.75]]);
t = table(toRows('Name\tT1\tT2\nAnna\t6\t7\nLuca\t5\t\nMarta\t8\t9'));
eq('tsv with header: tests', t.tests.map((x) => x.name), ['T1', 'T2']);
eq('tsv: names', t.names, ['Anna', 'Luca', 'Marta']);
eq('tsv: missing cell', t.tests[1].vals, [7, null, 9]);
eq('average per student', series(t, -1).map((x) => x.v), [6.5, 5, 8.5]);
t = table(toRows('Name,T1\nAnna,6.5\nLuca,7'));
eq('csv with comma', t.tests[0].vals, [6.5, 7]);
t = table(toRows('6\nass\n12\n7'));
eq('ignored cells', [t.tests[0].vals, t.ignored], [[6, null, null, 7], 2]);
t = table(toRows(['N\tNome\tVoto', ...Array.from({ length: 12 }, (_, i) => `${i + 1}\tS${i}\t${6 + (i % 3)}`)].join('\n')));
eq('index column skipped', t.tests.map((x) => x.name), ['Voto']);
eq('names only: no grades', table(toRows('Anna\nLuca')).tests.length, 0);

/* shapes: deterministic samples */
const rep = (pairs) => pairs.flatMap(([v, k]) => Array(k).fill(v));
const sym = rep([[4, 1], [5, 3], [5.5, 2], [6, 4], [6.5, 3], [7, 4], [7.5, 3], [8, 2], [9, 1]]);
const left = rep([[3, 1], [4.5, 1], [5, 1], [6, 2], [7, 4], [7.5, 4], [8, 6], [8.5, 3], [9, 2], [10, 1]]);
const right = rep([[10, 1], [8.5, 1], [8, 1], [7, 2], [6, 4], [5.5, 4], [5, 6], [4.5, 3], [4, 2], [3, 1]]);
const bi = rep([[4, 3], [4.5, 4], [5, 5], [5.5, 3], [6, 1], [6.5, 0], [7.5, 2], [8, 4], [8.5, 5], [9, 3]]);
const flat = rep([[3, 3], [4, 3], [5, 3], [6, 3], [7, 3], [8, 3], [9, 3]]);
for (const [name, v, key] of [['symmetric', sym, 'sym'], ['left-skewed', left, 'left'], ['right-skewed', right, 'right'], ['two groups', bi, 'bi'], ['flat', flat, 'flat']]) {
  const st = stats(v);
  const sh = shape(st, v);
  eq(`shape ${name}`, sh.key, key);
  console.log('     ', sh.text, '|', sh.term, '| skew', st.skew.toFixed(2), 'kurt', st.kurt.toFixed(2), 'peaks', peaks(v).map((p) => p.at).join(','));
}
eq('too few', shape(stats([6, 7, 8]), [6, 7, 8]).key, 'few');
eq('all the same', shape(stats([7, 7, 7, 7, 7, 7]), [7, 7, 7, 7, 7, 7]).key, 'same');
const rd = reading(stats(left), left);
console.log('      reading:', rd.map((l) => l.text).join(' / '));

/* histogram: [a, b) bars, last closed, pass at an edge */
const h = hist([{ v: 5.99 }, { v: 6 }, { v: 6.5 }, { v: 9.99 }, { v: 10 }], 1, 1);
eq('hist counts', h.bins.map((b) => b.count), [0, 0, 0, 0, 1, 2, 0, 0, 2]);
eq('hist bars', h.bins.length, 9);
eq('hist 0.5 bars', hist([{ v: 6 }], 0.5, 1).bins.length, 18);
eq('hist below 1 extends to 0', hist([{ v: 0.5 }], 1, 1).lo, 0);

/* centred bars: the bar of c covers c ± w/2; 7- and 7+ (6.75, 7.25) go to 7; a half stays a half */
const hc = histCenter([5.5, 5.75, 6, 6.25, 6.5, 6.75, 7, 7.25, 7.5, 10].map((v) => ({ v })), 0.5, 1);
const at = (c) => hc.bins.find((b) => Math.abs(b.c - c) < 1e-9).count;
eq('hc centres 1..10 step .5', [hc.bins[0].c, hc.bins[hc.bins.length - 1].c, hc.bins.length], [1, 10, 19]);
eq('hc 5.5 alone in 5.5 bar (plus nothing)', at(5.5), 1);
eq('hc 5.75 and 6 and 6.25 -> bar 6', [at(5.5), at(6)], [1, 3]);
eq('hc 6.5 -> bar 6.5', at(6.5), 1);
eq('hc 6.75, 7, 7.25 -> bar 7', at(7), 3);
eq('hc 7.5 -> bar 7.5', at(7.5), 1);
eq('hc 10 -> last bar', at(10), 1);
eq('hc bar edges', [hc.bins[10].a, hc.bins[10].b], [5.75, 6.25]);
const hw = histCenter([6.4, 6.5, 6.6, 7].map((v) => ({ v })), 1, 1);
eq('hc whole bars: 6.5 goes up', [hw.bins.find((b) => b.c === 6).count, hw.bins.find((b) => b.c === 7).count], [1, 3]);
eq('hc below 1 extends', histCenter([{ v: 0.5 }], 0.5, 1).lo, 0);
eq('hc total preserved', hc.bins.reduce((a, b) => a + b.count, 0), 10);

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);

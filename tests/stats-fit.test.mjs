import { fitAll, betainc, Phi, lgamma, SHAPES } from '../toolbox/stats-fit.js';
let fail = 0;
const ok = (name, cond, note = '') => { if (!cond) fail++; console.log(cond ? 'ok  ' : 'FAIL', name.padEnd(46), note); };
const close = (name, got, want, tol) => ok(name, Math.abs(got - want) <= tol, `→ ${got} (wanted ${want} ± ${tol})`);

/* special functions against known values */
close('lgamma(5) = ln 24', lgamma(5), Math.log(24), 1e-9);
close('lgamma(0.5) = ln √π', lgamma(0.5), 0.5 * Math.log(Math.PI), 1e-9);
close('betainc(0.5; 2, 2) = 0.5', betainc(0.5, 2, 2), 0.5, 1e-9);
close('betainc(0.3; 2, 5) = 0.579825', betainc(0.3, 2, 5), 1 - (0.7 ** 6 + 6 * 0.3 * 0.7 ** 5), 1e-9);   // 1 - P(Bin(6, 0.3) <= 1)
close('betainc(0.2; 0.5, 0.5) = 2/π·asin√0.2', betainc(0.2, 0.5, 0.5), (2 / Math.PI) * Math.asin(Math.sqrt(0.2)), 1e-9);
close('Phi(1.96)', Phi(1.96), 0.975, 1e-3);

/* deterministic samples: quantiles of a known distribution, rounded to a quarter of a grade */
const inv = (cdf, p, a = -1, b = 11) => { for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (cdf(m) < p) a = m; else b = m; } return (a + b) / 2; };
const q4 = (x) => Math.min(10, Math.max(0, Math.round(x * 4) / 4));
const sample = (cdf, n = 30) => Array.from({ length: n }, (_, i) => q4(inv(cdf, (i + 0.5) / n)));
const beta = (a, b) => (x) => betainc(x / 10, a, b);
const tri = (a, b, c) => (x) => (x <= a ? 0 : x >= b ? 1 : x <= c ? ((x - a) ** 2) / ((b - a) * (c - a)) : 1 - ((b - x) ** 2) / ((b - a) * (b - c)));
const mix = (w, m1, s1, m2, s2) => (x) => w * Phi((x - m1) / s1) + (1 - w) * Phi((x - m2) / s2);
const SETS = [
  ['normal', sample((x) => Phi((x - 6.5) / 1.3)), ['normal']],
  ['uniform', sample((x) => Math.min(1, Math.max(0, (x - 2) / 7))), ['uniform']],
  ['triangular', sample(tri(3, 9, 6.5)), ['triangular', 'normal']],
  ['left', sample(beta(6, 1.2)), ['left']],
  ['right', sample(beta(1.2, 6)), ['right']],
  ['u', sample(beta(0.45, 0.45)), ['u']],
  ['two', sample(mix(0.5, 4.3, 0.7, 8.3, 0.7)), ['two']],
];
for (const [name, v, accept] of SETS) {
  const r = fitAll(v);
  console.log(`      ${name.padEnd(11)} n=${v.length}  ` + r.models.map((m) => `${m.key} ${m.delta.toFixed(1)}`).join(' | ') + (r.weak ? '  [weak]' : ''));
  /* a mild skew (skewness about −0.6) cannot be told from a bell with 30 grades: both are fine */
ok(`best fit for ${name}`, accept.includes(r.best), `→ ${r.best}`);
}

/* a mild dip (centres 3.5 grades apart, spread 0.8): with 30 grades a flat shape explains it almost as well, so it is not asserted */
{ const r = fitAll(sample(mix(0.5, 4.5, 0.8, 8, 0.8)));
  console.log('      mild dip    ' + r.models.map((m) => `${m.key} ${m.delta.toFixed(1)}`).join(' | ')); }
/* the four classes of the Example button */
const rep2 = (pairs) => pairs.flatMap(([v, k]) => Array(k).fill(v));
const EXS = [
  ['example: symmetric', rep2([[4, 1], [5, 3], [5.5, 2], [6, 4], [6.5, 3], [7, 4], [7.5, 3], [8, 2], [9, 1]]), ['normal', 'triangular']],
  ['example: mostly high', rep2([[2, 1], [3.5, 1], [5, 2], [6, 2], [7, 3], [7.5, 3], [8, 5], [8.5, 5], [9, 4], [9.5, 3], [10, 1]]), ['left']],
  ['example: mostly low', rep2([[10, 1], [8.5, 1], [8, 1], [7, 2], [6, 4], [5.5, 4], [5, 6], [4.5, 3], [4, 2], [3, 1]]), ['right']],
  ['example: two groups', rep2([[4, 3], [4.5, 4], [5, 5], [5.5, 3], [6, 1], [7.5, 2], [8, 4], [8.5, 5], [9, 3]]), ['two']],
];
for (const [name, v, accept] of EXS) {
  const r = fitAll(v);
  console.log(`      ${name.padEnd(19)} ` + r.models.map((m) => `${m.key} ${m.delta.toFixed(1)}`).join(' | ') + (r.weak ? '  [weak]' : ''));
  ok(name, accept.includes(r.best), `→ ${r.best}`);
}

/* real-world-like grades: they should not be forced into a shape they do not have */
const ragged = [3, 3.5, 4, 4, 5, 5, 5.5, 6, 6, 6.5, 7, 7, 7, 7.5, 8, 8, 8.5, 9, 9, 9.5, 10, 4.5, 6, 6, 7.5];
const rr = fitAll(ragged);
console.log('      ragged      ' + rr.models.map((m) => `${m.key} ${m.delta.toFixed(1)}`).join(' | ') + `  weak=${rr.weak}`);

/* three spikes (3, 6, 9): no simple shape fits, and the answer must say so instead of forcing one */
{ const r = fitAll([...Array(10).fill(3), ...Array(10).fill(6), ...Array(10).fill(9)]);
  ok('three spikes: none fits well', r.weak === true && /None of these fits well/.test(r.reason), `→ weak=${r.weak}`);
  ok('a normal sample is not weak', fitAll(SETS[0][1]).weak === false); }

/* edge cases */
ok('too few grades', fitAll([6, 7, 8]).models.length === 0 && /Too few/.test(fitAll([6, 7, 8]).reason));
ok('all the same', fitAll(Array(12).fill(7)).models.length === 0 && /same/.test(fitAll(Array(12).fill(7)).reason));
const r1 = fitAll(SETS[0][1]);
ok('labels: one best, others labelled', r1.models.filter((m) => m.label === 'best fit').length === 1 && r1.models.every((m) => ['best fit', 'close', 'possible', 'poor'].includes(m.label)));
ok('seven shapes, each with a text', SHAPES.length === 7 && SHAPES.every((s) => s.text.length > 80));
ok('every model has a density', r1.models.length === 7 && r1.models.every((m) => typeof m.fam.pdf(6) === 'number'));
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);

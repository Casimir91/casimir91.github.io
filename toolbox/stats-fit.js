/* Which distribution fits the grades? Pure functions (no DOM), tested in tests/stats-fit.test.mjs.

   Seven shapes that make sense for grades on a 0-10 scale. Each is fitted to the grades, then they are ranked by AICc
   (log-likelihood minus a price for every parameter, so a flexible shape does not win just for being flexible).
   Grades are put in cells of a quarter of a grade: the model gives each cell a probability, the data give the counts.
   Nothing here claims that the grades "are" a distribution: it says which simple shape comes closest, and when none does. */

/* ---------- special functions ---------- */
export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function betacf(a, b, x) {
  const FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FP) d = FP;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}
export function betainc(x, a, b) {                      // regularized incomplete beta I_x(a, b)
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
export function erf(x) {                                // Abramowitz-Stegun 7.1.26, error < 1.5e-7
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
export const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));

/* ---------- cells and likelihood ---------- */
const LO = -0.125, HI = 10.125, NC = 41;               // the 41 cells [k/4 - 1/8, k/4 + 1/8], k = 0..40
const TWO_PI_SQ = Math.sqrt(2 * Math.PI);
function counts(values) {
  const c = new Array(NC).fill(0);
  values.forEach((v) => { c[Math.min(NC - 1, Math.max(0, Math.round(v * 4)))]++; });
  return c;
}
/* log-likelihood of the counts under a model given by its cdf on [LO, HI] (renormalised there) */
function loglik(cnt, cdf) {
  const f0 = cdf(LO), mass = cdf(HI) - f0;
  if (!(mass > 1e-12)) return -Infinity;
  let ll = 0, prev = f0;
  for (let k = 0; k < NC; k++) {
    const up = cdf(k / 4 + 0.125), p = (up - prev) / mass;
    prev = up;
    if (cnt[k]) ll += cnt[k] * Math.log(Math.max(p, 1e-12));
  }
  return ll;
}
/* biggest gap between the grades' cumulative share and the model's (Kolmogorov distance), on the cell edges */
function ksDistance(cnt, cdf, n) {
  const f0 = cdf(LO), mass = cdf(HI) - f0;
  let acc = 0, d = 0;
  for (let k = 0; k < NC; k++) { acc += cnt[k]; d = Math.max(d, Math.abs(acc / n - (cdf(k / 4 + 0.125) - f0) / mass)); }
  return d;
}

/* ---------- families: each returns { cdf, pdf, k } ---------- */
const normalFam = (mu, sd) => ({ cdf: (x) => Phi((x - mu) / sd), pdf: (x) => Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * TWO_PI_SQ) });
const uniformFam = (a, b) => ({ cdf: (x) => Math.min(1, Math.max(0, (x - a) / (b - a))), pdf: (x) => (x >= a && x <= b ? 1 / (b - a) : 0) });
const triFam = (a, b, c) => ({
  cdf: (x) => (x <= a ? 0 : x >= b ? 1 : x <= c ? ((x - a) ** 2) / ((b - a) * (c - a)) : 1 - ((b - x) ** 2) / ((b - a) * (b - c))),
  pdf: (x) => (x < a || x > b ? 0 : x <= c ? (2 * (x - a)) / ((b - a) * (c - a)) : (2 * (b - x)) / ((b - a) * (b - c))),
});
const SPAN = HI - LO;
const betaFam = (al, be) => {
  const lb = lgamma(al + be) - lgamma(al) - lgamma(be);
  return {
    cdf: (x) => betainc((x - LO) / SPAN, al, be),
    pdf: (x) => { const t = (x - LO) / SPAN; return t <= 0 || t >= 1 ? 0 : Math.exp(lb + (al - 1) * Math.log(t) + (be - 1) * Math.log(1 - t)) / SPAN; },
  };
};
/* skew-normal: location xi, scale om, shape al (al < 0 long tail to the left, al > 0 to the right).
   Its cdf has no simple formula: it is integrated once on a fine grid and interpolated. */
const skewFam = (xi, om, al) => {
  const pdf = (x) => { const z = (x - xi) / om; return (2 / om) * Math.exp(-0.5 * z * z) / TWO_PI_SQ * Phi(al * z); };
  const a = Math.min(LO, xi - 8 * om), b = Math.max(HI, xi + 8 * om), N = 1600, h = (b - a) / N, tab = new Float64Array(N + 1);
  let prev = pdf(a);
  for (let i = 1; i <= N; i++) { const cur = pdf(a + i * h); tab[i] = tab[i - 1] + 0.5 * (prev + cur) * h; prev = cur; }
  const total = tab[N];
  return { pdf, cdf: (x) => { if (x <= a) return 0; if (x >= b) return 1; const t = (x - a) / h, i = Math.floor(t); return (tab[i] + (t - i) * (tab[i + 1] - tab[i])) / total; } };
};
/* method of moments for a given shape: choose scale and location so that mean and spread of the grades are kept */
const skewFit = (mean, sd, al) => { const d = al / Math.sqrt(1 + al * al), om = sd / Math.sqrt(1 - (2 * d * d) / Math.PI); return skewFam(mean - om * d * Math.sqrt(2 / Math.PI), om, al); };

const mixFam = (w, m1, s1, m2, s2) => {
  const A = normalFam(m1, s1), B = normalFam(m2, s2);
  return { cdf: (x) => w * A.cdf(x) + (1 - w) * B.cdf(x), pdf: (x) => w * A.pdf(x) + (1 - w) * B.pdf(x) };
};

/* two normals by EM (start: the lower and the upper quarter of the grades) */
function twoNormals(values) {
  const v = values.slice().sort((a, b) => a - b), n = v.length, FLOOR = 0.4;
  let m1 = v[Math.floor(n * 0.25)], m2 = v[Math.min(n - 1, Math.floor(n * 0.75))], s1 = 1, s2 = 1, w = 0.5;
  if (m2 - m1 < 0.5) { m1 = v[0]; m2 = v[n - 1]; }
  for (let it = 0; it < 200; it++) {
    const r = v.map((x) => {
      const a = w * Math.exp(-0.5 * ((x - m1) / s1) ** 2) / s1, b = (1 - w) * Math.exp(-0.5 * ((x - m2) / s2) ** 2) / s2;
      return a / (a + b || 1e-300);
    });
    const R1 = r.reduce((a, b) => a + b, 0), R2 = n - R1;
    if (R1 < 1e-6 || R2 < 1e-6) break;
    const nm1 = v.reduce((a, x, i) => a + r[i] * x, 0) / R1, nm2 = v.reduce((a, x, i) => a + (1 - r[i]) * x, 0) / R2;
    const ns1 = Math.max(FLOOR, Math.sqrt(v.reduce((a, x, i) => a + r[i] * (x - nm1) ** 2, 0) / R1));
    const ns2 = Math.max(FLOOR, Math.sqrt(v.reduce((a, x, i) => a + (1 - r[i]) * (x - nm2) ** 2, 0) / R2));
    const done = Math.abs(nm1 - m1) + Math.abs(nm2 - m2) < 1e-7;
    m1 = nm1; m2 = nm2; s1 = ns1; s2 = ns2; w = R1 / n;
    if (done) break;
  }
  if (m1 > m2) { [m1, m2] = [m2, m1]; [s1, s2] = [s2, s1]; w = 1 - w; }
  return { w, m1, s1, m2, s2 };
}

/* ---------- the seven shapes: name, what it means ---------- */
export const SHAPES = [
  { key: "normal", name: "Normal (bell)", k: 2,
    text: "Most grades sit around one typical value, and the further you go from it, the fewer students there are, on both sides. It appears when many small, independent things add up. On a 0–10 scale it is less common than people expect." },
  { key: "uniform", name: "Uniform (flat)", k: 2,
    text: "Every grade is about equally likely: there is no typical value and the students are spread evenly from low to high. It is rare in a real class. It would mean a test that separates students very evenly, or a mix of very different levels." },
  { key: "triangular", name: "Triangular", k: 3,
    text: "Grades rise in a straight line to one top and fall again, with few students at the two ends and no long tails. It is a simple way to say “most are around here and nobody is very far away”." },
  { key: "left", name: "Skewed left", k: 3,
    text: "Most students got high grades and a few got low ones, which stretch the tail to the left. The mean ends up below the median. It is typical of an easy test or a well-prepared class: grades pile up near the top." },
  { key: "right", name: "Skewed right", k: 3,
    text: "Most students got low grades and a few got high ones, which stretch the tail to the right. The mean ends up above the median. It is typical of a hard test: grades pile up near the bottom and few do well." },
  { key: "u", name: "U-shaped (extremes)", k: 2,
    text: "Grades pile up at both ends and the middle is almost empty: students either got it or did not. It happens with all-or-nothing tests, or when a class is made of two very different groups at the extremes." },
  { key: "two", name: "Two groups (bimodal)", k: 5,
    text: "Two peaks with a dip between them: the class is made of two groups with different typical grades. A single mean hides this. Look for a reason: different preparation, two classes mixed, a test with an easy part and a hard part." },
];

const GRID = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];                 // beta shapes below 1 (the U)
const SKEWS = [0.6, 0.9, 1.3, 1.8, 2.5, 3.5, 5, 8, 12];           // strength of the skew
const aicc = (ll, k, n) => (n - k - 1 >= 1 ? 2 * k - 2 * ll + (2 * k * (k + 1)) / (n - k - 1) : Infinity);

/* fit all seven; values are the grades. Returns the models ranked, with a label for each. */
export function fitAll(values) {
  const n = values.length;
  if (n < 12) return { n, models: [], best: null, weak: false, reason: "Too few grades to compare (12 or more)" };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(values.reduce((a, x) => a + (x - mean) ** 2, 0) / n);
  if (sd < 0.05) return { n, models: [], best: null, weak: false, reason: "All the same grade" };
  const cnt = counts(values), min = Math.min(...values), max = Math.max(...values);
  const out = [];
  const add = (key, fam, ll, extra = {}) => {
    const shape = SHAPES.find((s) => s.key === key);
    out.push({ key, name: shape.name, text: shape.text, k: shape.k, fam, mass: fam.cdf(HI) - fam.cdf(LO), ll, aicc: aicc(ll, shape.k, n), ks: fam ? ksDistance(cnt, fam.cdf, n) : Infinity, ...extra });
  };
  /* normal, uniform */
  { const f = normalFam(mean, Math.max(sd, 0.35)); add("normal", f, loglik(cnt, f.cdf)); }
  { const f = uniformFam(min - 0.125, max + 0.125); add("uniform", f, loglik(cnt, f.cdf)); }
  /* triangular: the top is searched cell by cell */
  { let best = null;
    for (let c = min; c <= max + 1e-9; c += 0.25) {
      const f = triFam(min - 0.125, max + 0.125, c + 1e-6), ll = loglik(cnt, f.cdf);
      if (!best || ll > best.ll) best = { f, ll };
    }
    add("triangular", best.f, best.ll);
  }
  /* skewed: one tail longer than the other; the strength of the skew is searched, the mean and spread are kept */
  const sdv = Math.max(sd, 0.35);
  for (const [key, sign] of [["left", -1], ["right", 1]]) {
    let best = null;
    for (const a of SKEWS) { const f = skewFit(mean, sdv, sign * a), ll = loglik(cnt, f.cdf); if (!best || ll > best.ll) best = { f, ll }; }
    add(key, best.f, best.ll);
  }
  /* U-shaped: a beta curve with both shape numbers below 1 (grades pile up at the two ends of the scale) */
  { let best = null;
    for (const al of GRID) for (const be of GRID) {
      if (al >= 1 || be >= 1) continue;
      const f = betaFam(al, be), ll = loglik(cnt, f.cdf);
      if (!best || ll > best.ll) best = { f, ll };
    }
    add("u", best.f, best.ll);
  }
  /* two groups: only counts if both are real groups (each at least 15 %, centres at least 1.5 grades apart) */
  { const m = twoNormals(values), f = mixFam(m.w, m.m1, m.s1, m.m2, m.s2);
    const real = Math.min(m.w, 1 - m.w) >= 0.15 && m.m2 - m.m1 >= 1.5;
    add("two", f, real ? loglik(cnt, f.cdf) : -Infinity);
  }
  /* rank: the lowest AICc is the best fit; shapes within 2 points of it are "close" (the data cannot tell them apart) */
  const order = (m) => SHAPES.findIndex((s) => s.key === m.key);
  const minA = Math.min(...out.map((m) => m.aicc));
  out.forEach((m) => { m.delta = m.aicc - minA; });
  const best = out.filter((m) => m.delta < 1e-9).sort((a, b) => order(a) - order(b))[0];
  out.forEach((m) => { m.label = m === best ? "best fit" : m.delta <= 2 ? "close" : m.delta <= 6 ? "possible" : "poor"; m.best = m === best; });
  out.sort((a, b) => (a.best ? -1 : b.best ? 1 : a.delta - b.delta));
  const weak = best.ks * Math.sqrt(n) > 1.36;
  return { n, models: out, best: best.key, weak, reason: weak ? "None of these fits well: the grades do not follow a simple shape." : "" };
}

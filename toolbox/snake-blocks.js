/* Snake Lab blocks: every button adds a piece of ordinary Python to one growing script.
   Pure functions (no DOM): the page (snake.js) and the tests both use them.
   Variables shared by the pieces, created by the Setup header:
     x, y   the two columns as arrays (x = reading number when no x column is chosen)   n  how many points
     sig    uncertainty of y (only if a column was chosen)       xcol, ycol  their names
   A fit piece leaves  yfit (model value at each x), npar (parameters), so that Residuals can use it.
   The main graph is `fig, ax` (made by Points); other pieces make their own figures.
   Colours: C0 data, C1 fit, C2 residual, C3 noise / second series (as in the Noise chapter). */

const Q = JSON.stringify;
export const MARK = (label) => `# ── ${label}`;
export const SHOW_MARK = "# ── Show";

export const GROUPS = [
  { id: "look", name: "Look" },
  { id: "model", name: "Model" },
  { id: "compare", name: "Compare" },
  { id: "signal", name: "Signals" },
];

const few = (p, k) => (p.rows && p.rows < k ? "needs at least " + k + " readings" : "");
const lv = (cols, name) => { const c = cols.find((k) => k.name === name); return c && c.levels ? c.levels : []; };
const rule = (label) => `# ── ${label} ${"─".repeat(Math.max(3, 60 - label.length))}`;

/* ---------------------------------------------------------------- notes */
const N = {
  points: {
    read: ["Each dot is one measurement. First look, always: trend, spread, anything odd (a jump, a flat stretch, a lone point).", "With an uncertainty column the dots get <b>error bars</b>: a point far from the others but with a long bar is not alarming."],
    words: [["scatter", "one dot per (x, y) pair"], ["figure and axes", "fig is the page, ax the graph on it"], ["error bar", "length = uncertainty of that point"]],
    watch: "The order of the points is the order of x: rows are sorted by x before plotting.",
  },
  summary: {
    read: ["<b>std</b> describes the spread of the <i>points</i>; the <b>standard error</b> describes how sure you are of the <i>mean</i> (it shrinks as 1/√n).", "If mean and median differ a lot, or the skewness is far from 0, the distribution is lopsided: the median is the safer “typical value”.", "Points flagged as outliers are not wrong by definition: check them before deleting anything."],
    words: [["describe()", "pandas: count, mean, std, quartiles in one table"], ["standard error", "σ/√n, uncertainty of the mean"], ["confidence interval", "range that would contain the true mean in 95% of repeated samples"], ["IQR", "interquartile range Q3 − Q1"], ["skewness", "asymmetry of the distribution"]],
    watch: "The confidence interval assumes the mean is roughly normal: fine with n ≳ 20 or fairly symmetric data.",
  },
  normal: {
    read: ["In the <b>Q–Q plot</b> normal data fall on the line. A bow means skewness; an S shape means heavy or light tails.", "With many points the test flags tiny, harmless departures; with few it detects almost nothing. Trust the picture as much as the p-value."],
    words: [["Shapiro–Wilk", "test of normality"], ["Q–Q plot", "quantile–quantile plot"], ["kurtosis", "heaviness of the tails"], ["density", "histogram scaled so the area is 1"]],
    watch: "Many tests assume normal data (small samples) or normal residuals (regression): check the right thing.",
  },
  boot: {
    read: ["The data stand in for the population: resampling them mimics “repeating the experiment”. The spread of the bootstrap values is the uncertainty.", "It works for any statistic (median, ratio…): replace <code>mean</code> with <code>np.median</code> in the code."],
    words: [["bootstrap", "resample the data with replacement"], ["percentile interval", "2.5% and 97.5% of the resampled values"], ["with replacement", "a point may be drawn more than once"]],
    watch: "With very few points (n < 10) the bootstrap is too optimistic: the data cannot show what they have not seen.",
  },
  table: {
    read: ["<b>Always the first step</b> with a new file. Wrong types (numbers read as text), gaps and repeated rows silently change every later result.", "A histogram with an isolated bar far from the rest is a candidate typo or unit mix-up (cm vs m)."],
    words: [["DataFrame", "pandas table: named columns, numbered rows"], ["NaN", "“not a number”: how a missing value is stored"], ["dtype", "data type of a column"], ["interpolate", "fill a gap using the neighbouring values"]],
    watch: "Dropping rows changes the sample: note what you removed and why.",
  },
  smooth: {
    read: ["A <b>bigger window</b> removes more noise but also blurs real features (a peak gets lower and wider). Change <code>w</code> in the code and run again.", "The moving average cuts the tips of peaks; Savitzky–Golay keeps them. The noise estimate is the scatter of the data around the smooth curve."],
    words: [["rolling", "pandas: window that slides along the series"], ["Savitzky–Golay", "local polynomial smoothing"], ["window", "number of neighbouring points used"], ["noise (σ)", "scatter of the data around the smooth"]],
    watch: "The edges are less reliable (the window runs out of neighbours). σ also counts any real fast feature as noise.",
  },
  line: {
    read: ["<b>slope ± error</b> is the result; R² alone is not. A high R² can hide a curved relation: press <b>Residuals</b> to check.", "Does the intercept ± error include 0? If physics says the line must pass through the origin, that is a consistency check.", "The shaded band is where the <i>line</i> probably is (95%), not where the points fall."],
    words: [["linregress", "scipy: least-squares line with errors"], ["residual", "measured − predicted"], ["R²", "fraction of the variance explained"], ["standard error of the slope", "uncertainty of the slope"]],
    watch: "Assumes errors on y only, roughly constant spread and independent points.",
  },
  exp: {
    read: ["Each parameter comes with its <b>uncertainty</b>: a value without it is not a measurement.", "<b>χ²/dof</b> (with an uncertainty column) near 1 means the model explains the points within their uncertainties. Much larger: wrong model, or underestimated errors.", "Press <b>Residuals</b> to see whether anything is left."],
    words: [["curve_fit", "scipy.optimize: nonlinear least squares"], ["covariance matrix", "pcov: errors on the parameters and how they are correlated"], ["reduced χ²", "χ² divided by the degrees of freedom"], ["degrees of freedom", "points − fitted parameters"], ["absolute_sigma", "treat sigma as real uncertainties, not just weights"]],
    watch: "A fit always returns numbers, even for a wrong model: the judgement comes from residuals and χ², not from the fit.",
  },
  compare: {
    read: ["<b>RSS</b> (error left) can only go down as you add parameters; <b>AIC</b> and <b>BIC</b> subtract a penalty, so they can go back up: the minimum is the best compromise.", "BIC penalises complexity more than AIC: with few points it usually picks the simpler model.", "Look at the graph: a high-degree polynomial may wiggle wildly between and beyond the points."],
    words: [["polyfit / polyval", "numpy: fit and evaluate a polynomial"], ["RSS", "residual sum of squares"], ["AIC", "Akaike information criterion"], ["BIC", "Bayesian information criterion"], ["overfitting", "the model follows the noise, not the signal"]],
    watch: "Information criteria compare models on the same data; they do not say any model is correct.",
  },
  resid: {
    read: ["Third panel: a <b>cloud</b> means no memory; a <b>diagonal</b> means each residual predicts the next, so a smooth pattern is left over.", "Few sign changes (runs) = long stretches on one side of the curve = the model is systematically too high or too low somewhere.", "Residuals that look like noise are the <i>goal</i>: the leftover scatter is then your measurement noise."],
    words: [["residual", "measured − model"], ["autocorrelation", "correlation of a series with itself shifted by a lag"], ["Durbin–Watson", "statistic ≈ 2 when there is no lag-1 correlation"], ["runs test", "Wald–Wolfowitz: are signs shuffled randomly?"], ["lag", "shift in steps"]],
    watch: "Rows are sorted by x, so “next” means “next in x”: otherwise memory is meaningless.",
  },
  groups2: {
    read: ["Report the <b>difference with its interval</b> and the <b>effect size</b>: p alone tells whether a difference exists, not whether it matters.", "If the t-test and Mann–Whitney disagree, look at outliers or skewness before choosing.", "p &lt; 0.05 is a convention, not a law. Many tests on the same data make some “discoveries” by pure chance."],
    words: [["Welch t-test", "t-test for unequal variances"], ["Cohen's d", "difference in units of pooled standard deviation"], ["Mann–Whitney U", "rank test for two groups"], ["groupby", "split the rows by a column, summarise each piece"]],
    watch: "Independent groups only. For before/after on the same individuals use a paired test (st.ttest_rel).",
  },
  groups3: {
    read: ["A significant ANOVA says <i>some</i> group differs; the <b>Tukey table</b> says which pairs. Do not run many t-tests instead: they inflate false alarms.", "<b>η²</b> tells how much of the variation the groups explain: a tiny effect can still give a small p with lots of data."],
    words: [["ANOVA", "analysis of variance"], ["F statistic", "between-group / within-group variance"], ["η² (eta squared)", "effect size of ANOVA"], ["post-hoc test", "pairwise comparison after ANOVA (Tukey HSD)"], ["groupby", "split the rows by a column, summarise each piece"]],
    watch: "ANOVA assumes roughly normal groups with similar spread. Kruskal–Wallis relaxes this.",
  },
  corr: {
    read: ["If <b>Spearman</b> is much larger than Pearson, the link is monotonic but curved (try a Curve fit).", "A small <b>p</b> says the correlation is unlikely to be exactly 0; it does not say it is strong. Read r and its interval.", "One extreme point can create or destroy a Pearson correlation: look at the graph."],
    words: [["Pearson r", "linear correlation coefficient"], ["Spearman ρ", "rank correlation"], ["Fisher z", "arctanh(r): makes r approximately normal"], ["p-value", "probability of a result at least this extreme if there were no real effect"]],
    watch: "Correlation measures association, never cause. Time series with trends correlate easily by accident.",
  },
  chi2: {
    read: ["Compare <b>observed</b> with <b>expected</b> counts: the cells that differ most are where the link lives.", "<b>Cramér's V</b> near 0 means almost independent even if p is small (large samples); near 1 means a strong link."],
    words: [["crosstab", "contingency table of counts"], ["χ² test of independence", "do observed counts match independence?"], ["Cramér's V", "effect size for categories"], ["expected count", "cell count if the two were unrelated"]],
    watch: "Counts must be independent observations (one row = one person); expected counts should be at least 5.",
  },
  acf: {
    read: ["<b>White noise</b>: all bars inside the band. <b>Memory</b> (pink / brown noise, slow drift): the first bars are tall and decay slowly.", "A <b>wave</b> in the bars means a periodic signal: the distance between peaks is its period (in steps).", "Averaging N points reduces noise by √N <i>only if</i> there is no memory: this plot tells you whether it is safe."],
    words: [["autocorrelation (ACF)", "correlation of the series with itself at lag k"], ["lag", "shift in steps"], ["white noise", "independent values, no memory"], ["Ljung–Box", "test that all autocorrelations are zero"], ["detrend", "remove a slow trend"]],
    watch: "Assumes evenly spaced samples. Remove trends first (the code does), or the plot just shows the trend.",
  },
  audit: {
    read: ["Points on the <b>dashed line</b> mean white noise: averaging 4× more readings halves the noise. Points that stay <b>above</b> it mean memory (drift, 1/f noise): averaging helps much less.", "Try it on the <b>white</b>, <b>pink</b> and <b>brown</b> columns of the “Sensor” example: same σ, very different behaviour.", "Report both numbers: <b>σ</b> (how big) and <b>r1</b> (does it remember)."],
    words: [["σ/√N", "error of the average of N independent readings"], ["block average", "mean of N consecutive readings"], ["white vs coloured noise", "without or with memory"], ["detrend", "remove a slow trend"]],
    watch: "Meant for a measurement of a (nearly) constant quantity, or for residuals. A real fast signal left in the series (a wave) looks like memory.",
  },
  spec: {
    read: ["<b>Slope on log–log axes</b>: 0 white noise, −1 pink, −2 brown. A <b>sharp peak</b> is a periodic signal on top of the noise.", "The slope is robust to a few peaks (median-based Theil–Sen), but a very strong signal still distorts it.", "Frequencies above the <b>Nyquist limit</b> (half the sampling frequency) are invisible: sample at least twice as fast as the fastest thing you want to see."],
    words: [["power spectral density", "how the signal's power is spread over frequency"], ["Welch's method", "average of spectra of overlapping segments"], ["Nyquist frequency", "fs/2: highest frequency you can see"], ["Theil–Sen", "robust slope: median of all pairwise slopes"], ["1/f noise", "pink noise: power ∝ 1/frequency"]],
    watch: "Needs evenly spaced x (times); with gaps, interpolate first.",
  },
};

/* ---------------------------------------------------------------- blocks */
const CURVES = {
  exp: { label: "exponential", title: "y = c + a·exp(−x/τ)", args: "c, a, tau", names: '["c", "a", "tau"]', body: "c + a * np.exp(-x / tau)", pre: "", p0: "[y[-1], y[0] - y[-1], (x[-1] - x[0]) / 3]", note: "c = final value, a = initial gap, τ = time constant" },
  power: { label: "power law", title: "y = a·x^b", args: "a, b", names: '["a", "b"]', body: "a * x**b", pre: "if (x <= 0).any() or (y <= 0).any():\n    raise ValueError(\"A power law needs x > 0 and y > 0: choose other columns or another model\")\nb0, a0 = np.polyfit(np.log(x), np.log(y), 1)   # a power law is a straight line on log–log axes: good first guess\n", p0: "[np.exp(a0), b0]", note: "b = exponent (0.5 for a pendulum: T ∝ √L)" },
  poly2: { label: "parabola", title: "y = a·x² + b·x + c", args: "a, b, c", names: '["a", "b", "c"]', body: "a * x**2 + b * x + c", pre: "", p0: "np.polyfit(x, y, 2)", note: "" },
};

export const BLOCKS = [
  /* ---------------------------------------------------------- LOOK */
  {
    id: "points", group: "look", label: "Points", sub: "y against x", figs: 1, needs: [],
    avail: (p) => (p.y ? "" : "needs a numeric column for y"),
    notes: () => N.points,
    code: (c) => {
      const p = c.p;
      return `${rule("Points")}
fig, ax = plt.subplots(figsize=(7.6, 4.2))              # ① a figure (the page) with one pair of axes (the graph)
${p.sig ? 'ax.errorbar(x, y, yerr=sig, fmt="o", ms=4, color="C0", capsize=2, label="data")   # ② one dot per measurement, with its error bar'
  : 'ax.scatter(x, y, s=22, color="C0", label="data")        # ② one dot per measurement'}
ax.set_xlabel(xcol); ax.set_ylabel(ycol)                # ③ names on the axes`;
    },
  },
  {
    id: "describe", group: "look", label: "Describe", sub: "mean, spread, shape", figs: 1, needs: [],
    variants: [["summary", "Summary of y"], ["normal", "Is y normal?"], ["boot", "Uncertainty of the mean (bootstrap)"], ["table", "Check the table"]],
    avail: (p, cols, v) => (v === "table" || p.y ? "" : "needs a numeric column for y"),
    figsFor: (v, c) => (v === "table" && !c.cols.some((k) => k.num) ? 0 : 1),
    notes: (v) => N[v || "summary"],
    code: (c, v) => {
      if (v === "normal") return String.raw`${rule("Describe: is y normal?")}
print("── Is y normal? ──")
mean, sd = y.mean(), y.std(ddof=1)
w, pval = st.shapiro(y) if n <= 5000 else (np.nan, np.nan)   # ① Shapiro–Wilk normality test
print(f"Shapiro–Wilk: W = {w:.3f},  p = {pval:.3g}")
print(f"skewness = {st.skew(y):.2f},  excess kurtosis = {st.kurtosis(y):.2f}   (both 0 for a normal curve)")
print("p < 0.05: the data depart from a normal curve more than chance explains.")
fn, (na, nb) = plt.subplots(1, 2, figsize=(7.6, 3.4))
na.hist(y, bins="auto", density=True, color="C0", alpha=.8)       # histogram scaled to area 1
grid = np.linspace(y.min(), y.max(), 200)
na.plot(grid, st.norm.pdf(grid, mean, sd), color="C1", label="normal curve, same mean and std")
na.set_xlabel(ycol); na.set_ylabel("density"); na.legend()
(osm, osr), (slope_, icpt_, r_) = st.probplot(y, dist="norm")      # ② Q–Q plot: observed vs expected quantiles
nb.scatter(osm, osr, s=14, color="C0"); nb.plot(osm, slope_ * osm + icpt_, color="C1")
nb.set_xlabel("expected (normal)"); nb.set_ylabel("observed")`;
      if (v === "boot") return String.raw`${rule("Describe: bootstrap")}
print("── Bootstrap of the mean ──")
rng = np.random.default_rng(1)
B = 5000                                                # how many resamples
idx = rng.integers(0, n, size=(B, n))                   # ① B new samples of n points drawn WITH replacement
boots = y[idx].mean(axis=1)                             # ② the mean of every resample (try np.median)
lo, hi = np.percentile(boots, [2.5, 97.5])              # ③ the middle 95% of the bootstrap values
print(f"mean of the data = {y.mean():.4g}")
print(f"bootstrap 95% interval: {lo:.4g} … {hi:.4g}     (standard error ≈ {boots.std(ddof=1):.2g})")
fb, bax = plt.subplots(figsize=(7.6, 3.4))
bax.hist(boots, bins=50, color="C0", alpha=.85)
bax.axvline(y.mean(), color="C1", label="observed mean")
bax.axvspan(lo, hi, color="C1", alpha=.15, label="95% interval")
bax.set_xlabel("mean of " + ycol); bax.set_ylabel("resamples"); bax.legend()`;
      if (v === "table") return String.raw`${rule("Describe: the table")}
print("── The table ──")
print(df.shape[0], "rows ×", df.shape[1], "columns")
df.info()                                               # ① type and number of non-missing values of each column
print("missing values per column:")
print(df.isna().sum().to_string())
print("duplicated rows:", int(df.duplicated().sum()))
num = df.select_dtypes("number").iloc[:, :6]            # ② only the numeric columns (first six)
if num.shape[1]:
    print(num.describe().round(3).T.to_string())
    k = num.shape[1]
    ncol = min(3, k)
    nrow = -(-k // ncol)
    ft, taxes = plt.subplots(nrow, ncol, figsize=(7.6, 2.3 * nrow + .4), squeeze=False)
    for tax, col in zip(taxes.ravel(), num.columns):
        tax.hist(num[col].dropna(), bins=15, color="C0"); tax.set_title(col)
    for tax in taxes.ravel()[k:]:
        tax.axis("off")
# ③ Cleaning moves: remove the # of the one you need, then run again
# df = df.dropna()                                      # drop rows with a missing value
# df = df.drop_duplicates()                             # drop repeated rows
# df["col"] = df["col"].interpolate()                   # fill a gap from its neighbours`;
      return String.raw`${rule("Describe")}
print("── Describe ──")
print(pd.Series(y).describe().round(4).to_string())     # ① count, mean, std, min, quartiles, max
mean, sd = y.mean(), y.std(ddof=1)                      # ② ddof=1: sample standard deviation (divides by n−1)
sem = sd / np.sqrt(n)                                   #    standard error of the mean
lo, hi = st.t.interval(0.95, n - 1, loc=mean, scale=sem)
print(f"mean = {mean:.4g} ± {sem:.2g}   (± standard error)")
print(f"95% confidence interval of the mean: {lo:.4g} … {hi:.4g}")
print(f"median = {np.median(y):.4g},  skewness = {st.skew(y):.2f}")
q1, q3 = np.percentile(y, [25, 75])                     # ③ outliers: farther than 1.5 × IQR from the quartiles
iqr = q3 - q1
out = y[(y < q1 - 1.5 * iqr) | (y > q3 + 1.5 * iqr)]
print(f"{len(out)} possible outlier(s):", np.round(out, 3).tolist()[:8])
fd, (da, db) = plt.subplots(1, 2, figsize=(7.6, 3.4), gridspec_kw={"width_ratios": [3, 1]})
da.hist(y, bins="auto", color="C0", alpha=.85)
da.axvline(mean, color="C1", label="mean")
da.axvline(np.median(y), color="C3", ls="--", label="median")
da.set_xlabel(ycol); da.set_ylabel("count"); da.legend()
db.boxplot(y, widths=.55); db.set_xticks([])`;
    },
  },
  {
    id: "smooth", group: "look", label: "Smooth", sub: "trend under the jitter", figs: 0, needs: ["points"],
    avail: (p) => (p.y ? few(p, 5) : "needs a numeric column for y"),
    notes: () => N.smooth,
    code: (c) => {
      const w0 = Math.max(5, Math.min(21, 2 * Math.round(c.n / 24) + 1));
      return String.raw`${rule("Smooth")}
from scipy.signal import savgol_filter
print("── Smooth ──")
w = ${w0}                                                   # ① window: how many neighbouring points are used (odd number)
w = min(w if w % 2 else w + 1, n if n % 2 else n - 1)
mav = pd.Series(y).rolling(w, center=True, min_periods=1).mean().to_numpy()   # ② moving average
sg = savgol_filter(y, w, 2)                             # ③ Savitzky–Golay: a small parabola in every window
print(f"window = {w} points")
print(f"noise estimate: σ of (data − smooth) = {(y - sg).std(ddof=1):.3g}")
ax.plot(x, mav, color="C3", lw=1.4, label="moving average")
ax.plot(x, sg, color="C1", label="Savitzky–Golay")`;
    },
  },

  /* ---------------------------------------------------------- MODEL */
  {
    id: "line", group: "model", label: "Line fit", sub: "slope and intercept", figs: 0, needs: ["points"], provides: "fit",
    avail: (p) => (p.y ? "" : "needs a numeric column for y"),
    notes: () => N.line,
    code: () => String.raw`${rule("Line fit")}
print("── Line fit ──")
fit = st.linregress(x, y)                               # ① least squares: y = slope·x + intercept
print(f"slope     = {fit.slope:.5g} ± {fit.stderr:.2g}")
print(f"intercept = {fit.intercept:.5g} ± {fit.intercept_stderr:.2g}")
print(f"R² = {fit.rvalue**2:.4f}      n = {n}")
yfit, npar = fit.intercept + fit.slope * x, 2           # ② the model's value at every x, kept for the Residuals step
xs = np.linspace(x.min(), x.max(), 200)
spread = np.sqrt(np.sum((y - yfit)**2) / (n - 2))       #    typical distance of a point from the line
se = spread * np.sqrt(1 / n + (xs - x.mean())**2 / np.sum((x - x.mean())**2))
tc = st.t.ppf(0.975, n - 2)
line = fit.intercept + fit.slope * xs
ax.plot(xs, line, color="C1", label="line fit")                                       # ③ drawn on the same graph
ax.fill_between(xs, line - tc * se, line + tc * se, color="C1", alpha=.18, label="95% band of the line")`,
  },
  {
    id: "curve", group: "model", label: "Curve fit", sub: "exponential, power, parabola", figs: 0, needs: ["points"], provides: "fit",
    variants: [["exp", "Exponential (cooling)"], ["power", "Power law"], ["poly2", "Parabola"], ["compare", "Compare polynomials"]],
    avail: (p) => (p.y ? "" : "needs a numeric column for y"),
    notes: (v) => (v === "compare" ? N.compare : N.exp),
    code: (c, v) => {
      if (v === "compare") return String.raw`${rule("Curve fit: compare polynomials")}
print("── Compare polynomials ──")
xs = np.linspace(x.min(), x.max(), 300)
rows, best = [], None
for deg in [1, 2, 3, 4]:                                # ① polynomials of growing complexity
    if n <= deg + 2:
        break                                           #    not enough points for this degree
    coef = np.polyfit(x, y, deg)
    rss = np.sum((y - np.polyval(coef, x))**2)          # ② residual sum of squares: always shrinks as deg grows
    k = deg + 1                                         #    number of fitted parameters
    aic = n * np.log(rss / n) + 2 * k                   # ③ AIC / BIC: fit quality with a price per parameter
    bic = n * np.log(rss / n) + k * np.log(n)
    r2adj = 1 - (rss / (n - k)) / (np.sum((y - y.mean())**2) / (n - 1))
    rows.append((f"degree {deg}", k, rss, r2adj, aic, bic))
    ax.plot(xs, np.polyval(coef, xs), color=f"C{deg}", lw=1.4, label=f"degree {deg}")
    if best is None or aic < best[0]:
        best = (aic, coef, k)
res = pd.DataFrame(rows, columns=["model", "params", "RSS", "R² adj", "AIC", "BIC"]).set_index("model")
res["ΔAIC"] = res["AIC"] - res["AIC"].min()
print(res.round(3).to_string())
print("lowest AIC:", res["AIC"].idxmin(), "   lowest BIC:", res["BIC"].idxmin())
print("ΔAIC < 2: practically equivalent, prefer the simpler one.")
yfit, npar = np.polyval(best[1], x), best[2]            # the best polynomial by AIC, kept for the Residuals step`;
      const m = CURVES[v] || CURVES.exp;
      const sig = !!c.p.sig;
      return String.raw`${rule("Curve fit: " + m.label)}
from scipy.optimize import curve_fit
print("── Curve fit: ${m.label} ──")
def model(x, ${m.args}):                                # ① the formula you believe in: ${m.title}
    return ${m.body}

${m.pre}p0 = ${m.p0}                                    # ② a first guess helps the fit to converge
popt, pcov = curve_fit(model, x, y, p0=p0, ${sig ? "sigma=sig, absolute_sigma=True, " : ""}maxfev=20000)
perr = np.sqrt(np.diag(pcov))                           # ③ uncertainty of each parameter (square root of the covariance diagonal)
for name, v, e in zip(${m.names}, popt, perr):
    print(f"{name:>5} = {v:.5g} ± {e:.2g}")
${m.note ? `print(${Q(m.note)})\n` : ""}yfit, npar = model(x, *popt), len(popt)               # the model's value at every x, kept for the Residuals step
dof = n - npar                                          # degrees of freedom = points − parameters
${sig ? `chi2 = np.sum(((y - yfit) / sig)**2)                  # ④ reduced chi-square: about 1 when model and uncertainties agree
print(f"χ²/dof = {chi2 / dof:.2f}   (≈ 1 good; ≫ 1 model or uncertainties wrong; ≪ 1 uncertainties too large)")`
 : `print(f"typical scatter around the curve: {np.sqrt(np.sum((y - yfit)**2) / dof):.3g}")`}
xs = np.linspace(x.min(), x.max(), 300)
ax.plot(xs, model(xs, *popt), color="C1", label="${m.label} fit")`;
    },
  },
  {
    id: "resid", group: "model", label: "Residuals", sub: "is anything left over?", figs: 1, needs: ["fit"],
    avail: (p) => (p.y ? "" : "needs a numeric column for y"),
    notes: () => N.resid,
    code: () => String.raw`${rule("Residuals")}
print("── Residuals ──")
resid = y - yfit                                        # ① what the model leaves behind: measured − predicted
dof = n - npar
print(f"scatter of the residuals = {np.sqrt(np.sum(resid**2) / dof):.3g}")
limit = 2 / np.sqrt(n)                                  # ② for white noise r1 stays within ± 2/√n
r1 = np.corrcoef(resid[:-1], resid[1:])[0, 1]           #    r1: do neighbouring residuals look alike?
print(f"lag-1 correlation r1 = {r1:+.2f}   (limit ± {limit:.2f})")
dw = np.sum(np.diff(resid)**2) / np.sum(resid**2)       #    Durbin–Watson ≈ 2(1 − r1): 2 means no memory
print(f"Durbin–Watson = {dw:.2f}")
pos = resid > 0                                         # ③ runs test: how often does the sign change?
runs = 1 + int(np.sum(pos[1:] != pos[:-1]))
n1, n2 = int(pos.sum()), int((~pos).sum())
pruns = 0.0
if n1 and n2:
    mu = 2 * n1 * n2 / (n1 + n2) + 1
    var = 2 * n1 * n2 * (2 * n1 * n2 - n1 - n2) / ((n1 + n2)**2 * (n1 + n2 - 1))
    pruns = 2 * st.norm.sf(abs((runs - mu) / np.sqrt(var)))
    print(f"runs: {runs} observed, {mu:.1f} expected for random signs, p = {pruns:.3g}")
print("Verdict: the leftovers", "look like independent noise: the model is enough" if abs(r1) < limit and pruns > .05
      else "keep a pattern: try a richer or different model, or look for drift")
fr, (ra, rb, rc) = plt.subplots(1, 3, figsize=(8.2, 3.2))
ra.axhline(0, color="C6", lw=1); ra.plot(x, resid, "o-", ms=3.5, lw=.8, color="C2")
ra.set_xlabel(xcol); ra.set_title("residuals")
rb.hist(resid, bins="auto", color="C2", alpha=.85); rb.set_title("their distribution")
rc.scatter(resid[:-1], resid[1:], s=16, color="C2"); rc.set_title("each vs the next")
rc.set_xlabel("residual i"); rc.set_ylabel("residual i+1")`,
  },

  /* ---------------------------------------------------------- COMPARE */
  {
    id: "groups", group: "compare", label: "Compare groups", sub: "t-test, ANOVA", figs: 1, needs: [],
    avail: (p, cols) => (!p.y ? "needs a numeric column for y" : !p.group ? "needs a group column (like fertilizer A/B/C)" : lv(cols, p.group).length < 2 ? "the group column has fewer than 2 groups" : ""),
    notes: (v, c) => (c && c.p && lv(c.cols, c.p.group).length === 2 ? N.groups2 : N.groups3),
    code: (c) => {
      const g = c.p.group, levels = lv(c.cols, g);
      const head = String.raw`${rule("Compare groups")}
print("── Compare groups ──")
group = ${Q(g)}                                         # ① the column that says which group each row belongs to
gb = df.groupby(group)[ycol]                            # ② split the rows by group, then summarise each part
table = gb.agg(["count", "mean", "std", "median"])
table["sem"] = table["std"] / np.sqrt(table["count"])   #    standard error of each mean
print(table.round(3).to_string())
fg, gax = plt.subplots(figsize=(7.6, 3.6))
names = list(table.index)
rng = np.random.default_rng(0)
for i, name in enumerate(names):                        # ③ every point, with a little jitter so they do not overlap
    vals = df.loc[df[group] == name, ycol].dropna()
    gax.scatter(i + rng.uniform(-.12, .12, len(vals)), vals, s=22, color="C0", alpha=.7)
gax.errorbar(range(len(names)), table["mean"], yerr=1.96 * table["sem"], fmt="o", color="C3", capsize=5, label="mean ± 95% interval")
gax.set_xticks(range(len(names))); gax.set_xticklabels([str(m) for m in names])
gax.set_xlabel(group); gax.set_ylabel(ycol); gax.legend()`;
      if (levels.length === 2) return head + "\n" + String.raw`
A = df.loc[df[group].astype(str) == ${Q(levels[0])}, ycol].dropna().to_numpy(float)    # ④ the two groups to compare
B = df.loc[df[group].astype(str) == ${Q(levels[1])}, ycol].dropna().to_numpy(float)
nA, nB = len(A), len(B)
if nA < 2 or nB < 2:
    raise ValueError("Each group needs at least 2 values")
t, p = st.ttest_ind(A, B, equal_var=False)              # ⑤ Welch t-test: does not assume equal spreads
vA, vB = A.var(ddof=1) / nA, B.var(ddof=1) / nB
diff, se = A.mean() - B.mean(), np.sqrt(vA + vB)
dof = (vA + vB)**2 / (vA**2 / (nA - 1) + vB**2 / (nB - 1))     #    Welch–Satterthwaite degrees of freedom
tc = st.t.ppf(.975, dof)
sp = np.sqrt(((nA - 1) * A.var(ddof=1) + (nB - 1) * B.var(ddof=1)) / (nA + nB - 2))
U, pu = st.mannwhitneyu(A, B, alternative="two-sided")  # ⑥ rank-based check, no normality needed
print(f"difference = {diff:+.4g}   95% interval {diff - tc * se:+.4g} … {diff + tc * se:+.4g}")
print(f"Welch t = {t:.3f},  dof = {dof:.1f},  p = {p:.3g}")
print(f"Cohen's d = {diff / sp:+.2f}   (0.2 small, 0.5 medium, 0.8 large)")
print(f"Mann–Whitney U = {U:.0f},  p = {pu:.3g}")`;
      return head + "\n" + String.raw`
parts = {str(k): v[ycol].dropna().to_numpy(float) for k, v in df.groupby(group)}     # ④ one array of numbers per group
data = list(parts.values())
labels = list(parts)
F, p = st.f_oneway(*data)                               # ⑤ one-way ANOVA: is at least one mean different?
H, pk = st.kruskal(*data)                               # ⑥ Kruskal–Wallis: the same question on ranks
allv = np.concatenate(data)
ssb = sum(len(v) * (v.mean() - allv.mean())**2 for v in data)
eta2 = ssb / np.sum((allv - allv.mean())**2)            #    effect size: share of the variance due to the group
print(f"ANOVA F = {F:.3f},  p = {p:.3g},  η² = {eta2:.2f}")
print(f"Kruskal–Wallis H = {H:.3f},  p = {pk:.3g}")
tk = st.tukey_hsd(*data)                                # ⑦ which pairs differ? (corrected for many comparisons)
print("Tukey HSD p-values for each pair:")
print(pd.DataFrame(tk.pvalue, index=labels, columns=labels).round(4).to_string())`;
    },
  },
  {
    id: "relate", group: "compare", label: "Relate", sub: "correlation, χ²", figs: 0, needs: [],
    variants: [["num", "Two numbers (correlation)"], ["cat", "Two categories (χ²)"]],
    avail: (p, cols, v) => (v === "cat" ? (p.group && p.group2 ? "" : "needs two category columns (like device and passed)") : p.y ? "" : "needs a numeric column for y"),
    needs2: (v) => (v === "cat" ? [] : ["points"]),
    notes: (v) => (v === "cat" ? N.chi2 : N.corr),
    figsFor: (v) => (v === "cat" ? 1 : 0),
    code: (c, v) => {
      if (v === "cat") return String.raw`${rule("Relate: two categories")}
print("── Two categories ──")
a, b = ${Q(c.p.group)}, ${Q(c.p.group2)}
tab = pd.crosstab(df[a], df[b])                         # ① table of counts: one row per value of a, one column per value of b
print("observed counts:")
print(tab.to_string())
chi2, p, dof, exp = st.chi2_contingency(tab)            # ② χ² test of independence
exp = pd.DataFrame(exp, index=tab.index, columns=tab.columns)
print("expected counts if a and b were independent:")
print(exp.round(1).to_string())
V = np.sqrt(chi2 / (tab.values.sum() * (min(tab.shape) - 1)))     # ③ Cramér's V: strength from 0 to 1
print(f"χ² = {chi2:.2f},  dof = {dof},  p = {p:.3g},  Cramér's V = {V:.2f}")
if (exp.values < 5).any():
    print("Warning: some expected counts are below 5: the test is unreliable (for a 2×2 table use st.fisher_exact).")
fc, cax = plt.subplots(figsize=(7.6, 3.6))
frac = tab.div(tab.sum(axis=1), axis=0)                 # share of each column value inside each row
frac.plot(kind="bar", stacked=True, ax=cax, color=[f"C{i}" for i in range(frac.shape[1])])
cax.set_ylabel("share of row"); cax.tick_params(axis="x", rotation=0)`;
      return String.raw`${rule("Relate: correlation")}
print("── Correlation ──")
r, pval = st.pearsonr(x, y)                             # ① Pearson: strength of a LINEAR relation, from −1 to +1
rho, ps = st.spearmanr(x, y)                            # ② Spearman: the same idea on ranks, robust to outliers
z, se = np.arctanh(r), 1 / np.sqrt(n - 3)               # ③ 95% interval for r via the Fisher z transform
lo, hi = np.tanh([z - 1.96 * se, z + 1.96 * se])
print(f"Pearson  r   = {r:+.3f}   95% interval {lo:+.3f} … {hi:+.3f}   p = {pval:.3g}")
print(f"Spearman rho = {rho:+.3f}   p = {ps:.3g}")
print(f"r² = {r**2:.3f}: share of the variation of {ycol} that a straight line on {xcol} accounts for")
print("Correlation is not causation: a third quantity may drive both.")
ax.set_title(f"r = {r:+.2f},  ρ = {rho:+.2f}")           # ④ written on the graph`;
    },
  },

  /* ---------------------------------------------------------- SIGNALS */
  {
    id: "noise", group: "signal", label: "Noise & memory", sub: "does averaging help?", figs: 1, needs: [],
    variants: [["audit", "Does averaging help?"], ["acf", "Memory (autocorrelation)"]],
    avail: (p, cols, v) => (p.y ? few(p, v === "acf" ? 12 : 32) : "needs a numeric column for y"),
    notes: (v) => (v === "acf" ? N.acf : N.audit),
    code: (c, v) => {
      if (v === "acf") return String.raw`${rule("Noise & memory: autocorrelation")}
print("── Memory ──")
deg = 1                                                 # ① 0 = remove only the mean, 1 = a straight trend, 2 = a parabola
k = np.arange(n)
fl = y - np.polyval(np.polyfit(k, y, deg), k)           #    the fluctuations around the slow trend
maxlag = min(40, n // 3)
acf = np.array([np.dot(fl[:-j], fl[j:]) if j else np.dot(fl, fl) for j in range(maxlag + 1)]) / np.dot(fl, fl)
band = 1.96 / np.sqrt(n)                                # ② inside ± band a lag is compatible with white noise
q = n * (n + 2) * np.sum(acf[1:]**2 / (n - np.arange(1, maxlag + 1)))
pq = st.chi2.sf(q, maxlag)                              # ③ Ljung–Box: are ALL lags together compatible with noise?
print(f"r1 = {acf[1]:+.2f}   (white noise: within ± {band:.2f})")
print(f"lags outside the band: {int(np.sum(np.abs(acf[1:]) > band))} of {maxlag}   (about 5% by chance alone)")
print(f"Ljung–Box Q = {q:.1f},  p = {pq:.3g}")
print("Verdict:", "memory present (not white noise)" if pq < .05 else "compatible with white noise")
fm, mx = plt.subplots(figsize=(7.6, 3.4))
mx.axhspan(-band, band, color="C3", alpha=.18, label="white-noise band")
mx.vlines(range(maxlag + 1), 0, acf, color="C0", lw=2)
mx.plot(range(maxlag + 1), acf, "o", ms=4, color="C0")
mx.set_xlabel("lag (steps)"); mx.set_ylabel("autocorrelation"); mx.legend()`;
      return String.raw`${rule("Noise & memory: does averaging help?")}
print("── Does averaging help? ──")
deg = 1                                                 # ① remove first: 0 = only the mean, 1 = a straight line, 2 = a parabola
if n < 32:
    raise ValueError(f"The averaging test needs at least 32 readings; this column has {n}")
k = np.arange(n)
noise = y - np.polyval(np.polyfit(k, y, deg), k)        #    what is left after removing the slow trend
sigma = noise.std(ddof=deg + 1)
r1 = np.corrcoef(noise[:-1], noise[1:])[0, 1]           # ② memory of the noise from one reading to the next
print(f"noise σ = {sigma:.3g}  ({100 * sigma / (y.max() - y.min()):.1f}% of the range)      memory r1 = {r1:+.2f}")
Ns, sd = [], []                                         # ③ the averaging test: average blocks of N consecutive readings
N = 1
while n // N >= 16:
    blocks = noise[: n // N * N].reshape(-1, N).mean(axis=1)
    Ns.append(N)
    sd.append(blocks.std(ddof=1))                       #    how much do the block averages still wobble?
    N *= 2
Ns, sd = np.array(Ns), np.array(sd)
ideal = sigma / np.sqrt(Ns)                             # ④ independent noise would give σ/√N
for N_, s_, i_ in zip(Ns, sd, ideal):
    print(f"average of {N_:>3} readings: noise {s_:.3g}   (σ/√N would give {i_:.3g})")
ratio = float(np.median(sd[2:] / ideal[2:])) if len(Ns) > 3 else float(sd[-1] / ideal[-1])
print(f"measured / ideal = {ratio:.2f}")
if ratio > 1.6:
    print("Verdict: averaging helps LESS than σ/√N: the noise has memory (drift, 1/f noise).")
elif ratio < .6:
    print("Verdict: averaging helps MORE than σ/√N: neighbouring readings alternate, or a trend is still left in the series.")
else:
    print("Verdict: averaging works as σ/√N: the noise behaves as white noise (no memory).")
fa, (aa, ab) = plt.subplots(1, 2, figsize=(8.2, 3.4))
aa.plot(noise, color="C3", lw=.8); aa.set_xlabel("reading number"); aa.set_ylabel("noise (" + ycol + ")")
ab.loglog(Ns, sd, "o-", color="C0", label="measured")
ab.loglog(Ns, ideal, "--", color="C6", label="σ/√N (no memory)")
ab.set_xlabel("N readings averaged"); ab.set_ylabel("noise left"); ab.legend()`;
    },
  },
  {
    id: "spectrum", group: "signal", label: "Spectrum", sub: "frequencies, noise colour", figs: 1, needs: [],
    avail: (p) => (p.y ? few(p, 16) : "needs a numeric column for y"),
    notes: () => N.spec,
    code: () => String.raw`${rule("Spectrum")}
from scipy.signal import welch
print("── Spectrum ──")
dt = np.median(np.diff(x))                              # ① sampling interval (x must be evenly spaced: times, or reading number)
if not dt > 0:
    raise ValueError("x must increase evenly (times, or reading number) for a spectrum")
fs = 1 / dt                                             #    sampling frequency
yc = y - y.mean()
nper = int(min(n, max(16, min(256, n // 2))))
f, P = welch(yc, fs=fs, nperseg=nper)                   # ② power spectral density, averaged over overlapping segments
f, P = f[1:], P[1:]                                     #    drop f = 0
peak = f[np.argmax(P)]
slope, icpt, lo, hi = st.theilslopes(np.log10(P), np.log10(f))     # ③ robust slope of the spectrum on log–log axes
print(f"sampling: every {dt:.4g} → up to {fs / 2:.4g} (Nyquist frequency)")
print(f"strongest frequency: {peak:.4g}   (period {1 / peak:.4g})")
print(f"spectrum slope = {slope:.2f}   (range {lo:.2f} … {hi:.2f})")
colour = "white (flat, no memory)" if slope > -.5 else "pink (≈ 1/f)" if slope > -1.5 else "brown / red (≈ 1/f², random walk)"
print("noise colour closest to:", colour)
fs_, (sa, sb) = plt.subplots(1, 2, figsize=(8.2, 3.4))
sa.plot(f, P, color="C0"); sa.axvline(peak, color="C3", ls="--")
sa.set_xlabel("frequency"); sa.set_ylabel("power"); sa.set_title("linear")
sb.loglog(f, P, color="C0")
sb.loglog(f, 10**icpt * f**slope, color="C1", label=f"slope {slope:.2f}")
sb.set_xlabel("frequency"); sb.set_title("log–log"); sb.legend()`,
  },
];

const byId = (id) => BLOCKS.find((b) => b.id === id);
export const blockById = byId;
export const defaultVariant = (b) => (b.variants ? b.variants[0][0] : "");
const needsOf = (b, v) => (b.needs2 ? b.needs2(v) : b.needs);
const figsOf = (b, v, c) => (b.figsFor ? b.figsFor(v, c) : b.figs);

/* ---------------------------------------------------------------- columns */
export function defaultColumns(cols) {
  const nums = cols.filter((c) => c.num);
  const vals = nums.filter((c) => !c.const);
  const mono = vals.filter((c) => c.mono);
  let x = mono[0] || null;
  let y = vals.find((c) => c !== x && !c.mono) || vals.find((c) => c !== x) || null;
  if (!x) x = vals.find((c) => c !== y) || null;
  const sig = nums.find((c) => /sig|err|unc/i.test(c.name) && c !== x && c !== y) || null;
  const cats = [...cols.filter((c) => c.cat && !c.num), ...cols.filter((c) => c.cat && c.num && c !== x && c !== y)];
  return { x: x ? x.name : "", y: y ? y.name : "", sig: sig ? sig.name : "", group: cats[0] ? cats[0].name : "", group2: cats[1] ? cats[1].name : "" };
}

/* ---------------------------------------------------------------- composing the script */
const pad = (l) => { const i = l.indexOf("      # "); return i < 0 ? l : l.slice(0, i).padEnd(56) + l.slice(i + 6); };
export function header(p) {
  const L = [rule("Setup"),
    "import numpy as np                                      # arrays and maths",
    "import pandas as pd                                     # tables",
    "import scipy.stats as st                                # statistics",
    "import matplotlib.pyplot as plt                         # graphs"];
  if (!p.y) return L.join("\n");
  L.push("");
  const cols = [p.x && "xcol", "ycol", p.sig && "scol"].filter(Boolean);
  if (p.x) L.push(`xcol, ycol = ${Q(p.x)}, ${Q(p.y)}      # the columns you chose in the left panel`);
  else L.push(`ycol = ${Q(p.y)}      # the column you chose in the left panel`);
  if (p.sig) L.push(`scol = ${Q(p.sig)}      # the uncertainty of y`);
  L.push(`d = df[[${cols.join(", ")}]].dropna()${p.x ? ".sort_values(xcol)" : ""}      # keep the complete rows${p.x ? ", in order of x" : ""}`);
  L.push(p.x ? "x, y = d[xcol].to_numpy(float), d[ycol].to_numpy(float)      # the columns as arrays of numbers"
    : "y = d[ycol].to_numpy(float)      # the column as an array of numbers");
  if (!p.x) L.push('x, xcol = np.arange(len(y)), "reading number"      # no x column: the points are numbered 0, 1, 2…');
  if (p.sig) L.push("sig = d[scol].to_numpy(float)");
  L.push("n = len(x)      # how many points");
  return L.map(pad).join("\n");
}
const footer = (steps) => [rule("Show"), steps.some((s) => s.id === "points") ? "ax.legend()" : null, "plt.show()"].filter(Boolean).join("\n");

const ctxOf = (p, cols) => ({ p, cols, n: 60 });

export function availability(id, variant, p, cols) {
  const b = byId(id);
  return b ? b.avail(p, cols, variant || defaultVariant(b)) : "unknown block";
}
const stepNeeds = (s) => { const b = byId(s.id); return needsOf(b, s.variant); };
const hasPoints = (steps) => steps.some((s) => s.id === "points");
const hasFit = (steps) => steps.some((s) => byId(s.id).provides === "fit");
function satisfied(steps, upto, need) {
  const before = steps.slice(0, upto);
  return need === "points" ? hasPoints(before) : hasFit(before);
}

export function addStep(steps, id, variant) {
  const b = byId(id);
  const v = variant || defaultVariant(b);
  const out = steps.map((s) => ({ ...s }));
  if (out.some((s) => s.id === id)) return out;
  for (const need of needsOf(b, v)) {
    if (need === "points" && !hasPoints(out)) out.push({ id: "points", variant: "" });
    if (need === "fit" && !hasFit(out)) {
      if (!hasPoints(out)) out.push({ id: "points", variant: "" });
      out.push({ id: "line", variant: "" });
    }
  }
  out.push({ id, variant: v });
  return out;
}

/* first variant that can run with these columns (the tile shows why when none can) */
export function bestVariant(id, p, cols) {
  const b = byId(id);
  if (!b.variants) return "";
  const ok = b.variants.find((q) => !b.avail(p, cols, q[0]));
  return (ok || b.variants[0])[0];
}
export function tileAvailability(id, p, cols) {
  const b = byId(id);
  if (!b.variants) return b.avail(p, cols, "");
  const reasons = b.variants.map((q) => b.avail(p, cols, q[0]));
  return reasons.some((r) => !r) ? "" : reasons[0];
}
export function setVariant(steps, id, v) {
  const out = steps.map((s) => ({ ...s }));
  const i = out.findIndex((s) => s.id === id);
  if (i < 0) return out;
  out[i].variant = v;
  if (needsOf(byId(id), v).every((need) => satisfied(out, i, need))) return out;
  return addStep(out.filter((s) => s.id !== id), id, v);
}
/* drop steps that no longer have what they need (after a removal or a change of columns) */
export function prune(steps, p, cols) {
  const dropped = [];
  let cur = steps.map((s) => ({ ...s }));
  for (let guard = 0; guard < 30; guard++) {
    let changed = false;
    for (let i = 0; i < cur.length; i++) {
      const s = cur[i], b = byId(s.id);
      const why = b.avail(p, cols, s.variant);
      const miss = stepNeeds(s).find((need) => !satisfied(cur, i, need));
      if (why || miss) { dropped.push({ id: s.id, why: why || "needs " + (miss === "points" ? "Points" : "a fit") }); cur.splice(i, 1); changed = true; break; }
    }
    if (!changed) break;
  }
  return { steps: cur, dropped };
}
export function removeStep(steps, id, p, cols) {
  const rest = steps.filter((s) => s.id !== id).map((s) => ({ ...s }));
  const r = prune(rest, p, cols);
  return { steps: r.steps, dropped: r.dropped };
}

export function buildScript(steps, p, cols, n) {
  const c = { p, cols, n: n || 60 };
  const parts = [header(p)];
  const ranges = [];
  let line = header(p).split("\n").length + 1;     // line number where the next part starts (parts are separated by one blank line)
  line += 1;
  const labelsFig = [], owners = [];
  steps.forEach((s) => {
    const b = byId(s.id);
    const code = b.code(c, s.variant);
    const len = code.split("\n").length;
    ranges.push([line, line + len - 1]);
    line += len + 1;
    parts.push(code);
    if (figsOf(b, s.variant, c)) { labelsFig.push(figLabel(b, s.variant)); owners.push(s.id); }
  });
  parts.push(footer(steps));
  return { code: parts.join("\n\n") + "\n", ranges, figLabels: labelsFig, figOwners: owners };
}
export const figLabel = (b, v) => {
  if (b.variants && v) { const x = b.variants.find((q) => q[0] === v); return x ? (b.id === "describe" || b.id === "relate" ? b.label + ": " + x[1].toLowerCase() : b.label) : b.label; }
  return b.label;
};
/* a piece to append to hand-edited code (before the Show marker) */
export function snippetFor(steps, id, variant, p, cols, n) {
  const added = addStep(steps, id, variant);
  const c = { p, cols, n: n || 60 };
  return added.filter((s) => !steps.some((o) => o.id === s.id)).map((s) => ({ id: s.id, label: byId(s.id).label, code: byId(s.id).code(c, s.variant) }));
}
export function notesFor(id, variant, p, cols) {
  const b = byId(id);
  return b.notes(variant || defaultVariant(b), { p, cols });
}

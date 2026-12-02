/* Snake Lab recipes.
   A recipe = a question an analyst asks + ordinary Python (numpy, pandas, scipy, matplotlib) that answers it.
   The code is built from the parameters chosen in the page (column names, a model, a window...) and is shown,
   commented, in the editor: it also runs unchanged in any Python on your computer.
   Colours in the figures: C0 data, C1 fit, C2 residual, C3 noise/second series (same as the Noise chapter). */

export const FAMILIES = [
  { id: "describe", name: "Describe", blurb: "Look at your numbers before you model them." },
  { id: "fit", name: "Fit & models", blurb: "Find the curve behind the points, then judge it." },
  { id: "test", name: "Test & compare", blurb: "Is a difference, or a link, bigger than chance?" },
  { id: "signal", name: "Signals & noise", blurb: "Time series: smooth, memory, spectrum, how noisy." },
];

const Q = JSON.stringify;
const num = (id, label, nth, extra = {}) => ({ id, label, type: "num", nth, ...extra });
const numopt = (id, label, extra = {}) => ({ id, label, type: "numopt", ...extra });
const cat = (id, label, extra = {}) => ({ id, label, type: "cat", ...extra });
const level = (id, label, of, nth) => ({ id, label, type: "level", of, nth });
const choice = (id, label, options, def) => ({ id, label, type: "choice", options, def });
const int = (id, label, def, min, max) => ({ id, label, type: "int", def, min, max });

/* ---------- curve models for the "fit a curve" recipe ---------- */
const CURVES = {
  exp: {
    label: "Exponential approach  y = c + a·e^(−x/τ)  (cooling, charging)",
    args: "c, a, tau", names: '["c", "a", "tau"]', body: "c + a * np.exp(-x / tau)",
    pre: "", p0: "[y[-1], y[0] - y[-1], (x[-1] - x[0]) / 3]",
    note: "c = final value, a = initial gap, τ = time constant",
  },
  line: {
    label: "Straight line  y = a·x + b",
    args: "a, b", names: '["a", "b"]', body: "a * x + b", pre: "", p0: "np.polyfit(x, y, 1)", note: "a = slope, b = intercept",
  },
  poly2: {
    label: "Parabola  y = a·x² + b·x + c",
    args: "a, b, c", names: '["a", "b", "c"]', body: "a * x**2 + b * x + c", pre: "", p0: "np.polyfit(x, y, 2)", note: "",
  },
  power: {
    label: "Power law  y = a·x^b  (x, y > 0)",
    args: "a, b", names: '["a", "b"]', body: "a * x**b",
    pre: "if (x <= 0).any() or (y <= 0).any():\n    raise ValueError(\"A power law needs x > 0 and y > 0: choose other columns or another model\")\nb0, a0 = np.polyfit(np.log(x), np.log(y), 1)   # a power law is a straight line on log–log axes: good first guess\n",
    p0: "[np.exp(a0), b0]", note: "b = exponent (0.5 for a pendulum: T ∝ √L)",
  },
};

export const RECIPES = [
  /* =============================================================== DESCRIBE */
  {
    id: "summary", family: "describe", title: "Summarise one column",
    ask: "Where is the typical value, how spread out are the numbers, and is anything odd?",
    params: [num("col", "Column", 0)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

col = ${Q(p.col)}                           # the only line you need to change
x = df[col].dropna()                        # ① one column, missing values left out
n = len(x)

print(x.describe().round(4).to_string())    # ② count, mean, std, min, quartiles, max
mean, sd = x.mean(), x.std(ddof=1)          # ③ ddof=1: sample standard deviation (divides by n−1)
sem = sd / np.sqrt(n)                       #    standard error of the mean
lo, hi = st.t.interval(0.95, n - 1, loc=mean, scale=sem)
print()
print(f"mean = {mean:.4g} ± {sem:.2g}   (± standard error)")
print(f"95% confidence interval of the mean: {lo:.4g} … {hi:.4g}")
print(f"median = {x.median():.4g},  skewness = {st.skew(x):.2f}")

q1, q3 = x.quantile([.25, .75])             # ④ outliers: farther than 1.5 × IQR from the quartiles
iqr = q3 - q1
out = x[(x < q1 - 1.5 * iqr) | (x > q3 + 1.5 * iqr)]
print(f"{len(out)} possible outlier(s):", out.round(3).tolist()[:8])

fig, (a, b) = plt.subplots(1, 2, figsize=(7.6, 3.2), gridspec_kw={"width_ratios": [3, 1]})
a.hist(x, bins="auto", color="C0", alpha=.85)
a.axvline(mean, color="C1", label="mean")
a.axvline(x.median(), color="C3", ls="--", label="median")
a.set_xlabel(col); a.set_ylabel("count"); a.legend()
b.boxplot(x, widths=.55); b.set_xticks([])
plt.show()
`,
    read: [
      "<b>std</b> describes the spread of the <i>points</i>; the <b>standard error</b> describes how sure you are of the <i>mean</i>. It shrinks as 1/√n.",
      "If mean and median differ a lot, or the skewness is far from 0, the distribution is lopsided: the median is the safer “typical value”.",
      "Points flagged as outliers are not wrong by definition: check them (typo? sensor glitch? real event?) before deleting anything.",
    ],
    words: [["describe()", "pandas: count, mean, std, quartiles in one table"], ["standard error", "σ/√n, uncertainty of the mean"], ["confidence interval", "range that would contain the true mean in 95% of repeated samples"], ["IQR", "interquartile range Q3 − Q1"], ["skewness", "asymmetry of the distribution"]],
    watch: "The confidence interval assumes the mean is roughly normal: fine with n ≳ 20 or fairly symmetric data.",
  },
  {
    id: "groups", family: "describe", title: "Compare groups at a glance",
    ask: "Do the groups look different? How many points, which mean, how spread?",
    params: [num("value", "Numbers (value)", 0), cat("group", "Group column")],
    code: (p) => String.raw`import numpy as np
import matplotlib.pyplot as plt

value, group = ${Q(p.value)}, ${Q(p.group)}     # ① the numbers, and the column that says which group each belongs to

g = df.groupby(group)[value]                # ② split the rows by group, then summarise each part
table = g.agg(["count", "mean", "std", "median"])
table["sem"] = table["std"] / np.sqrt(table["count"])   # standard error of each mean
print(table.round(3).to_string())

fig, ax = plt.subplots(figsize=(6.4, 3.4))
names = list(table.index)
rng = np.random.default_rng(0)
for i, name in enumerate(names):            # ③ every point, with a little horizontal jitter so they do not overlap
    v = df.loc[df[group] == name, value].dropna()
    ax.scatter(i + rng.uniform(-.12, .12, len(v)), v, s=22, color="C0", alpha=.7)
ax.errorbar(range(len(names)), table["mean"], yerr=1.96 * table["sem"],
            fmt="o", color="C3", capsize=5, label="mean ± 95% interval")
ax.set_xticks(range(len(names)))
ax.set_xticklabels([str(n) for n in names])
ax.set_xlabel(group); ax.set_ylabel(value); ax.legend()
plt.show()
`,
    read: [
      "Show <b>all the points</b>, not only the bars: you see sample size, overlap and outliers at once.",
      "If the 95% intervals of two groups are far apart, a difference is likely; if they overlap a lot, you need a proper test (next family).",
    ],
    words: [["groupby", "split-apply-combine: cut the table by a column, summarise each piece"], ["agg", "apply several summary functions"], ["jitter", "tiny random shift to separate overlapping points"]],
    watch: "A group with very few points has a very uncertain mean, even if the bar looks precise.",
  },
  {
    id: "normal", family: "describe", title: "Is it roughly normal?",
    ask: "Many tests assume a bell-shaped distribution. Does this column behave like one?",
    params: [num("col", "Column", 0)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

col = ${Q(p.col)}
x = df[col].dropna()
mean, sd = x.mean(), x.std(ddof=1)

w, pval = st.shapiro(x) if len(x) <= 5000 else (np.nan, np.nan)   # ① Shapiro–Wilk normality test
print(f"Shapiro–Wilk: W = {w:.3f},  p = {pval:.3g}")
print(f"skewness = {st.skew(x):.2f},  excess kurtosis = {st.kurtosis(x):.2f}   (both 0 for a normal curve)")
print("p < 0.05: the data depart from a normal curve more than chance explains.")
print("p large : no evidence against normality (it is not a proof, least of all with few points).")

fig, (a, b) = plt.subplots(1, 2, figsize=(7.6, 3.3))
a.hist(x, bins="auto", density=True, color="C0", alpha=.8)          # ② histogram scaled to area 1
xs = np.linspace(x.min(), x.max(), 200)
a.plot(xs, st.norm.pdf(xs, mean, sd), color="C1", label="normal curve, same mean and std")
a.set_xlabel(col); a.set_ylabel("density"); a.legend()

(osm, osr), (slope, icpt, r) = st.probplot(x, dist="norm")          # ③ Q–Q plot: observed vs expected quantiles
b.scatter(osm, osr, s=14, color="C0")
b.plot(osm, slope * osm + icpt, color="C1")
b.set_xlabel("expected (normal)"); b.set_ylabel("observed")
plt.show()
`,
    read: [
      "In the <b>Q–Q plot</b> normal data fall on the line. A bow means skewness; an S shape means heavy or light tails.",
      "With many points the test flags tiny, harmless departures; with few it detects almost nothing. Trust the picture as much as the p-value.",
    ],
    words: [["Shapiro–Wilk", "test of normality"], ["Q–Q plot", "quantile–quantile plot"], ["kurtosis", "heaviness of the tails"], ["density", "histogram scaled so the area is 1"]],
    watch: "Normality matters for the data (t-test, ANOVA small samples) or for the residuals (regression): check the right thing.",
  },
  {
    id: "clean", family: "describe", title: "Check and clean the table",
    ask: "What types are the columns, what is missing, is anything repeated or impossible?",
    params: [],
    code: () => String.raw`import numpy as np
import matplotlib.pyplot as plt

print(df.shape[0], "rows ×", df.shape[1], "columns")
df.info()                                       # ① type and number of non-missing values of each column
print()
print("missing values per column:")
print(df.isna().sum().to_string())
print("duplicated rows:", int(df.duplicated().sum()))

num = df.select_dtypes("number")                # ② only the numeric columns
if num.shape[1]:
    print()
    print(num.describe().round(3).T.to_string())  # one row per column

# ③ Cleaning moves: remove the # of the one you need, then run again
# df = df.dropna()                              # drop rows with a missing value
# df = df.drop_duplicates()                     # drop repeated rows
# df["col"] = df["col"].interpolate()           # fill a gap from its neighbours
# df = df[df["col"].between(0, 100)]            # keep only plausible values

num = num.iloc[:, :6]
k = num.shape[1]
if k:
    ncol = min(3, k)
    nrow = -(-k // ncol)
    fig, axes = plt.subplots(nrow, ncol, figsize=(7.6, 2.3 * nrow), squeeze=False)
    for ax, c in zip(axes.ravel(), num.columns):
        ax.hist(num[c].dropna(), bins=15, color="C0")
        ax.set_title(c)
    for ax in axes.ravel()[k:]:
        ax.axis("off")
    plt.show()
`,
    read: [
      "<b>Always the first step.</b> Wrong types (numbers read as text), gaps and repeated rows silently change every later result.",
      "A histogram with an isolated bar far from the rest is a candidate typo or unit mix-up (cm vs m).",
    ],
    words: [["DataFrame", "pandas table: columns with names, rows with an index"], ["NaN", "“not a number”: how a missing value is stored"], ["dtype", "data type of a column"], ["interpolate", "fill a gap using the neighbouring values"]],
    watch: "Dropping rows changes the sample: note what you removed and why.",
  },

  /* =============================================================== FIT */
  {
    id: "line", family: "fit", title: "Straight line (linear regression)",
    ask: "How does y change when x changes? Slope, intercept, and how sure are we?",
    params: [num("x", "x (horizontal)", 0), num("y", "y (vertical)", 1)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

xcol, ycol = ${Q(p.x)}, ${Q(p.y)}
d = df[[xcol, ycol]].dropna().sort_values(xcol)       # ① keep only complete pairs
x, y = d[xcol].to_numpy(float), d[ycol].to_numpy(float)
n = len(x)

fit = st.linregress(x, y)                             # ② least squares: y = slope·x + intercept
print(f"slope     = {fit.slope:.5g} ± {fit.stderr:.2g}")
print(f"intercept = {fit.intercept:.5g} ± {fit.intercept_stderr:.2g}")
print(f"R² = {fit.rvalue**2:.4f}      n = {n}")

resid = y - (fit.intercept + fit.slope * x)           # ③ residual = measured − predicted
s = np.sqrt(np.sum(resid**2) / (n - 2))               #    typical distance of a point from the line
print(f"typical scatter around the line: {s:.3g}  (unit of {ycol})")

xs = np.linspace(x.min(), x.max(), 100)
se = s * np.sqrt(1 / n + (xs - x.mean())**2 / np.sum((x - x.mean())**2))
t = st.t.ppf(0.975, n - 2)
ys = fit.intercept + fit.slope * xs

fig, (a, b) = plt.subplots(2, 1, figsize=(7.6, 5.0), sharex=True, gridspec_kw={"height_ratios": [3, 1.4]})
a.scatter(x, y, s=22, color="C0", label="data")
a.plot(xs, ys, color="C1", label="least-squares line")
a.fill_between(xs, ys - t * se, ys + t * se, color="C1", alpha=.18, label="95% band of the line")
a.set_ylabel(ycol); a.legend()
b.axhline(0, color="C6", lw=1)
b.scatter(x, resid, s=18, color="C2")                 # ④ residuals: they must look like random scatter
b.set_xlabel(xcol); b.set_ylabel("residual")
plt.show()
`,
    read: [
      "<b>slope ± error</b> is the result; R² alone is not. A high R² can hide a curved relation.",
      "Look at the <b>residual panel</b>: a curve, a funnel or long runs on one side mean a straight line is the wrong model.",
      "Does the intercept ± error include 0? If physics says the line must pass through the origin, that is a consistency check.",
    ],
    words: [["linregress", "scipy: least-squares line with errors"], ["residual", "measured − predicted"], ["R²", "fraction of the variance explained"], ["standard error of the slope", "uncertainty of the slope"]],
    watch: "Assumes errors on y only, roughly constant spread (homoscedastic) and independent points.",
  },
  {
    id: "curve", family: "fit", title: "Fit a curve (curve_fit) and judge it",
    ask: "Which parameters of a chosen formula match the data? How uncertain are they? Does the model miss something?",
    params: [
      num("x", "x (horizontal)", 0), num("y", "y (vertical)", 1),
      numopt("sig", "Uncertainty of y (optional)", { match: /sig|err|unc/i }),
      choice("model", "Model", Object.entries(CURVES).map(([k, v]) => [k, v.label]), "exp"),
    ],
    code: (p) => {
      const m = CURVES[p.model] || CURVES.exp;
      return String.raw`import numpy as np
import matplotlib.pyplot as plt
from scipy.optimize import curve_fit

xcol, ycol, sigcol = ${Q(p.x)}, ${Q(p.y)}, ${p.sig ? Q(p.sig) : "None"}   # sigcol: a column with the uncertainty of y, or None
d = df[[xcol, ycol] + ([sigcol] if sigcol else [])].dropna().sort_values(xcol)
x, y = d[xcol].to_numpy(float), d[ycol].to_numpy(float)
sig = d[sigcol].to_numpy(float) if sigcol else None
n = len(x)

def model(x, ${m.args}):                           # ① the formula you believe in
    return ${m.body}

${m.pre}p0 = ${m.p0}                              # ② a first guess helps the fit to converge
popt, pcov = curve_fit(model, x, y, p0=p0, sigma=sig, absolute_sigma=sig is not None, maxfev=20000)
perr = np.sqrt(np.diag(pcov))                      # ③ uncertainty of each parameter (square root of the covariance diagonal)
for name, v, e in zip(${m.names}, popt, perr):
    print(f"{name:>5} = {v:.5g} ± {e:.2g}")
${m.note ? `print(${Q(m.note)})\n` : ""}
resid = y - model(x, *popt)
dof = n - len(popt)                                # degrees of freedom = points − parameters
if sig is not None:
    chi2 = np.sum((resid / sig)**2)                # ④ reduced chi-square: about 1 when model and uncertainties agree
    print(f"χ²/dof = {chi2 / dof:.2f}   (≈ 1 good; ≫ 1 model or uncertainties wrong; ≪ 1 uncertainties too large)")
else:
    print(f"typical scatter around the curve: {np.sqrt(np.sum(resid**2) / dof):.3g}")
r1 = np.corrcoef(resid[:-1], resid[1:])[0, 1]      # ⑤ do the leftovers remember? lag-1 correlation of the residuals
print(f"leftover memory r1 = {r1:+.2f}   (|r1| < {2 / np.sqrt(n):.2f}: they look like noise)")

xs = np.linspace(x.min(), x.max(), 300)
fig, (a, b) = plt.subplots(2, 1, figsize=(7.6, 5.0), sharex=True, gridspec_kw={"height_ratios": [3, 1.4]})
if sig is not None:
    a.errorbar(x, y, yerr=sig, fmt="o", ms=4, color="C0", capsize=2, label="data")
else:
    a.scatter(x, y, s=22, color="C0", label="data")
a.plot(xs, model(xs, *popt), color="C1", label="fit")
a.set_ylabel(ycol); a.legend()
b.axhline(0, color="C6", lw=1)
b.plot(x, resid, "o-", ms=4, lw=.8, color="C2")
b.set_xlabel(xcol); b.set_ylabel("residual")
plt.show()
`;
    },
    read: [
      "Each parameter comes with its <b>uncertainty</b>: a value without it is not a measurement.",
      "<b>χ²/dof</b> near 1 means the model explains the points within their stated uncertainties. Much larger: wrong model, or underestimated errors.",
      "<b>r1</b> measures the memory of the residuals. Noise-like leftovers have r1 near 0; a high r1 means a smooth pattern is still hiding in them.",
    ],
    words: [["curve_fit", "scipy.optimize: nonlinear least squares"], ["covariance matrix", "pcov: errors on the parameters and how they are correlated"], ["reduced χ²", "χ² divided by the degrees of freedom"], ["degrees of freedom", "points − fitted parameters"], ["absolute_sigma", "treat sigma as real uncertainties, not just weights"]],
    watch: "A fit always returns numbers, even for a wrong model: the judgement comes from residuals and χ², not from the fit.",
  },
  {
    id: "models", family: "fit", title: "Compare models (how complex is too complex?)",
    ask: "A bigger polynomial always fits better. Which degree is worth its extra parameters?",
    params: [num("x", "x (horizontal)", 0), num("y", "y (vertical)", 1)],
    code: (p) => String.raw`import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

xcol, ycol = ${Q(p.x)}, ${Q(p.y)}
d = df[[xcol, ycol]].dropna().sort_values(xcol)
x, y = d[xcol].to_numpy(float), d[ycol].to_numpy(float)
n = len(x)
xs = np.linspace(x.min(), x.max(), 300)

rows = []
fig, ax = plt.subplots(figsize=(7.6, 3.6))
ax.scatter(x, y, s=22, color="C0", zorder=3, label="data")
for deg in [1, 2, 3, 4]:                              # ① polynomials of growing complexity
    if n <= deg + 2:
        break                                         #    not enough points for this degree
    coef = np.polyfit(x, y, deg)
    rss = np.sum((y - np.polyval(coef, x))**2)        # ② residual sum of squares: always shrinks as deg grows
    p = deg + 1                                       #    number of fitted parameters
    aic = n * np.log(rss / n) + 2 * p                 # ③ AIC / BIC: fit quality with a price per parameter
    bic = n * np.log(rss / n) + p * np.log(n)
    r2adj = 1 - (rss / (n - p)) / (np.sum((y - y.mean())**2) / (n - 1))
    rows.append((f"degree {deg}", p, rss, r2adj, aic, bic))
    ax.plot(xs, np.polyval(coef, xs), color=f"C{deg}", label=f"degree {deg}")
ax.set_xlabel(xcol); ax.set_ylabel(ycol); ax.legend()

res = pd.DataFrame(rows, columns=["model", "params", "RSS", "R² adj", "AIC", "BIC"]).set_index("model")
res["ΔAIC"] = res["AIC"] - res["AIC"].min()
print(res.round(3).to_string())
print()
print("lowest AIC:", res["AIC"].idxmin(), "   lowest BIC:", res["BIC"].idxmin())
print("ΔAIC < 2: practically equivalent, prefer the simpler one.")
plt.show()
`,
    read: [
      "<b>RSS</b> (error left) can only go down as you add parameters; <b>AIC</b> and <b>BIC</b> subtract a penalty, so they can go back up: the minimum is the best compromise.",
      "BIC penalises complexity more than AIC: with few points it usually picks the simpler model.",
      "Check the plot: a high-degree polynomial may wiggle wildly between and beyond the points. Good for fitting, bad for predicting.",
    ],
    words: [["polyfit / polyval", "numpy: fit and evaluate a polynomial"], ["RSS", "residual sum of squares"], ["AIC", "Akaike information criterion"], ["BIC", "Bayesian information criterion"], ["overfitting", "the model follows the noise, not the signal"]],
    watch: "Information criteria compare models on the same data; they do not say any model is correct.",
  },
  {
    id: "resid", family: "fit", title: "Do the leftovers look like noise?",
    ask: "After the fit, are the residuals random, or is there a pattern the model missed?",
    params: [num("x", "x (horizontal)", 0), num("y", "y (vertical)", 1), int("deg", "Polynomial degree of the model", 1, 1, 6)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

xcol, ycol, deg = ${Q(p.x)}, ${Q(p.y)}, ${p.deg}           # the model: a polynomial of this degree
d = df[[xcol, ycol]].dropna().sort_values(xcol)
x, y = d[xcol].to_numpy(float), d[ycol].to_numpy(float)

coef = np.polyfit(x, y, deg)
resid = y - np.polyval(coef, x)                       # ① what the model leaves behind
n = len(resid)
sd = resid.std(ddof=deg + 1)
print(f"scatter of the residuals = {sd:.3g}")

limit = 2 / np.sqrt(n)                                # ② for white noise r1 stays within ± 2/√n
r1 = np.corrcoef(resid[:-1], resid[1:])[0, 1]
print(f"lag-1 correlation r1 = {r1:+.2f}   (limit ± {limit:.2f})")
dw = np.sum(np.diff(resid)**2) / np.sum(resid**2)     #    Durbin–Watson ≈ 2(1 − r1): 2 means no memory
print(f"Durbin–Watson = {dw:.2f}")

pos = resid > 0                                       # ③ runs test: how often does the sign change?
runs = 1 + int(np.sum(pos[1:] != pos[:-1]))
n1, n2 = int(pos.sum()), int((~pos).sum())
if n1 and n2:
    mu = 2 * n1 * n2 / (n1 + n2) + 1
    var = 2 * n1 * n2 * (2 * n1 * n2 - n1 - n2) / ((n1 + n2)**2 * (n1 + n2 - 1))
    pruns = 2 * st.norm.sf(abs((runs - mu) / np.sqrt(var)))
    print(f"runs: {runs} observed, {mu:.1f} expected for random signs, p = {pruns:.3g}")
else:
    pruns = 0
verdict = "look like independent noise: the model is enough" if abs(r1) < limit and pruns > .05 \
          else "keep a pattern: try a richer or different model, or look for drift"
print("Verdict: the leftovers", verdict)

fig, (a, b, c) = plt.subplots(1, 3, figsize=(8.2, 3.0))
a.axhline(0, color="C6", lw=1); a.plot(x, resid, "o-", ms=3.5, lw=.8, color="C2")
a.set_xlabel(xcol); a.set_title("residuals")
b.hist(resid, bins="auto", color="C2", alpha=.85); b.set_title("their distribution")
c.scatter(resid[:-1], resid[1:], s=16, color="C2"); c.set_title("each vs the next")
c.set_xlabel("residual i"); c.set_ylabel("residual i+1")
plt.show()
`,
    read: [
      "Third panel: a <b>cloud</b> means no memory; a <b>diagonal</b> means each residual predicts the next, so a smooth pattern is left over.",
      "Few sign changes (runs) = long stretches on one side of the curve = the model is systematically too high or too low somewhere.",
      "Residuals that look like noise are the <i>goal</i>: then the leftover scatter is your measurement noise.",
    ],
    words: [["residual", "measured − model"], ["autocorrelation", "correlation of a series with itself shifted by a lag"], ["Durbin–Watson", "statistic ≈ 2 when there is no lag-1 correlation"], ["runs test", "Wald–Wolfowitz: are signs shuffled randomly?"], ["lag", "shift in steps"]],
    watch: "Sort by x (the code does) so that “next” means “next in x”: otherwise memory is meaningless.",
  },

  /* =============================================================== TEST */
  {
    id: "corr", family: "test", title: "Correlation between two columns",
    ask: "Do two quantities move together? How strongly, and is it more than chance?",
    params: [num("x", "First column", 0), num("y", "Second column", 1)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

xcol, ycol = ${Q(p.x)}, ${Q(p.y)}
d = df[[xcol, ycol]].dropna()
x, y = d[xcol].to_numpy(float), d[ycol].to_numpy(float)
n = len(x)

r, p = st.pearsonr(x, y)                      # ① Pearson: strength of a LINEAR relation, from −1 to +1
rho, ps = st.spearmanr(x, y)                  # ② Spearman: same idea on ranks, robust to outliers and monotonic curves
z, se = np.arctanh(r), 1 / np.sqrt(n - 3)     # ③ 95% interval for r via the Fisher z transform
lo, hi = np.tanh([z - 1.96 * se, z + 1.96 * se])
print(f"Pearson  r   = {r:+.3f}   95% interval {lo:+.3f} … {hi:+.3f}   p = {p:.3g}")
print(f"Spearman rho = {rho:+.3f}   p = {ps:.3g}")
print(f"r² = {r**2:.3f}: share of the variation of {ycol} that a straight line on {xcol} accounts for")
print("Correlation is not causation: a third quantity may drive both.")

fig, ax = plt.subplots(figsize=(6.2, 3.8))
ax.scatter(x, y, s=24, color="C0")
b, a = np.polyfit(x, y, 1)
xs = np.linspace(x.min(), x.max(), 50)
ax.plot(xs, a + b * xs, color="C1")
ax.set_xlabel(xcol); ax.set_ylabel(ycol); ax.set_title(f"r = {r:+.2f}, ρ = {rho:+.2f}")
plt.show()
`,
    read: [
      "If <b>Spearman</b> is much larger than Pearson, the link is monotonic but curved (try “Fit a curve”).",
      "A small <b>p</b> says the correlation is unlikely to be exactly 0; it does not say it is strong. Read r and its interval.",
      "One extreme point can create or destroy a Pearson correlation: always look at the scatter.",
    ],
    words: [["Pearson r", "linear correlation coefficient"], ["Spearman ρ", "rank correlation"], ["Fisher z", "arctanh(r): makes r approximately normal"], ["p-value", "probability of a result at least this extreme if there were no real effect"]],
    watch: "Correlation measures association, never cause. Time series with trends correlate easily by accident.",
  },
  {
    id: "two", family: "test", title: "Two groups: is the difference real?",
    ask: "Group A has a higher average than B. Is that more than chance, and how big is the difference?",
    params: [num("value", "Numbers (value)", 0), cat("group", "Group column"), level("a", "Group A", "group", 0), level("b", "Group B", "group", 1)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

value, group = ${Q(p.value)}, ${Q(p.group)}
a_name, b_name = ${Q(p.a)}, ${Q(p.b)}                  # the two groups to compare
A = df.loc[df[group].astype(str) == a_name, value].dropna().to_numpy(float)
B = df.loc[df[group].astype(str) == b_name, value].dropna().to_numpy(float)
nA, nB = len(A), len(B)
if nA < 2 or nB < 2:
    raise ValueError("Each group needs at least 2 values")

t, p = st.ttest_ind(A, B, equal_var=False)            # ① Welch t-test: does not assume equal spreads
vA, vB = A.var(ddof=1) / nA, B.var(ddof=1) / nB
diff, se = A.mean() - B.mean(), np.sqrt(vA + vB)
dof = (vA + vB)**2 / (vA**2 / (nA - 1) + vB**2 / (nB - 1))    # Welch–Satterthwaite degrees of freedom
tc = st.t.ppf(.975, dof)
sp = np.sqrt(((nA - 1) * A.var(ddof=1) + (nB - 1) * B.var(ddof=1)) / (nA + nB - 2))
U, pu = st.mannwhitneyu(A, B, alternative="two-sided")        # ② rank-based check, no normality needed

print(f"{a_name}: mean {A.mean():.4g}  (n = {nA})      {b_name}: mean {B.mean():.4g}  (n = {nB})")
print(f"difference = {diff:+.4g}   95% interval {diff - tc * se:+.4g} … {diff + tc * se:+.4g}")
print(f"Welch t = {t:.3f},  dof = {dof:.1f},  p = {p:.3g}")
print(f"Cohen's d = {diff / sp:+.2f}   (0.2 small, 0.5 medium, 0.8 large)")     # ③ effect size
print(f"Mann–Whitney U = {U:.0f},  p = {pu:.3g}")

fig, ax = plt.subplots(figsize=(5.6, 3.6))
rng = np.random.default_rng(0)
for i, (v, nm) in enumerate([(A, a_name), (B, b_name)]):
    ax.scatter(i + rng.uniform(-.1, .1, len(v)), v, s=22, color="C0", alpha=.7)
    ci = st.t.ppf(.975, len(v) - 1) * v.std(ddof=1) / np.sqrt(len(v))
    ax.errorbar(i, v.mean(), yerr=ci, fmt="o", color="C3", capsize=6)
ax.set_xticks([0, 1]); ax.set_xticklabels([a_name, b_name]); ax.set_ylabel(value)
plt.show()
`,
    read: [
      "Report the <b>difference with its interval</b> and the <b>effect size</b>: p alone tells whether a difference exists, not whether it matters.",
      "If t-test and Mann–Whitney disagree, look at outliers or skewness before choosing.",
      "p &lt; 0.05 is a convention, not a law. Many tests on the same data make some “discoveries” by pure chance.",
    ],
    words: [["Welch t-test", "t-test for unequal variances"], ["Cohen's d", "difference in units of pooled standard deviation"], ["Mann–Whitney U", "rank test for two groups"], ["Welch–Satterthwaite", "formula for the degrees of freedom"]],
    watch: "Independent groups only. For before/after on the same individuals use a paired test (st.ttest_rel).",
  },
  {
    id: "anova", family: "test", title: "Several groups (ANOVA)",
    ask: "Three or more groups: do the means differ, and which pairs?",
    params: [num("value", "Numbers (value)", 0), cat("group", "Group column")],
    code: (p) => String.raw`import numpy as np
import pandas as pd
import scipy.stats as st
import matplotlib.pyplot as plt

value, group = ${Q(p.value)}, ${Q(p.group)}
parts = {str(k): v[value].dropna().to_numpy(float) for k, v in df.groupby(group)}
labels = list(parts)
data = list(parts.values())

F, p = st.f_oneway(*data)                             # ① one-way ANOVA: is at least one mean different?
H, pk = st.kruskal(*data)                             # ② Kruskal–Wallis: the same question on ranks
allv = np.concatenate(data)
ssb = sum(len(v) * (v.mean() - allv.mean())**2 for v in data)
eta2 = ssb / np.sum((allv - allv.mean())**2)          # ③ effect size: share of variance due to the group
print(f"ANOVA F = {F:.3f},  p = {p:.3g},  η² = {eta2:.2f}")
print(f"Kruskal–Wallis H = {H:.3f},  p = {pk:.3g}")

if len(data) > 2:
    tk = st.tukey_hsd(*data)                          # ④ which pairs differ? (corrected for many comparisons)
    print()
    print("Tukey HSD p-values for each pair:")
    print(pd.DataFrame(tk.pvalue, index=labels, columns=labels).round(4).to_string())

fig, ax = plt.subplots(figsize=(6.2, 3.6))
ax.boxplot(data)
ax.set_xticks(range(1, len(labels) + 1))
ax.set_xticklabels(labels)
ax.set_xlabel(group); ax.set_ylabel(value)
plt.show()
`,
    read: [
      "A significant ANOVA says <i>some</i> group differs; the <b>Tukey table</b> says which pairs. Do not run many t-tests instead: they inflate false alarms.",
      "<b>η²</b> tells how much of the variation the groups explain: a tiny effect can still give a small p with lots of data.",
    ],
    words: [["ANOVA", "analysis of variance"], ["F statistic", "between-group / within-group variance"], ["η² (eta squared)", "effect size of ANOVA"], ["post-hoc test", "pairwise comparison after ANOVA (Tukey HSD)"], ["multiple comparisons", "many tests → some false positives"]],
    watch: "ANOVA assumes roughly normal groups with similar spread. Kruskal–Wallis relaxes this.",
  },
  {
    id: "chi2", family: "test", title: "Two categories: are they linked?",
    ask: "Do phone users pass more often than laptop users? Are two categorical columns independent?",
    params: [cat("a", "First category"), cat("b", "Second category", { nth: 1 })],
    code: (p) => String.raw`import numpy as np
import pandas as pd
import scipy.stats as st
import matplotlib.pyplot as plt

a, b = ${Q(p.a)}, ${Q(p.b)}
tab = pd.crosstab(df[a], df[b])                       # ① table of counts: one row per value of a, one column per value of b
print("observed counts:")
print(tab.to_string())

chi2, p, dof, exp = st.chi2_contingency(tab)          # ② χ² test of independence
exp = pd.DataFrame(exp, index=tab.index, columns=tab.columns)
print()
print("expected counts if a and b were independent:")
print(exp.round(1).to_string())
V = np.sqrt(chi2 / (tab.values.sum() * (min(tab.shape) - 1)))     # ③ Cramér's V: strength from 0 to 1
print()
print(f"χ² = {chi2:.2f},  dof = {dof},  p = {p:.3g},  Cramér's V = {V:.2f}")
if (exp.values < 5).any():
    print("Warning: some expected counts are below 5: the test is unreliable (for a 2×2 table use st.fisher_exact).")

fig, ax = plt.subplots(figsize=(6.0, 3.4))
frac = tab.div(tab.sum(axis=1), axis=0)               # share of each column value inside each row
frac.plot(kind="bar", stacked=True, ax=ax, color=[f"C{i}" for i in range(frac.shape[1])])
ax.set_ylabel("share of row"); ax.tick_params(axis="x", rotation=0)
plt.show()
`,
    read: [
      "Compare <b>observed</b> with <b>expected</b> counts: the cells that differ most are where the link lives.",
      "<b>Cramér's V</b> near 0 means almost independent even if p is small (large samples); near 1 means a strong link.",
    ],
    words: [["crosstab", "contingency table of counts"], ["χ² test of independence", "do observed counts match independence?"], ["Cramér's V", "effect size for categories"], ["expected count", "cell count if the two were unrelated"]],
    watch: "Counts must be independent observations (one row = one person); expected counts should be at least 5.",
  },
  {
    id: "boot", family: "test", title: "Uncertainty by resampling (bootstrap)",
    ask: "How uncertain is a mean, a median or a std when the formula for its error is unknown or doubtful?",
    params: [num("col", "Column", 0), choice("stat", "Statistic", [["mean", "mean"], ["median", "median"], ["std", "standard deviation"]], "mean"), int("B", "Resamples", 5000, 500, 20000)],
    code: (p) => {
      const fn = { mean: "np.mean(s, axis=1)", median: "np.median(s, axis=1)", std: "np.std(s, axis=1, ddof=1)" }[p.stat] || "np.mean(s, axis=1)";
      const fo = fn.replace("s, axis=1", "x");
      return String.raw`import numpy as np
import matplotlib.pyplot as plt

col, B = ${Q(p.col)}, ${p.B}                         # B = how many resamples
x = df[col].dropna().to_numpy(float)
n = len(x)

rng = np.random.default_rng(1)
idx = rng.integers(0, n, size=(B, n))                 # ① B new samples of n points drawn WITH replacement from the data
s = x[idx]                                            #    shape (B, n): one row per resample
boots = ${fn}                                         # ② the ${p.stat} of every resample
observed = ${fo}
lo, hi = np.percentile(boots, [2.5, 97.5])            # ③ the middle 95% of the bootstrap values
print(f"${p.stat} of the data = {observed:.4g}")
print(f"bootstrap 95% interval: {lo:.4g} … {hi:.4g}     (standard error ≈ {boots.std(ddof=1):.2g})")

fig, ax = plt.subplots(figsize=(6.4, 3.3))
ax.hist(boots, bins=50, color="C0", alpha=.85)
ax.axvline(observed, color="C1", label="observed")
ax.axvspan(lo, hi, color="C1", alpha=.15, label="95% interval")
ax.set_xlabel("${p.stat} of ${String(p.col).replace(/"/g, "")}"); ax.set_ylabel("resamples"); ax.legend()
plt.show()
`;
    },
    read: [
      "The data stand in for the population: resampling them mimics “repeating the experiment”. The spread of the bootstrap values is the uncertainty.",
      "Works for any statistic (median, ratio, correlation…), where textbook formulas are hard or do not exist.",
    ],
    words: [["bootstrap", "resample the data with replacement"], ["percentile interval", "2.5% and 97.5% of the resampled values"], ["rng.integers", "random whole numbers (indices of the points drawn)"], ["with replacement", "a point may be drawn more than once"]],
    watch: "With very few points (n < 10) the bootstrap is too optimistic: the data cannot show what they have not seen.",
  },

  /* =============================================================== SIGNAL */
  {
    id: "smooth", family: "signal", title: "Smooth a series, estimate the noise",
    ask: "Where is the slow trend under the jitter, and how big is the jitter?",
    params: [num("t", "Time (or order)", 0), num("y", "Signal", 1), int("w", "Window (points, odd)", 9, 5, 301)],
    code: (p) => String.raw`import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from scipy.signal import savgol_filter

tcol, ycol, w = ${Q(p.t)}, ${Q(p.y)}, ${p.w}          # w: how many neighbouring points are averaged
d = df[[tcol, ycol]].dropna().sort_values(tcol)
t, y = d[tcol].to_numpy(float), d[ycol].to_numpy(float)
n = len(y)
w = min(w if w % 2 else w + 1, n if n % 2 else n - 1)   # the window must be odd and not longer than the series

mav = pd.Series(y).rolling(w, center=True, min_periods=1).mean().to_numpy()   # ① moving average
sg = savgol_filter(y, w, 2)                           # ② Savitzky–Golay: a small parabola in every window, keeps peaks
resid = y - sg                                        # ③ what is not in the smooth curve
print(f"window = {w} points  (≈ {t[w - 1] - t[0]:.3g} in {tcol})")
print(f"noise estimate: σ = {resid.std(ddof=1):.3g}   ({100 * resid.std(ddof=1) / (y.max() - y.min()):.1f}% of the range)")

fig, (a, b) = plt.subplots(2, 1, figsize=(7.6, 5.0), sharex=True, gridspec_kw={"height_ratios": [3, 1.4]})
a.plot(t, y, "o", ms=3, color="C0", alpha=.55, label="data")
a.plot(t, mav, color="C3", lw=1.4, label="moving average")
a.plot(t, sg, color="C1", label="Savitzky–Golay")
a.set_ylabel(ycol); a.legend()
b.axhline(0, color="C6", lw=1); b.plot(t, resid, color="C2", lw=.9)
b.set_xlabel(tcol); b.set_ylabel("data − smooth")
plt.show()
`,
    read: [
      "A <b>bigger window</b> removes more noise but also blurs real features (a peak gets lower and wider). A good window is shorter than the features you care about.",
      "The moving average cuts the tips of peaks; Savitzky–Golay keeps them. The bottom panel should show no pattern, only jitter.",
    ],
    words: [["rolling", "pandas: window that slides along the series"], ["Savitzky–Golay", "local polynomial smoothing"], ["window", "number of neighbouring points used"], ["noise (σ)", "scatter of the data around the smooth"]],
    watch: "The edges are less reliable: the window runs out of neighbours. The estimate of σ also includes any real fast feature.",
  },
  {
    id: "acf", family: "signal", title: "Does the series remember? (autocorrelation)",
    ask: "Is each value independent of the previous ones, or does it carry memory?",
    params: [num("y", "Series", 0), choice("detrend", "Remove a straight trend first", [["yes", "yes"], ["no", "no (only the mean)"]], "yes"), int("lags", "Lags to show", 40, 5, 200)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt

ycol, maxlag = ${Q(p.y)}, ${p.lags}
y = df[ycol].dropna().to_numpy(float)
n = len(y)
k = np.arange(n)
${p.detrend === "yes" ? "y = y - np.polyval(np.polyfit(k, y, 1), k)           # ① remove a straight trend (a drift looks like memory)" : "y = y - y.mean()                                      # ① keep only the fluctuations around the mean"}
maxlag = min(maxlag, n // 3)

acf = np.array([np.dot(y[:-j], y[j:]) if j else np.dot(y, y) for j in range(maxlag + 1)]) / np.dot(y, y)
band = 1.96 / np.sqrt(n)                              # ② inside ± band a lag is compatible with white noise
q = n * (n + 2) * np.sum(acf[1:]**2 / (n - np.arange(1, maxlag + 1)))
pq = st.chi2.sf(q, maxlag)                            # ③ Ljung–Box: are ALL lags together compatible with noise?
print(f"r1 = {acf[1]:+.2f}   (white noise: within ± {band:.2f})")
print(f"lags outside the band: {int(np.sum(np.abs(acf[1:]) > band))} of {maxlag}   (about 5% by chance alone)")
print(f"Ljung–Box Q = {q:.1f},  p = {pq:.3g}")
print("Verdict:", "memory present (not white noise)" if pq < .05 else "compatible with white noise")

fig, ax = plt.subplots(figsize=(7.2, 3.3))
ax.axhspan(-band, band, color="C3", alpha=.18, label="white-noise band")
ax.vlines(range(maxlag + 1), 0, acf, color="C0", lw=2)
ax.plot(range(maxlag + 1), acf, "o", ms=4, color="C0")
ax.set_xlabel("lag (steps)"); ax.set_ylabel("autocorrelation"); ax.legend()
plt.show()
`,
    read: [
      "<b>White noise</b>: all bars inside the band. <b>Memory</b> (pink / brown noise, slow drift): the first bars are tall and decay slowly.",
      "A <b>wave</b> in the bars means a periodic signal: the distance between peaks is its period (in steps).",
      "Averaging N points reduces noise by √N <i>only if</i> there is no memory: this plot tells you whether it is safe.",
    ],
    words: [["autocorrelation (ACF)", "correlation of the series with itself at lag k"], ["lag", "shift in steps"], ["white noise", "independent values, no memory"], ["Ljung–Box", "test that all autocorrelations are zero"], ["detrend", "remove a slow trend"]],
    watch: "Assumes evenly spaced samples. Remove trends first, or the whole plot just shows the trend.",
  },
  {
    id: "spec", family: "signal", title: "Spectrum: frequencies and noise colour",
    ask: "Which frequencies are in the signal? Is the noise floor white, pink (1/f) or brown (1/f²)?",
    params: [num("t", "Time", 0), num("y", "Signal", 1)],
    code: (p) => String.raw`import numpy as np
import scipy.stats as st
import matplotlib.pyplot as plt
from scipy.signal import welch

tcol, ycol = ${Q(p.t)}, ${Q(p.y)}
d = df[[tcol, ycol]].dropna().sort_values(tcol)
t, y = d[tcol].to_numpy(float), d[ycol].to_numpy(float)
dt = np.median(np.diff(t))                            # ① sampling interval (the points must be evenly spaced)
fs = 1 / dt                                           #    sampling frequency
y = y - y.mean()

nper = int(max(16, min(256, len(y) // 2)))
f, P = welch(y, fs=fs, nperseg=nper)                  # ② power spectral density, averaged over overlapping segments
f, P = f[1:], P[1:]                                   #    drop f = 0
peak = f[np.argmax(P)]
slope, icpt, lo, hi = st.theilslopes(np.log10(P), np.log10(f))   # ③ robust slope of the spectrum on log–log axes
print(f"sampling: every {dt:.4g} → up to {fs / 2:.4g} (Nyquist frequency)")
print(f"strongest frequency: {peak:.4g}   (period {1 / peak:.4g})")
print(f"spectrum slope = {slope:.2f}   (95% range {lo:.2f} … {hi:.2f})")
colour = "white (flat, no memory)" if slope > -.5 else "pink (≈ 1/f)" if slope > -1.5 else "brown / red (≈ 1/f², random walk)"
print("noise colour closest to:", colour)

fig, (a, b) = plt.subplots(1, 2, figsize=(8.2, 3.3))
a.plot(f, P, color="C0"); a.axvline(peak, color="C3", ls="--")
a.set_xlabel("frequency"); a.set_ylabel("power"); a.set_title("linear")
b.loglog(f, P, color="C0")
b.loglog(f, 10**icpt * f**slope, color="C1", label=f"slope {slope:.2f}")
b.set_xlabel("frequency"); b.set_title("log–log"); b.legend()
plt.show()
`,
    read: [
      "<b>Slope on log–log axes</b>: 0 white noise, −1 pink, −2 brown. A <b>sharp peak</b> is a periodic signal on top of the noise.",
      "The slope is robust to a few peaks (median-based Theil–Sen), but a very strong signal still distorts it: subtract it first, or use the residuals.",
      "Frequencies above the <b>Nyquist limit</b> (half the sampling frequency) are invisible: sample at least twice as fast as the fastest thing you want to see.",
    ],
    words: [["power spectral density", "how the signal's power is spread over frequency"], ["Welch's method", "average of spectra of overlapping segments"], ["Nyquist frequency", "fs/2: highest frequency you can see"], ["Theil–Sen", "robust slope: median of all pairwise slopes"], ["1/f noise", "pink noise: power ∝ 1/frequency"]],
    watch: "Needs evenly spaced times; with gaps, interpolate first.",
  },
  {
    id: "audit", family: "signal", title: "Noise audit: does averaging help?",
    ask: "How noisy is a measurement, and does averaging more readings really shrink the error as 1/√N?",
    params: [num("y", "Measurement", 0), choice("remove", "Remove first", [["0", "only the mean (constant quantity)"], ["1", "a straight line (slow drift)"], ["2", "a parabola"]], "1")],
    code: (p) => String.raw`import numpy as np
import matplotlib.pyplot as plt

ycol, deg = ${Q(p.y)}, ${Number(p.remove)}           # deg: 0 = only the mean, 1 = a straight line, 2 = a parabola
y = df[ycol].dropna().to_numpy(float)
n = len(y)
if n < 32:
    raise ValueError(f"The averaging test needs at least 32 readings; this column has {n}")
k = np.arange(n)
noise = y - np.polyval(np.polyfit(k, y, deg), k)      # ① what is left after removing the slow trend
sigma = noise.std(ddof=deg + 1)
r1 = np.corrcoef(noise[:-1], noise[1:])[0, 1]         # ② memory of the noise from one reading to the next
print(f"noise σ = {sigma:.3g}  ({100 * sigma / (y.max() - y.min()):.1f}% of the range)      memory r1 = {r1:+.2f}")

Ns, sd = [], []                                       # ③ the averaging test: average blocks of N consecutive readings
N = 1
while n // N >= 16:
    blocks = noise[: n // N * N].reshape(-1, N).mean(axis=1)
    Ns.append(N); sd.append(blocks.std(ddof=1))       #    how much do the block averages still wobble?
    N *= 2
Ns, sd = np.array(Ns), np.array(sd)
ideal = sigma / np.sqrt(Ns)                           # ④ independent noise would give σ/√N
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

fig, (a, b) = plt.subplots(1, 2, figsize=(8.2, 3.4))
a.plot(y, color="C3", lw=.8); a.set_xlabel("reading number"); a.set_ylabel(ycol)
b.loglog(Ns, sd, "o-", color="C0", label="measured")
b.loglog(Ns, ideal, "--", color="C6", label="σ/√N (no memory)")
b.set_xlabel("N readings averaged"); b.set_ylabel("noise left"); b.legend()
plt.show()
`,
    read: [
      "Points on the <b>dashed line</b> mean white noise: averaging 4× more readings halves the noise. Points that stay <b>above</b> it mean memory (drift, 1/f noise): averaging helps much less, and at some N the error stops shrinking.",
      "Try it on the <b>white</b>, <b>pink</b> and <b>brown</b> columns of the “sensor” example: same σ, very different behaviour.",
      "Report both numbers: <b>σ</b> (how big) and <b>r1</b> (does it remember). The first alone hides whether averaging pays.",
    ],
    words: [["σ/√N", "error of the average of N independent readings"], ["block average", "mean of N consecutive readings"], ["white vs coloured noise", "without or with memory"], ["detrend", "remove a slow trend"]],
    watch: "Meant for a measurement of a (nearly) constant quantity, or for the residuals of a fit. A real fast signal left in the series (a wave) will look like memory.",
  },
];

/* ---------- default values for the parameters, from the columns of the loaded table ---------- */
export function defaultParams(recipe, cols) {
  const nums = cols.filter((c) => c.num);
  const values = nums.filter((c) => !c.mono && !c.const);        // “value-like”: not a strictly increasing time / order axis
  const cats = [...cols.filter((c) => c.cat && !c.num), ...cols.filter((c) => c.cat && c.num)];
  const hasAxis = recipe.params.some((q) => q.id === "x" || q.id === "t");
  const used = new Set();
  const pick = (list, nth) => {
    const free = list.filter((c) => !used.has(c.name));
    const pool = free.length ? free : list;
    return pool.length ? pool[Math.min(nth || 0, pool.length - 1)] : null;
  };
  const p = {};
  for (const prm of recipe.params) {
    if (prm.type === "num") {
      const pool = hasAxis || !values.length ? nums.filter((c) => !c.const).concat(nums.filter((c) => c.const)) : values;
      const c = pick(pool, 0);
      p[prm.id] = c ? c.name : "";
      if (c) used.add(c.name);
    } else if (prm.type === "numopt") {
      const c = nums.find((c) => prm.match && prm.match.test(c.name) && !used.has(c.name));
      p[prm.id] = c ? c.name : "";
      if (c) used.add(c.name);
    } else if (prm.type === "cat") {
      const c = pick(cats, 0);
      p[prm.id] = c ? c.name : "";
      if (c) used.add(c.name);
    } else if (prm.type === "level") {
      const g = cols.find((c) => c.name === p[prm.of]);
      const lv = g && g.levels ? g.levels : [];
      p[prm.id] = lv.length ? lv[Math.min(prm.nth || 0, lv.length - 1)] : "";
    } else {
      p[prm.id] = prm.def;
    }
  }
  return p;
}

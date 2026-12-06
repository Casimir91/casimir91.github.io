"""Snake Lab runtime: loaded once into Pyodide by snake.js.

The recipes you see in the page are ordinary Python (numpy, pandas, scipy, matplotlib):
you can copy them into any Python on your computer. This file only does the housekeeping
of the page: reading your table into `df`, running the code, collecting figures, themes.
"""
import ast
import base64
import contextlib
import io
import json
import traceback
import warnings

import numpy as np
import pandas as pd
import matplotlib

matplotlib.use("agg")
import matplotlib.pyplot as plt
from cycler import cycler

warnings.filterwarnings("ignore", message=".*non-interactive.*")
warnings.filterwarnings("ignore", category=FutureWarning)

df = pd.DataFrame()
_DPI = 110


# ------------------------------------------------------------------ theme
def sk_theme(spec):
    """Colours of the figures follow the page (Acid / Electro, day / night)."""
    t = json.loads(spec)
    dark = bool(t.get("dark"))
    card, fg, mu, line = t["card"], t["fg"], t["mu"], t["line"]
    cols = (["#7FB2F0", "#2FC49A", "#A59DF5", "#F2B24A", "#E8709F", "#B98A5C", mu] if dark
            else ["#3B6FB6", "#1D9E75", "#7F77DD", "#EF9F27", "#D4537E", "#9C6B3F", mu])
    plt.rcParams.update({
        "figure.facecolor": card, "axes.facecolor": card, "savefig.facecolor": card,
        "axes.edgecolor": mu, "axes.labelcolor": fg, "text.color": fg,
        "xtick.color": fg, "ytick.color": fg,
        "grid.color": line, "grid.alpha": .45, "grid.linewidth": .6, "axes.grid": True,
        "axes.axisbelow": True, "axes.spines.top": False, "axes.spines.right": False,
        "axes.prop_cycle": cycler(color=cols),
        "legend.facecolor": card, "legend.edgecolor": line, "legend.framealpha": .92,
        "font.size": 9.5, "axes.titlesize": 10.5, "axes.titleweight": "bold",
        "lines.linewidth": 1.8, "figure.constrained_layout.use": True,
        "figure.figsize": (7.6, 3.4),
    })
    return "ok"


# ------------------------------------------------------------------ data in
def _short(e):
    s = str(e).strip().splitlines()[0] if str(e).strip() else type(e).__name__
    return s[:140]


def sk_load(text):
    """Read CSV / TSV / semicolon text into the global `df`. Returns JSON for the page."""
    global df
    text = (text or "").lstrip("﻿").strip()
    if not text:
        return json.dumps({"error": "The box is empty: paste some rows or choose a file."})
    try:
        try:
            d = pd.read_csv(io.StringIO(text), sep=None, engine="python", skip_blank_lines=True)
        except Exception:
            d = pd.read_csv(io.StringIO(text), skip_blank_lines=True)
    except Exception as e:  # noqa: BLE001
        return json.dumps({"error": "I could not read this as a table (" + _short(e) +
                           "). The first line must hold the column names."})
    d = d.dropna(axis=1, how="all").dropna(axis=0, how="all")
    d.columns = [str(c).strip() for c in d.columns]
    if d.shape[1] == 0 or d.shape[0] == 0:
        return json.dumps({"error": "The table is empty after reading. Is there a header line and at least one row?"})
    for c in d.columns:  # decimal comma ("3,14") -> number
        if not pd.api.types.is_numeric_dtype(d[c]) and not pd.api.types.is_bool_dtype(d[c]):
            s = d[c].astype(str).str.strip().str.replace(",", ".", regex=False)
            conv = pd.to_numeric(s, errors="coerce")
            ok = d[c].notna().sum()
            if ok and conv.notna().sum() >= 0.9 * ok:
                d[c] = conv
    df = d.reset_index(drop=True)
    n = len(df)
    cols = []
    for c in df.columns:
        s = df[c]
        isnum = pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s)
        nun = int(s.nunique(dropna=True))
        info = {"name": c, "num": bool(isnum), "missing": int(s.isna().sum()), "unique": nun, "const": nun <= 1}
        if isnum:
            info["cat"] = bool(nun <= 8 and n >= 2 * nun and np.allclose(s.dropna() % 1, 0))
            info["mono"] = bool(n > 2 and s.notna().all() and s.is_unique and s.is_monotonic_increasing)
            if len(s.dropna()):
                info["min"] = float(s.min())
                info["max"] = float(s.max())
                info["mean"] = float(s.mean())
        else:
            info["cat"] = bool(nun <= 30)
        if info["cat"]:
            info["levels"] = [str(v) for v in pd.unique(s.dropna())[:30]]
        cols.append(info)
    head = df.head(8).to_html(index=False, border=0, na_rep="", classes="sk-df",
                              float_format=lambda v: f"{v:.5g}")
    return json.dumps({"n": n, "cols": cols, "head": head})


def _colour(rng, n, beta):
    """Noise with power ~ 1/f^beta (0 white, 1 pink, 2 brown), unit variance."""
    f = np.fft.rfftfreq(n)
    f[0] = f[1]
    amp = f ** (-beta / 2)
    ph = rng.uniform(0, 2 * np.pi, len(f))
    x = np.fft.irfft(amp * np.exp(1j * ph), n)
    return (x - x.mean()) / x.std()


def sk_example(name):
    """Simulated example tables (seeded, so everyone sees the same numbers)."""
    rng = np.random.default_rng({"tea": 1, "pendulum": 2, "plants": 3, "sensor": 4, "survey": 5}.get(name, 0))
    if name == "tea":
        t = np.arange(0, 3601, 60)
        T = 21 + 64 * np.exp(-t / 900) + rng.normal(0, .4, len(t))
        d = pd.DataFrame({"time_s": t, "temp_C": T, "sigma_C": .4})
    elif name == "pendulum":
        L = np.linspace(.2, 1.2, 11)
        T = 2 * np.pi * np.sqrt(L / 9.81) + rng.normal(0, .02, len(L))
        d = pd.DataFrame({"length_m": L, "period_s": T, "sigma_s": .02})
    elif name == "plants":
        g = np.repeat(["A", "B", "C"], 12)
        mu = np.repeat([14, 15.5, 19], 12)
        h = mu + rng.normal(0, 3, 36)
        leaves = np.clip(np.round(h / 2.2 + rng.normal(0, 1.2, 36)), 1, None).astype(int)
        d = pd.DataFrame({"fertilizer": g, "height_cm": h, "leaves": leaves})
        d.loc[[7, 25], "height_cm"] = np.nan
    elif name == "sensor":
        n = 1024
        t = np.arange(n) / 100
        sig = .8 * np.sin(2 * np.pi * 5 * t)
        d = pd.DataFrame({"t_s": t, "reading": sig + .3 * rng.normal(size=n),
                          "white": _colour(rng, n, 0), "pink": _colour(rng, n, 1),
                          "brown": _colour(rng, n, 2)})
    elif name == "survey":
        dev = rng.choice(["phone", "laptop"], 120)
        p = np.where(dev == "phone", .55, .75)
        d = pd.DataFrame({"device": dev, "passed": np.where(rng.random(120) < p, "yes", "no")})
    else:
        return ""
    return d.to_csv(index=False, float_format="%.5g")


# ------------------------------------------------------------------ run
def _render(val):
    if val is None:
        return None
    if isinstance(val, pd.Series):
        val = val.to_frame()
    if isinstance(val, pd.DataFrame):
        return {"html": val.to_html(max_rows=30, max_cols=14, border=0, classes="sk-df",
                                    float_format=lambda v: f"{v:.5g}")}
    mod = type(val).__module__ or ""
    if mod.startswith("matplotlib"):
        return None
    txt = repr(val)
    return {"text": txt[:6000]}


def sk_run(code):
    """Run code in the page's namespace (like a notebook cell). Returns JSON:
    {figs: [png base64], result: {text|html} | None, error: {type, msg, line} | None}."""
    g = globals()
    out = {"figs": [], "result": None, "error": None, "stdout": "", "warnings": []}
    plt.close("all")
    buf = io.StringIO()
    try:
        tree = ast.parse(code, "<snake>")
        last = None
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            last = ast.Expression(tree.body.pop().value)
            ast.fix_missing_locations(last)
        with contextlib.redirect_stdout(buf), warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            warnings.filterwarnings("ignore", message=".*non-interactive.*")
            warnings.filterwarnings("ignore", category=FutureWarning)
            exec(compile(tree, "<snake>", "exec"), g)
            if last is not None:
                out["result"] = _render(eval(compile(last, "<snake>", "eval"), g))
        seen = []
        for w in caught:
            m = f"{w.category.__name__}: {w.message}"
            if m not in seen:
                seen.append(m)
        out["warnings"] = [m[:300] for m in seen[:4]]
    except SyntaxError as e:
        out["error"] = {"type": "SyntaxError", "msg": e.msg or "invalid syntax", "line": e.lineno}
    except Exception as e:  # noqa: BLE001
        line = None
        for fr in reversed(traceback.extract_tb(e.__traceback__)):
            if fr.filename == "<snake>":
                line = fr.lineno
                break
        msg = _short(e)
        if isinstance(e, KeyError) and len(df.columns):
            msg += "  (the columns are: " + ", ".join(map(str, df.columns)) + ")"
        out["error"] = {"type": type(e).__name__, "msg": msg, "line": line}
    out["stdout"] = buf.getvalue()[:20000]
    try:
        for num in plt.get_fignums():
            buf = io.BytesIO()
            plt.figure(num).savefig(buf, format="png", dpi=_DPI)
            out["figs"].append(base64.b64encode(buf.getvalue()).decode("ascii"))
    finally:
        plt.close("all")
    return json.dumps(out)

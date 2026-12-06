#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "matplotlib>=3.9",
#   "numpy>=2.0",
#   "pandas>=2.2",
# ]
# ///

from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
PLOT_DIR = ROOT / "plots"
TEX_DIR = PLOT_DIR / "tex"
TEX_DATA_DIR = TEX_DIR / "data"

for d in (PLOT_DIR, TEX_DIR, TEX_DATA_DIR):
    d.mkdir(parents=True, exist_ok=True)

plt.rcParams.update(
    {
        "font.family": "serif",
        "font.size": 10.5,
        "axes.titlesize": 11.5,
        "axes.labelsize": 10.5,
        "legend.fontsize": 9.5,
        "xtick.labelsize": 9.5,
        "ytick.labelsize": 9.5,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.grid": True,
        "grid.alpha": 0.28,
        "grid.linestyle": "--",
        "figure.dpi": 150,
        "savefig.bbox": "tight",
        "savefig.pad_inches": 0.08,
    }
)

COLORS = {
    "recursive": "#c0392b",
    "arena_unshared": "#d97706",
    "arena_shared": "#1d4ed8",
    "naive": "#c0392b",
    "kiselyov": "#15803d",
}

LABELS = {
    "recursive": "Rekurzív AST (Box)",
    "arena_unshared": "Aréna Flat-AST (megosztás nélkül)",
    "arena_shared": "Aréna Flat-AST (megosztással)",
    "naive": "Naiv zárójel-absztrakció",
    "kiselyov": "Kiselyov-algoritmus",
}

MARKERS = {
    "recursive": "o",
    "arena_unshared": "s",
    "arena_shared": "^",
    "naive": "o",
    "kiselyov": "^",
}

PGF_STYLES = {
    "recursive": "lexorRec",
    "arena_unshared": "lexorUnshared",
    "arena_shared": "lexorShared",
    "naive": "lexorNaive",
    "kiselyov": "lexorKiselyov",
}

PGF_COLORS = {
    "recursive": "lexorCrimson",
    "arena_unshared": "lexorAmber",
    "arena_shared": "lexorBlue",
    "naive": "lexorCrimson",
    "kiselyov": "lexorGreen",
}


def save_fig(fig: plt.Figure, stem: str) -> None:
    for ext in ("pdf", "png"):
        out = PLOT_DIR / f"{stem}.{ext}"
        fig.savefig(out, dpi=240 if ext == "png" else None)
    plt.close(fig)
    print(f"[plot] Saved {PLOT_DIR / stem}.{{pdf,png}}")


def write_tex_table(name: str, df: pd.DataFrame) -> str:
    out = TEX_DATA_DIR / f"{name}.csv"
    df.to_csv(out, index=False, float_format="%.4f")
    return f"data/{name}.csv"


def write_tex_file(name: str, content: str) -> None:
    out = TEX_DIR / f"{name}.tex"
    out.write_text(content, encoding="utf-8")
    print(f"[tex]  Saved {out}")


def write_shared_pgfplots_style() -> None:
    style_tex = r"""\providecommand{\lexorPlotDataDir}{figures/plots/tex}

\definecolor{lexorCrimson}{HTML}{C0392B}
\definecolor{lexorAmber}{HTML}{D97706}
\definecolor{lexorBlue}{HTML}{1D4ED8}
\definecolor{lexorGreen}{HTML}{15803D}
\definecolor{lexorMuted}{HTML}{6B7280}

\pgfplotsset{
  lexorBase/.style={
    grid=major,
    grid style={dashed, gray!30},
    axis lines*=left,
    tick label style={font=\footnotesize},
    label style={font=\small},
    title style={font=\small\bfseries},
    legend style={
      font=\scriptsize,
      fill=white,
      fill opacity=0.92,
      draw=gray!45,
      rounded corners=2pt,
      cells={anchor=west},
    },
    every axis plot/.append style={line width=1.1pt, mark size=1.8pt},
  },
  lexorRec/.style={color=lexorCrimson, mark=*},
  lexorUnshared/.style={color=lexorAmber, mark=square*},
  lexorShared/.style={color=lexorBlue, mark=triangle*},
  lexorNaive/.style={color=lexorCrimson, mark=*},
  lexorKiselyov/.style={color=lexorGreen, mark=triangle*},
  lexorBand/.style={draw=none, forget plot},
}
"""
    write_tex_file("plot_style", style_tex)


def pgf_series_band_block(
    csv_rel: str,
    key: str,
    label: str,
    path_prefix: str,
    with_band: bool = True,
) -> str:
    style = PGF_STYLES[key]
    color = PGF_COLORS[key]
    lines = [
        rf"  \addplot[{style}] table[x=x, y=med, col sep=comma] {{\lexorPlotDataDir/{csv_rel}}};",
        rf"  \addlegendentry{{{label}}}",
    ]
    if with_band:
        lines.extend(
            [
                rf"  \addplot[lexorBand, name path={path_prefix}_lo] table[x=x, y=q25, col sep=comma] {{\lexorPlotDataDir/{csv_rel}}};",
                rf"  \addplot[lexorBand, name path={path_prefix}_hi] table[x=x, y=q75, col sep=comma] {{\lexorPlotDataDir/{csv_rel}}};",
                rf"  \addplot[{color}, opacity=0.14, forget plot] fill between[of={path_prefix}_lo and {path_prefix}_hi];",
            ]
        )
    return "\n".join(lines)


def summarize_quantiles(df: pd.DataFrame, x_col: str, y_col: str) -> pd.DataFrame:
    grp = df.groupby(x_col)[y_col]
    return pd.DataFrame(
        {
            "x": grp.median().index,
            "med": grp.median().values,
            "q25": grp.quantile(0.25).values,
            "q75": grp.quantile(0.75).values,
            "mean": grp.mean().values,
        }
    )


def plot_series_band(
    ax: plt.Axes,
    stats: pd.DataFrame,
    color: str,
    label: str,
    marker: str,
    linestyle: str = "-",
) -> None:
    ax.plot(
        stats["x"],
        stats["med"],
        color=color,
        label=label,
        marker=marker,
        markersize=4.5,
        linewidth=1.8,
        linestyle=linestyle,
    )
    ax.fill_between(
        stats["x"],
        stats["q25"],
        stats["q75"],
        color=color,
        alpha=0.14,
        linewidth=0,
    )


def plot_ski_reduction() -> None:
    df = pd.read_csv(DATA_DIR / "ski_reduction_ast.csv")
    df["runtime_us"] = df["runtime_ns"] / 1_000.0
    df["peak_kb"] = df["peak_bytes"] / 1024.0
    df["total_kb"] = df["total_bytes"] / 1024.0

    term_counts = df.groupby(["size", "sample_id"])["terminated"].sum()
    valid_pairs = set(term_counts[term_counts == 3].index)
    df_term = df[df.set_index(["size", "sample_id"]).index.isin(valid_pairs)].copy()
    print(
        f"[stats] SKI reduction: {len(valid_pairs)}/{df[['size','sample_id']].drop_duplicates().shape[0]} "
        "random samples terminated across all 3 engines within budget."
    )

    engines = ["recursive", "arena_unshared", "arena_shared"]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.5, 4.0))
    peak_tex_blocks, total_tex_blocks = [], []
    for eng in engines:
        sub = df_term[df_term["engine"] == eng]
        st_peak = summarize_quantiles(sub, "size", "peak_kb")
        st_tot = summarize_quantiles(sub, "size", "total_kb")
        plot_series_band(ax1, st_peak, COLORS[eng], LABELS[eng], MARKERS[eng])
        plot_series_band(ax2, st_tot, COLORS[eng], LABELS[eng], MARKERS[eng])

        p_csv = write_tex_table(f"ast_peak_kb_{eng}", st_peak)
        t_csv = write_tex_table(f"ast_total_kb_{eng}", st_tot)
        peak_tex_blocks.append(pgf_series_band_block(p_csv, eng, LABELS[eng], f"pk_{eng}"))
        total_tex_blocks.append(pgf_series_band_block(t_csv, eng, LABELS[eng], f"tt_{eng}"))

    ax1.set_title("Csúcs memóriahasználat (medián és IQR)")
    ax1.set_xlabel("SKI-kifejezés mérete (kombinátorlevelek száma)")
    ax1.set_ylabel("Csúcs memória (KB)")
    ax1.legend(loc="upper left", frameon=True, framealpha=0.92)

    ax2.set_title("Összes lefoglalt memória (medián és IQR)")
    ax2.set_xlabel("SKI-kifejezés mérete (kombinátorlevelek száma)")
    ax2.set_ylabel("Összes allokált memória (KB)")
    ax2.legend(loc="upper left", frameon=True, framealpha=0.92)

    fig.tight_layout()
    save_fig(fig, "ast_memory_vs_size")

    write_tex_file(
        "ast_memory_vs_size",
        "\n".join(
            [
                r"\begin{tikzpicture}",
                r"\begin{groupplot}[",
                r"  group style={group size=2 by 1, horizontal sep=1.35cm},",
                r"  lexorBase,",
                r"  width=0.48\linewidth,",
                r"  height=5.6cm,",
                r"  xlabel={SKI-kifejezés mérete (kombinátorlevelek száma)},",
                r"  legend pos=north west,",
                r"]",
                r"\nextgroupplot[title={Csúcs memóriahasználat (medián és IQR)}, ylabel={Csúcs memória (KB)}]",
                *peak_tex_blocks,
                r"\nextgroupplot[title={Összes lefoglalt memória (medián és IQR)}, ylabel={Összes allokált memória (KB)}]",
                *total_tex_blocks,
                r"\end{groupplot}",
                r"\end{tikzpicture}",
            ]
        )
        + "\n",
    )

    fig, ax = plt.subplots(figsize=(6.4, 4.1))
    rt_tex_blocks = []
    for eng in engines:
        sub = df_term[df_term["engine"] == eng]
        st = summarize_quantiles(sub, "size", "runtime_us")
        plot_series_band(ax, st, COLORS[eng], LABELS[eng], MARKERS[eng])
        csv_rel = write_tex_table(f"ast_runtime_us_{eng}", st)
        rt_tex_blocks.append(pgf_series_band_block(csv_rel, eng, LABELS[eng], f"rt_{eng}"))

    ax.set_title("Redukció futási ideje a kifejezés méretének függvényében")
    ax.set_xlabel("SKI-kifejezés mérete (kombinátorlevelek száma)")
    ax.set_ylabel("Futási idő (µs, medián és IQR)")
    ax.legend(loc="upper left", frameon=True, framealpha=0.92)
    fig.tight_layout()
    save_fig(fig, "ast_runtime_vs_size")

    write_tex_file(
        "ast_runtime_vs_size",
        "\n".join(
            [
                r"\begin{tikzpicture}",
                r"\begin{axis}[",
                r"  lexorBase,",
                r"  width=0.82\linewidth,",
                r"  height=6.2cm,",
                r"  title={Redukció futási ideje a kifejezés méretének függvényében},",
                r"  xlabel={SKI-kifejezés mérete (kombinátorlevelek száma)},",
                r"  ylabel={Futási idő ($\mu\mathrm{s}$, medián és IQR)},",
                r"  legend pos=north west,",
                r"]",
                *rt_tex_blocks,
                r"\end{axis}",
                r"\end{tikzpicture}",
            ]
        )
        + "\n",
    )

    fig, ax = plt.subplots(figsize=(6.4, 4.1))
    alloc_tex_blocks = []
    for eng in engines:
        sub = df_term[df_term["engine"] == eng]
        st = summarize_quantiles(sub, "size", "alloc_count")
        st = st[st["med"] > 0].copy()
        st["q25"] = st["q25"].clip(lower=1)
        plot_series_band(ax, st, COLORS[eng], LABELS[eng], MARKERS[eng])
        csv_rel = write_tex_table(f"ast_allocs_{eng}", st)
        alloc_tex_blocks.append(pgf_series_band_block(csv_rel, eng, LABELS[eng], f"al_{eng}"))

    ax.set_yscale("log")
    ax.set_ylim(2.5, 450)
    ax.set_title("Heap-allokációk száma a redukció során")
    ax.set_xlabel("SKI-kifejezés mérete (kombinátorlevelek száma)")
    ax.set_ylabel("Allokációk száma (log skála, medián és IQR)")
    ax.legend(loc="center right", frameon=True, framealpha=0.94)
    fig.tight_layout()
    save_fig(fig, "ast_allocations_vs_size")

    write_tex_file(
        "ast_allocations_vs_size",
        "\n".join(
            [
                r"\begin{tikzpicture}",
                r"\begin{semilogyaxis}[",
                r"  lexorBase,",
                r"  width=0.82\linewidth,",
                r"  height=6.2cm,",
                r"  ymin=2.5, ymax=450,",
                r"  title={Heap-allokációk száma a redukció során},",
                r"  xlabel={SKI-kifejezés mérete (kombinátorlevelek száma)},",
                r"  ylabel={Allokációk száma (log skála, medián és IQR)},",
                r"  legend style={at={(0.98,0.44)}, anchor=east},",
                r"]",
                *alloc_tex_blocks,
                r"\end{semilogyaxis}",
                r"\end{tikzpicture}",
            ]
        )
        + "\n",
    )


def plot_arena_sharing_comparison() -> None:
    df = pd.read_csv(DATA_DIR / "arena_sharing_vs_depth.csv")
    df["runtime_us"] = df["runtime_ns"] / 1_000.0
    df["peak_kb"] = df["peak_bytes"] / 1024.0

    engines = ["arena_unshared", "arena_shared"]

    fig, ax1 = plt.subplots(figsize=(7.6, 4.4))
    ax2 = ax1.twinx()
    ax2.spines["top"].set_visible(False)
    ax2.spines["right"].set_visible(True)
    ax2.grid(False)

    mem_handles, rt_handles = [], []
    mem_tex_blocks, rt_tex_blocks = [], []

    for eng in engines:
        sub = df[df["engine"] == eng].sort_values("depth")
        short_lbl = "megosztás nélkül" if eng == "arena_unshared" else "megosztással"

        (h_mem,) = ax1.plot(
            sub["depth"],
            sub["peak_kb"],
            color=COLORS[eng],
            label=f"Aréna ({short_lbl}) — memória",
            marker=MARKERS[eng],
            markersize=5.0,
            linewidth=2.0,
            linestyle="-",
        )
        mem_handles.append(h_mem)

        (h_rt,) = ax2.plot(
            sub["depth"],
            sub["runtime_us"],
            color=COLORS[eng],
            label=f"Aréna ({short_lbl}) — idő",
            marker=MARKERS[eng],
            markersize=5.0,
            markerfacecolor="white",
            markeredgewidth=1.4,
            linewidth=1.7,
            linestyle="--",
        )
        rt_handles.append(h_rt)

        tbl_mem = pd.DataFrame({"x": sub["depth"], "med": sub["peak_kb"]})
        tbl_rt = pd.DataFrame({"x": sub["depth"], "med": sub["runtime_us"]})
        mem_csv = write_tex_table(f"sharing_peak_kb_{eng}", tbl_mem)
        rt_csv = write_tex_table(f"sharing_runtime_us_{eng}", tbl_rt)

        style = PGF_STYLES[eng]
        mem_tex_blocks.append(
            "\n".join(
                [
                    rf"  \addplot[{style}, solid] table[x=x, y=med, col sep=comma] {{\lexorPlotDataDir/{mem_csv}}}; \label{{pgf:sh_mem_{eng}}}",
                ]
            )
        )
        rt_tex_blocks.append(
            "\n".join(
                [
                    rf"  \addplot[{style}, dashed, mark options={{solid, fill=white}}] table[x=x, y=med, col sep=comma] {{\lexorPlotDataDir/{rt_csv}}};",
                    rf"  \addlegendentry{{Aréna ({short_lbl}) — idő}}",
                ]
            )
        )

    ax1.set_yscale("log")
    ax1.set_ylim(0.25, 5_000)
    ax2.set_yscale("log")
    ax2.set_ylim(0.6, 25_000)

    ax1.set_xticks(range(1, 13))
    ax1.set_title(r"Aréna részfamegosztás hatása: memória és futási idő ($\mathrm{dup}^d(1+1)$)")
    ax1.set_xlabel(r"Duplikálási mélység ($d$, $\mathrm{dup} = \mathbf{S}\,(+)\,\mathbf{I}$)")
    ax1.set_ylabel("Csúcs memória (KB, log skála - folytonos)")
    ax2.set_ylabel("Futási idő (µs, log skála - szaggatott)")

    s12 = df[(df["engine"] == "arena_shared") & (df["depth"] == 12)].iloc[0]
    u12 = df[(df["engine"] == "arena_unshared") & (df["depth"] == 12)].iloc[0]
    ax1.annotate(
        f"{int(u12['steps']):,} lépés ({int(u12['arena_nodes']):,} csúcs)".replace(",", " "),
        xy=(12, u12["peak_kb"]),
        xytext=(6.9, 1_950),
        fontsize=8.5,
        color=COLORS["arena_unshared"],
        arrowprops=dict(arrowstyle="->", color=COLORS["arena_unshared"], lw=1.0),
    )
    ax1.annotate(
        f"{int(s12['steps'])} lépés ({int(s12['arena_nodes'])} csúcs)",
        xy=(12, s12["peak_kb"]),
        xytext=(8.7, 17),
        fontsize=8.5,
        color=COLORS["arena_shared"],
        arrowprops=dict(arrowstyle="->", color=COLORS["arena_shared"], lw=1.0),
    )

    handles = [mem_handles[0], rt_handles[0], mem_handles[1], rt_handles[1]]
    labels = [h.get_label() for h in handles]
    ax1.legend(handles, labels, loc="upper left", frameon=True, framealpha=0.94, fontsize=8.8)

    fig.tight_layout()
    save_fig(fig, "arena_sharing_comparison")

    write_tex_file(
        "arena_sharing_comparison",
        "\n".join(
            [
                r"\begin{tikzpicture}",
                r"\begin{semilogyaxis}[",
                r"  lexorBase,",
                r"  axis y line*=left,",
                r"  width=0.86\linewidth,",
                r"  height=6.6cm,",
                r"  ymin=0.25, ymax=5000,",
                r"  xtick={1,2,3,4,5,6,7,8,9,10,11,12},",
                r"  title={Aréna részfamegosztás hatása: memória és futási idő ($\mathrm{dup}^d(1+1)$)},",
                r"  xlabel={Duplikálási mélység ($d$, $\mathrm{dup} = \mathbf{S}\,(+)\,\mathbf{I}$)},",
                r"  ylabel={Csúcs memória (KB, log skála — folytonos)},",
                r"]",
                *mem_tex_blocks,
                r"\end{semilogyaxis}",
                r"\begin{semilogyaxis}[",
                r"  lexorBase,",
                r"  grid=none,",
                r"  axis y line*=right,",
                r"  axis x line=none,",
                r"  width=0.86\linewidth,",
                r"  height=6.6cm,",
                r"  ymin=0.6, ymax=25000,",
                r"  ylabel={Futási idő ($\mu\mathrm{s}$, log skála — szaggatott)},",
                r"  legend pos=north west,",
                r"]",
                r"  \addlegendimage{/pgfplots/refstyle=pgf:sh_mem_arena_unshared}\addlegendentry{Aréna (megosztás nélkül) — memória}",
                r"  \addlegendimage{/pgfplots/refstyle=pgf:sh_mem_arena_shared}\addlegendentry{Aréna (megosztással) — memória}",
                *rt_tex_blocks,
                r"\end{semilogyaxis}",
                r"\end{tikzpicture}",
            ]
        )
        + "\n",
    )


def plot_lambda_to_ski() -> None:
    df = pd.read_csv(DATA_DIR / "lambda_to_ski_by_size.csv")
    df["runtime_us"] = df["runtime_ns"] / 1_000.0
    df["ski_leaves_vis"] = np.where(df["exceeded_limit"] == 1, 100_000, df["ski_leaves"])

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10.5, 4.1))
    sz_tex_blocks, rt_tex_blocks = [], []
    for alg in ["naive", "kiselyov"]:
        sub = df[df["algorithm"] == alg]
        st_sz = summarize_quantiles(sub, "target_size", "ski_leaves_vis")
        st_rt = summarize_quantiles(sub, "target_size", "runtime_us")
        plot_series_band(ax1, st_sz, COLORS[alg], LABELS[alg], MARKERS[alg])
        plot_series_band(ax2, st_rt, COLORS[alg], LABELS[alg], MARKERS[alg])

        sz_csv = write_tex_table(f"lam_to_ski_leaves_{alg}", st_sz)
        rt_csv = write_tex_table(f"lam_to_ski_time_{alg}", st_rt)
        sz_tex_blocks.append(pgf_series_band_block(sz_csv, alg, LABELS[alg], f"lsz_{alg}"))
        rt_tex_blocks.append(pgf_series_band_block(rt_csv, alg, LABELS[alg], f"lrt_{alg}"))

    ax1.set_yscale("log")
    if (df["exceeded_limit"] == 1).any():
        ax1.axhline(100_000, color="#6b7280", linestyle=":", linewidth=1.1, label="Naiv csúcsszám-korlát (100 000)")
    ax1.set_title(r"$\lambda \rightarrow \mathrm{SKI}$ kimeneti kombinátorszám")
    ax1.set_xlabel(r"Zárt $\lambda$-kifejezés mérete (AST-csúcsok száma)")
    ax1.set_ylabel("Generált kombinátorlevelek (log skála)")
    ax1.legend(loc="upper left", frameon=True, framealpha=0.92)

    ax2.set_yscale("log")
    ax2.set_title(r"$\lambda \rightarrow \mathrm{SKI}$ fordítási idő")
    ax2.set_xlabel(r"Zárt $\lambda$-kifejezés mérete (AST-csúcsok száma)")
    ax2.set_ylabel("Futási idő (µs, log skála)")
    ax2.legend(loc="upper left", frameon=True, framealpha=0.92)

    fig.tight_layout()
    save_fig(fig, "lambda_to_ski_vs_size")

    write_tex_file(
        "lambda_to_ski_vs_size",
        "\n".join(
            [
                r"\begin{tikzpicture}",
                r"\begin{groupplot}[",
                r"  group style={group size=2 by 1, horizontal sep=1.45cm},",
                r"  lexorBase,",
                r"  ymode=log,",
                r"  width=0.48\linewidth,",
                r"  height=5.8cm,",
                r"  xlabel={Zárt $\lambda$-kifejezés mérete (AST-csúcsok száma)},",
                r"  legend pos=north west,",
                r"]",
                r"\nextgroupplot[title={$\lambda \rightarrow \mathrm{SKI}$ kimeneti kombinátorszám}, ylabel={Generált kombinátorlevelek (log skála)}]",
                *sz_tex_blocks,
                r"\nextgroupplot[title={$\lambda \rightarrow \mathrm{SKI}$ fordítási idő}, ylabel={Futási idő ($\mu\mathrm{s}$, log skála)}]",
                *rt_tex_blocks,
                r"\end{groupplot}",
                r"\end{tikzpicture}",
            ]
        )
        + "\n",
    )

    dfd = pd.read_csv(DATA_DIR / "lambda_to_ski_by_depth.csv")
    dfd["ski_leaves_vis"] = np.where(dfd["exceeded_limit"] == 1, 100_000, dfd["ski_leaves"])

    fig, ax = plt.subplots(figsize=(6.4, 4.1))
    dep_tex_blocks = []
    for alg in ["naive", "kiselyov"]:
        sub = dfd[dfd["algorithm"] == alg]
        st = summarize_quantiles(sub, "depth", "ski_leaves_vis")
        plot_series_band(ax, st, COLORS[alg], LABELS[alg], MARKERS[alg])
        csv_rel = write_tex_table(f"lam_to_ski_depth_{alg}", st)
        dep_tex_blocks.append(pgf_series_band_block(csv_rel, alg, LABELS[alg], f"ldp_{alg}"))

    ax.set_yscale("log")
    ax.set_xticks(range(1, 9))
    ax.axhline(100_000, color="#6b7280", linestyle=":", linewidth=1.1, label="Naiv csúcsszám-korlát (100 000)")
    ax.set_title(r"$\lambda \rightarrow \mathrm{SKI}$ méretnövekedés a beágyazási mélység függvényében")
    ax.set_xlabel(r"$\lambda$-beágyazási mélység ($k$)")
    ax.set_ylabel("Generált kombinátorlevelek (log skála, medián és IQR)")
    ax.legend(loc="upper left", frameon=True, framealpha=0.92)

    fig.tight_layout()
    save_fig(fig, "lambda_to_ski_vs_depth")

    write_tex_file(
        "lambda_to_ski_vs_depth",
        "\n".join(
            [
                r"\begin{tikzpicture}",
                r"\begin{semilogyaxis}[",
                r"  lexorBase,",
                r"  width=0.82\linewidth,",
                r"  height=6.2cm,",
                r"  xtick={1,2,3,4,5,6,7,8},",
                r"  title={$\lambda \rightarrow \mathrm{SKI}$ méretnövekedés a beágyazási mélység függvényében},",
                r"  xlabel={$\lambda$-beágyazási mélység ($k$)},",
                r"  ylabel={Generált kombinátorlevelek (log skála, medián és IQR)},",
                r"  legend pos=north west,",
                r"]",
                *dep_tex_blocks,
                r"  \addplot[lexorMuted, dotted, line width=0.9pt, domain=1:8] {100000};",
                r"  \addlegendentry{Naiv csúcsszám-korlát (100 000)}",
                r"\end{semilogyaxis}",
                r"\end{tikzpicture}",
            ]
        )
        + "\n",
    )


def main() -> None:
    write_shared_pgfplots_style()
    plot_ski_reduction()
    plot_arena_sharing_comparison()
    plot_lambda_to_ski()


if __name__ == "__main__":
    main()

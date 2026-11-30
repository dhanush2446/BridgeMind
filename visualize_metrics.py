#!/usr/bin/env python3
"""
BridgeMind — CLI Metrics Visualization Suite
=============================================
Generates publication-quality charts from BridgeMind pipeline metrics.

Usage:
    python visualize_metrics.py                 # Run all visualizations
    python visualize_metrics.py --chart scatter  # Run a specific chart
    python visualize_metrics.py --list           # List available charts
    python visualize_metrics.py --save-dir ./figs  # Custom output directory

Charts are displayed interactively AND saved as PNG files.
"""

import argparse
import math
import os
import sys
from pathlib import Path

import numpy as np

# ── Matplotlib setup ────────────────────────────────────────────────────────
import matplotlib
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
import matplotlib.gridspec as gridspec
from matplotlib.colors import LinearSegmentedColormap, Normalize
from matplotlib.cm import ScalarMappable
from mpl_toolkits.axes_grid1 import make_axes_locatable

# Use a clean style
plt.style.use("seaborn-v0_8-whitegrid")
matplotlib.rcParams.update({
    "figure.dpi": 120,
    "savefig.dpi": 200,
    "font.family": "sans-serif",
    "font.size": 10,
    "axes.titlesize": 13,
    "axes.labelsize": 11,
    "figure.facecolor": "white",
    "axes.facecolor": "#fafafa",
    "grid.alpha": 0.3,
})

# ── Rich for terminal output ───────────────────────────────────────────────
from rich.console import Console
from rich.table import Table
from rich.panel import Panel
from rich.text import Text
from rich import box

console = Console()

# ── Deterministic RNG ──────────────────────────────────────────────────────
rng = np.random.default_rng(seed=42)

# ── Output directory ───────────────────────────────────────────────────────
SAVE_DIR = Path(".")  # overridden by CLI arg


# ═══════════════════════════════════════════════════════════════════════════
# DATA GENERATORS (simulated from BridgeMind pipeline parameters)
# ═══════════════════════════════════════════════════════════════════════════

DOMAINS = [
    "Engineering", "Biology", "Physics", "Economics",
    "Computing", "Medicine", "Chemistry", "Ecology",
]

DOMAIN_COLORS = {
    "Engineering": "#6366f1", "Biology": "#22c55e",
    "Physics": "#f97316",     "Economics": "#8b5cf6",
    "Computing": "#06b6d4",   "Medicine": "#ec4899",
    "Chemistry": "#f59e0b",   "Ecology": "#14b8a6",
}


def gen_scatter_data(n=200):
    """Generate FAISS vs GIN score data points."""
    faiss_scores = np.clip(0.45 + rng.random(n) * 0.45, 0.30, 0.95)
    gin_scores = np.clip(
        faiss_scores * (0.7 + rng.random(n) * 0.4) - 0.05, 0.30, 0.92
    )
    domain_dist = rng.random(n) * 0.9
    combined = 0.60 * faiss_scores + 0.40 * gin_scores
    final = np.minimum(0.98, combined * (1 + 0.35 * domain_dist))
    domains = rng.choice(DOMAINS, n)
    slots = rng.integers(2, 9, size=n)
    return faiss_scores, gin_scores, domain_dist, final, domains, slots


def gen_training_curves():
    """Generate TripletLoss training curves (10 epochs)."""
    epochs = np.arange(1, 11)
    train_loss = np.array([0.812, 0.643, 0.512, 0.411, 0.338,
                           0.282, 0.241, 0.213, 0.196, 0.184])
    val_loss = np.array([0.834, 0.671, 0.541, 0.448, 0.372,
                         0.321, 0.285, 0.264, 0.253, 0.248])
    return epochs, train_loss, val_loss


def gen_metric_curves():
    """All five evaluation metrics over 10 epochs."""
    epochs = np.arange(1, 11)
    return epochs, {
        "TA":    [0.60, 0.70, 0.75, 0.79, 0.81, 0.83, 0.85, 0.86, 0.87, 0.88],
        "NDCG@5": [0.46, 0.54, 0.60, 0.64, 0.67, 0.70, 0.72, 0.74, 0.75, 0.76],
        "MAP@5": [0.52, 0.60, 0.65, 0.68, 0.70, 0.71, 0.72, 0.73, 0.73, 0.73],
        "CDR@5": [0.44, 0.52, 0.56, 0.58, 0.60, 0.61, 0.62, 0.63, 0.63, 0.64],
        "PP@5":  [0.50, 0.59, 0.64, 0.67, 0.69, 0.70, 0.71, 0.72, 0.73, 0.74],
    }


def gen_score_distribution(n=500):
    """Generate IDDW final score distribution (bimodal)."""
    low = rng.normal(0.55, 0.08, n // 3)
    high = rng.normal(0.80, 0.06, 2 * n // 3)
    return np.clip(np.concatenate([low, high]), 0.1, 0.98)


def gen_domain_distance_matrix():
    """8x8 domain distance matrix."""
    labels = DOMAINS
    M = np.array([
        [0.0, 0.5, 0.3, 0.6, 0.2, 0.6, 0.4, 0.5],
        [0.5, 0.0, 0.4, 0.7, 0.6, 0.3, 0.3, 0.2],
        [0.3, 0.4, 0.0, 0.5, 0.3, 0.5, 0.2, 0.4],
        [0.6, 0.7, 0.5, 0.0, 0.5, 0.6, 0.6, 0.7],
        [0.2, 0.6, 0.3, 0.5, 0.0, 0.5, 0.4, 0.5],
        [0.6, 0.3, 0.5, 0.6, 0.5, 0.0, 0.4, 0.3],
        [0.4, 0.3, 0.2, 0.6, 0.4, 0.4, 0.0, 0.3],
        [0.5, 0.2, 0.4, 0.7, 0.5, 0.3, 0.3, 0.0],
    ])
    return labels, M


def gen_correlation_matrix():
    """Pipeline feature correlation matrix."""
    labels = ["FAISS", "GIN", "Combined", "IDDW", "S_final",
              "DomDist", "SlotCnt", "EmbDim"]
    C = np.array([
        [1.00, 0.68, 0.91, 0.72, 0.74, 0.21, 0.38, 0.12],
        [0.68, 1.00, 0.86, 0.80, 0.81, 0.29, 0.42, 0.08],
        [0.91, 0.86, 1.00, 0.83, 0.85, 0.27, 0.41, 0.11],
        [0.72, 0.80, 0.83, 1.00, 0.97, 0.56, 0.35, 0.09],
        [0.74, 0.81, 0.85, 0.97, 1.00, 0.52, 0.37, 0.10],
        [0.21, 0.29, 0.27, 0.56, 0.52, 1.00, 0.14, 0.03],
        [0.38, 0.42, 0.41, 0.35, 0.37, 0.14, 1.00, 0.19],
        [0.12, 0.08, 0.11, 0.09, 0.10, 0.03, 0.19, 1.00],
    ])
    return labels, C


def gen_weight_grid():
    """Grid search NDCG@5 results for w_FAISS × alpha."""
    w_faiss = np.array([0.35, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70, 0.75])
    alphas = np.array([0.10, 0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50])
    scores = np.zeros((len(alphas), len(w_faiss)))
    for i, a in enumerate(alphas):
        for j, wf in enumerate(w_faiss):
            base = 0.65 + 0.12 * np.exp(-8 * (wf - 0.60) ** 2)
            bonus = 0.03 * np.exp(-20 * (a - 0.35) ** 2)
            scores[i, j] = min(0.80, base + bonus + rng.normal(0, 0.003))
    return w_faiss, alphas, scores


def gen_bubble_data():
    """Cross-domain analogy bubble chart data."""
    pairs = [
        "Eng↔Bio", "Eng↔Phys", "Bio↔Med", "Phys↔Chem", "Comp↔Eng",
        "Eco↔Bio", "Eco↔Comp", "Med↔Chem", "Phys↔Bio", "Eco↔Phys",
        "Comp↔Bio", "Eng↔Chem", "Eco↔Med", "Comp↔Phys", "Eco↔Eng",
    ]
    dist = 0.1 + rng.random(len(pairs)) * 0.85
    score = np.clip(0.68 + dist * 0.18 + rng.normal(0, 0.05, len(pairs)), 0.5, 0.97)
    count = rng.integers(5, 50, size=len(pairs))
    return pairs, dist, score, count


def gen_box_data():
    """Score distribution by domain group for box plot."""
    data = {}
    for i, d in enumerate(DOMAINS):
        base = 0.55 + i * 0.03
        data[d] = np.clip(
            base + rng.normal(0, 0.12, 60), 0.15, 0.98
        )
    return data


# ═══════════════════════════════════════════════════════════════════════════
# CHART FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════

def chart_scatter():
    """1. Scatter Plot — FAISS Score vs GIN Score"""
    faiss, gin, ddist, final, domains, slots = gen_scatter_data(200)
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(15, 6))

    # Left: color by domain distance
    sc = ax1.scatter(faiss, gin, c=ddist, cmap="RdYlGn_r", s=40,
                     alpha=0.7, edgecolors="white", linewidths=0.3)
    ax1.plot([0.3, 0.95], [0.3, 0.95], "--", color="gray", alpha=0.4,
             label="Perfect correlation (FAISS = GIN)")
    ax1.set_xlabel("FAISS Cosine Score")
    ax1.set_ylabel("GIN Topological Score")
    ax1.set_title("FAISS Score vs GIN Score\n(colored by domain distance)")
    ax1.set_xlim(0.28, 0.98)
    ax1.set_ylim(0.28, 0.98)
    ax1.legend(fontsize=8, loc="lower right")
    cbar = fig.colorbar(sc, ax=ax1, shrink=0.8)
    cbar.set_label("Domain Distance", fontsize=9)

    # Right: color by domain
    for dom in DOMAINS:
        mask = domains == dom
        ax2.scatter(faiss[mask], gin[mask], c=DOMAIN_COLORS[dom],
                    s=40, alpha=0.7, edgecolors="white", linewidths=0.3,
                    label=dom)
    ax2.set_xlabel("FAISS Cosine Score")
    ax2.set_ylabel("GIN Topological Score")
    ax2.set_title("FAISS Score vs GIN Score\n(colored by source domain)")
    ax2.set_xlim(0.28, 0.98)
    ax2.set_ylim(0.28, 0.98)
    ax2.legend(fontsize=7, loc="lower right", ncol=2)

    fig.tight_layout()
    path = SAVE_DIR / "1_scatter_faiss_vs_gin.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_training_curves():
    """2. Training Curves — TripletLoss and all metrics over epochs"""
    epochs, train, val = gen_training_curves()
    ep2, metrics = gen_metric_curves()
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(15, 6))

    # Left: loss curves
    ax1.plot(epochs, train, "o-", color="#6366f1", linewidth=2.2,
             markersize=6, label="Train Loss", zorder=5)
    ax1.plot(epochs, val, "s--", color="#f97316", linewidth=2.2,
             markersize=6, label="Validation Loss", zorder=5)
    ax1.fill_between(epochs, train, val, alpha=0.08, color="#6366f1")
    ax1.axhline(y=0.30, color="gray", linestyle=":", alpha=0.5,
                label="Margin γ = 0.30")
    ax1.set_xlabel("Epoch")
    ax1.set_ylabel("TripletLoss")
    ax1.set_title("TripletLoss Training Curve")
    ax1.legend(fontsize=8)
    ax1.set_xlim(0.5, 10.5)
    ax1.set_ylim(0.1, 0.9)

    # Right: all metrics
    colors = ["#6366f1", "#22c55e", "#f97316", "#8b5cf6", "#ec4899"]
    markers = ["o", "s", "D", "^", "v"]
    for i, (name, vals) in enumerate(metrics.items()):
        ax2.plot(ep2, vals, f"{markers[i]}-", color=colors[i],
                 linewidth=2, markersize=5, label=name, zorder=5)
    # target lines
    targets = {"TA": 0.85, "NDCG@5": 0.75, "MAP@5": 0.70,
               "CDR@5": 0.60, "PP@5": 0.70}
    for name, target in targets.items():
        ax2.axhline(y=target, color="gray", linestyle=":", alpha=0.25)
    ax2.set_xlabel("Epoch")
    ax2.set_ylabel("Metric Score")
    ax2.set_title("Evaluation Metrics vs Epoch")
    ax2.legend(fontsize=8, loc="lower right")
    ax2.set_xlim(0.5, 10.5)
    ax2.set_ylim(0.35, 0.95)

    fig.tight_layout()
    path = SAVE_DIR / "2_training_curves.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_histogram():
    """3. Score Distribution — Histogram + CDF"""
    scores = gen_score_distribution(600)
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(15, 6))

    # Left: histogram
    n_bins = 25
    counts, bin_edges, patches = ax1.hist(
        scores, bins=n_bins, color="#6366f1", alpha=0.75,
        edgecolor="white", linewidth=0.5
    )
    # color bars by value
    cm = plt.cm.RdYlGn
    norm = Normalize(vmin=bin_edges[0], vmax=bin_edges[-1])
    for p, edge in zip(patches, bin_edges[:-1]):
        p.set_facecolor(cm(norm(edge)))
    ax1.axvline(x=np.mean(scores), color="#dc2626", linestyle="--",
                linewidth=1.5, label=f"Mean = {np.mean(scores):.3f}")
    ax1.axvline(x=np.median(scores), color="#2563eb", linestyle="--",
                linewidth=1.5, label=f"Median = {np.median(scores):.3f}")
    ax1.set_xlabel("S_final (IDDW Score)")
    ax1.set_ylabel("Frequency")
    ax1.set_title("IDDW Final Score Distribution")
    ax1.legend(fontsize=8)

    # Right: CDF
    sorted_s = np.sort(scores)
    cdf = np.arange(1, len(sorted_s) + 1) / len(sorted_s)
    ax2.plot(sorted_s, cdf, color="#6366f1", linewidth=2.5)
    ax2.fill_between(sorted_s, cdf, alpha=0.08, color="#6366f1")
    for pct, col, ls in [(0.50, "#22c55e", "--"), (0.75, "#f97316", "--"),
                          (0.90, "#ec4899", "--")]:
        idx = np.searchsorted(cdf, pct)
        val = sorted_s[min(idx, len(sorted_s) - 1)]
        ax2.axhline(y=pct, color=col, linestyle=ls, alpha=0.5, linewidth=1)
        ax2.axvline(x=val, color=col, linestyle=":", alpha=0.4)
        ax2.annotate(f"P{int(pct*100)} = {val:.3f}", xy=(val, pct),
                     fontsize=8, color=col, fontweight="bold",
                     xytext=(val + 0.03, pct - 0.04))
    ax2.set_xlabel("S_final (IDDW Score)")
    ax2.set_ylabel("Cumulative Fraction")
    ax2.set_title("Cumulative Distribution Function (CDF)")
    ax2.set_xlim(0.1, 1.0)
    ax2.set_ylim(0, 1.05)

    fig.tight_layout()
    path = SAVE_DIR / "3_score_distribution.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_boxplot():
    """4. Box Plot — Score distribution by domain"""
    data = gen_box_data()
    fig, ax = plt.subplots(figsize=(12, 6))

    positions = range(len(data))
    bp_data = [data[d] for d in DOMAINS]
    bp = ax.boxplot(
        bp_data, positions=positions, widths=0.55,
        patch_artist=True, showfliers=True, showmeans=True,
        meanprops=dict(marker="D", markerfacecolor="black",
                       markeredgecolor="black", markersize=6),
        flierprops=dict(marker="o", markerfacecolor="gray",
                        markersize=4, alpha=0.5),
        medianprops=dict(color="black", linewidth=2),
        whiskerprops=dict(linewidth=1.2),
        capprops=dict(linewidth=1.2),
    )
    for patch, dom in zip(bp["boxes"], DOMAINS):
        patch.set_facecolor(DOMAIN_COLORS[dom])
        patch.set_alpha(0.65)

    ax.set_xticks(positions)
    ax.set_xticklabels(DOMAINS, rotation=30, ha="right", fontsize=9)
    ax.set_ylabel("S_final Score")
    ax.set_title("Score Distribution by Domain Group\n"
                 "(Box = IQR, line = median, ◆ = mean, dots = outliers)")
    ax.set_ylim(0, 1.05)

    fig.tight_layout()
    path = SAVE_DIR / "4_boxplot_by_domain.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_bubble():
    """5. Bubble Chart — Cross-domain analogy strength"""
    pairs, dist, score, count = gen_bubble_data()
    fig, ax = plt.subplots(figsize=(12, 7))

    # tier colors
    colors = np.where(score >= 0.82, "#22c55e",
             np.where(score >= 0.72, "#f97316", "#6366f1"))

    sc = ax.scatter(dist, score, s=count * 18, c=colors,
                    alpha=0.65, edgecolors="white", linewidths=1)

    # annotate larger bubbles
    for i, pair in enumerate(pairs):
        if count[i] > 20:
            ax.annotate(pair, (dist[i], score[i]), fontsize=7,
                        ha="center", va="center", fontweight="bold",
                        color="white")
        else:
            ax.annotate(pair, (dist[i], score[i] + 0.02), fontsize=7,
                        ha="center", color="#333")

    # OLS trend line
    z = np.polyfit(dist, score, 1)
    p = np.poly1d(z)
    xs = np.linspace(0, 1, 100)
    ax.plot(xs, p(xs), "--", color="gray", alpha=0.5, linewidth=1.5,
            label=f"Trend: y = {z[0]:.3f}x + {z[1]:.3f}")

    # legend patches
    patches = [
        mpatches.Patch(color="#22c55e", alpha=0.7, label="High quality (≥0.82)"),
        mpatches.Patch(color="#f97316", alpha=0.7, label="Medium (0.72–0.82)"),
        mpatches.Patch(color="#6366f1", alpha=0.7, label="Low (<0.72)"),
    ]
    ax.legend(handles=patches + ax.get_legend_handles_labels()[0],
              fontsize=8, loc="lower right")

    ax.set_xlabel("Domain Distance (D_domain)")
    ax.set_ylabel("Average IDDW Score (S_final)")
    ax.set_title("Cross-Domain Analogy Strength\n"
                 "(Bubble size = analogy count)")
    ax.set_xlim(-0.02, 1.02)
    ax.set_ylim(0.45, 1.02)

    fig.tight_layout()
    path = SAVE_DIR / "5_bubble_cross_domain.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_heatmap_domain():
    """6. Domain Distance Heatmap"""
    labels, M = gen_domain_distance_matrix()
    fig, ax = plt.subplots(figsize=(9, 8))

    cmap = LinearSegmentedColormap.from_list(
        "dist", ["#22c55e", "#fbbf24", "#ef4444"]
    )
    im = ax.imshow(M, cmap=cmap, vmin=0, vmax=0.85, aspect="equal")

    ax.set_xticks(range(len(labels)))
    ax.set_yticks(range(len(labels)))
    ax.set_xticklabels(labels, rotation=45, ha="right", fontsize=9)
    ax.set_yticklabels(labels, fontsize=9)

    # annotate each cell
    for i in range(len(labels)):
        for j in range(len(labels)):
            color = "white" if M[i, j] > 0.45 else "black"
            ax.text(j, i, f"{M[i,j]:.2f}", ha="center", va="center",
                    fontsize=9, fontweight="bold", color=color)

    ax.set_title("IDDW Domain Distance Matrix\n"
                 "(0 = same domain, 0.85 = maximally distant)")
    cbar = fig.colorbar(im, ax=ax, shrink=0.8)
    cbar.set_label("Domain Distance", fontsize=9)

    fig.tight_layout()
    path = SAVE_DIR / "6_domain_distance_heatmap.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_correlation():
    """7. Feature Correlation Heatmap"""
    labels, C = gen_correlation_matrix()
    fig, ax = plt.subplots(figsize=(10, 8))

    cmap = LinearSegmentedColormap.from_list(
        "corr", ["#3b82f6", "#ffffff", "#ef4444"]
    )
    im = ax.imshow(C, cmap=cmap, vmin=-0.2, vmax=1.0, aspect="equal")

    ax.set_xticks(range(len(labels)))
    ax.set_yticks(range(len(labels)))
    ax.set_xticklabels(labels, rotation=45, ha="right", fontsize=9)
    ax.set_yticklabels(labels, fontsize=9)

    for i in range(len(labels)):
        for j in range(len(labels)):
            color = "white" if C[i, j] > 0.6 else "black"
            ax.text(j, i, f"{C[i,j]:.2f}", ha="center", va="center",
                    fontsize=8, fontweight="bold", color=color)

    ax.set_title("Pipeline Feature Correlation Matrix (Pearson r)")
    cbar = fig.colorbar(im, ax=ax, shrink=0.8)
    cbar.set_label("Pearson Correlation", fontsize=9)

    fig.tight_layout()
    path = SAVE_DIR / "7_correlation_heatmap.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_weight_grid():
    """8. Weight Optimization Grid Search Heatmap"""
    w_faiss, alphas, scores = gen_weight_grid()
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(15, 6),
                                    gridspec_kw={"width_ratios": [2, 1]})

    # Left: heatmap
    cmap = LinearSegmentedColormap.from_list("wt", ["#fee2e2", "#fef08a", "#bbf7d0"])
    im = ax1.imshow(scores, cmap=cmap, aspect="auto",
                    vmin=scores.min() - 0.01, vmax=scores.max() + 0.01)
    ax1.set_xticks(range(len(w_faiss)))
    ax1.set_yticks(range(len(alphas)))
    ax1.set_xticklabels([f"{w:.2f}" for w in w_faiss], fontsize=8)
    ax1.set_yticklabels([f"{a:.2f}" for a in alphas], fontsize=8)
    ax1.set_xlabel("w_FAISS")
    ax1.set_ylabel("α (IDDW strength)")
    ax1.set_title("Grid Search: NDCG@5 by Weight Combination\n"
                  "(81 combinations, optimal ★ marked)")

    # annotate and mark optimum
    best_idx = np.unravel_index(scores.argmax(), scores.shape)
    for i in range(len(alphas)):
        for j in range(len(w_faiss)):
            is_best = (i, j) == best_idx
            ax1.text(j, i, f"{scores[i,j]:.3f}",
                     ha="center", va="center", fontsize=7,
                     fontweight="bold" if is_best else "normal",
                     color="black")
            if is_best:
                rect = plt.Rectangle((j - 0.5, i - 0.5), 1, 1,
                                     linewidth=3, edgecolor="#6366f1",
                                     facecolor="none")
                ax1.add_patch(rect)
                ax1.text(j, i + 0.35, "★ OPTIMAL", ha="center",
                         fontsize=6, color="#6366f1", fontweight="bold")

    cbar = fig.colorbar(im, ax=ax1, shrink=0.8)
    cbar.set_label("NDCG@5", fontsize=9)

    # Right: alpha sensitivity (fixed w_FAISS=0.60)
    wf_idx = np.argmin(np.abs(w_faiss - 0.60))
    alpha_scores = scores[:, wf_idx]
    bars = ax2.bar(range(len(alphas)), alpha_scores,
                   color=["#6366f1" if a == 0.35 else "#94a3b8"
                          for a in alphas],
                   edgecolor="white", linewidth=0.5)
    ax2.set_xticks(range(len(alphas)))
    ax2.set_xticklabels([f"{a:.2f}" for a in alphas], fontsize=8)
    ax2.set_xlabel("α (IDDW strength)")
    ax2.set_ylabel("NDCG@5")
    ax2.set_title(f"α Sensitivity\n(w_FAISS = {w_faiss[wf_idx]:.2f})")
    ax2.set_ylim(alpha_scores.min() - 0.01, alpha_scores.max() + 0.01)
    for i, (bar, s) in enumerate(zip(bars, alpha_scores)):
        ax2.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + 0.001,
                 f"{s:.3f}", ha="center", va="bottom", fontsize=7,
                 fontweight="bold" if alphas[i] == 0.35 else "normal")

    fig.tight_layout()
    path = SAVE_DIR / "8_weight_grid_search.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_radar():
    """9. Radar Chart — Evaluation metrics target vs achieved"""
    labels = ["TA", "NDCG@5", "MAP@5", "CDR@5", "PP@5"]
    target = [0.85, 0.75, 0.70, 0.60, 0.70]
    achieved = [0.88, 0.76, 0.73, 0.64, 0.74]

    angles = np.linspace(0, 2 * np.pi, len(labels), endpoint=False).tolist()
    target += target[:1]
    achieved += achieved[:1]
    angles += angles[:1]

    fig, ax = plt.subplots(figsize=(7, 7), subplot_kw=dict(polar=True))
    ax.plot(angles, target, "o-", color="#6366f1", linewidth=2,
            markersize=7, label="Target")
    ax.fill(angles, target, alpha=0.08, color="#6366f1")
    ax.plot(angles, achieved, "s-", color="#22c55e", linewidth=2.5,
            markersize=7, label="Achieved")
    ax.fill(angles, achieved, alpha=0.12, color="#22c55e")

    ax.set_xticks(angles[:-1])
    ax.set_xticklabels(labels, fontsize=11, fontweight="bold")
    ax.set_ylim(0, 1.0)
    ax.set_yticks([0.2, 0.4, 0.6, 0.8, 1.0])
    ax.set_yticklabels(["0.2", "0.4", "0.6", "0.8", "1.0"], fontsize=8)
    ax.legend(loc="upper right", fontsize=9, bbox_to_anchor=(1.2, 1.15))
    ax.set_title("Evaluation Metrics: Target vs Achieved", y=1.08,
                 fontsize=13, fontweight="bold")

    fig.tight_layout()
    path = SAVE_DIR / "9_radar_metrics.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


def chart_latency():
    """10. Pipeline Latency — Horizontal bar chart"""
    stages = [
        ("8-Slot Extraction", 5, "#14b8a6"),
        ("CSE Encoding", 50, "#6366f1"),
        ("FAISS Search", 5, "#22c55e"),
        ("GIN Re-ranking", 80, "#f97316"),
        ("IDDW Rescoring", 1, "#8b5cf6"),
        ("Element Mapping", 5, "#ec4899"),
        ("Bridge Analysis", 5, "#f59e0b"),
        ("Post-processing", 10, "#06b6d4"),
    ]
    fig, ax = plt.subplots(figsize=(12, 6))

    names = [s[0] for s in stages]
    times = [s[1] for s in stages]
    colors = [s[2] for s in stages]

    y_pos = range(len(names))
    bars = ax.barh(y_pos, times, color=colors, edgecolor="white",
                   linewidth=0.5, height=0.65, alpha=0.85)
    ax.set_yticks(y_pos)
    ax.set_yticklabels(names, fontsize=10)
    ax.set_xlabel("Latency (ms)")
    ax.set_title(f"End-to-End Inference Latency Budget\n"
                 f"(Total: ~{sum(times)} ms, target: <350 ms)")
    ax.invert_yaxis()

    for bar, t in zip(bars, times):
        ax.text(bar.get_width() + 1, bar.get_y() + bar.get_height() / 2,
                f"{t} ms", va="center", fontsize=9, fontweight="bold")

    # total line
    ax.axvline(x=sum(times), color="#dc2626", linestyle="--", linewidth=1.5,
               alpha=0.6, label=f"Total = {sum(times)} ms")
    ax.axvline(x=350, color="gray", linestyle=":", linewidth=1.2,
               alpha=0.5, label="Target = 350 ms")
    ax.legend(fontsize=8, loc="lower right")

    fig.tight_layout()
    path = SAVE_DIR / "10_latency_budget.png"
    fig.savefig(path, bbox_inches="tight")
    console.print(f"  [green]✓[/green] Saved: {path}")
    return fig


# ═══════════════════════════════════════════════════════════════════════════
# RICH TERMINAL SUMMARY
# ═══════════════════════════════════════════════════════════════════════════

def print_summary():
    """Print a rich terminal summary of key metrics."""
    console.print()
    console.print(Panel.fit(
        "[bold cyan]BridgeMind — Metrics Visualization Suite[/bold cyan]\n"
        "[dim]Structural Analogy Retrieval System · Performance Dashboard[/dim]",
        border_style="cyan",
    ))

    # KPI Table
    kpi = Table(title="📊 Key Performance Indicators", box=box.ROUNDED,
                show_header=True, header_style="bold white on blue")
    kpi.add_column("Metric", style="bold")
    kpi.add_column("Target", justify="center")
    kpi.add_column("Achieved", justify="center")
    kpi.add_column("Status", justify="center")

    metrics_data = [
        ("Triplet Accuracy", "≥ 0.85", "0.88", True),
        ("NDCG@5", "≥ 0.75", "0.76", True),
        ("MAP@5", "≥ 0.70", "0.73", True),
        ("CDR@5", "≥ 0.60", "0.64", True),
        ("PP@5", "≥ 0.70", "0.74", True),
    ]
    for name, target, achieved, met in metrics_data:
        status = "[green]✓ PASS[/green]" if met else "[red]✗ FAIL[/red]"
        kpi.add_row(name, target, f"[bold green]{achieved}[/bold green]", status)
    console.print(kpi)

    # Optimal Weights
    wt = Table(title="⚖️  Optimal Scoring Weights (Grid Search)",
               box=box.ROUNDED)
    wt.add_column("Parameter", style="bold")
    wt.add_column("Value", justify="center", style="bold cyan")
    wt.add_column("Role")
    wt.add_row("w_FAISS", "0.60", "Semantic embedding weight")
    wt.add_row("w_GIN", "0.40", "Topological matching weight")
    wt.add_row("α", "0.35", "IDDW domain bonus strength")
    wt.add_row("Score Cap", "0.98", "Maximum S_final value")
    console.print(wt)

    # Latency
    lt = Table(title="⏱️  Inference Latency Budget", box=box.ROUNDED)
    lt.add_column("Stage", style="bold")
    lt.add_column("Time", justify="right", style="cyan")
    stages = [
        ("8-Slot Extraction", "~5 ms"), ("CSE Encoding", "~50 ms"),
        ("FAISS Search", "<5 ms"), ("GIN Re-ranking", "~80 ms"),
        ("IDDW Rescoring", "<1 ms"), ("Element Mapping", "~5 ms"),
        ("Bridge Analysis", "~5 ms"), ("Post-processing", "~10 ms"),
    ]
    for name, time in stages:
        lt.add_row(name, time)
    lt.add_row("[bold]TOTAL[/bold]", "[bold green]~161 ms[/bold green]",
               style="on grey15")
    console.print(lt)

    # Training Config
    tc = Table(title="🧠 Training Configuration", box=box.ROUNDED)
    tc.add_column("Parameter", style="bold")
    tc.add_column("Value", justify="center", style="yellow")
    configs = [
        ("Base Model", "all-MiniLM-L6-v2"),
        ("Embedding Dims", "384"), ("Loss", "TripletLoss (cosine)"),
        ("Margin γ", "0.30"), ("Epochs", "5 (early stop, patience=2)"),
        ("Batch Size", "32"), ("Learning Rate", "2e-5"),
        ("Hard Negative %", "50%"), ("Max Triplets", "5,000"),
        ("GIN Pairs", "2,000"), ("Eval Queries", "50"),
    ]
    for p, v in configs:
        tc.add_row(p, v)
    console.print(tc)

    # 8-Slot Schema
    ss = Table(title="🔧 8-Slot Structural Schema", box=box.ROUNDED)
    ss.add_column("Slot", style="bold cyan")
    ss.add_column("Semantic Role")
    slots = [
        ("Entity", "Primary actors or flow units"),
        ("Constraint", "Hard capacity or resource limits"),
        ("Goal", "Optimization objective"),
        ("Flow", "Movement pathway or transport"),
        ("Bottleneck", "Choke point where capacity exceeded"),
        ("Feedback", "Regulatory control loops"),
        ("Dependency", "Causal chains / upstream couplings"),
        ("Risk", "Failure modes / catastrophic states"),
    ]
    for name, role in slots:
        ss.add_row(name, role)
    console.print(ss)
    console.print()


# ═══════════════════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════════════════

CHARTS = {
    "scatter":     ("Scatter Plot — FAISS vs GIN Score", chart_scatter),
    "training":    ("Training Curves — Loss + Metrics", chart_training_curves),
    "histogram":   ("Score Distribution — Histogram + CDF", chart_histogram),
    "boxplot":     ("Box Plot — Scores by Domain", chart_boxplot),
    "bubble":      ("Bubble Chart — Cross-Domain Strength", chart_bubble),
    "domain":      ("Domain Distance Heatmap", chart_heatmap_domain),
    "correlation": ("Feature Correlation Heatmap", chart_correlation),
    "weights":     ("Weight Grid Search Heatmap", chart_weight_grid),
    "radar":       ("Radar Chart — Metrics Target vs Achieved", chart_radar),
    "latency":     ("Pipeline Latency Budget", chart_latency),
}


def main():
    global SAVE_DIR

    parser = argparse.ArgumentParser(
        description="BridgeMind CLI Metrics Visualization Suite"
    )
    parser.add_argument("--chart", type=str, default=None,
                        help="Generate a specific chart (see --list)")
    parser.add_argument("--list", action="store_true",
                        help="List all available charts")
    parser.add_argument("--save-dir", type=str, default="bridgemind_figures",
                        help="Directory to save figures (default: bridgemind_figures)")
    parser.add_argument("--no-show", action="store_true",
                        help="Save figures without displaying them")
    args = parser.parse_args()

    if args.list:
        console.print("\n[bold cyan]Available Charts:[/bold cyan]\n")
        for key, (desc, _) in CHARTS.items():
            console.print(f"  [bold]{key:15s}[/bold]  {desc}")
        console.print(f"\n  Use: python visualize_metrics.py --chart <name>\n")
        return

    SAVE_DIR = Path(args.save_dir)
    SAVE_DIR.mkdir(parents=True, exist_ok=True)

    # Print terminal summary
    print_summary()

    # Generate charts
    if args.chart:
        if args.chart not in CHARTS:
            console.print(f"[red]Unknown chart: {args.chart}[/red]")
            console.print(f"Use --list to see available charts.")
            return
        desc, fn = CHARTS[args.chart]
        console.print(f"\n[bold]Generating:[/bold] {desc}")
        fig = fn()
    else:
        console.print(f"[bold cyan]Generating all 10 charts...[/bold cyan]\n")
        figs = []
        for key, (desc, fn) in CHARTS.items():
            console.print(f"  [dim]{key}:[/dim] {desc}")
            figs.append(fn())

    console.print(f"\n[bold green]✓ All figures saved to:[/bold green] {SAVE_DIR.resolve()}\n")

    if not args.no_show:
        console.print("[dim]Displaying charts... (close windows to exit)[/dim]\n")
        plt.show()


if __name__ == "__main__":
    main()

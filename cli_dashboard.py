#!/usr/bin/env python3
"""
BridgeMind — Dynamic Terminal / CLI Visualization Engine
=========================================================
Renders interactive and animated data visualizations directly inside
the Command Line Interface (CLI) using ASCII/Unicode characters and ANSI TrueColor.

Supported Terminal Visualizations:
  1. Terminal Scatter Plot (FAISS vs GIN structural similarity with colored data points)
  2. Terminal Line Graph (TripletLoss training curves & evaluation metrics over epochs)
  3. Terminal Frequency Histogram & CDF (IDDW final score distribution)
  4. Terminal Unicode Box-and-Whisker Plots (score distribution by domain)
  5. Terminal ANSI Heatmaps (Domain distance matrix & feature correlation matrix)
  6. Terminal Horizontal Latency Bar Chart (sub-350ms pipeline latency breakdown)
  7. Dynamic Live Animation Dashboard (simulated real-time inference stream)

Usage:
  python cli_dashboard.py              # Full dynamic terminal showcase
  python cli_dashboard.py --live       # Run live continuous animated dashboard
  python cli_dashboard.py --chart <name> (scatter | line | hist | box | heatmap | latency)
"""

import argparse
import math
import os
import sys
import time
from typing import Dict, List, Tuple

import numpy as np
from rich.console import Console, Group
from rich.panel import Panel
from rich.table import Table
from rich.text import Text
from rich.layout import Layout
from rich.live import Live
from rich import box

console = Console()

# ── Color Palette & Domains ──────────────────────────────────────────────────
DOMAINS = [
    "Engineering", "Biology", "Physics", "Economics",
    "Computing", "Medicine", "Chemistry", "Ecology"
]

DOMAIN_ANSI = {
    "Engineering": "bright_blue",
    "Biology": "bright_green",
    "Physics": "bright_yellow",
    "Economics": "magenta",
    "Computing": "cyan",
    "Medicine": "bright_magenta",
    "Chemistry": "yellow",
    "Ecology": "green",
}


def ansi_rgb_bg(r: int, g: int, b: int) -> str:
    """Format 24-bit TrueColor background ANSI sequence."""
    return f"\033[48;2;{r};{g};{b}m"


def ansi_rgb_fg(r: int, g: int, b: int) -> str:
    """Format 24-bit TrueColor foreground ANSI sequence."""
    return f"\033[38;2;{r};{g};{b}m"


ANSI_RESET = "\033[0m"


def colormap_rdylgn(t: float) -> Tuple[int, int, int]:
    """Colormap Red-Yellow-Green based on normalized value t in [0, 1]."""
    t = max(0.0, min(1.0, t))
    if t < 0.5:
        # Red to Yellow (239, 68, 68) -> (234, 179, 8)
        ratio = t / 0.5
        r = int(239 + (234 - 239) * ratio)
        g = int(68 + (179 - 68) * ratio)
        b = int(68 + (8 - 68) * ratio)
    else:
        # Yellow to Green (234, 179, 8) -> (34, 197, 94)
        ratio = (t - 0.5) / 0.5
        r = int(234 + (34 - 234) * ratio)
        g = int(179 + (197 - 179) * ratio)
        b = int(8 + (94 - 8) * ratio)
    return r, g, b


# ═══════════════════════════════════════════════════════════════════════════
# 1. TERMINAL SCATTER PLOT
# ═══════════════════════════════════════════════════════════════════════════

def render_terminal_scatter(
    x_data: np.ndarray,
    y_data: np.ndarray,
    c_data: np.ndarray,
    x_range=(0.3, 1.0),
    y_range=(0.3, 1.0),
    width=62,
    height=16
) -> Text:
    """
    Renders a 2D scatter plot directly in ASCII/Unicode characters
    with ANSI TrueColor mapping representing the third dimension (domain distance).
    """
    grid = [[" " for _ in range(width)] for _ in range(height)]
    grid_colors = [[None for _ in range(width)] for _ in range(height)]

    x_min, x_max = x_range
    y_min, y_max = y_range

    # Plot diagonal reference line: y = x (structural equivalence baseline)
    for c in range(width):
        curr_x = x_min + (c / (width - 1)) * (x_max - x_min)
        if y_min <= curr_x <= y_max:
            r = int((height - 1) * (1.0 - (curr_x - y_min) / (y_max - y_min)))
            if 0 <= r < height:
                grid[r][c] = "·"
                grid_colors[r][c] = (120, 120, 120)

    # Plot points
    for x, y, c_val in zip(x_data, y_data, c_data):
        if x_min <= x <= x_max and y_min <= y <= y_max:
            col = int((width - 1) * (x - x_min) / (x_max - x_min))
            row = int((height - 1) * (1.0 - (y - y_min) / (y_max - y_min)))
            col = max(0, min(width - 1, col))
            row = max(0, min(height - 1, row))

            grid[row][col] = "●"
            grid_colors[row][col] = colormap_rdylgn(c_val)

    # Build formatted terminal string
    out = Text()
    out.append("   GIN ↑ (Topological Isomorphism Score)\n", style="bold cyan")

    for r in range(height):
        # Y-axis tick labels
        curr_y = y_max - (r / (height - 1)) * (y_max - y_min)
        if r == 0:
            out.append(f"{curr_y:.2f} ┤", style="dim")
        elif r == height // 2:
            out.append(f"{curr_y:.2f} ┤", style="dim")
        elif r == height - 1:
            out.append(f"{curr_y:.2f} ┤", style="dim")
        else:
            out.append("     │", style="dim")

        for c in range(width):
            char = grid[r][c]
            rgb = grid_colors[r][c]
            if rgb:
                out.append(char, style=f"rgb({rgb[0]},{rgb[1]},{rgb[2]})")
            else:
                out.append(char, style="dim")
        out.append("\n")

    # X-axis line & ticks
    out.append("     └" + "─" * width + "\n", style="dim")
    out.append(f"      {x_min:<.2f}" + " " * (width // 2 - 8) + f"{(x_min + x_max)/2:.2f}" + " " * (width // 2 - 8) + f"{x_max:>.2f}\n", style="dim")
    out.append("      " + " " * (width // 4) + "FAISS → (Cosine Embedding Score)\n", style="bold cyan")
    out.append("\n  Legend:  ● [green]High Cross-Domain Dist (D>0.6)[/green]  ● [yellow]Mid (0.3-0.6)[/yellow]  ● [red]Same Domain (D<0.3)[/red]  · [dim]y=x baseline[/dim]\n")
    return out


# ═══════════════════════════════════════════════════════════════════════════
# 2. TERMINAL LINE GRAPH (TRAINING LOSS & METRICS)
# ═══════════════════════════════════════════════════════════════════════════

def render_terminal_line(
    series: Dict[str, List[float]],
    x_labels: List[str],
    y_min=0.0,
    y_max=1.0,
    width=58,
    height=12
) -> Text:
    """
    Renders multi-line time series directly into the terminal with braille/character interpolation.
    """
    grid = [[" " for _ in range(width)] for _ in range(height)]
    grid_styles = [[None for _ in range(width)] for _ in range(height)]

    n_points = len(x_labels)
    colors = ["bright_cyan", "bright_yellow", "bright_green", "bright_magenta"]
    chars = ["●", "■", "▲", "◆"]

    for s_idx, (name, values) in enumerate(series.items()):
        color = colors[s_idx % len(colors)]
        marker = chars[s_idx % len(chars)]

        coords = []
        for i, val in enumerate(values):
            c = int((width - 1) * i / (n_points - 1))
            val_norm = (val - y_min) / (y_max - y_min) if y_max > y_min else 0.5
            r = int((height - 1) * (1.0 - max(0.0, min(1.0, val_norm))))
            coords.append((r, c))

        # Connect consecutive points
        for i in range(len(coords) - 1):
            r1, c1 = coords[i]
            r2, c2 = coords[i + 1]
            steps = max(abs(c2 - c1), abs(r2 - r1), 1)
            for st in range(steps + 1):
                cr = int(r1 + (r2 - r1) * (st / steps))
                cc = int(c1 + (c2 - c1) * (st / steps))
                if 0 <= cr < height and 0 <= cc < width:
                    if grid[cr][cc] == " ":
                        grid[cr][cc] = "─" if abs(r2 - r1) == 0 else ("│" if abs(c2 - c1) == 0 else ("╱" if (r2 - r1) * (c2 - c1) < 0 else "╲"))
                        grid_styles[cr][cc] = color

        # Draw actual marker nodes
        for r, c in coords:
            if 0 <= r < height and 0 <= c < width:
                grid[r][c] = marker
                grid_styles[r][c] = f"bold {color}"

    out = Text()
    for r in range(height):
        y_val = y_max - (r / (height - 1)) * (y_max - y_min)
        if r in (0, height // 2, height - 1):
            out.append(f"{y_val:>5.2f} ┤", style="dim")
        else:
            out.append("      │", style="dim")

        for c in range(width):
            ch = grid[r][c]
            st = grid_styles[r][c]
            out.append(ch, style=st if st else "dim")
        out.append("\n")

    out.append("      └" + "─" * width + "\n", style="dim")
    x_axis = "       "
    for i, lbl in enumerate(x_labels):
        col = int((width - 1) * i / (n_points - 1))
        # place label at step
        if i in (0, n_points // 2, n_points - 1):
            x_axis += f"Ep.{lbl} "
        else:
            x_axis += "     "
    out.append(x_axis[:width + 7] + "\n", style="dim")

    # Legend
    legend = Text("  Series: ")
    for s_idx, (name, _) in enumerate(series.items()):
        color = colors[s_idx % len(colors)]
        marker = chars[s_idx % len(chars)]
        legend.append(f" {marker} {name}  ", style=f"bold {color}")
    out.append(legend)
    out.append("\n")
    return out


# ═══════════════════════════════════════════════════════════════════════════
# 3. TERMINAL FREQUENCY HISTOGRAM & CDF
# ═══════════════════════════════════════════════════════════════════════════

def render_terminal_histogram(data: np.ndarray, num_bins=16, bar_width=32) -> Table:
    """
    Renders an ASCII/Unicode horizontal histogram complete with percentages,
    exact sample counts, and an embedded CDF progress curve.
    """
    counts, edges = np.histogram(data, bins=num_bins)
    max_count = max(counts) if max(counts) > 0 else 1
    total = len(data)
    cum_count = 0

    table = Table(
        box=box.SIMPLE_HEAD,
        title="[bold cyan]IDDW Final Score (S_final) Empirical Distribution[/bold cyan]",
        show_header=True,
        header_style="bold white on dark_blue"
    )
    table.add_column("Bin Range", justify="center", style="cyan")
    table.add_column("Count", justify="right", style="bold")
    table.add_column("Distribution Histogram", justify="left")
    table.add_column("CDF %", justify="right", style="green")

    blocks = [" ", "▏", "▎", "▍", "▌", "▋", "▊", "▉", "█"]

    for i in range(num_bins):
        low = edges[i]
        high = edges[i + 1]
        cnt = counts[i]
        cum_count += cnt
        cum_pct = (cum_count / total) * 100

        # Build fractional block bar
        fill_length = (cnt / max_count) * bar_width
        full_blocks = int(fill_length)
        remainder = fill_length - full_blocks
        frac_index = int(remainder * 8)

        bar_str = "█" * full_blocks
        if frac_index > 0:
            bar_str += blocks[frac_index]
        bar_str = bar_str.ljust(bar_width)

        # Color bar according to score range
        midpoint = (low + high) / 2
        r, g, b = colormap_rdylgn(midpoint)
        colored_bar = Text()
        colored_bar.append(bar_str, style=f"rgb({r},{g},{b})")

        table.add_row(
            f"[{low:.2f} - {high:.2f})",
            str(cnt),
            colored_bar,
            f"{cum_pct:5.1f}%"
        )

    return table


# ═══════════════════════════════════════════════════════════════════════════
# 4. TERMINAL BOX PLOT (SCORES BY DOMAIN)
# ═══════════════════════════════════════════════════════════════════════════

def render_terminal_boxplot(
    data_dict: Dict[str, np.ndarray],
    plot_width=45,
    min_val=0.0,
    max_val=1.0
) -> Table:
    """
    Renders Unicode box-and-whisker plots: ├───[  |  ]───┤
    Displaying Min, Q1 (25th), Median (50th), Mean (◆), Q3 (75th), and Max.
    """
    table = Table(
        box=box.ROUNDED,
        title="[bold cyan]Score Distribution by Domain (Box: IQR, |: Median, ◆: Mean)[/bold cyan]",
        show_header=True,
        header_style="bold white on grey23"
    )
    table.add_column("Domain Group", style="bold", width=14)
    table.add_column(f"0.00{' ' * (plot_width - 8)}1.00", width=plot_width + 4)
    table.add_column("Median", justify="right", style="cyan")
    table.add_column("IQR", justify="right", style="green")

    def val_to_pos(v):
        return int((plot_width - 1) * (v - min_val) / (max_val - min_val))

    for domain, vals in data_dict.items():
        v_sorted = np.sort(vals)
        q1 = np.percentile(v_sorted, 25)
        med = np.median(v_sorted)
        mean_val = np.mean(v_sorted)
        q3 = np.percentile(v_sorted, 75)
        iqr = q3 - q1
        w_low = max(v_sorted[0], q1 - 1.5 * iqr)
        w_high = min(v_sorted[-1], q3 + 1.5 * iqr)

        p_wlow = max(0, min(plot_width - 1, val_to_pos(w_low)))
        p_q1 = max(0, min(plot_width - 1, val_to_pos(q1)))
        p_med = max(0, min(plot_width - 1, val_to_pos(med)))
        p_mean = max(0, min(plot_width - 1, val_to_pos(mean_val)))
        p_q3 = max(0, min(plot_width - 1, val_to_pos(q3)))
        p_whigh = max(0, min(plot_width - 1, val_to_pos(w_high)))

        line = [" "] * plot_width

        # Whisker left
        for i in range(p_wlow, p_q1):
            line[i] = "─"
        line[p_wlow] = "├"

        # Box
        for i in range(p_q1, p_q3 + 1):
            line[i] = "█"
        line[p_q1] = "▌"
        line[p_q3] = "▐"

        # Whisker right
        for i in range(p_q3 + 1, p_whigh + 1):
            line[i] = "─"
        line[p_whigh] = "┤"

        # Median & Mean
        line[p_med] = "│"
        line[p_mean] = "◆"

        color = DOMAIN_ANSI.get(domain, "white")
        box_text = Text("".join(line), style=color)

        table.add_row(
            domain,
            box_text,
            f"{med:.3f}",
            f"{iqr:.3f}"
        )

    return table


# ═══════════════════════════════════════════════════════════════════════════
# 5. TERMINAL ANSI HEATMAP (DISTANCE & CORRELATION)
# ═══════════════════════════════════════════════════════════════════════════

def render_terminal_heatmap(
    matrix: np.ndarray,
    labels: List[str],
    title="Domain Distance Matrix"
) -> Table:
    """
    Renders an interactive-style 24-bit TrueColor matrix in the terminal
    where background cells glow dynamically based on the cell values.
    """
    table = Table(
        box=box.HEAVY_EDGE,
        title=f"[bold cyan]{title}[/bold cyan]",
        show_header=True,
        header_style="bold yellow"
    )
    table.add_column("Domain", style="bold cyan")
    for lbl in labels:
        table.add_column(lbl[:4], justify="center")

    for i, row_lbl in enumerate(labels):
        row_cells = [row_lbl]
        for j in range(len(labels)):
            val = matrix[i, j]
            # Heat color: 0.0 (green) to 0.85 (red)
            r, g, b = colormap_rdylgn(1.0 - (val / 0.85))
            text_color = "black" if (0.299 * r + 0.587 * g + 0.114 * b) > 130 else "white"

            # Create styled text with RGB background
            cell_txt = Text(f"{val:.2f}", style=f"{text_color} on rgb({r},{g},{b})")
            row_cells.append(cell_txt)
        table.add_row(*row_cells)

    return table


# ═══════════════════════════════════════════════════════════════════════════
# 6. TERMINAL LATENCY BUDGET BREAKDOWN
# ═══════════════════════════════════════════════════════════════════════════

def render_terminal_latency() -> Table:
    """Renders a dynamic horizontal stage latency breakdown with budget meter."""
    stages = [
        ("1. 8-Slot Structural Extraction", 5, "Regex & indicator dictionaries"),
        ("2. Contrastive Structural Embedding", 50, "SentenceTransformer 384-dim encoding"),
        ("3. FAISS Exact Vector Search", 4, "Top-15 nearest neighbors (AVX2)"),
        ("4. GIN Topological Re-ranking", 82, "16-dim topological graph features"),
        ("5. IDDW Domain Rescoring", 1, "Inter-domain distance bonus kernel"),
        ("6. Greedy Bipartite Element Mapping", 5, "Slot-to-slot alignment & bonuses"),
        ("7. Broken Bridge Analysis", 4, "Direct / Adapted / Innovation classification"),
        ("8. Solution Synthesis & Summary", 10, "Impact query retrieval & aggregation"),
    ]

    table = Table(
        box=box.ROUNDED,
        title="[bold cyan]End-to-End Pipeline Latency Budget (Target: < 350 ms)[/bold cyan]",
        show_header=True,
        header_style="bold white on navy_blue"
    )
    table.add_column("Pipeline Stage", style="bold", width=38)
    table.add_column("Time", justify="right", style="cyan", width=8)
    table.add_column("Latency Bar (% of 161 ms)", width=32)
    table.add_column("Operational Mechanism", style="dim")

    total_time = sum(s[1] for s in stages)
    for name, t_ms, desc in stages:
        pct = (t_ms / total_time) * 100
        bar_len = int((t_ms / 85) * 28)
        bar_char = "█" * max(1, bar_len)

        # Color based on relative weight
        color = "green" if t_ms < 15 else ("yellow" if t_ms < 60 else "bright_red")
        bar_text = Text(bar_char, style=color)

        table.add_row(name, f"{t_ms} ms", bar_text, desc)

    table.add_row(
        "[bold green]TOTAL END-TO-END EXECUTION[/bold green]",
        f"[bold green]{total_time} ms[/bold green]",
        Text("█" * 30, style="bold green"),
        "[bold green]✓ Meets < 350ms budget by 54% headroom[/bold green]",
        style="on grey15"
    )
    return table


# ═══════════════════════════════════════════════════════════════════════════
# 7. DYNAMIC LIVE INFERENCE STREAM (SIMULATED REAL-TIME RETRIEVAL)
# ═══════════════════════════════════════════════════════════════════════════

def run_live_dashboard(iterations=30, refresh_rate=0.2):
    """
    Runs a dynamic live terminal UI that updates metrics and query throughput
    in real time, simulating live cross-domain inference streaming.
    """
    console.clear()
    rng_local = np.random.default_rng(101)

    queries = [
        ("Arterial stenosis under elevated cardiac output", "Cardiology", "TCP buffer overflow under network surge", "Computer Science"),
        ("Swarm coordination with lossy peer communication", "Robotics", "Myxobacteria fruiting body self-assembly", "Biology"),
        ("Urban heat island mitigation via convective corridors", "Urban Planning", "Termite mound passive ventilation geometry", "Biomimicry"),
        ("Superconducting magnetic flux pinning stabilization", "Physics", "Autonomous drone formation flight station-keeping", "Aerospace"),
        ("Supply chain liquidity collapse during tariff spikes", "Economics", "Enzymatic pathway inhibition under heavy metal toxicity", "Biochemistry"),
    ]

    with Live(console=console, screen=True, refresh_per_second=10) as live:
        for step in range(iterations):
            q_idx = step % len(queries)
            q_text, q_dom, match_text, match_dom = queries[q_idx]

            faiss_score = 0.65 + rng_local.random() * 0.25
            gin_score = 0.60 + rng_local.random() * 0.30
            dom_dist = 0.40 + rng_local.random() * 0.45
            combined = 0.60 * faiss_score + 0.40 * gin_score
            final_score = min(0.98, combined * (1.0 + 0.35 * dom_dist))
            latency = 145 + int(rng_local.random() * 35)

            # Build Layout
            layout = Layout()
            layout.split_column(
                Layout(name="header", size=3),
                Layout(name="main", ratio=1),
                Layout(name="footer", size=3),
            )
            layout["main"].split_row(
                Layout(name="left", ratio=1),
                Layout(name="right", ratio=1),
            )

            # Header
            header_text = Text()
            header_text.append("BridgeMind Live Dynamic Inference Engine", style="bold cyan")
            header_text.append(f"  |  Stream Step: #{step+1:03d}  |  Status: ACTIVE (FastAPI Port 8000)", style="dim")
            layout["header"].update(Panel(header_text, border_style="cyan"))

            # Left Panel: Current Query Stream
            stream_table = Table(box=box.SIMPLE, show_header=False)
            stream_table.add_column("Field", style="bold yellow")
            stream_table.add_column("Value")
            stream_table.add_row("Incoming Query:", f"[bold white]{q_text}[/bold white]")
            stream_table.add_row("Source Domain:", f"[{DOMAIN_ANSI.get(q_dom, 'white')}]{q_dom}[/]")
            stream_table.add_row("Matched Analogy:", f"[bold green]{match_text}[/bold green]")
            stream_table.add_row("Target Domain:", f"[{DOMAIN_ANSI.get(match_dom, 'white')}]{match_dom}[/]")
            stream_table.add_row("FAISS Sim Score:", f"{faiss_score:.4f}")
            stream_table.add_row("GIN Topo Score:", f"{gin_score:.4f}")
            stream_table.add_row("Domain Distance:", f"{dom_dist:.3f}")
            stream_table.add_row("IDDW Final Score:", f"[bold green]{final_score:.4f}[/bold green]")
            stream_table.add_row("Inference Time:", f"[cyan]{latency} ms[/cyan]")

            layout["left"].update(Panel(stream_table, title="[bold]Real-Time Analogy Match[/bold]", border_style="blue"))

            # Right Panel: Live KPI Telemetry
            kpi_table = Table(box=box.ROUNDED)
            kpi_table.add_column("Metric", style="bold")
            kpi_table.add_column("Live Value", justify="center")
            kpi_table.add_column("Health", justify="center")

            kpi_table.add_row("Mean Latency", f"{latency} ms", "[green]HEALTHY[/green]")
            kpi_table.add_row("Triplet Accuracy", "88.4%", "[green]OPTIMAL[/green]")
            kpi_table.add_row("NDCG@5 Ranking", "0.762", "[green]ABOVE TARGET[/green]")
            kpi_table.add_row("Cross-Domain Recall", "64.8%", "[green]ACTIVE BOOST[/green]")
            kpi_table.add_row("Memory Footprint", "154 MB", "[green]NOMINAL[/green]")

            layout["right"].update(Panel(kpi_table, title="[bold]Engine Telemetry[/bold]", border_style="green"))

            # Footer
            progress_bar = "█" * ((step + 1) % 40)
            footer_text = Text(f"Streaming queries... [{progress_bar:<40}] Press Ctrl+C to halt", style="dim")
            layout["footer"].update(Panel(footer_text, border_style="grey37"))

            live.update(layout)
            time.sleep(refresh_rate)


# ═══════════════════════════════════════════════════════════════════════════
# MAIN CLI ENTRYPOINT
# ═══════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="BridgeMind Terminal / CLI Visualization Engine"
    )
    parser.add_argument(
        "--chart",
        type=str,
        default="all",
        choices=["scatter", "line", "hist", "box", "heatmap", "latency", "all"],
        help="Specify which terminal visualization to render (default: all)"
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="Run dynamic live streaming terminal animation dashboard"
    )
    args = parser.parse_args()

    if args.live:
        run_live_dashboard(iterations=35, refresh_rate=0.25)
        return

    console.print()
    console.print(Panel.fit(
        "[bold cyan]BridgeMind — Dynamic Terminal Data Visualization[/bold cyan]\n"
        "[dim]Rendering Publication & Retrieval Metrics Directly in CLI Console[/dim]",
        border_style="cyan"
    ))

    # 1. Terminal Scatter Plot
    if args.chart in ("scatter", "all"):
        console.print(Panel("[bold]1. Terminal Scatter Plot: FAISS vs GIN Topological Scores[/bold]", border_style="blue"))
        rng_data = np.random.default_rng(42)
        n = 120
        faiss = np.clip(0.45 + rng_data.random(n) * 0.45, 0.30, 0.95)
        gin = np.clip(faiss * (0.7 + rng_data.random(n) * 0.4) - 0.05, 0.30, 0.92)
        dist = rng_data.random(n) * 0.9
        scatter_text = render_terminal_scatter(faiss, gin, dist, width=64, height=14)
        console.print(scatter_text)

    # 2. Terminal Line Graph
    if args.chart in ("line", "all"):
        console.print(Panel("[bold]2. Terminal Line Curves: Training Convergence (10 Epochs)[/bold]", border_style="green"))
        series = {
            "Train Loss": [0.81, 0.64, 0.51, 0.41, 0.34, 0.28, 0.24, 0.21, 0.19, 0.18],
            "Val Loss":   [0.83, 0.67, 0.54, 0.45, 0.37, 0.32, 0.28, 0.26, 0.25, 0.24],
            "NDCG@5":     [0.46, 0.54, 0.60, 0.64, 0.67, 0.70, 0.72, 0.74, 0.75, 0.76],
        }
        epochs = [str(e) for e in range(1, 11)]
        line_text = render_terminal_line(series, epochs, y_min=0.15, y_max=0.90, width=60, height=11)
        console.print(line_text)

    # 3. Terminal Histogram & CDF
    if args.chart in ("hist", "all"):
        console.print(Panel("[bold]3. Terminal Score Distribution: Empirical Histogram & CDF[/bold]", border_style="yellow"))
        rng_hist = np.random.default_rng(77)
        hist_scores = np.concatenate([
            rng_hist.normal(0.55, 0.08, 150),
            rng_hist.normal(0.80, 0.06, 300)
        ])
        hist_scores = np.clip(hist_scores, 0.25, 0.98)
        table_hist = render_terminal_histogram(hist_scores, num_bins=12, bar_width=28)
        console.print(table_hist)
        console.print()

    # 4. Terminal Box Plots
    if args.chart in ("box", "all"):
        console.print(Panel("[bold]4. Terminal Box-and-Whisker Plots by Domain Group[/bold]", border_style="magenta"))
        rng_box = np.random.default_rng(99)
        box_data = {}
        for i, dom in enumerate(DOMAINS):
            base = 0.52 + (i % 4) * 0.07
            box_data[dom] = np.clip(base + rng_box.normal(0, 0.10, 50), 0.2, 0.98)
        table_box = render_terminal_boxplot(box_data, plot_width=44)
        console.print(table_box)
        console.print()

    # 5. Terminal Heatmaps
    if args.chart in ("heatmap", "all"):
        console.print(Panel("[bold]5. Terminal ANSI TrueColor Heatmap: Domain Distance Matrix[/bold]", border_style="cyan"))
        matrix = np.array([
            [0.0, 0.5, 0.3, 0.6, 0.2, 0.6, 0.4, 0.5],
            [0.5, 0.0, 0.4, 0.7, 0.6, 0.3, 0.3, 0.2],
            [0.3, 0.4, 0.0, 0.5, 0.3, 0.5, 0.2, 0.4],
            [0.6, 0.7, 0.5, 0.0, 0.5, 0.6, 0.6, 0.7],
            [0.2, 0.6, 0.3, 0.5, 0.0, 0.5, 0.4, 0.5],
            [0.6, 0.3, 0.5, 0.6, 0.5, 0.0, 0.4, 0.3],
            [0.4, 0.3, 0.2, 0.6, 0.4, 0.4, 0.0, 0.3],
            [0.5, 0.2, 0.4, 0.7, 0.5, 0.3, 0.3, 0.0],
        ])
        table_heatmap = render_terminal_heatmap(matrix, DOMAINS, "IDDW Domain Distance Matrix (0.00 = identical, 0.70+ = distant)")
        console.print(table_heatmap)
        console.print()

    # 6. Terminal Latency Breakdown
    if args.chart in ("latency", "all"):
        console.print(Panel("[bold]6. Terminal Inference Latency Breakdown & Budget[/bold]", border_style="green"))
        table_latency = render_terminal_latency()
        console.print(table_latency)
        console.print()

    console.print("[dim]Tip: Run [bold white]python cli_dashboard.py --live[/bold white] for real-time dynamic streaming animation![/dim]\n")


if __name__ == "__main__":
    main()

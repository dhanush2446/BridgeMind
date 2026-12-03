"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import styles from "./matrix.module.css";

interface PairDetail {
  paperA?: { title: string; url?: string };
  patterns?: string[];
}

const HEATMAP_LEGEND = [
  { label: "≥ 90% Peak", color: "rgba(0, 229, 255, 0.65)" },
  { label: "82–89% High", color: "rgba(77, 124, 255, 0.55)" },
  { label: "75–81% Moderate", color: "rgba(168, 85, 247, 0.45)" },
  { label: "65–74% Emerging", color: "rgba(245, 158, 11, 0.35)" },
  { label: "< 65% Low", color: "rgba(239, 68, 68, 0.25)" },
  { label: "Self", color: "rgba(255, 255, 255, 0.05)" },
];

export default function MatrixPage() {
  const router = useRouter();
  const [domains, setDomains] = useState<string[]>([]);
  const [domainCounts, setDomainCounts] = useState<Record<string, number>>({});
  const [matrix, setMatrix] = useState<number[][]>([]);
  const [pairDetails, setPairDetails] = useState<Record<string, PairDetail>>({});
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>({ row: 0, col: 1 });
  const [hoveredCell, setHoveredCell] = useState<{ row: number; col: number } | null>(null);
  const [highlightStrongOnly, setHighlightStrongOnly] = useState(false);
  const [totalPapers, setTotalPapers] = useState(0);

  useEffect(() => {
    async function loadMatrixData() {
      try {
        const res = await fetch("/api/matrix");
        if (!res.ok) throw new Error("Failed to fetch matrix");
        const data = await res.json();
        setDomains(data.domains || []);
        setDomainCounts(data.domainCounts || {});
        setMatrix(data.matrix || []);
        setPairDetails(data.pairDetails || {});
        setTotalPapers(data.totalPapersIndexed || 0);
      } catch {
        setFetchError("Unable to load cross-domain isomorphism matrix.");
      } finally {
        setLoading(false);
      }
    }
    loadMatrixData();
  }, []);

  const getHeatmapColor = (score: number, isSelf: boolean) => {
    if (isSelf) return "rgba(255, 255, 255, 0.05)";
    if (score >= 0.9) return "rgba(0, 229, 255, 0.65)";
    if (score >= 0.82) return "rgba(77, 124, 255, 0.55)";
    if (score >= 0.75) return "rgba(168, 85, 247, 0.45)";
    if (score >= 0.65) return "rgba(245, 158, 11, 0.35)";
    return "rgba(239, 68, 68, 0.25)";
  };

  const domainA = selectedCell && domains[selectedCell.row] ? domains[selectedCell.row] : "";
  const domainB = selectedCell && domains[selectedCell.col] ? domains[selectedCell.col] : "";
  const selectedScore =
    selectedCell && matrix[selectedCell.row] ? matrix[selectedCell.row][selectedCell.col] : 0;
  const currentPairDetail = selectedCell
    ? pairDetails[`${selectedCell.row}-${selectedCell.col}`]
    : null;

  const hoveredDomainA = hoveredCell && domains[hoveredCell.row] ? domains[hoveredCell.row] : "";
  const hoveredDomainB = hoveredCell && domains[hoveredCell.col] ? domains[hoveredCell.col] : "";
  const hoveredScore =
    hoveredCell && matrix[hoveredCell.row] ? matrix[hoveredCell.row][hoveredCell.col] : 0;

  const handleLaunchPairAnalysis = () => {
    if (!selectedCell) return;
    const promptText = `A structural challenge in ${domainA} requiring isomorphic solution transfer from mechanisms in ${domainB}. Analyze shared flow conservation, feedback loops, and boundary failure points.`;
    sessionStorage.setItem("analysisProblem", promptText);
    router.push("/analyze");
  };

  const n = domains.length;

  return (
    <main className={styles.main}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>
            <span className={styles.pageTitleIcon}>📊</span>
            Cross-Domain Isomorphism Matrix
          </h1>
          <p className={styles.pageSubtitle}>
            Transferability scores across {n > 0 ? n : "…"} scientific disciplines from{" "}
            {totalPapers > 0 ? totalPapers.toLocaleString() : "…"} indexed research papers.
          </p>
        </div>

        {!loading && !fetchError && n > 0 && (
          <div className={styles.headerControls}>
            <button
              type="button"
              className={`${styles.filterToggleBtn} ${highlightStrongOnly ? styles.filterToggleActive : ""}`}
              onClick={() => setHighlightStrongOnly((prev) => !prev)}
            >
              {highlightStrongOnly ? "✓ Highlighting ≥ 82%" : "Highlight Strong (≥ 82%)"}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className={styles.statusMessage}>
          ⚡ Calculating cross-domain isomorphism matrix from research papers...
        </div>
      ) : fetchError || n === 0 ? (
        <div className={styles.statusMessage}>{fetchError || "No domain matrix data available."}</div>
      ) : (
        <div className={styles.container}>
          <div className={styles.matrixColumn}>
            {/* Legend & Live Hover Readout */}
            <div className={styles.matrixToolbar}>
              <div className={styles.legendRow} aria-label="Heatmap transfer strength legend">
                {HEATMAP_LEGEND.map((item) => (
                  <span key={item.label} className={styles.legendItem}>
                    <span className={styles.legendSwatch} style={{ background: item.color }} />
                    {item.label}
                  </span>
                ))}
              </div>

              <div className={styles.hoverReadout}>
                {hoveredCell ? (
                  <span>
                    <strong>{hoveredDomainA}</strong> ⟷ <strong>{hoveredDomainB}</strong>:{" "}
                    <span className={styles.hoverScore}>{Math.round(hoveredScore * 100)}%</span>
                  </span>
                ) : (
                  <span className={styles.hoverHint}>Hover or click any cell to inspect pair</span>
                )}
              </div>
            </div>

            {/* Heatmap Grid */}
            <div className={styles.matrixWrapper}>
              <div
                className={styles.matrixGrid}
                style={{
                  gridTemplateColumns: `118px repeat(${n}, minmax(42px, 1fr))`,
                }}
              >
                <div className={styles.cellHeaderCorner} />
                {domains.map((domain, colIdx) => (
                  <div key={colIdx} className={styles.cellHeaderCol} title={domain}>
                    <span>{domain}</span>
                  </div>
                ))}

                {domains.map((rowDomain, rowIdx) => (
                  <React.Fragment key={rowIdx}>
                    <div className={styles.cellHeaderRow} title={rowDomain}>
                      <span>{rowDomain}</span>
                    </div>
                    {domains.map((colDomain, colIdx) => {
                      const score = matrix[rowIdx]?.[colIdx] || 0;
                      const isSelf = rowIdx === colIdx;
                      const isSelected = selectedCell?.row === rowIdx && selectedCell?.col === colIdx;
                      const isDimmed = highlightStrongOnly && !isSelf && score < 0.82;

                      return (
                        <button
                          key={colIdx}
                          type="button"
                          className={`${styles.matrixCell} ${isSelected ? styles.cellSelected : ""}`}
                          style={{
                            background: getHeatmapColor(score, isSelf),
                            opacity: isDimmed ? 0.22 : 1,
                          }}
                          onClick={() => setSelectedCell({ row: rowIdx, col: colIdx })}
                          onMouseEnter={() => setHoveredCell({ row: rowIdx, col: colIdx })}
                          onMouseLeave={() => setHoveredCell(null)}
                          title={`${rowDomain} ↔ ${colDomain}: ${Math.round(score * 100)}%`}
                          aria-label={`${rowDomain} to ${colDomain}: ${Math.round(score * 100)} percent`}
                        >
                          {n <= 14 && (
                            <span className={styles.cellScore}>{Math.round(score * 100)}%</span>
                          )}
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          {/* Selected Pair Detail Card */}
          {selectedCell && (
            <div className={styles.detailCard}>
              <div className={styles.detailHeader}>
                <span className="tag tag-cyan">{domainA}</span>
                <span className={styles.pairArrow}>⟷</span>
                <span className="tag tag-blue">{domainB}</span>
              </div>

              <div className={styles.scoreRow}>
                <span className={styles.scoreValue}>{Math.round(selectedScore * 100)}%</span>
                <span className={styles.scoreLabel}>Cross-Domain Transfer Strength</span>
              </div>

              <div className={styles.paperCountRow}>
                {domainCounts[domainA] !== undefined && (
                  <span className={styles.paperCountBadgeCyan}>
                    {domainA}: {domainCounts[domainA]} papers
                  </span>
                )}
                {domainCounts[domainB] !== undefined && domainA !== domainB && (
                  <span className={styles.paperCountBadgePurple}>
                    {domainB}: {domainCounts[domainB]} papers
                  </span>
                )}
              </div>

              {currentPairDetail?.paperA && (
                <div className={styles.samplePaperBox}>
                  <div className={styles.samplePaperLabel}>📄 Sample Source Paper</div>
                  <div className={styles.samplePaperTitle}>{currentPairDetail.paperA.title}</div>
                  {currentPairDetail.paperA.url && (
                    <a
                      href={currentPairDetail.paperA.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.samplePaperLink}
                    >
                      View Published Paper ↗
                    </a>
                  )}
                </div>
              )}

              <div className={styles.detailSection}>
                <h4>Discovered Transfer Patterns</h4>
                {currentPairDetail?.patterns?.length ? (
                  <ul>
                    {currentPairDetail.patterns.map((pat, idx) => (
                      <li key={idx}>{pat}</li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.emptyPatternsText}>
                    {domainA === domainB
                      ? "Self-domain diagonal — select two different domains to view transfer patterns."
                      : "Launch pair analysis below to extract detailed structural mappings."}
                  </p>
                )}
              </div>

              <button
                type="button"
                className="btn-primary"
                onClick={handleLaunchPairAnalysis}
                style={{ width: "100%", marginTop: "auto" }}
              >
                Explore Cross-Domain Analogies →
              </button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

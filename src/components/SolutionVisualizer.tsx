"use client";

import React, { useState, useMemo, useId } from "react";
import type { AnalogySuggestion, VisualDiagramNode } from "@/lib/analogy-engine";
import { ensureIntuitiveContent } from "@/lib/intuitive-utils";
import styles from "./solution-visualizer.module.css";

interface SolutionVisualizerProps {
  analogy: AnalogySuggestion;
}

interface TechnicalSection {
  title: string;
  paragraphs: string[];
  bullets: string[];
}

const CSS_COLOR_MAP: Record<string, string> = {
  "var(--accent-cyan)": "#00e5ff",
  "var(--accent-purple)": "#a855f7",
  "var(--accent-amber)": "#ffb347",
  "var(--accent-green)": "#34d399",
  "var(--accent-blue)": "#4d7cff",
  "var(--accent-red)": "#f87171",
};

const NODE_ROLE_META: Record<VisualDiagramNode["type"], { badge: string; fallbackHex: string }> = {
  source: { badge: "Your Problem", fallbackHex: "#00e5ff" },
  buffer: { badge: "Source Mechanism", fallbackHex: "#a855f7" },
  controller: { badge: "Analogy Bridge", fallbackHex: "#ffb347" },
  target: { badge: "Adapted Solution", fallbackHex: "#34d399" },
};

function resolveHexColor(color: string | undefined, type: VisualDiagramNode["type"]): string {
  if (!color) return NODE_ROLE_META[type]?.fallbackHex || "#00e5ff";
  if (CSS_COLOR_MAP[color]) return CSS_COLOR_MAP[color];
  if (color.startsWith("#") || color.startsWith("rgb")) return color;
  return NODE_ROLE_META[type]?.fallbackHex || "#00e5ff";
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxChars ? word.slice(0, maxChars - 1) + "…" : word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    if (!last.endsWith("…")) {
      lines[maxLines - 1] = last.slice(0, Math.max(1, maxChars - 1)) + "…";
    }
  }
  return lines;
}

function parseTechnicalSections(analogy: AnalogySuggestion): TechnicalSection[] {
  const raw = analogy.detailedTransferSolution?.trim();
  if (!raw) {
    const sections: TechnicalSection[] = [
      {
        title: "Core Structural Mechanism",
        paragraphs: [analogy.explanation],
        bullets: [],
      },
    ];
    if (analogy.targetSolution) {
      sections.push({
        title: "Proven Source Solution",
        paragraphs: [analogy.targetSolution],
        bullets: [],
      });
    }
    if (analogy.transferableSolutions?.length) {
      sections.push({
        title: "Transferable Actions",
        paragraphs: [],
        bullets: analogy.transferableSolutions,
      });
    }
    return sections;
  }

  const lines = raw.split(/\r?\n/).map((l) => l.trim());
  const sections: TechnicalSection[] = [];
  let current: TechnicalSection | null = null;

  for (const line of lines) {
    if (!line) continue;
    // Skip redundant top banner line if present
    if (/^cross-domain mechanism transfer blueprint/i.test(line)) continue;

    const headingMatch = line.match(/^(\d+)\.\s+(.+?):?$/);
    if (headingMatch) {
      if (current) sections.push(current);
      current = { title: headingMatch[2].replace(/:$/, ""), paragraphs: [], bullets: [] };
      continue;
    }

    if (!current) {
      current = { title: "Transfer Architecture", paragraphs: [], bullets: [] };
    }

    if (/^[•\-*]\s+/.test(line)) {
      current.bullets.push(line.replace(/^[•\-*]\s+/, ""));
    } else {
      current.paragraphs.push(line);
    }
  }

  if (current) sections.push(current);
  return sections.length > 0
    ? sections
    : [{ title: "Technical Transfer Blueprint", paragraphs: [raw], bullets: [] }];
}

function buildInfographicSvg(
  analogy: AnalogySuggestion,
  nodes: VisualDiagramNode[],
  title: string,
  subtitle: string,
  takeaway: string
): string {
  const width = 1200;
  const height = 680;
  const paddingX = 56;
  const innerWidth = width - paddingX * 2;
  const n = Math.max(nodes.length, 1);
  const gap = 22;
  const cardWidth = Math.floor((innerWidth - gap * (n - 1)) / n);
  const cardY = 210;
  const cardHeight = 250;
  const matchPct = Math.round((analogy.overallStrength || 0) * 100);

  const titleLines = wrapText(title, 62, 2);
  const subtitleLines = wrapText(subtitle, 96, 2);
  const takeawayLines = wrapText(takeaway, 108, 3);

  const connectorMarkup = nodes
    .slice(0, -1)
    .map((node, i) => {
      const next = nodes[i + 1];
      const x1 = paddingX + i * (cardWidth + gap) + cardWidth;
      const x2 = paddingX + (i + 1) * (cardWidth + gap);
      const y = cardY + cardHeight / 2;
      const c1 = resolveHexColor(node.color, node.type);
      const c2 = resolveHexColor(next.color, next.type);
      const gradId = `exportGrad${i}`;
      return `
        <defs>
          <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="${c1}" />
            <stop offset="100%" stop-color="${c2}" />
          </linearGradient>
        </defs>
        <line x1="${x1 + 2}" y1="${y}" x2="${x2 - 6}" y2="${y}" stroke="url(#${gradId})" stroke-width="3" stroke-dasharray="5 4" />
        <polygon points="${x2 - 2},${y} ${x2 - 10},${y - 5} ${x2 - 10},${y + 5}" fill="${c2}" />
      `;
    })
    .join("");

  const nodesMarkup = nodes
    .map((node, i) => {
      const x = paddingX + i * (cardWidth + gap);
      const hex = resolveHexColor(node.color, node.type);
      const roleLabel = NODE_ROLE_META[node.type]?.badge || `Step ${i + 1}`;
      const labelLines = wrapText(node.label, Math.max(14, Math.floor((cardWidth - 32) / 9.2)), 2);
      const subLines = wrapText(node.sublabel || "", Math.max(16, Math.floor((cardWidth - 32) / 7.5)), 2);
      const descLines = wrapText(node.description || "", Math.max(18, Math.floor((cardWidth - 32) / 7)), 4);

      return `
        <g>
          <rect x="${x}" y="${cardY}" width="${cardWidth}" height="${cardHeight}" rx="14" fill="#0f172a" stroke="${hex}" stroke-width="2" stroke-opacity="0.85" />
          <rect x="${x + 14}" y="${cardY + 16}" width="88" height="22" rx="11" fill="${hex}" fill-opacity="0.16" />
          <text x="${x + 58}" y="${cardY + 31}" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" fill="${hex}">
            ${escapeXml(`STEP 0${i + 1}`)}
          </text>
          <text x="${x + cardWidth - 14}" y="${cardY + 31}" text-anchor="end" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11" font-weight="600" fill="#94a3b8">
            ${escapeXml(roleLabel)}
          </text>
          ${labelLines
            .map(
              (line, li) =>
                `<text x="${x + 16}" y="${cardY + 68 + li * 22}" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="16" font-weight="700" fill="#f8fafc">${escapeXml(line)}</text>`
            )
            .join("")}
          ${subLines
            .map(
              (line, li) =>
                `<text x="${x + 16}" y="${cardY + 116 + li * 17}" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12" font-weight="600" fill="${hex}">${escapeXml(line)}</text>`
            )
            .join("")}
          <line x1="${x + 16}" y1="${cardY + 152}" x2="${x + cardWidth - 16}" y2="${cardY + 152}" stroke="#1e293b" stroke-width="1" />
          ${descLines
            .map(
              (line, li) =>
                `<text x="${x + 16}" y="${cardY + 174 + li * 17}" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12" fill="#cbd5e1">${escapeXml(line)}</text>`
            )
            .join("")}
        </g>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#06070e" />
      <stop offset="55%" stop-color="#0d1224" />
      <stop offset="100%" stop-color="#090d1a" />
    </linearGradient>
    <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#00e5ff" />
      <stop offset="50%" stop-color="#4d7cff" />
      <stop offset="100%" stop-color="#a855f7" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" rx="20" fill="url(#bgGrad)" />
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="20" fill="none" stroke="#1e293b" stroke-width="2" />

  <!-- Header -->
  <rect x="${paddingX}" y="38" width="235" height="28" rx="14" fill="#00e5ff" fill-opacity="0.12" stroke="#00e5ff" stroke-opacity="0.35" />
  <text x="${paddingX + 14}" y="56" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11" font-weight="700" letter-spacing="1" fill="#00e5ff">
    BRIDGEMIND SOLUTION CARD
  </text>
  <rect x="${width - paddingX - 180}" y="38" width="180" height="28" rx="14" fill="#34d399" fill-opacity="0.14" stroke="#34d399" stroke-opacity="0.4" />
  <text x="${width - paddingX - 90}" y="56" text-anchor="middle" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" fill="#34d399">
    ${escapeXml(`${analogy.sourceDomain} • ${matchPct}% Match`)}
  </text>

  ${titleLines
    .map(
      (line, i) =>
        `<text x="${paddingX}" y="${104 + i * 32}" font-family="Outfit, Inter, Segoe UI, Arial, sans-serif" font-size="26" font-weight="800" fill="#f8fafc">${escapeXml(line)}</text>`
    )
    .join("")}
  ${subtitleLines
    .map(
      (line, i) =>
        `<text x="${paddingX}" y="${164 + i * 20}" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="14" fill="#94a3b8">${escapeXml(line)}</text>`
    )
    .join("")}

  <!-- Flow Nodes & Connectors -->
  ${connectorMarkup}
  ${nodesMarkup}

  <!-- Takeaway Footer -->
  <rect x="${paddingX}" y="492" width="${innerWidth}" height="132" rx="14" fill="#0b1324" stroke="#34d399" stroke-opacity="0.35" />
  <rect x="${paddingX}" y="492" width="6" height="132" rx="3" fill="url(#accentGrad)" />
  <text x="${paddingX + 24}" y="522" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="12" font-weight="700" letter-spacing="0.8" fill="#34d399">
    KEY TRANSFER TAKEAWAY
  </text>
  ${takeawayLines
    .map(
      (line, i) =>
        `<text x="${paddingX + 24}" y="${550 + i * 22}" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="15" fill="#e2e8f0">${escapeXml(line)}</text>`
    )
    .join("")}

  <text x="${width - paddingX}" y="654" text-anchor="end" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="11" fill="#64748b">
    ${escapeXml(`Source: ${analogy.sourceSystem}`)}
  </text>
</svg>`;
}

export default function SolutionVisualizer({ analogy: rawAnalogy }: SolutionVisualizerProps) {
  const analogy = useMemo(() => ensureIntuitiveContent(rawAnalogy), [rawAnalogy]);
  const reactUid = useId().replace(/:/g, "");

  const [viewMode, setViewMode] = useState<"technical" | "kidFriendly">("kidFriendly");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    analogy.visualDiagramData?.nodes[0]?.id || null
  );
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [showFullStory, setShowFullStory] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const domain = analogy.sourceDomain || "Cross-Domain Science";
  const kid = analogy.kidFriendlyExplanation!;
  const diagram = analogy.visualDiagramData!;
  const nodes = diagram.nodes;
  const technicalSections = useMemo(() => parseTechnicalSections(analogy), [analogy]);

  const activeNodeId = hoveredNodeId || selectedNodeId || nodes[0]?.id || null;
  const activeIndex = Math.max(
    0,
    nodes.findIndex((n) => n.id === activeNodeId)
  );
  const activeNode = nodes[activeIndex] || nodes[0];

  // Match an isomorphic mapping to the current step so the bridge is explicit
  const activeMapping = useMemo(() => {
    if (!analogy.mappings?.length) return null;
    if (activeIndex < analogy.mappings.length) {
      return analogy.mappings[activeIndex];
    }
    return analogy.mappings[0];
  }, [analogy.mappings, activeIndex]);

  const slug = (domain || "solution")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportCard = async (format: "png" | "svg" = "png") => {
    setIsExporting(true);
    setExportStatus(null);
    try {
      const svgString = buildInfographicSvg(
        analogy,
        nodes,
        diagram.title || kid.headline || `${domain} Solution Flow`,
        diagram.flowDescription || analogy.sourceSystem,
        kid.keyTakeaway || analogy.explanation
      );

      if (format === "svg") {
        const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
        triggerDownload(svgBlob, `bridgemind-${slug}-card.svg`);
        setExportStatus("SVG downloaded");
        return;
      }

      const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      const svgUrl = URL.createObjectURL(svgBlob);

      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const scale = 2;
          const canvas = document.createElement("canvas");
          canvas.width = 1200 * scale;
          canvas.height = 680 * scale;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(svgUrl);
            reject(new Error("Canvas context unavailable"));
            return;
          }
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0, 1200, 680);
          URL.revokeObjectURL(svgUrl);
          canvas.toBlob((pngBlob) => {
            if (pngBlob) {
              triggerDownload(pngBlob, `bridgemind-${slug}-card.png`);
              setExportStatus("PNG downloaded");
              resolve();
            } else {
              reject(new Error("PNG encoding failed"));
            }
          }, "image/png");
        };
        img.onerror = () => {
          URL.revokeObjectURL(svgUrl);
          reject(new Error("SVG render failed"));
        };
        img.src = svgUrl;
      });
    } catch {
      // Fallback to SVG download if PNG canvas export fails
      const svgString = buildInfographicSvg(
        analogy,
        nodes,
        diagram.title || kid.headline || `${domain} Solution Flow`,
        diagram.flowDescription || analogy.sourceSystem,
        kid.keyTakeaway || analogy.explanation
      );
      const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      triggerDownload(svgBlob, `bridgemind-${slug}-card.svg`);
      setExportStatus("SVG downloaded");
    } finally {
      setIsExporting(false);
      setTimeout(() => setExportStatus(null), 3000);
    }
  };

  const handleNodeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (nodes.length === 0) return;
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      nextIndex = (index + 1) % nodes.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      nextIndex = (index - 1 + nodes.length) % nodes.length;
    } else if (e.key === "Home") {
      e.preventDefault();
      nextIndex = 0;
    } else if (e.key === "End") {
      e.preventDefault();
      nextIndex = nodes.length - 1;
    }

    if (nextIndex !== null) {
      setSelectedNodeId(nodes[nextIndex].id);
    }
  };

  const storyText = kid.storyMetaphor || "";
  const isLongStory = storyText.length > 260;
  const displayedStory = isLongStory && !showFullStory ? `${storyText.slice(0, 255).trim()}…` : storyText;

  return (
    <div className={styles.visualizerContainer}>
      {/* ── Top Header & Mode Toggle ── */}
      <div className={styles.headerRow}>
        <div className={styles.titleGroup}>
          <span className={styles.titleBadge}>
            {viewMode === "kidFriendly" ? "💡 Intuitive View" : "🔬 Technical Mode"}
          </span>
          <h3 className={styles.mainTitle}>
            {viewMode === "kidFriendly"
              ? kid.headline || `How ${domain} Solves Your Challenge`
              : `Technical Transfer Blueprint: ${domain}`}
          </h3>
        </div>

        <div className={styles.modeToggleGroup} role="tablist" aria-label="Explanation mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "kidFriendly"}
            className={`${styles.toggleBtn} ${viewMode === "kidFriendly" ? styles.toggleActiveKid : ""}`}
            onClick={() => setViewMode("kidFriendly")}
          >
            💡 Intuitive View
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "technical"}
            className={`${styles.toggleBtn} ${viewMode === "technical" ? styles.toggleActiveTech : ""}`}
            onClick={() => setViewMode("technical")}
          >
            🔬 Technical Mode
          </button>
        </div>
      </div>

      {/* ── Content View: Intuitive vs Technical ── */}
      {viewMode === "kidFriendly" ? (
        <div className={styles.kidContainer}>
          {/* Key Takeaway First for Instant Clarity */}
          <div className={styles.takeawayBanner}>
            <span className={styles.takeawayIcon}>🌟</span>
            <div>
              <strong>At a Glance:</strong>
              <p>{kid.keyTakeaway}</p>
            </div>
          </div>

          {/* Intuitive Story Card */}
          <div className={styles.storyCard}>
            <div className={styles.storyHeader}>
              <span className={styles.storyIcon}>💡</span>
              <span className={styles.storyTitle}>Core Metaphor</span>
            </div>
            <p className={styles.storyText}>{displayedStory}</p>
            {isLongStory && (
              <button
                type="button"
                className={styles.storyToggleBtn}
                onClick={() => setShowFullStory((prev) => !prev)}
              >
                {showFullStory ? "Show less" : "Read full metaphor"}
              </button>
            )}
          </div>

          {/* Intuitive Steps */}
          <div className={styles.stepsGrid}>
            {kid.steps.map((step) => (
              <div key={step.stepNumber} className={styles.stepCard}>
                <div className={styles.stepBadgeRow}>
                  <span className={styles.stepIcon}>{step.icon}</span>
                  <span className={styles.stepNumberTag}>Step {step.stepNumber}</span>
                </div>
                <h4 className={styles.stepTitle}>{step.title}</h4>
                <div className={styles.simpleActionBox}>
                  <span className={styles.actionLabel}>Action</span>
                  <p>{step.simpleAction}</p>
                </div>
                <div className={styles.playgroundBox}>
                  <span className={styles.playgroundLabel}>Real-World Analogy</span>
                  <p>{step.playgroundAnalogy}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className={styles.techContainer}>
          <div className={styles.techSummaryStrip}>
            <div>
              <span className={styles.techStripLabel}>Source System</span>
              <strong className={styles.techStripValue}>{analogy.sourceSystem}</strong>
            </div>
            <div>
              <span className={styles.techStripLabel}>Transfer Confidence</span>
              <strong className={styles.techStripValue}>{Math.round(analogy.overallStrength * 100)}%</strong>
            </div>
          </div>

          <div className={styles.techGrid}>
            {technicalSections.map((section, idx) => (
              <div key={idx} className={styles.techBox}>
                <div className={styles.techBoxHeader}>
                  <span className={styles.techStepIndex}>{String(idx + 1).padStart(2, "0")}</span>
                  <h4 className={styles.techBoxTitle}>{section.title}</h4>
                </div>
                {section.paragraphs.map((p, pi) => (
                  <p key={pi} className={styles.techText}>
                    {p}
                  </p>
                ))}
                {section.bullets.length > 0 && (
                  <ul className={styles.techBullets}>
                    {section.bullets.map((b, bi) => (
                      <li key={bi}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Dynamic Visual Solution Flowchart / SVG Diagram ── */}
      <div className={styles.diagramSection}>
        <div className={styles.diagramHeaderRow}>
          <div>
            <h4 className={styles.diagramTitle}>
              <span className={styles.diagramDot} />
              {diagram.title || "Interactive Solution Flow Diagram"}
            </h4>
            <p className={styles.diagramSubtitle}>{diagram.flowDescription}</p>
          </div>
          <div className={styles.exportGroup}>
            {exportStatus && <span className={styles.exportToast}>✓ {exportStatus}</span>}
            <button
              type="button"
              className={styles.exportCardBtn}
              onClick={() => handleExportCard("png")}
              disabled={isExporting}
              title="Download high-resolution PNG solution card"
            >
              {isExporting ? "Rendering..." : "⬇ Export PNG"}
            </button>
            <button
              type="button"
              className={styles.exportCardBtnSecondary}
              onClick={() => handleExportCard("svg")}
              disabled={isExporting}
              title="Download scalable SVG infographic"
            >
              SVG
            </button>
          </div>
        </div>

        {/* Dynamic SVG Connector Track + Responsive Node Cards */}
        <div className={styles.flowchartCanvas}>
          {nodes.length > 1 && (
            <svg
              className={styles.flowSvg}
              viewBox="0 0 1000 72"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <filter id={`glow-${reactUid}`} x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
                {nodes.slice(0, -1).map((node, i) => {
                  const next = nodes[i + 1];
                  return (
                    <linearGradient
                      key={node.id}
                      id={`flowGrad-${reactUid}-${i}`}
                      x1="0%"
                      y1="0%"
                      x2="100%"
                      y2="0%"
                    >
                      <stop offset="0%" stopColor={resolveHexColor(node.color, node.type)} stopOpacity="0.95" />
                      <stop offset="100%" stopColor={resolveHexColor(next.color, next.type)} stopOpacity="0.95" />
                    </linearGradient>
                  );
                })}
              </defs>

              {/* Dynamic Connectors matching actual nodes.length */}
              {nodes.slice(0, -1).map((node, i) => {
                const count = nodes.length;
                const x1 = ((i + 0.5) / count) * 1000 + 20;
                const x2 = ((i + 1.5) / count) * 1000 - 20;
                const y = 36;
                const isAdjacentActive = activeIndex === i || activeIndex === i + 1;
                const particleColor = resolveHexColor(node.color, node.type);

                return (
                  <g key={`${node.id}-conn`}>
                    <line
                      x1={x1}
                      y1={y}
                      x2={x2}
                      y2={y}
                      stroke={`url(#flowGrad-${reactUid}-${i})`}
                      strokeWidth={isAdjacentActive ? 3.5 : 2}
                      strokeDasharray={isAdjacentActive ? "none" : "6 4"}
                      strokeOpacity={isAdjacentActive ? 1 : 0.5}
                    />
                    {/* Directional arrow */}
                    <polygon
                      points={`${x2 + 2},${y} ${x2 - 8},${y - 5} ${x2 - 8},${y + 5}`}
                      fill={resolveHexColor(nodes[i + 1].color, nodes[i + 1].type)}
                      opacity={isAdjacentActive ? 1 : 0.65}
                    />
                    {/* Animated Flow Particle */}
                    <circle
                      cy={y}
                      r={isAdjacentActive ? 4.5 : 3}
                      fill={particleColor}
                      filter={`url(#glow-${reactUid})`}
                    >
                      <animate
                        attributeName="cx"
                        values={`${x1};${x2}`}
                        dur={isAdjacentActive ? "1.6s" : "2.6s"}
                        repeatCount="indefinite"
                      />
                    </circle>
                  </g>
                );
              })}

              {/* Node Anchor Dots */}
              {nodes.map((node, i) => {
                const cx = ((i + 0.5) / nodes.length) * 1000;
                const isNodeActive = i === activeIndex;
                const hex = resolveHexColor(node.color, node.type);
                return (
                  <g key={`${node.id}-dot`}>
                    {isNodeActive && (
                      <circle cx={cx} cy={36} r={16} fill={hex} fillOpacity={0.18} />
                    )}
                    <circle
                      cx={cx}
                      cy={36}
                      r={isNodeActive ? 10 : 7}
                      fill={isNodeActive ? hex : "#0f172a"}
                      stroke={hex}
                      strokeWidth={2.5}
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {/* Render Interactive Diagram Nodes */}
          <div
            className={styles.nodesGrid}
            style={{
              gridTemplateColumns: `repeat(${Math.min(Math.max(nodes.length, 1), 5)}, minmax(0, 1fr))`,
            }}
          >
            {nodes.map((node, index) => {
              const isSelected = activeIndex === index;
              const hex = resolveHexColor(node.color, node.type);
              const roleMeta = NODE_ROLE_META[node.type] || { badge: `Step ${index + 1}` };

              return (
                <button
                  key={node.id}
                  type="button"
                  aria-pressed={isSelected}
                  className={`${styles.nodeCard} ${isSelected ? styles.nodeCardActive : ""}`}
                  style={{
                    borderColor: isSelected ? hex : "rgba(255, 255, 255, 0.1)",
                    boxShadow: isSelected ? `0 0 18px ${hex}33` : undefined,
                  }}
                  onClick={() => setSelectedNodeId(node.id)}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId(null)}
                  onFocus={() => setSelectedNodeId(node.id)}
                  onKeyDown={(e) => handleNodeKeyDown(e, index)}
                >
                  <div className={styles.nodeHeader}>
                    <span className={styles.nodeIcon}>{node.icon}</span>
                    <span className={styles.nodeRoleTag} style={{ color: hex, borderColor: `${hex}44` }}>
                      {roleMeta.badge}
                    </span>
                  </div>
                  <div className={styles.nodeStepLine}>Step {String(index + 1).padStart(2, "0")}</div>
                  <h5 className={styles.nodeLabel}>{node.label}</h5>
                  <p className={styles.nodeSublabel}>{node.sublabel}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Step-by-Step Mapping & Highlight Detail Box */}
        {activeNode && (
          <div
            className={styles.nodeDetailBox}
            style={{ borderLeftColor: resolveHexColor(activeNode.color, activeNode.type) }}
          >
            <div className={styles.nodeDetailTop}>
              <div>
                <span
                  className={styles.nodeDetailBadge}
                  style={{ color: resolveHexColor(activeNode.color, activeNode.type) }}
                >
                  Step {activeIndex + 1} of {nodes.length} • {NODE_ROLE_META[activeNode.type]?.badge || "Transfer Step"}
                </span>
                <h5 className={styles.nodeDetailTitle}>
                  <span style={{ marginRight: "0.45rem" }}>{activeNode.icon}</span>
                  {activeNode.label}
                </h5>
              </div>
              {nodes.length > 1 && (
                <div className={styles.stepNavBtns}>
                  <button
                    type="button"
                    className={styles.stepNavBtn}
                    onClick={() =>
                      setSelectedNodeId(nodes[(activeIndex - 1 + nodes.length) % nodes.length].id)
                    }
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    className={styles.stepNavBtn}
                    onClick={() => setSelectedNodeId(nodes[(activeIndex + 1) % nodes.length].id)}
                  >
                    Next →
                  </button>
                </div>
              )}
            </div>

            <p className={styles.nodeDetailDesc}>{activeNode.description || activeNode.sublabel}</p>

            {activeMapping && (
              <div className={styles.stepMappingStrip}>
                <span className={styles.stepMappingPill}>
                  <strong>Your Problem:</strong> {activeMapping.targetNode}
                </span>
                <span className={styles.stepMappingArrow}>⟷</span>
                <span className={styles.stepMappingPill}>
                  <strong>{domain}:</strong> {activeMapping.sourceNode}
                </span>
                <span className={styles.stepMappingScore}>
                  {Math.round(activeMapping.strength * 100)}% match
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

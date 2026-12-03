"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type {
  FullAnalysis,
  AnalogySuggestion,
  BrokenBridgeReport,
  HybridSolution,
  ImpactProblem,
  ProblemStructure,
} from "@/lib/analogy-engine";
import { getCleanPaperUrl } from "@/lib/paper-utils";
import type { StructuralPattern } from "@/lib/seed-data";
import SolutionVisualizer from "@/components/SolutionVisualizer";
import IsomorphismGraph from "@/components/IsomorphismGraph";
import StructureCompletionDiagram from "@/components/StructureCompletionDiagram";
import styles from "./analyze.module.css";

/* ══════════════════════════════════════════════
   CONFIDENCE RING — SVG Circular Score
   ══════════════════════════════════════════════ */

function ConfidenceRing({
  value,
  size = 64,
  label,
}: {
  value: number;
  size?: number;
  label?: string;
}) {
  const radius = (size - 8) / 2;
  const circumference = 2 * Math.PI * radius;
  const [animatedValue, setAnimatedValue] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setAnimatedValue(value), 80);
    return () => clearTimeout(timer);
  }, [value]);

  const strokeDashoffset = circumference - animatedValue * circumference;
  const percentage = Math.round(value * 100);

  const getColor = () => {
    if (value >= 0.8) return "var(--accent-green)";
    if (value >= 0.6) return "var(--accent-cyan)";
    if (value >= 0.4) return "var(--accent-amber)";
    return "var(--accent-red)";
  };

  return (
    <div className={styles.confidenceRing}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="4"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={getColor()}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className={styles.confidenceValue}>
        <span className={styles.confidencePercent} style={{ color: getColor() }}>
          {percentage}%
        </span>
        {label && <span className={styles.confidenceLabel}>{label}</span>}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   EXPORT BUTTON — Clean Markdown Copy & Download
   ══════════════════════════════════════════════ */

function escapeMdCell(value: string): string {
  return (value || "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function buildMarkdownReport(analysis: FullAnalysis): string {
  const bestMatch = analysis.analogies.reduce((acc, a) => Math.max(acc, a.overallStrength), 0);
  const lines: string[] = [
    "# BridgeMind Cross-Domain Analysis Report",
    "",
    `> **Problem:** ${analysis.problem}`,
    `> **Abstract Pattern:** ${analysis.structure.abstractPattern}`,
    `> **Best Match Strength:** ${Math.round(bestMatch * 100)}%`,
    "",
    "---",
    "",
    "## 1. Executive Summary",
    "",
    analysis.structure.summary,
    "",
    `**Synthesized Solution:** ${analysis.hybridSolution.name} — ${analysis.hybridSolution.description}`,
    "",
    "## 2. Structural Extraction",
    "",
    `Extracted **${analysis.structure.elements.length}** structural elements:`,
    "",
    "| Type | Element | Role in System |",
    "| :--- | :--- | :--- |",
    ...analysis.structure.elements.map(
      (el) => `| \`${el.type}\` | ${escapeMdCell(el.name)} | ${escapeMdCell(el.description)} |`
    ),
    "",
    `## 3. Cross-Domain Analogies (${analysis.analogies.length})`,
    "",
  ];

  analysis.analogies.forEach((a, i) => {
    const cleanUrl = getCleanPaperUrl(a.sourceSystem, a.url);
    lines.push(
      `### ${i + 1}. ${a.analogyName || a.sourceSystem} (${a.sourceDomain}) — ${Math.round(a.overallStrength * 100)}% match`,
      "",
      `- **Source System:** ${a.sourceSystem}`,
      `- **Reference:** ${cleanUrl}`,
      "",
      a.explanation,
      "",
      "| Your Problem | Analogous Domain | Strength | Rationale |",
      "| :--- | :--- | :---: | :--- |",
      ...a.mappings.map(
        (m) =>
          `| ${escapeMdCell(m.targetNode)} | ${escapeMdCell(m.sourceNode)} | ${Math.round(m.strength * 100)}% | ${escapeMdCell(m.reason)} |`
      ),
      "",
      "**Transferable Solutions:**",
      ...a.transferableSolutions.map((s) => `- ${s}`),
      ""
    );
  });

  if (analysis.brokenBridgeReports.length > 0) {
    const report = analysis.brokenBridgeReports[0];
    lines.push(
      "## 4. Broken Bridge & Adaptation Analysis",
      "",
      `- **Direct Transfers (${report.directTransfers.length}):** ${report.directTransfers.map((d) => d.element).join(", ") || "None"}`,
      `- **Adapted Transfers (${report.adaptedTransfers.length}):** ${report.adaptedTransfers.map((d) => d.element).join(", ") || "None"}`,
      `- **Structural Breaks (${report.failures.length}):** ${report.failures.map((f) => `${f.breakPoint} (${f.severity})`).join(", ") || "None"}`,
      ""
    );
    if (report.failures.length > 0) {
      report.failures.forEach((f) => {
        lines.push(`- **${f.breakPoint}** (${f.severity}): ${f.reason} *Innovation:* ${f.innovation}`);
      });
      lines.push("");
    }
  }

  lines.push(
    "## 5. Hybrid Solution",
    "",
    `### ${analysis.hybridSolution.name}`,
    "",
    analysis.hybridSolution.synthesis,
    "",
    "**Contributing Components:**",
    ...analysis.hybridSolution.components.map(
      (c) => `- **${c.sourceDomain}** — *${c.principle}*: ${c.contribution}`
    ),
    "",
    "**Key Risks:**",
    ...analysis.hybridSolution.risks.map((r) => `- ${r}`),
    "",
    "**Testing Recommendations:**",
    ...analysis.hybridSolution.testingRecommendations.map((t) => `- ${t}`),
    ""
  );

  if (analysis.impactProblems.length > 0) {
    lines.push(
      `## 6. Same-Structure Global Problems (${analysis.impactProblems.length})`,
      "",
      "| Problem | Domain | Status | Impact | Similarity | Feasibility |",
      "| :--- | :--- | :--- | :--- | :---: | :---: |",
      ...analysis.impactProblems.map(
        (p) =>
          `| ${escapeMdCell(p.title)} | ${escapeMdCell(p.domain)} | ${p.status} | ${p.socialImpact} | ${Math.round(p.structuralSimilarity * 100)}% | ${Math.round(p.transferFeasibility * 100)}% |`
      ),
      ""
    );
  }

  if (analysis.matchedPattern) {
    lines.push(
      `## 7. Universal Pattern Match (#${analysis.matchedPattern.number}: ${analysis.matchedPattern.name})`,
      "",
      analysis.matchedPattern.abstractDescription,
      ""
    );
  }

  lines.push("---", "*Generated by BridgeMind Universal Analogy Engine*");
  return lines.join("\n");
}

function ExportButton({ analysis }: { analysis: FullAnalysis }) {
  const [copied, setCopied] = useState(false);

  const handleCopyMarkdown = async () => {
    const markdown = buildMarkdownReport(analysis);
    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = markdown;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMarkdown = () => {
    const markdown = buildMarkdownReport(analysis);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bridgemind-analysis-report.md";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className={styles.exportActions}>
      <button
        type="button"
        className={styles.exportBtn}
        onClick={handleCopyMarkdown}
        title="Copy structured Markdown report to clipboard"
      >
        {copied ? (
          <>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent-green)" strokeWidth="2">
              <polyline points="20 6 9 17 4 12" />
            </svg>
            Copied MD
          </>
        ) : (
          <>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 4h2a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2h2" />
              <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
            </svg>
            Copy MD
          </>
        )}
      </button>
      <button
        type="button"
        className={styles.exportBtn}
        onClick={handleDownloadMarkdown}
        title="Download report as .md file"
      >
        ⬇ .md
      </button>
    </div>
  );
}

/* ══════════════════════════════════════════════
   DETAILED ANALOGY BREAKDOWN (Progressive Disclosure)
   ══════════════════════════════════════════════ */

function DetailedAnalogyBreakdown({ analogy }: { analogy: AnalogySuggestion }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className={styles.analogyAccordion}>
      <button
        type="button"
        className={`${styles.analogyAccordionToggle} ${isOpen ? styles.analogyAccordionToggleOpen : ""}`}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className={styles.analogyAccordionLabel}>
          {isOpen ? "Hide Research Deep-Dive" : "Show Research Deep-Dive (Problem, Root Mechanism & Structural Comparison)"}
        </span>
        <span className={`${styles.analogyAccordionChevron} ${isOpen ? styles.analogyAccordionChevronOpen : ""}`}>
          ›
        </span>
      </button>

      <div className={`${styles.analogyAccordionContent} ${isOpen ? styles.analogyAccordionContentOpen : ""}`}>
        <div className={styles.detailedAnalogyBreakdown}>
          <div className={styles.breakdownBox}>
            <div className={styles.breakdownHeader}>
              <span className={styles.breakdownIcon}>🎯</span>
              <span>What Problem Was Solved ({analogy.sourceDomain})</span>
            </div>
            <p className={styles.breakdownText}>{analogy.targetProblem || analogy.explanation}</p>
          </div>

          {analogy.problemMechanism && (
            <div className={styles.breakdownBox}>
              <div className={styles.breakdownHeader}>
                <span className={styles.breakdownIcon}>⚡</span>
                <span>Why It Happens</span>
              </div>
              <p className={styles.breakdownText}>{analogy.problemMechanism}</p>
            </div>
          )}

          {analogy.targetSolution && (
            <div className={styles.breakdownBox}>
              <div className={styles.breakdownHeader}>
                <span className={styles.breakdownIcon}>🔧</span>
                <span>How They Fixed It</span>
              </div>
              <p className={styles.breakdownText}>{analogy.targetSolution}</p>
            </div>
          )}

          {analogy.structuralComparison && (
            <div className={styles.breakdownBox}>
              <div className={styles.breakdownHeader}>
                <span className={styles.breakdownIcon}>🔀</span>
                <span>Why These Two Problems Match</span>
              </div>
              <p className={styles.breakdownText}>{analogy.structuralComparison}</p>
            </div>
          )}

          <div className={styles.paperFooterRow}>
            <span className={styles.paperFooterLabel}>
              📄 Source Paper: <strong>{analogy.sourceSystem}</strong>
            </span>
            <a
              href={getCleanPaperUrl(analogy.sourceSystem, analogy.url)}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.paperBtn}
            >
              View Published Research Paper ↗
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   STRUCTURAL EXTRACTION PANEL (Progressive Disclosure)
   ══════════════════════════════════════════════ */

function StructurePanel({ structure }: { structure: ProblemStructure }) {
  const [showAllElements, setShowAllElements] = useState(false);

  const typeColors: Record<string, string> = {
    entity: "cyan",
    constraint: "amber",
    goal: "green",
    flow: "blue",
    bottleneck: "red",
    feedback: "purple",
    dependency: "amber",
    risk: "red",
  };

  const typeIcons: Record<string, string> = {
    entity: "⬡",
    constraint: "⊘",
    goal: "◎",
    flow: "→",
    bottleneck: "⊗",
    feedback: "↻",
    dependency: "⊷",
    risk: "⚠",
  };

  const visibleElements = showAllElements ? structure.elements : structure.elements.slice(0, 4);

  return (
    <div className={styles.structPanel}>
      <div className={styles.panelHeaderSplit}>
        <h3 className={styles.panelTitle} style={{ marginBottom: 0 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="2">
            <polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5 12 2" />
            <line x1="12" y1="22" x2="12" y2="15.5" />
            <polyline points="22 8.5 12 15.5 2 8.5" />
          </svg>
          Extracted Problem Structure ({structure.elements.length} elements)
        </h3>
        {structure.elements.length > 4 && (
          <button
            type="button"
            className={styles.inlineLinkBtn}
            onClick={() => setShowAllElements((prev) => !prev)}
          >
            {showAllElements ? "Show fewer" : `Show all ${structure.elements.length}`}
          </button>
        )}
      </div>

      <div className={styles.elementGrid} style={{ marginTop: "14px" }}>
        {visibleElements.map((el, i) => (
          <div key={i} className={styles.element}>
            <div className={styles.elementHeader}>
              <span className={styles.elementIcon}>{typeIcons[el.type] || "•"}</span>
              <span className={`tag tag-${typeColors[el.type] || "cyan"}`}>{el.type}</span>
            </div>
            <span className={styles.elementName}>{el.name}</span>
            <span className={styles.elementDesc}>{el.description}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   BROKEN BRIDGE REPORT
   ══════════════════════════════════════════════ */

function BrokenBridgePanel({ report }: { report: BrokenBridgeReport }) {
  const [expandedSection, setExpandedSection] = useState<string | null>("failures");

  const toggleSection = (id: string) => {
    setExpandedSection(expandedSection === id ? null : id);
  };

  const totalItems =
    report.directTransfers.length + report.adaptedTransfers.length + report.failures.length;

  return (
    <div className={styles.bridgePanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-red)" strokeWidth="2">
          <path d="M12 9v2m0 4h.01M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" />
        </svg>
        Broken Bridge Analysis
      </h3>

      <div className={styles.severitySummary}>
        <div className={styles.severityBar}>
          {totalItems > 0 && (
            <>
              <div
                className={styles.severitySegment}
                style={{
                  width: `${(report.directTransfers.length / totalItems) * 100}%`,
                  background: "var(--accent-green)",
                }}
              />
              <div
                className={styles.severitySegment}
                style={{
                  width: `${(report.adaptedTransfers.length / totalItems) * 100}%`,
                  background: "var(--accent-amber)",
                }}
              />
              <div
                className={styles.severitySegment}
                style={{
                  width: `${(report.failures.length / totalItems) * 100}%`,
                  background: "var(--accent-red)",
                }}
              />
            </>
          )}
        </div>
        <div className={styles.severityLabels}>
          <span style={{ color: "var(--accent-green)" }}>{report.directTransfers.length} transferable</span>
          <span style={{ color: "var(--accent-amber)" }}>{report.adaptedTransfers.length} adapted</span>
          <span style={{ color: "var(--accent-red)" }}>{report.failures.length} breaks</span>
        </div>
      </div>

      <div className={styles.bridgeSection}>
        <button
          type="button"
          className={`${styles.bridgeSectionTitle} ${styles.bridgeSectionToggle}`}
          onClick={() => toggleSection("direct")}
        >
          <span className={styles.bridgeIcon} style={{ color: "var(--accent-green)" }}>✓</span>
          Direct Transfers
          <span className={styles.bridgeCount}>{report.directTransfers.length}</span>
          <span className={`${styles.bridgeChevron} ${expandedSection === "direct" ? styles.bridgeChevronOpen : ""}`}>›</span>
        </button>
        {expandedSection === "direct" &&
          report.directTransfers.map((t, i) => (
            <div key={i} className={styles.bridgeItem}>
              <span className={styles.bridgeItemName}>{t.element}</span>
              <span className={styles.bridgeItemDesc}>{t.explanation}</span>
            </div>
          ))}
      </div>

      <div className={styles.bridgeSection}>
        <button
          type="button"
          className={`${styles.bridgeSectionTitle} ${styles.bridgeSectionToggle}`}
          onClick={() => toggleSection("adapted")}
        >
          <span className={styles.bridgeIcon} style={{ color: "var(--accent-amber)" }}>⚠</span>
          Transfers with Adaptation
          <span className={styles.bridgeCount}>{report.adaptedTransfers.length}</span>
          <span className={`${styles.bridgeChevron} ${expandedSection === "adapted" ? styles.bridgeChevronOpen : ""}`}>›</span>
        </button>
        {expandedSection === "adapted" &&
          report.adaptedTransfers.map((t, i) => (
            <div key={i} className={styles.bridgeItem}>
              <span className={styles.bridgeItemName}>{t.element}</span>
              <span className={styles.bridgeItemDesc}>{t.adaptation}</span>
              <span className={styles.bridgeRisk}>Risk: {t.risk}</span>
            </div>
          ))}
      </div>

      <div className={styles.bridgeSection}>
        <button
          type="button"
          className={`${styles.bridgeSectionTitle} ${styles.bridgeSectionToggle}`}
          onClick={() => toggleSection("failures")}
        >
          <span className={styles.bridgeIcon} style={{ color: "var(--accent-red)" }}>✗</span>
          Structural Breaks
          <span className={styles.bridgeCount}>{report.failures.length}</span>
          <span className={`${styles.bridgeChevron} ${expandedSection === "failures" ? styles.bridgeChevronOpen : ""}`}>›</span>
        </button>
        {expandedSection === "failures" &&
          report.failures.map((f, i) => (
            <div key={i} className={`${styles.bridgeItem} ${styles.bridgeFailure}`}>
              <div className={styles.bridgeFailHeader}>
                <span className={styles.bridgeItemName}>{f.breakPoint}</span>
                <span className={`tag tag-${f.severity === "high" ? "red" : f.severity === "medium" ? "amber" : "blue"}`}>
                  {f.severity}
                </span>
              </div>
              <span className={styles.bridgeItemDesc}>{f.reason}</span>
              <div className={styles.bridgeInnovation}>
                <span className={styles.bridgeInnovationLabel}>💡 Innovation at the break:</span>
                <span>{f.innovation}</span>
              </div>
            </div>
          ))}
      </div>

      {report.innovationOpportunities.length > 0 && (
        <div className={styles.bridgeSection}>
          <button
            type="button"
            className={`${styles.bridgeSectionTitle} ${styles.bridgeSectionToggle}`}
            onClick={() => toggleSection("innovation")}
          >
            <span className={styles.bridgeIcon} style={{ color: "var(--accent-purple)" }}>✦</span>
            Innovation Opportunities
            <span className={styles.bridgeCount}>{report.innovationOpportunities.length}</span>
            <span className={`${styles.bridgeChevron} ${expandedSection === "innovation" ? styles.bridgeChevronOpen : ""}`}>›</span>
          </button>
          {expandedSection === "innovation" && (
            <ul className={styles.innovationList}>
              {report.innovationOpportunities.map((opp, i) => (
                <li key={i}>{opp}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════
   HYBRID SOLUTION COMPOSER
   ══════════════════════════════════════════════ */

function HybridPanel({ solution }: { solution: HybridSolution }) {
  const domainColors = ["cyan", "purple", "amber", "green", "blue"];
  const [expandedComponent, setExpandedComponent] = useState<number | null>(0);
  const [showTestingDetails, setShowTestingDetails] = useState(false);

  return (
    <div className={styles.hybridPanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-purple)" strokeWidth="2">
          <path d="M12 2L2 7l10 5 10-5-10-5z" />
          <path d="M2 17l10 5 10-5" />
          <path d="M2 12l10 5 10-5" />
        </svg>
        Hybrid Solution
      </h3>

      <div className={styles.hybridName}>{solution.name}</div>
      <p className={styles.hybridDesc}>{solution.description}</p>

      <div className={styles.domainContribBar}>
        {solution.components.map((comp, i) => (
          <div
            key={i}
            className={styles.domainContribSegment}
            style={{
              flex: 1,
              background: `var(--accent-${domainColors[i % domainColors.length]})`,
              opacity: expandedComponent === i ? 1 : 0.65,
            }}
            title={comp.sourceDomain}
          />
        ))}
      </div>
      <div className={styles.domainContribLabels}>
        {solution.components.map((comp, i) => (
          <span
            key={i}
            style={{
              color: `var(--accent-${domainColors[i % domainColors.length]})`,
              flex: 1,
              textAlign: "center",
              fontSize: "0.68rem",
            }}
          >
            {comp.sourceDomain}
          </span>
        ))}
      </div>

      <div className={styles.hybridComponents}>
        <h4 className={styles.hybridComponentsTitle}>Component Sources</h4>
        {solution.components.map((comp, i) => (
          <button
            key={i}
            type="button"
            className={`${styles.hybridComponent} ${expandedComponent === i ? styles.hybridComponentExpanded : ""}`}
            onClick={() => setExpandedComponent(expandedComponent === i ? null : i)}
          >
            <div className={styles.hybridComponentHeader}>
              <span className={`tag tag-${domainColors[i % domainColors.length]}`}>
                {comp.sourceDomain}
              </span>
              <span className={styles.hybridExpandIcon}>{expandedComponent === i ? "−" : "+"}</span>
            </div>
            <div className={styles.hybridPrinciple}>{comp.principle}</div>
            {expandedComponent === i && (
              <div className={styles.hybridContribution}>{comp.contribution}</div>
            )}
          </button>
        ))}
      </div>

      <div className={styles.hybridSynthesis}>
        <h4>⚡ Synthesis</h4>
        <p>{solution.synthesis}</p>
      </div>

      <button
        type="button"
        className={styles.inlineLinkBtn}
        onClick={() => setShowTestingDetails((prev) => !prev)}
      >
        {showTestingDetails
          ? "Hide Risks & Pilot Validation ▲"
          : `View Risks (${solution.risks.length}) & Testing Plan (${solution.testingRecommendations.length}) ▼`}
      </button>

      {showTestingDetails && (
        <div className={styles.hybridExtraGrid}>
          <div className={styles.hybridRisks}>
            <h4>⚠ Risks</h4>
            <ul>
              {solution.risks.map((risk, i) => (
                <li key={i}>{risk}</li>
              ))}
            </ul>
          </div>

          <div className={styles.hybridTesting}>
            <h4>🧪 Testing Recommendations</h4>
            <ul>
              {solution.testingRecommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════
   IMPACT PROBLEM FINDER (Dynamic Data from Analysis)
   ══════════════════════════════════════════════ */

function buildImpactTransferDetails(problem: ImpactProblem, analysis: FullAnalysis) {
  const topAnalogy = analysis.analogies[0];
  const matchedComponent =
    analysis.hybridSolution.components.find(
      (c) => c.sourceDomain.toLowerCase() === problem.domain.toLowerCase()
    ) || analysis.hybridSolution.components[0];

  const keyElements = analysis.structure.elements
    .filter((e) => e.type === "bottleneck" || e.type === "constraint" || e.type === "feedback" || e.type === "flow")
    .slice(0, 3)
    .map((e) => e.name);

  const elementPhrase =
    keyElements.length > 0
      ? keyElements.join(", ")
      : analysis.structure.keywords.slice(0, 3).join(", ");

  const patternLabel =
    analysis.matchedPattern?.name || analysis.structure.abstractPattern || "shared structural dynamics";

  const similarityPct = Math.round(problem.structuralSimilarity * 100);

  const whyMaps = elementPhrase
    ? `${similarityPct}% structural alignment under "${patternLabel}", driven by shared ${elementPhrase} dynamics.`
    : `${similarityPct}% structural alignment via "${patternLabel}" across ${problem.domain}.`;

  const recommendedStep = matchedComponent
    ? `Apply ${matchedComponent.sourceDomain}'s "${matchedComponent.principle}" (${matchedComponent.contribution}) to address "${problem.title}".`
    : topAnalogy?.transferableSolutions?.[0]
    ? `Adapt ${topAnalogy.sourceDomain}'s mechanism: ${topAnalogy.transferableSolutions[0]}`
    : analysis.hybridSolution.testingRecommendations[0] ||
      `Pilot ${analysis.hybridSolution.name} in ${problem.domain} and benchmark against current throughput.`;

  return { whyMaps, recommendedStep };
}

function ImpactPanel({
  problems,
  analysis,
}: {
  problems: ImpactProblem[];
  analysis: FullAnalysis;
}) {
  const statusColors: Record<string, string> = {
    solved: "green",
    "partially-solved": "amber",
    unsolved: "red",
    untried: "purple",
  };

  const impactColors: Record<string, string> = {
    low: "blue",
    medium: "amber",
    high: "red",
    critical: "red",
  };

  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const avgFeasibility = problems.length
    ? Math.round((problems.reduce((a, p) => a + p.transferFeasibility, 0) / problems.length) * 100)
    : 0;

  return (
    <div className={styles.impactPanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-green)" strokeWidth="2">
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
        </svg>
        Same-Structure Global Problems
      </h3>

      <div className={styles.impactHeaderSummary}>
        <div>
          <p className={styles.impactSubtitle}>
            High-impact challenges sharing the &ldquo;{analysis.structure.abstractPattern}&rdquo; pattern.
            Solutions from {analysis.hybridSolution.name} can transfer directly to these domains.
          </p>
        </div>
        <div className={styles.impactSummaryBadge}>
          <span className={styles.impactSummaryNum}>{avgFeasibility}%</span>
          <span className={styles.impactSummaryText}>Avg Feasibility</span>
        </div>
      </div>

      <div className={styles.impactGrid}>
        {problems.map((problem, i) => {
          const { whyMaps, recommendedStep } = buildImpactTransferDetails(problem, analysis);
          return (
            <div
              key={i}
              className={`${styles.impactCard} ${expandedIndex === i ? styles.impactCardExpanded : ""}`}
            >
              <div className={styles.impactCardHeader}>
                <span className={styles.impactTitle}>{problem.title}</span>
                <div className={styles.impactTags}>
                  <span className={`tag tag-${statusColors[problem.status] || "blue"}`}>
                    {problem.status.replace("-", " ")}
                  </span>
                  <span className={`tag tag-${impactColors[problem.socialImpact] || "amber"}`}>
                    {problem.socialImpact} impact
                  </span>
                </div>
              </div>

              <div className={styles.impactDomain}>{problem.domain}</div>
              <p className={styles.impactDesc}>{problem.description}</p>

              <div className={styles.impactRings}>
                <ConfidenceRing value={problem.structuralSimilarity} size={54} label="Similarity" />
                <ConfidenceRing value={problem.transferFeasibility} size={54} label="Feasibility" />
              </div>

              <div className={styles.impactScale}>{problem.scale}</div>

              <button
                type="button"
                className={styles.impactExpandBtn}
                onClick={() => setExpandedIndex(expandedIndex === i ? null : i)}
              >
                {expandedIndex === i ? "Hide Transfer Details ▲" : "View Transfer Details ▼"}
              </button>

              {expandedIndex === i && (
                <div className={styles.impactDetails}>
                  <div className={styles.impactDetailItem}>
                    <span className={styles.impactDetailLabel}>Why structure maps:</span>
                    <p>{whyMaps}</p>
                  </div>
                  <div className={styles.impactDetailItem}>
                    <span className={styles.impactDetailLabel}>Recommended Transfer Step:</span>
                    <p>{recommendedStep}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   PATTERN MATCH PANEL
   ══════════════════════════════════════════════ */

function PatternPanel({ pattern }: { pattern: StructuralPattern }) {
  return (
    <div className={styles.patternPanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-amber)" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
        </svg>
        Universal Pattern Match
      </h3>

      <div className={styles.patternHeader}>
        <span className={styles.patternNumber}>Pattern #{pattern.number}</span>
        <span className={styles.patternName}>{pattern.name}</span>
      </div>

      <p className={styles.patternDesc}>{pattern.abstractDescription}</p>

      <div className={styles.patternDomains}>
        <h4>Appears in {pattern.domainCount} domains:</h4>
        <div className={styles.patternExamples}>
          {pattern.examples.slice(0, 6).map((ex, i) => (
            <div key={i} className={styles.patternExample}>
              <span className="tag tag-cyan">{ex.domain}</span>
              <span className={styles.patternExProblem}>{ex.problem}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.patternSolutions}>
        <h4>Common Solutions:</h4>
        <ul>
          {pattern.commonSolutions.map((sol, i) => (
            <li key={i}>{sol}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   MECHANISM DISCOVERY PANEL (V2)
   ══════════════════════════════════════════════ */

function MechanismPanel({ mechanism }: { mechanism: NonNullable<FullAnalysis["discoveredMechanism"]> }) {
  const [expandedChain, setExpandedChain] = useState<number | null>(null);

  const chainTypeColors: Record<string, string> = {
    "positive-feedback": "red",
    "negative-feedback": "green",
    cascade: "amber",
    buffered: "blue",
    linear: "cyan",
    cyclic: "purple",
  };

  return (
    <div className={styles.structPanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-purple)" strokeWidth="2">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
        </svg>
        Mechanism Discovery
      </h3>

      <p className={styles.structSummary}>{mechanism.mechanismSummary}</p>

      <div className={styles.structAbstract} style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center", flexDirection: "row" }}>
        <span>
          <span className={styles.structAbstractLabel}>Dominant Chain:</span>
          <span className={`tag tag-${chainTypeColors[mechanism.signature.dominantChainType] || "cyan"}`} style={{ marginLeft: "0.3rem" }}>
            {mechanism.signature.dominantChainType}
          </span>
        </span>
        <span>
          <span className={styles.structAbstractLabel}>Feedback Loops:</span>
          <span className={styles.structAbstractValue}> {mechanism.signature.feedbackCount}</span>
        </span>
        <span>
          <span className={styles.structAbstractLabel}>Cascade Depth:</span>
          <span className={styles.structAbstractValue}> {mechanism.signature.cascadeDepth}</span>
        </span>
      </div>

      <div style={{ margin: "1rem 0" }}>
        <h4 style={{ fontSize: "0.85rem", color: "rgba(255,255,255,0.7)", marginBottom: "0.5rem" }}>
          Functional Role Profile
        </h4>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {Object.entries(mechanism.signature.roleProfile)
            .filter(([, v]) => v > 0)
            .map(([role, count]) => (
              <span key={role} className="tag tag-cyan" style={{ display: "flex", gap: "0.3rem", alignItems: "center" }}>
                {role} <strong>×{count}</strong>
              </span>
            ))}
        </div>
      </div>

      {mechanism.causalChains.length > 0 && (
        <div style={{ marginTop: "1.25rem" }}>
          <h4 style={{ fontSize: "0.85rem", color: "rgba(255,255,255,0.7)", marginBottom: "0.75rem" }}>
            Extracted Causal Chains ({mechanism.causalChains.length})
          </h4>
          {mechanism.causalChains.map((chain, i) => (
            <div
              key={i}
              style={{
                padding: "0.75rem 1rem",
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: "8px",
                marginBottom: "0.5rem",
                cursor: "pointer",
              }}
              onClick={() => setExpandedChain(expandedChain === i ? null : i)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <span className={`tag tag-${chainTypeColors[chain.chainType] || "cyan"}`}>{chain.chainType}</span>
                <span style={{ color: "var(--accent-cyan)", fontWeight: 600 }}>{chain.trigger}</span>
                <span style={{ color: "rgba(255,255,255,0.4)" }}>→</span>
                {chain.mediators.slice(0, 2).map((m, j) => (
                  <React.Fragment key={j}>
                    <span style={{ color: "var(--accent-amber)" }}>{m}</span>
                    <span style={{ color: "rgba(255,255,255,0.4)" }}>→</span>
                  </React.Fragment>
                ))}
                <span style={{ color: "var(--accent-green)", fontWeight: 600 }}>{chain.effect}</span>
              </div>
              {expandedChain === i && chain.regulators.length > 0 && (
                <div style={{ marginTop: "0.5rem", paddingTop: "0.5rem", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                  <span style={{ fontSize: "0.75rem", color: "rgba(255,255,255,0.5)" }}>Regulators: </span>
                  {chain.regulators.map((r, j) => (
                    <span key={j} className="tag tag-purple" style={{ marginLeft: "0.25rem" }}>
                      {r}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {mechanism.causalLinks.length > 0 && (
        <div style={{ marginTop: "1.25rem" }}>
          <h4 style={{ fontSize: "0.85rem", color: "rgba(255,255,255,0.7)", marginBottom: "0.75rem" }}>
            Raw Causal Links ({mechanism.causalLinks.length})
          </h4>
          <div className={styles.elementGrid}>
            {mechanism.causalLinks.slice(0, 8).map((link, i) => (
              <div key={i} className={styles.element}>
                <div className={styles.elementHeader}>
                  <span
                    className={`tag tag-${
                      link.type === "inhibits" || link.type === "degrades"
                        ? "red"
                        : link.type === "amplifies"
                        ? "amber"
                        : "green"
                    }`}
                  >
                    {link.type}
                  </span>
                  <span style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.4)" }}>
                    {Math.round(link.confidence * 100)}%
                  </span>
                </div>
                <span className={styles.elementName}>{link.cause}</span>
                <span style={{ color: "rgba(255,255,255,0.3)", fontSize: "0.75rem" }}>→ {link.effect}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ marginTop: "1rem", padding: "0.5rem 0.75rem", background: "rgba(0,229,255,0.05)", borderRadius: "6px", border: "1px solid rgba(0,229,255,0.15)" }}>
        <span style={{ fontSize: "0.72rem", color: "rgba(0,229,255,0.7)", fontWeight: 600 }}>MECHANISM FINGERPRINT: </span>
        <code style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.6)" }}>
          {mechanism.signature.abstractFingerprint}
        </code>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   STRUCTURAL COMPLETION PANEL (V2)
   ══════════════════════════════════════════════ */

function CompletionPanel({
  completion,
  analogies,
}: {
  completion: NonNullable<FullAnalysis["structuralCompletion"]>;
  analogies: AnalogySuggestion[];
}) {
  const [showRawDetails, setShowRawDetails] = useState(false);

  const severityColors: Record<string, string> = {
    critical: "red",
    important: "amber",
    optional: "blue",
  };

  return (
    <div className={styles.structPanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-green)" strokeWidth="2">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
        Structural Completion
      </h3>

      <div style={{ display: "flex", alignItems: "center", gap: "1.5rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
        <ConfidenceRing value={completion.completenessScore} size={80} label="Completeness" />
        <div>
          <div className={styles.structAbstract} style={{ marginBottom: "6px" }}>
            <span className={styles.structAbstractLabel}>Archetype Match:</span>
            <span className={styles.structAbstractValue}> {completion.archetypeMatch}</span>
          </div>
          <p style={{ fontSize: "0.8rem", color: "rgba(255,255,255,0.6)", marginTop: "0.25rem" }}>
            {completion.gaps.length} gap{completion.gaps.length !== 1 ? "s" : ""} detected ·{" "}
            {completion.inferredElements.length} element{completion.inferredElements.length !== 1 ? "s" : ""} inferred
          </p>
        </div>
      </div>

      {/* Visual A <-> a / D <-> ? Alignment Diagram */}
      <StructureCompletionDiagram completion={completion} analogies={analogies} />

      {(completion.gaps.length > 0 || completion.inferredElements.length > 0) && (
        <div style={{ marginTop: "1rem" }}>
          <button
            type="button"
            className={styles.inlineLinkBtn}
            onClick={() => setShowRawDetails((prev) => !prev)}
          >
            {showRawDetails
              ? "Hide Detailed Gap & Inference List ▲"
              : `View Detailed Gap & Inference List (${completion.gaps.length + completion.inferredElements.length}) ▼`}
          </button>
        </div>
      )}

      {showRawDetails && completion.gaps.length > 0 && (
        <div style={{ marginTop: "1rem", marginBottom: "1.25rem" }}>
          <h4 style={{ fontSize: "0.85rem", color: "rgba(255,255,255,0.7)", marginBottom: "0.75rem" }}>
            🔍 Detected Gaps
          </h4>
          {completion.gaps.map((gap, i) => (
            <div
              key={i}
              style={{
                padding: "0.75rem 1rem",
                background: "rgba(255,255,255,0.03)",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: "8px",
                marginBottom: "0.5rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.3rem", flexWrap: "wrap" }}>
                <span className={`tag tag-${severityColors[gap.severity] || "blue"}`}>{gap.severity}</span>
                <span style={{ fontWeight: 600, color: "rgba(255,255,255,0.9)", fontSize: "0.85rem" }}>
                  Missing: {gap.missingSlot}
                </span>
                <span style={{ marginLeft: "auto", fontSize: "0.72rem", color: "rgba(255,255,255,0.4)" }}>
                  {Math.round(gap.confidence * 100)}% confident
                </span>
              </div>
              <p style={{ fontSize: "0.8rem", color: "rgba(255,255,255,0.6)", margin: 0 }}>{gap.reason}</p>
              <p style={{ fontSize: "0.72rem", color: "rgba(255,255,255,0.4)", margin: "0.25rem 0 0 0" }}>
                Inferred from: {gap.inferredFrom}
              </p>
            </div>
          ))}
        </div>
      )}

      {showRawDetails && completion.inferredElements.length > 0 && (
        <div>
          <h4 style={{ fontSize: "0.85rem", color: "rgba(255,255,255,0.7)", marginBottom: "0.75rem" }}>
            💡 Inferred Missing Elements
          </h4>
          <div className={styles.elementGrid}>
            {completion.inferredElements.map((el, i) => (
              <div key={i} className={styles.element} style={{ borderColor: "rgba(16, 185, 129, 0.2)" }}>
                <div className={styles.elementHeader}>
                  <span className="tag tag-green">{el.type}</span>
                  <span style={{ fontSize: "0.7rem", color: "rgba(255,255,255,0.4)" }}>
                    {Math.round(el.confidence * 100)}%
                  </span>
                </div>
                <span className={styles.elementName}>{el.name}</span>
                <span className={styles.elementDesc}>{el.description}</span>
                <p style={{ fontSize: "0.72rem", color: "rgba(168,85,247,0.8)", margin: "0.3rem 0 0 0", fontStyle: "italic" }}>
                  {el.rationale}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════
   PREDICTED NOVEL BRIDGES PANEL (V2)
   ══════════════════════════════════════════════ */

function PredictionsPanel({ predictions }: { predictions: NonNullable<FullAnalysis["predictedBridges"]> }) {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  const impactColors: Record<string, string> = {
    breakthrough: "red",
    significant: "amber",
    incremental: "blue",
    speculative: "purple",
  };

  const impactIcons: Record<string, string> = {
    breakthrough: "🌟",
    significant: "⚡",
    incremental: "📈",
    speculative: "🔮",
  };

  return (
    <div className={styles.impactPanel}>
      <h3 className={styles.panelTitle}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-purple)" strokeWidth="2">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
        Predicted Undiscovered Bridges
      </h3>

      <p className={styles.impactSubtitle} style={{ marginBottom: "1rem" }}>
        Domain pairs sharing deep structural similarity with few existing analogies — high potential for novel cross-domain inventions.
      </p>

      <div className={styles.impactGrid}>
        {predictions.map((pred, i) => (
          <div
            key={pred.id}
            className={`${styles.impactCard} ${expandedIdx === i ? styles.impactCardExpanded : ""}`}
          >
            <div className={styles.impactCardHeader}>
              <span className={styles.impactTitle}>
                {pred.domainA} ⟷ {pred.domainB}
              </span>
              <div className={styles.impactTags}>
                <span className={`tag tag-${impactColors[pred.potentialImpact] || "blue"}`}>
                  {impactIcons[pred.potentialImpact]} {pred.potentialImpact}
                </span>
              </div>
            </div>

            <div className={styles.impactRings}>
              <ConfidenceRing value={pred.noveltyScore} size={54} label="Novelty" />
              <ConfidenceRing value={pred.structuralSimilarity} size={54} label="Structural" />
              <ConfidenceRing value={pred.confidence} size={54} label="Confidence" />
            </div>

            <p className={styles.impactDesc}>{pred.suggestedMechanismTransfer}</p>

            <button
              type="button"
              className={styles.impactExpandBtn}
              onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}
            >
              {expandedIdx === i ? "Hide Details ▲" : "View Details ▼"}
            </button>

            {expandedIdx === i && (
              <div className={styles.impactDetails}>
                {pred.sharedPatterns.length > 0 && (
                  <div className={styles.impactDetailItem}>
                    <span className={styles.impactDetailLabel}>Shared Patterns:</span>
                    <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", marginTop: "0.3rem" }}>
                      {pred.sharedPatterns.map((p, j) => (
                        <span key={j} className="tag tag-cyan">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                <div className={styles.impactDetailItem}>
                  <span className={styles.impactDetailLabel}>Domain Distance:</span>
                  <p>
                    {Math.round(pred.domainDistance * 100)}% —{" "}
                    {pred.domainDistance > 0.6
                      ? "Very distant fields, high invention potential"
                      : pred.domainDistance > 0.3
                      ? "Moderately distant, good transfer potential"
                      : "Close fields, incremental insights"}
                  </p>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   LOADING STATE
   ══════════════════════════════════════════════ */

function LoadingState() {
  const steps = [
    "Extracting problem structure...",
    "Identifying entities, constraints, and flows...",
    "Discovering causal mechanisms...",
    "Searching across 15+ knowledge domains...",
    "Computing isomorphic mappings...",
    "Analyzing broken bridges...",
    "Synthesizing hybrid solution...",
  ];

  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(12);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentStep((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
      setProgress((prev) => Math.min(prev + 12 + Math.random() * 5, 96));
    }, 320);

    return () => clearInterval(interval);
  }, [steps.length]);

  return (
    <div className={styles.loading}>
      <div className={styles.loadingOrb}>
        <div className={styles.loadingOrbInner} />
        <div className={styles.loadingOrbRing} />
        <div className={styles.loadingOrbRing2} />
      </div>
      <h2 className={styles.loadingTitle}>Analyzing Problem Structure</h2>
      <div className={styles.loadingProgress}>
        <div className={styles.loadingProgressBar}>
          <div className={styles.loadingProgressFill} style={{ width: `${progress}%` }} />
        </div>
        <span className={styles.loadingPercent}>{Math.round(progress)}%</span>
      </div>
      <div className={styles.loadingSteps}>
        {steps.slice(0, currentStep + 1).map((step, i) => (
          <div
            key={i}
            className={`${styles.loadingStep} ${i === currentStep ? styles.loadingStepActive : styles.loadingStepDone}`}
          >
            <span className={styles.loadingStepIcon}>{i < currentStep ? "✓" : "◌"}</span>
            {step}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════
   MAIN ANALYSIS PAGE
   ══════════════════════════════════════════════ */

export default function AnalyzePage() {
  const [analysis, setAnalysis] = useState<FullAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "graph" | "solution" | "synthesis" | "impact" | "diagnostics">("overview");
  const [diagSubTab, setDiagSubTab] = useState<"mechanism" | "completion" | "predictions">("mechanism");
  const [showPatternInImpact, setShowPatternInImpact] = useState(false);
  const [selectedAnalogyIdx, setSelectedAnalogyIdx] = useState(0);
  const router = useRouter();

  useEffect(() => {
    const problem = sessionStorage.getItem("analysisProblem");
    if (!problem) {
      router.push("/");
      return;
    }

    const fetchAnalysis = async () => {
      setIsLoading(true);
      try {
        const minWait = new Promise((resolve) => setTimeout(resolve, 900));
        const resPromise = fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ problem }),
        });

        const [, res] = await Promise.all([minWait, resPromise]);
        if (!res.ok) throw new Error("Analysis failed");

        const data: FullAnalysis = await res.json();
        setAnalysis(data);
      } catch {
        setError("Failed to analyze problem. Please try again.");
      } finally {
        setIsLoading(false);
      }
    };

    fetchAnalysis();
  }, [router]);

  if (isLoading) {
    return (
      <main className={styles.main}>
        <LoadingState />
      </main>
    );
  }

  if (error || !analysis) {
    return (
      <main className={styles.main}>
        <div className={styles.error}>
          <h2>Analysis Error</h2>
          <p>{error || "No analysis data available."}</p>
          <button type="button" className="btn-primary" onClick={() => router.push("/")}>
            Try Again
          </button>
        </div>
      </main>
    );
  }

  const selectedAnalogy = analysis.analogies[selectedAnalogyIdx] || analysis.analogies[0];
  const bestStrength = analysis.analogies.reduce((acc, a) => Math.max(acc, a.overallStrength), 0);

  const tabs: { id: typeof activeTab; label: string; icon: string }[] = [
    { id: "overview", label: "Overview", icon: "◎" },
    { id: "graph", label: "Isomorphic Graph", icon: "⬡" },
    { id: "solution", label: "Solution & Flow", icon: "💡" },
    { id: "synthesis", label: "Hybrid & Risks", icon: "⚡" },
    { id: "impact", label: "Global Impact", icon: "🌍" },
    { id: "diagnostics", label: "Deep Diagnostics", icon: "🧩" },
  ];

  return (
    <main className={styles.main}>
      {/* ── Top Bar ── */}
      <div className={styles.topBar}>
        <button type="button" className={styles.backBtn} onClick={() => router.push("/")}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          New Analysis
        </button>
        <div className={styles.topBarProblem} title={analysis.problem}>
          {analysis.problem}
        </div>
        <div className={styles.topBarActions}>
          <ExportButton analysis={analysis} />
        </div>
      </div>

      {/* ── Focused 5-Tab Navigation ── */}
      <div className={styles.tabBar} role="tablist" aria-label="Analysis sections">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`${styles.tab} ${activeTab === tab.id ? styles.tabActive : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span className={styles.tabIcon}>{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Content Panels ── */}
      <div className={styles.content}>
        {activeTab === "overview" && (
          <div className={styles.overview}>
            {/* 1. Executive Summary Hero */}
            <section className={styles.execSummaryCard}>
              <div className={styles.execMain}>
                <div className={styles.execMetaRow}>
                  <span className="tag tag-cyan">Executive Summary</span>
                  <span className={styles.execPatternPill}>{analysis.structure.abstractPattern}</span>
                </div>
                <h1 className={styles.execProblemTitle}>{analysis.problem}</h1>
                <p className={styles.execSummaryText}>{analysis.structure.summary}</p>

                {selectedAnalogy && (
                  <div className={styles.execHighlightBox}>
                    <span className={styles.execHighlightLabel}>
                      Top Recommended Transfer ({selectedAnalogy.sourceDomain})
                    </span>
                    <p className={styles.execHighlightText}>{selectedAnalogy.explanation}</p>
                  </div>
                )}

                <div className={styles.execActionsRow}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setActiveTab("solution")}
                    style={{ padding: "9px 18px", fontSize: "0.84rem" }}
                  >
                    Open Solution Flow →
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setActiveTab("synthesis")}
                    style={{ padding: "9px 18px", fontSize: "0.84rem" }}
                  >
                    Hybrid &amp; Risks ({analysis.brokenBridgeReports[0]?.failures.length || 0} breaks)
                  </button>
                </div>
              </div>

              <div className={styles.execMetricsCol}>
                <ConfidenceRing value={bestStrength} size={84} label="Best Match" />
                <div className={styles.execMiniStats}>
                  <div className={styles.execMiniStat}>
                    <strong>{analysis.analogies.length}</strong>
                    <span>Analogies</span>
                  </div>
                  <div className={styles.execMiniStat}>
                    <strong>{analysis.structure.elements.length}</strong>
                    <span>Elements</span>
                  </div>
                  <div className={styles.execMiniStat}>
                    <strong>{analysis.impactProblems.length}</strong>
                    <span>Impact Cases</span>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Interactive Visual Mapping right on Overview */}
            {selectedAnalogy && (
              <section className={styles.visualMappingSection}>
                <div className={styles.sectionHeaderRow}>
                  <div>
                    <h2 className={styles.panelTitle} style={{ marginBottom: "4px" }}>
                      Isomorphic Visual Mapping
                    </h2>
                    <p className={styles.sectionHint}>
                      Select an analogy match below to compare your problem&apos;s structure with another domain.
                    </p>
                  </div>
                </div>

                <div className={styles.analogySelector}>
                  {analysis.analogies.map((a, i) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`${styles.analogySelectorBtn} ${
                        i === selectedAnalogyIdx ? styles.analogySelectorActive : ""
                      }`}
                      onClick={() => setSelectedAnalogyIdx(i)}
                    >
                      <span className="tag tag-cyan">{a.sourceDomain}</span>
                      <span>{a.analogyName || a.sourceSystem}</span>
                      <span className={styles.selectorPct}>{Math.round(a.overallStrength * 100)}%</span>
                    </button>
                  ))}
                </div>

                <IsomorphismGraph
                  analogy={selectedAnalogy}
                  structure={analysis.structure}
                  mechanism={analysis.discoveredMechanism}
                  compact
                />
              </section>
            )}

            {/* 3. Progressive Disclosure: Structure & Diagnostics Links */}
            <StructurePanel structure={analysis.structure} />

            <div className={styles.diagnosticsPreviewRow}>
              <button
                type="button"
                className={styles.diagPreviewCard}
                onClick={() => {
                  setDiagSubTab("mechanism");
                  setActiveTab("diagnostics");
                }}
              >
                <span className={styles.diagPreviewTitle}>⚙️ Mechanism</span>
                <span className={styles.diagPreviewVal}>
                  {analysis.discoveredMechanism
                    ? `${analysis.discoveredMechanism.causalChains.length} causal chains`
                    : "Inspect causal model"}
                </span>
              </button>
              <button
                type="button"
                className={styles.diagPreviewCard}
                onClick={() => {
                  setDiagSubTab("completion");
                  setActiveTab("diagnostics");
                }}
              >
                <span className={styles.diagPreviewTitle}>🧩 Completeness</span>
                <span className={styles.diagPreviewVal}>
                  {analysis.structuralCompletion
                    ? analysis.structuralCompletion.gaps.length > 0
                      ? `${Math.round(analysis.structuralCompletion.completenessScore * 100)}% · ? ${analysis.structuralCompletion.gaps[0].missingSlot} missing`
                      : `${Math.round(analysis.structuralCompletion.completenessScore * 100)}% · Complete`
                    : "View structural gaps"}
                </span>
              </button>
              <button
                type="button"
                className={styles.diagPreviewCard}
                onClick={() => {
                  setDiagSubTab("predictions");
                  setActiveTab("diagnostics");
                }}
              >
                <span className={styles.diagPreviewTitle}>🔮 Novel Bridges</span>
                <span className={styles.diagPreviewVal}>
                  {analysis.predictedBridges?.length
                    ? `${analysis.predictedBridges.length} undiscovered pairs`
                    : "View predictions"}
                </span>
              </button>
              <button
                type="button"
                className={styles.diagPreviewCard}
                onClick={() => setActiveTab("impact")}
              >
                <span className={styles.diagPreviewTitle}>🌍 Global Impact</span>
                <span className={styles.diagPreviewVal}>
                  {analysis.impactProblems.length} isomorphic problems
                </span>
              </button>
            </div>
          </div>
        )}

        {activeTab === "graph" && selectedAnalogy && (
          <div className={styles.graphTab}>
            <div className={styles.sectionHeaderRow}>
              <div>
                <h2 className={styles.panelTitle} style={{ marginBottom: "4px" }}>
                  Isomorphic Structure Tree
                </h2>
                <p className={styles.sectionHint}>
                  Compare your problem&apos;s hierarchical structure tree ({analysis.structure.elements.length} nodes across functional branches) with the reference analogy tree and inspect each cross-tree bridge.
                </p>
              </div>
              <button
                type="button"
                className={styles.inlineLinkBtn}
                onClick={() => setActiveTab("solution")}
              >
                Open Solution &amp; Flow →
              </button>
            </div>

            <div className={styles.analogySelector}>
              {analysis.analogies.map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  className={`${styles.analogySelectorBtn} ${
                    i === selectedAnalogyIdx ? styles.analogySelectorActive : ""
                  }`}
                  onClick={() => setSelectedAnalogyIdx(i)}
                >
                  <span className="tag tag-cyan">{a.sourceDomain}</span>
                  <span>{a.analogyName || a.sourceSystem}</span>
                  <span className={styles.selectorPct}>{Math.round(a.overallStrength * 100)}%</span>
                </button>
              ))}
            </div>

            <IsomorphismGraph
              analogy={selectedAnalogy}
              structure={analysis.structure}
              mechanism={analysis.discoveredMechanism}
            />
          </div>
        )}

        {activeTab === "solution" && selectedAnalogy && (
          <div className={styles.graphTab}>
            <div className={styles.analogySelector}>
              {analysis.analogies.map((a, i) => (
                <button
                  key={a.id}
                  type="button"
                  className={`${styles.analogySelectorBtn} ${
                    i === selectedAnalogyIdx ? styles.analogySelectorActive : ""
                  }`}
                  onClick={() => setSelectedAnalogyIdx(i)}
                >
                  <span className="tag tag-cyan">{a.sourceDomain}</span>
                  <span>{a.analogyName || a.sourceSystem}</span>
                  <span className={styles.selectorPct}>{Math.round(a.overallStrength * 100)}%</span>
                </button>
              ))}
            </div>

            <SolutionVisualizer analogy={selectedAnalogy} />

            <DetailedAnalogyBreakdown analogy={selectedAnalogy} />

            {selectedAnalogy.transferableSolutions?.length > 0 && (
              <div className={styles.transferSolutions}>
                <h4 className={styles.transferTitle}>Key Transferable Actions</h4>
                {selectedAnalogy.transferableSolutions.map((sol, i) => (
                  <div key={i} className={styles.transferItem}>
                    <span className={styles.transferNum}>{String(i + 1).padStart(2, "0")}</span>
                    <span>{sol}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "synthesis" && (
          <div className={styles.overview}>
            <HybridPanel solution={analysis.hybridSolution} />
            {analysis.brokenBridgeReports.length > 0 && (
              <BrokenBridgePanel report={analysis.brokenBridgeReports[0]} />
            )}
          </div>
        )}

        {activeTab === "impact" && (
          <div className={styles.overview}>
            <ImpactPanel problems={analysis.impactProblems} analysis={analysis} />
            {analysis.matchedPattern && (
              <div>
                <button
                  type="button"
                  className={styles.analogyAccordionToggle}
                  onClick={() => setShowPatternInImpact((prev) => !prev)}
                >
                  <span className={styles.analogyAccordionLabel}>
                    {showPatternInImpact
                      ? `Hide Universal Pattern #${analysis.matchedPattern.number}`
                      : `View Universal Pattern #${analysis.matchedPattern.number}: ${analysis.matchedPattern.name}`}
                  </span>
                  <span
                    className={`${styles.analogyAccordionChevron} ${
                      showPatternInImpact ? styles.analogyAccordionChevronOpen : ""
                    }`}
                  >
                    ›
                  </span>
                </button>
                {showPatternInImpact && (
                  <div style={{ marginTop: "12px" }}>
                    <PatternPanel pattern={analysis.matchedPattern} />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "diagnostics" && (
          <div className={styles.overview}>
            <div className={styles.analogySelector}>
              <button
                type="button"
                className={`${styles.analogySelectorBtn} ${
                  diagSubTab === "mechanism" ? styles.analogySelectorActive : ""
                }`}
                onClick={() => setDiagSubTab("mechanism")}
              >
                ⚙️ Mechanism Discovery
              </button>
              <button
                type="button"
                className={`${styles.analogySelectorBtn} ${
                  diagSubTab === "completion" ? styles.analogySelectorActive : ""
                }`}
                onClick={() => setDiagSubTab("completion")}
              >
                🧩 Structural Completion
              </button>
              <button
                type="button"
                className={`${styles.analogySelectorBtn} ${
                  diagSubTab === "predictions" ? styles.analogySelectorActive : ""
                }`}
                onClick={() => setDiagSubTab("predictions")}
              >
                🔮 Predicted Bridges
              </button>
            </div>

            {diagSubTab === "mechanism" &&
              (analysis.discoveredMechanism ? (
                <MechanismPanel mechanism={analysis.discoveredMechanism} />
              ) : (
                <div className={styles.structPanel}>
                  <h3 className={styles.panelTitle}>⚙️ Mechanism Discovery</h3>
                  <p style={{ color: "rgba(255,255,255,0.5)", padding: "1.5rem 0", textAlign: "center" }}>
                    Mechanism data is not available for this analysis. Try including explicit causal phrases (e.g., &ldquo;X causes Y which leads to Z&rdquo;).
                  </p>
                </div>
              ))}

            {diagSubTab === "completion" &&
              (analysis.structuralCompletion ? (
                <CompletionPanel
                  completion={analysis.structuralCompletion}
                  analogies={analysis.analogies}
                />
              ) : (
                <div className={styles.structPanel}>
                  <h3 className={styles.panelTitle}>🧩 Structural Completion</h3>
                  <p style={{ color: "rgba(255,255,255,0.5)", padding: "1.5rem 0", textAlign: "center" }}>
                    Structural completion data is not available. Your problem description may already cover the core structural slots.
                  </p>
                </div>
              ))}

            {diagSubTab === "predictions" &&
              (analysis.predictedBridges && analysis.predictedBridges.length > 0 ? (
                <PredictionsPanel predictions={analysis.predictedBridges} />
              ) : (
                <div className={styles.impactPanel}>
                  <h3 className={styles.panelTitle}>🔮 Predicted Undiscovered Bridges</h3>
                  <p style={{ color: "rgba(255,255,255,0.5)", padding: "1.5rem 0", textAlign: "center" }}>
                    Not enough cross-domain pattern matches to predict novel bridges for this input.
                  </p>
                </div>
              ))}

            {analysis.wikiEnrichment && (
              <div className={styles.structPanel}>
                <div className={styles.panelHeaderSplit}>
                  <h3 className={styles.panelTitle} style={{ marginBottom: 0 }}>
                    📚 Wikipedia Mechanism Context: {analysis.wikiEnrichment.title}
                  </h3>
                  {analysis.wikiEnrichment.sourceUrl && (
                    <a
                      href={analysis.wikiEnrichment.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.paperBtn}
                    >
                      Wikipedia ↗
                    </a>
                  )}
                </div>
                <p className={styles.structSummary} style={{ marginTop: "10px" }}>
                  {analysis.wikiEnrichment.causalDescription}
                </p>
                {analysis.wikiEnrichment.relatedConcepts?.length > 0 && (
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                    {analysis.wikiEnrichment.relatedConcepts.slice(0, 8).map((c, idx) => (
                      <span key={idx} className="tag tag-blue">
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

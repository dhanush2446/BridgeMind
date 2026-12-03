"use client";

import React, { useMemo, useState } from "react";
import type {
  AnalogySuggestion,
  CompletedStructure,
  StructuralElement,
} from "@/lib/analogy-engine";
import type { InferredElement, StructuralGap } from "@/lib/structural-completion";
import styles from "./structure-completion-diagram.module.css";

interface StructureCompletionDiagramProps {
  completion: CompletedStructure;
  analogies: AnalogySuggestion[];
}

type SlotType = StructuralElement["type"];

const CANONICAL_SLOT_ORDER: SlotType[] = [
  "entity",
  "flow",
  "constraint",
  "bottleneck",
  "feedback",
  "dependency",
  "risk",
  "goal",
];

const SLOT_META: Record<
  SlotType,
  { label: string; icon: string; referenceRole: string }
> = {
  entity: {
    label: "Core Entity",
    icon: "⬡",
    referenceRole: "Primary agents or units in the reference system",
  },
  flow: {
    label: "Flow Channel",
    icon: "→",
    referenceRole: "Movement or signal transfer pathway",
  },
  constraint: {
    label: "Capacity Constraint",
    icon: "⊘",
    referenceRole: "Boundary limit or resource cap",
  },
  bottleneck: {
    label: "Bottleneck",
    icon: "⊗",
    referenceRole: "Congestion chokepoint under peak load",
  },
  feedback: {
    label: "Feedback Loop",
    icon: "↻",
    referenceRole: "Self-regulating sensing & correction signal",
  },
  dependency: {
    label: "Dependency",
    icon: "⊷",
    referenceRole: "Causal coupling between system stages",
  },
  risk: {
    label: "Failure Risk",
    icon: "⚠",
    referenceRole: "Degradation or collapse mode under stress",
  },
  goal: {
    label: "System Goal",
    icon: "◎",
    referenceRole: "Target equilibrium or performance objective",
  },
};

interface AlignmentRow {
  slotType: SlotType;
  upperCode: string;
  lowerCode: string;
  referenceLabel: string;
  referenceDetail: string;
  problemElement: StructuralElement | null;
  gap: StructuralGap | null;
  inferred: InferredElement | null;
  mappingStrength: number | null;
  isMissing: boolean;
}

export default function StructureCompletionDiagram({
  completion,
  analogies,
}: StructureCompletionDiagramProps) {
  const [selectedAnalogyIdx, setSelectedAnalogyIdx] = useState(0);
  const [revealInferred, setRevealInferred] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotType | null>(() => {
    return completion.gaps[0]?.missingSlot || completion.original.elements[0]?.type || null;
  });

  const referenceAnalogy = analogies[selectedAnalogyIdx] || analogies[0] || null;
  const referenceName = referenceAnalogy
    ? referenceAnalogy.sourceDomain
    : completion.archetypeMatch;

  const rows: AlignmentRow[] = useMemo(() => {
    const presentByType = new Map<SlotType, StructuralElement>();
    for (const el of completion.original.elements) {
      if (!presentByType.has(el.type)) {
        presentByType.set(el.type, el);
      }
    }

    const gapByType = new Map<SlotType, StructuralGap>();
    for (const gap of completion.gaps) {
      if (!gapByType.has(gap.missingSlot)) {
        gapByType.set(gap.missingSlot, gap);
      }
    }

    const inferredByType = new Map<SlotType, InferredElement>();
    for (const inf of completion.inferredElements) {
      if (!inferredByType.has(inf.type)) {
        inferredByType.set(inf.type, inf);
      }
    }

    // Active slots = any slot present in problem OR flagged as a missing gap
    const activeSlots = CANONICAL_SLOT_ORDER.filter(
      (slot) => presentByType.has(slot) || gapByType.has(slot)
    );

    const mappings = referenceAnalogy?.mappings || [];
    const usedMappingIndices = new Set<number>();

    const findMappingForRow = (
      slotType: SlotType,
      problemEl: StructuralElement | null,
      gap: StructuralGap | null
    ) => {
      // 1. Direct name match against problem element
      if (problemEl) {
        const elLower = problemEl.name.toLowerCase();
        const directIdx = mappings.findIndex(
          (m, idx) =>
            !usedMappingIndices.has(idx) &&
            (m.targetNode.toLowerCase().includes(elLower) ||
              elLower.includes(m.targetNode.toLowerCase()))
        );
        if (directIdx !== -1) {
          usedMappingIndices.add(directIdx);
          return mappings[directIdx];
        }
      }

      // 2. Semantic keyword match against slot type in mapping reason/sourceNode
      const slotKw = slotType.toLowerCase();
      const semanticIdx = mappings.findIndex(
        (m, idx) =>
          !usedMappingIndices.has(idx) &&
          (m.reason.toLowerCase().includes(slotKw) ||
            m.sourceNode.toLowerCase().includes(slotKw))
      );
      if (semanticIdx !== -1) {
        usedMappingIndices.add(semanticIdx);
        return mappings[semanticIdx];
      }

      // 3. Fallback unused mapping if gap exists to illustrate reference counterpart
      if (gap) {
        const unusedIdx = mappings.findIndex((_, idx) => !usedMappingIndices.has(idx));
        if (unusedIdx !== -1) {
          usedMappingIndices.add(unusedIdx);
          return mappings[unusedIdx];
        }
      }

      return null;
    };

    return activeSlots.map((slotType, index) => {
      const upperCode = String.fromCharCode(65 + index); // A, B, C, D...
      const problemElement = presentByType.get(slotType) || null;
      const gap = gapByType.get(slotType) || null;
      const inferred = inferredByType.get(slotType) || null;
      const isMissing = !problemElement && Boolean(gap);
      const lowerCode = isMissing ? "?" : String.fromCharCode(97 + index); // a, b, c, ?, e...

      const matchedMapping = findMappingForRow(slotType, problemElement, gap);
      const meta = SLOT_META[slotType];

      const referenceLabel = matchedMapping
        ? matchedMapping.sourceNode
        : `${referenceName}: ${meta.label}`;

      const referenceDetail = matchedMapping
        ? matchedMapping.reason
        : `${meta.referenceRole} in ${referenceAnalogy?.sourceSystem || completion.archetypeMatch}`;

      return {
        slotType,
        upperCode,
        lowerCode,
        referenceLabel,
        referenceDetail,
        problemElement,
        gap,
        inferred,
        mappingStrength: matchedMapping ? matchedMapping.strength : null,
        isMissing,
      };
    });
  }, [completion, referenceAnalogy, referenceName]);

  const activeRow =
    rows.find((r) => r.slotType === selectedSlot) ||
    rows.find((r) => r.isMissing) ||
    rows[0] ||
    null;

  const totalCount = rows.length;
  const presentCount = rows.filter((r) => !r.isMissing).length;
  const missingCount = rows.filter((r) => r.isMissing).length;
  const rawCoveragePct = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 100;
  const completedCoveragePct = Math.round(completion.completenessScore * 100);

  return (
    <div className={styles.diagramWrapper}>
      {/* Top Bar: Title, Reference Switcher & Reveal Toggle */}
      <div className={styles.headerRow}>
        <div>
          <div className={styles.kicker}>Structural Alignment Blueprint</div>
          <h4 className={styles.title}>
            Reference Analogy <span className={styles.vsArrow}>⟷</span> Your Problem Structure
          </h4>
          <p className={styles.subtitle}>
            Each uppercase node (<strong>A, B, C…</strong>) represents a structural slot in the reference system;
            lowercase nodes (<strong>a, b, c…</strong>) show what was found in your problem.{" "}
            <strong className={styles.missingHighlight}>? marks a missing gap.</strong>
          </p>
        </div>

        <div className={styles.headerActions}>
          {missingCount > 0 && (
            <button
              type="button"
              className={`${styles.revealBtn} ${revealInferred ? styles.revealBtnActive : ""}`}
              onClick={() => setRevealInferred((prev) => !prev)}
            >
              {revealInferred ? "✓ Showing Inferred Fill" : `✨ Preview Inferred Fill (${missingCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Reference Analogy Selector (when multiple analogies exist) */}
      {analogies.length > 0 && (
        <div className={styles.refSelectorRow}>
          <span className={styles.refSelectorLabel}>Compare against:</span>
          <div className={styles.refPills}>
            {analogies.slice(0, 3).map((a, idx) => (
              <button
                key={a.id}
                type="button"
                className={`${styles.refPill} ${selectedAnalogyIdx === idx ? styles.refPillActive : ""}`}
                onClick={() => setSelectedAnalogyIdx(idx)}
              >
                {a.sourceDomain} ({Math.round(a.overallStrength * 100)}%)
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Visual Status Legend & Coverage Bar */}
      <div className={styles.statusStrip}>
        <div className={styles.legendGroup}>
          <span className={styles.legendItem}>
            <span className={`${styles.legendBadge} ${styles.badgeRef}`}>A</span>
            Reference Analogy
          </span>
          <span className={styles.legendItem}>
            <span className={`${styles.legendBadge} ${styles.badgeMatched}`}>a</span>
            Present in Problem ({presentCount})
          </span>
          <span className={styles.legendItem}>
            <span className={`${styles.legendBadge} ${styles.badgeMissing}`}>?</span>
            Missing Gap ({missingCount})
          </span>
        </div>

        <div className={styles.coverageMeter}>
          <span className={styles.coverageText}>
            Detected: <strong>{rawCoveragePct}%</strong>
            {revealInferred && missingCount > 0 && (
              <span className={styles.coverageBoost}> → {completedCoveragePct}% after fill</span>
            )}
          </span>
          <div className={styles.coverageBarTrack}>
            <div
              className={styles.coverageBarBase}
              style={{ width: `${rawCoveragePct}%` }}
            />
            {revealInferred && missingCount > 0 && (
              <div
                className={styles.coverageBarInferred}
                style={{ width: `${Math.max(0, completedCoveragePct - rawCoveragePct)}%` }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Column Headers */}
      <div className={styles.columnsHeader}>
        <div className={styles.colHeaderLeft}>
          <span className={styles.colDotRef} />
          REFERENCE ANALOGY ({referenceName.toUpperCase()})
        </div>
        <div className={styles.colHeaderCenter}>ALIGNMENT</div>
        <div className={styles.colHeaderRight}>
          <span className={styles.colDotProb} />
          YOUR PROBLEM STRUCTURE
        </div>
      </div>

      {/* Aligned A ↔ a / D ↔ ? Rows */}
      <div className={styles.rowsContainer} role="list" aria-label="Structural slot alignment">
        {rows.map((row) => {
          const isSelected = activeRow?.slotType === row.slotType;
          const meta = SLOT_META[row.slotType];
          const showAsInferred = row.isMissing && revealInferred && row.inferred;

          return (
            <button
              key={row.slotType}
              type="button"
              role="listitem"
              aria-pressed={isSelected}
              className={`${styles.alignRow} ${row.isMissing ? styles.alignRowMissing : ""} ${
                isSelected ? styles.alignRowSelected : ""
              }`}
              onClick={() => setSelectedSlot(row.slotType)}
            >
              {/* Left: Capital Reference Node (A, B, C, D, E...) */}
              <div className={styles.leftNode}>
                <span className={styles.letterBoxRef} title={`Reference slot ${row.upperCode}`}>
                  {row.upperCode}
                </span>
                <div className={styles.nodeContent}>
                  <div className={styles.nodeRoleLine}>
                    <span>{meta.icon}</span>
                    <span>{meta.label}</span>
                  </div>
                  <div className={styles.nodeTitle}>{row.referenceLabel}</div>
                </div>
              </div>

              {/* Center: Visual Connector (solid for matched, dashed alert for ?) */}
              <div className={styles.centerBridge} aria-hidden="true">
                <svg viewBox="0 0 120 32" className={styles.bridgeSvg}>
                  {row.isMissing && !showAsInferred ? (
                    <>
                      <line
                        x1="4"
                        y1="16"
                        x2="112"
                        y2="16"
                        stroke="#f87171"
                        strokeWidth="2.5"
                        strokeDasharray="5 4"
                      />
                      <circle cx="60" cy="16" r="10" fill="#1f1218" stroke="#f87171" strokeWidth="1.5" />
                      <text
                        x="60"
                        y="20"
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="800"
                        fill="#f87171"
                      >
                        !
                      </text>
                    </>
                  ) : showAsInferred ? (
                    <>
                      <line
                        x1="4"
                        y1="16"
                        x2="112"
                        y2="16"
                        stroke="#fbbf24"
                        strokeWidth="2.5"
                        strokeDasharray="4 3"
                      />
                      <circle cx="60" cy="16" r="10" fill="#1c1911" stroke="#fbbf24" strokeWidth="1.5" />
                      <text
                        x="60"
                        y="20"
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="800"
                        fill="#fbbf24"
                      >
                        +
                      </text>
                    </>
                  ) : (
                    <>
                      <defs>
                        <linearGradient id={`matchGrad-${row.slotType}`} x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#00e5ff" />
                          <stop offset="100%" stopColor="#34d399" />
                        </linearGradient>
                      </defs>
                      <line
                        x1="4"
                        y1="16"
                        x2="112"
                        y2="16"
                        stroke={`url(#matchGrad-${row.slotType})`}
                        strokeWidth="2.5"
                      />
                      <circle cx="60" cy="16" r="10" fill="#0d1b26" stroke="#34d399" strokeWidth="1.5" />
                      <text
                        x="60"
                        y="20"
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="800"
                        fill="#34d399"
                      >
                        ✓
                      </text>
                    </>
                  )}
                </svg>
              </div>

              {/* Right: Lowercase Problem Node (a, b, c, ?, e...) */}
              <div className={styles.rightNode}>
                <div className={styles.nodeContentRight}>
                  {row.isMissing ? (
                    showAsInferred ? (
                      <>
                        <div className={styles.nodeRoleLineRight}>
                          <span className={styles.inferredTag}>Inferred Fill</span>
                          <span>{Math.round(row.inferred!.confidence * 100)}%</span>
                        </div>
                        <div className={styles.nodeTitleInferred}>{row.inferred!.name}</div>
                      </>
                    ) : (
                      <>
                        <div className={styles.nodeRoleLineRight}>
                          <span className={styles.missingTag}>
                            MISSING {row.gap?.severity.toUpperCase()}
                          </span>
                        </div>
                        <div className={styles.nodeTitleMissing}>
                          Missing {meta.label}
                        </div>
                      </>
                    )
                  ) : (
                    <>
                      <div className={styles.nodeRoleLineRight}>
                        <span className={styles.presentTag}>Detected</span>
                      </div>
                      <div className={styles.nodeTitle}>{row.problemElement?.name}</div>
                    </>
                  )}
                </div>
                <span
                  className={
                    row.isMissing
                      ? showAsInferred
                        ? styles.letterBoxInferred
                        : styles.letterBoxMissing
                      : styles.letterBoxMatched
                  }
                  title={
                    row.isMissing
                      ? `Missing element for ${row.upperCode}`
                      : `Problem element ${row.lowerCode}`
                  }
                >
                  {showAsInferred ? `${String.fromCharCode(97 + rows.indexOf(row))}*` : row.lowerCode}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Row Inspector */}
      {activeRow && (
        <div
          className={`${styles.inspectorCard} ${
            activeRow.isMissing ? styles.inspectorMissing : styles.inspectorMatched
          }`}
        >
          <div className={styles.inspectorTop}>
            <div className={styles.inspectorPair}>
              <span className={styles.inspectorBadgeRef}>{activeRow.upperCode}</span>
              <span>⟷</span>
              <span
                className={
                  activeRow.isMissing ? styles.inspectorBadgeMissing : styles.inspectorBadgeMatched
                }
              >
                {activeRow.lowerCode}
              </span>
              <strong>
                {SLOT_META[activeRow.slotType].label} ({activeRow.slotType})
              </strong>
            </div>

            {activeRow.isMissing && activeRow.gap ? (
              <span className={`tag tag-${activeRow.gap.severity === "critical" ? "red" : "amber"}`}>
                {activeRow.gap.severity} gap · {Math.round(activeRow.gap.confidence * 100)}% confident
              </span>
            ) : (
              <span className="tag tag-green">✓ Structurally Aligned</span>
            )}
          </div>

          {activeRow.isMissing && activeRow.gap ? (
            <div className={styles.inspectorBody}>
              <p className={styles.inspectorText}>
                <strong>Why &ldquo;{activeRow.lowerCode}&rdquo; is missing:</strong>{" "}
                {activeRow.gap.reason}
              </p>
              {activeRow.inferred && (
                <div className={styles.inferredCallout}>
                  <span className={styles.inferredCalloutLabel}>
                    💡 Suggested Missing Element: {activeRow.inferred.name}
                  </span>
                  <p>{activeRow.inferred.description}</p>
                </div>
              )}
            </div>
          ) : (
            <div className={styles.inspectorBody}>
              <p className={styles.inspectorText}>
                <strong>Reference ({activeRow.upperCode}):</strong> {activeRow.referenceDetail}
              </p>
              {activeRow.problemElement && (
                <p className={styles.inspectorText}>
                  <strong>Your Problem ({activeRow.lowerCode}):</strong>{" "}
                  {activeRow.problemElement.description}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

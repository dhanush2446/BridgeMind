"use client";

import React, { useState, useMemo, useId } from "react";
import type {
  AnalogySuggestion,
  DiscoveredMechanism,
  ProblemStructure,
  StructuralElement,
} from "@/lib/analogy-engine";
import { getCleanPaperUrl } from "@/lib/paper-utils";
import styles from "./isomorphism-graph.module.css";

interface IsomorphismGraphProps {
  analogy: AnalogySuggestion;
  structure?: ProblemStructure;
  mechanism?: DiscoveredMechanism;
  compact?: boolean;
}

type ThresholdOption = 0 | 0.7 | 0.85;
type DisplayMode = "tree" | "sideBySide";
type SlotType = StructuralElement["type"];

type BranchId = "actors" | "constraints" | "dynamics" | "outcomes";

interface BranchSpec {
  id: BranchId;
  label: string;
  color: string;
  slotTypes: SlotType[];
}

const TREE_BRANCHES: BranchSpec[] = [
  {
    id: "actors",
    label: "Actors & Flows",
    color: "#00e5ff",
    slotTypes: ["entity", "flow"],
  },
  {
    id: "constraints",
    label: "Limits & Bottlenecks",
    color: "#f87171",
    slotTypes: ["constraint", "bottleneck"],
  },
  {
    id: "dynamics",
    label: "Feedback & Links",
    color: "#a855f7",
    slotTypes: ["feedback", "dependency"],
  },
  {
    id: "outcomes",
    label: "Goals & Risks",
    color: "#34d399",
    slotTypes: ["goal", "risk"],
  },
];

const SLOT_COLORS: Record<SlotType, string> = {
  entity: "#00e5ff",
  flow: "#4d7cff",
  constraint: "#ffb347",
  bottleneck: "#f87171",
  dependency: "#c084fc",
  feedback: "#a855f7",
  risk: "#fb7185",
  goal: "#34d399",
};

interface TreeLeafNode {
  id: string;
  side: "problem" | "reference";
  branchId: BranchId;
  label: string;
  slotType: SlotType;
  description: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isMapped: boolean;
  mappingIdx?: number;
}

interface TreeBranchNode {
  id: string;
  side: "problem" | "reference";
  branchId: BranchId;
  label: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  leafCount: number;
  mappedCount: number;
  isCollapsed: boolean;
}

interface TreeRootNode {
  id: string;
  side: "problem" | "reference";
  label: string;
  sublabel: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TreeEdge {
  id: string;
  side: "problem" | "reference";
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  fromId: string;
  toId: string;
  color: string;
}

interface BridgeLink {
  id: string;
  mappingIdx: number;
  branchId: BranchId;
  problemLeafId: string;
  refLeafId: string;
  strength: number;
  reason: string;
  targetLabel: string;
  sourceLabel: string;
}

function getStrengthColor(strength: number): string {
  if (strength >= 0.85) return "#34d399";
  if (strength >= 0.7) return "#00e5ff";
  return "#ffb347";
}

function truncateLabel(text: string, maxChars: number): string {
  const clean = (text || "").trim();
  if (clean.length <= maxChars) return clean;
  return clean.slice(0, maxChars - 1).trimEnd() + "…";
}

function inferSlotType(text: string): SlotType {
  const t = text.toLowerCase();
  if (/(bottleneck|queue|wait|congest|backlog|delay|chokepoint)/.test(t)) return "bottleneck";
  if (/(feedback|loop|regul|control|homeosta|damp|monitor|adapt)/.test(t)) return "feedback";
  if (/(limit|capacit|finite|bound|constraint|budget|threshold)/.test(t)) return "constraint";
  if (/(flow|route|pathway|channel|stream|transfer|buffer|holding|room)/.test(t)) return "flow";
  if (/(risk|fail|deteriorat|burnout|collapse|hazard|diversion)/.test(t)) return "risk";
  if (/(depend|lab|prereq|chain|coupl)/.test(t)) return "dependency";
  if (/(goal|minimiz|maximiz|survival|optim|target|priority|override)/.test(t)) return "goal";
  return "entity";
}

function getBranchForSlot(slot: SlotType): BranchId {
  const found = TREE_BRANCHES.find((b) => b.slotTypes.includes(slot));
  return found ? found.id : "actors";
}

function tokenOverlapScore(a: string, b: string): number {
  const wordsA = new Set(
    a
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2)
  );
  const wordsB = new Set(
    b
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2)
  );
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let shared = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) shared++;
  }
  return shared / Math.min(wordsA.size, wordsB.size);
}

export default function IsomorphismGraph({
  analogy,
  structure,
  mechanism,
  compact = false,
}: IsomorphismGraphProps) {
  const reactUid = useId().replace(/:/g, "");
  const [minStrength, setMinStrength] = useState<ThresholdOption>(0);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("tree");
  const [collapsedBranches, setCollapsedBranches] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const filteredMappings = useMemo(() => {
    return (analogy.mappings || []).filter((m) => m.strength >= minStrength);
  }, [analogy.mappings, minStrength]);

  const strongCount = useMemo(
    () => (analogy.mappings || []).filter((m) => m.strength >= 0.7).length,
    [analogy.mappings]
  );
  const coreCount = useMemo(
    () => (analogy.mappings || []).filter((m) => m.strength >= 0.85).length,
    [analogy.mappings]
  );

  const toggleBranch = (branchId: BranchId) => {
    setCollapsedBranches((prev) => ({
      ...prev,
      [branchId]: !prev[branchId],
    }));
  };

  // Build Facing Isomorphic Trees (Problem Root -> Branch -> Leaf  ⟷  Leaf <- Branch <- Reference Root)
  const treeModel = useMemo(() => {
    const rawElements = structure?.elements || [];

    const baseProblemElements: {
      id: string;
      label: string;
      slotType: SlotType;
      description: string;
    }[] = [];
    const seenNames = new Set<string>();

    rawElements.forEach((el, idx) => {
      const key = el.name.trim().toLowerCase();
      if (!seenNames.has(key)) {
        seenNames.add(key);
        baseProblemElements.push({
          id: `prob-leaf-${idx}`,
          label: el.name,
          slotType: el.type,
          description: el.description,
        });
      }
    });

    const mappingBindings: {
      mappingIdx: number;
      problemId: string;
      targetNode: string;
      sourceNode: string;
      strength: number;
      reason: string;
      slotType: SlotType;
      branchId: BranchId;
    }[] = [];

    const boundProblemIds = new Set<string>();

    filteredMappings.forEach((m, mIdx) => {
      const targetLower = m.targetNode.trim().toLowerCase();
      let bestMatchId: string | null = null;
      let bestScore = 0;

      for (const el of baseProblemElements) {
        if (boundProblemIds.has(el.id)) continue;
        const elLower = el.label.toLowerCase();
        if (elLower === targetLower) {
          bestMatchId = el.id;
          bestScore = 1;
          break;
        }
        const overlap = tokenOverlapScore(elLower, targetLower);
        if (overlap >= 0.5 && overlap > bestScore) {
          bestScore = overlap;
          bestMatchId = el.id;
        }
      }

      if (bestMatchId) {
        boundProblemIds.add(bestMatchId);
        const matchedEl = baseProblemElements.find((e) => e.id === bestMatchId)!;
        mappingBindings.push({
          mappingIdx: mIdx,
          problemId: bestMatchId,
          targetNode: m.targetNode,
          sourceNode: m.sourceNode,
          strength: m.strength,
          reason: m.reason,
          slotType: matchedEl.slotType,
          branchId: getBranchForSlot(matchedEl.slotType),
        });
      } else {
        const derivedId = `prob-derived-${mIdx}`;
        const inferredType = inferSlotType(`${m.targetNode} ${m.reason}`);
        baseProblemElements.push({
          id: derivedId,
          label: m.targetNode,
          slotType: inferredType,
          description: m.reason,
        });
        boundProblemIds.add(derivedId);
        mappingBindings.push({
          mappingIdx: mIdx,
          problemId: derivedId,
          targetNode: m.targetNode,
          sourceNode: m.sourceNode,
          strength: m.strength,
          reason: m.reason,
          slotType: inferredType,
          branchId: getBranchForSlot(inferredType),
        });
      }
    });

    // Coordinates across 1120px canvas
    const probRootX = 84; // width 132 -> 18..150
    const probBranchX = 248; // width 140 -> 178..318
    const probLeafX = 426; // width 156 -> 348..504
    const refLeafX = 694; // width 156 -> 616..772
    const refBranchX = 872; // width 140 -> 802..942
    const refRootX = 1036; // width 132 -> 970..1102

    const rowH = compact ? 48 : 52;
    const branchGap = 16;
    const topPad = 68;
    const bottomPad = 28;

    const leafNodes: TreeLeafNode[] = [];
    const branchNodes: TreeBranchNode[] = [];
    const treeEdges: TreeEdge[] = [];
    const bridges: BridgeLink[] = [];

    let cursorY = topPad;

    const activeBranches = TREE_BRANCHES.filter((branch) => {
      const hasProb = baseProblemElements.some(
        (el) => getBranchForSlot(el.slotType) === branch.id
      );
      const hasRef = mappingBindings.some((b) => b.branchId === branch.id);
      return hasProb || hasRef;
    });

    activeBranches.forEach((branch) => {
      const isCollapsed = Boolean(collapsedBranches[branch.id]);

      const branchProbItems = baseProblemElements.filter(
        (el) => getBranchForSlot(el.slotType) === branch.id
      );

      // Put mapped problem items first so bridges align horizontally without crossings
      const mappedInBranch = branchProbItems.filter((el) => boundProblemIds.has(el.id));
      const unmappedInBranch = branchProbItems.filter((el) => !boundProblemIds.has(el.id));
      const orderedProb = [...mappedInBranch, ...unmappedInBranch];

      const rowCount = isCollapsed ? 1 : Math.max(orderedProb.length, 1);
      const branchHeight = rowCount * rowH;
      const branchMidY = cursorY + branchHeight / 2;

      const probBranchId = `branch-prob-${branch.id}`;
      const refBranchId = `branch-ref-${branch.id}`;

      branchNodes.push({
        id: probBranchId,
        side: "problem",
        branchId: branch.id,
        label: branch.label,
        color: branch.color,
        x: probBranchX,
        y: branchMidY,
        width: 140,
        height: 38,
        leafCount: orderedProb.length,
        mappedCount: mappedInBranch.length,
        isCollapsed,
      });

      if (mappedInBranch.length > 0) {
        branchNodes.push({
          id: refBranchId,
          side: "reference",
          branchId: branch.id,
          label: branch.label,
          color: branch.color,
          x: refBranchX,
          y: branchMidY,
          width: 140,
          height: 38,
          leafCount: mappedInBranch.length,
          mappedCount: mappedInBranch.length,
          isCollapsed,
        });
      }

      if (!isCollapsed) {
        orderedProb.forEach((el, idx) => {
          const y = cursorY + idx * rowH + rowH / 2;
          const binding = mappingBindings.find((b) => b.problemId === el.id);
          const isMapped = Boolean(binding);

          leafNodes.push({
            id: el.id,
            side: "problem",
            branchId: branch.id,
            label: el.label,
            slotType: el.slotType,
            description: el.description,
            x: probLeafX,
            y,
            width: 156,
            height: 38,
            isMapped,
            mappingIdx: binding?.mappingIdx,
          });

          treeEdges.push({
            id: `edge-${probBranchId}-${el.id}`,
            side: "problem",
            fromX: probBranchX + 70,
            fromY: branchMidY,
            toX: probLeafX - 78,
            toY: y,
            fromId: probBranchId,
            toId: el.id,
            color: branch.color,
          });

          if (binding) {
            const refLeafId = `ref-leaf-${binding.mappingIdx}`;
            leafNodes.push({
              id: refLeafId,
              side: "reference",
              branchId: branch.id,
              label: binding.sourceNode,
              slotType: el.slotType,
              description: binding.reason,
              x: refLeafX,
              y,
              width: 156,
              height: 38,
              isMapped: true,
              mappingIdx: binding.mappingIdx,
            });

            treeEdges.push({
              id: `edge-${refBranchId}-${refLeafId}`,
              side: "reference",
              fromX: refBranchX - 70,
              fromY: branchMidY,
              toX: refLeafX + 78,
              toY: y,
              fromId: refBranchId,
              toId: refLeafId,
              color: branch.color,
            });

            bridges.push({
              id: `bridge-${binding.mappingIdx}`,
              mappingIdx: binding.mappingIdx,
              branchId: branch.id,
              problemLeafId: el.id,
              refLeafId,
              strength: binding.strength,
              reason: binding.reason,
              targetLabel: el.label,
              sourceLabel: binding.sourceNode,
            });
          }
        });
      }

      cursorY += branchHeight + branchGap;
    });

    const svgHeight = Math.max(360, cursorY - branchGap + bottomPad);

    const probBranches = branchNodes.filter((b) => b.side === "problem");
    const refBranches = branchNodes.filter((b) => b.side === "reference");

    const probRootY =
      probBranches.length > 0
        ? (probBranches[0].y + probBranches[probBranches.length - 1].y) / 2
        : svgHeight / 2;
    const refRootY =
      refBranches.length > 0
        ? (refBranches[0].y + refBranches[refBranches.length - 1].y) / 2
        : svgHeight / 2;

    const roots: TreeRootNode[] = [
      {
        id: "root-problem",
        side: "problem",
        label: "Your Problem",
        sublabel: structure?.abstractPattern || "Problem Tree",
        x: probRootX,
        y: probRootY,
        width: 132,
        height: 54,
      },
      {
        id: "root-reference",
        side: "reference",
        label: analogy.sourceDomain,
        sublabel: analogy.sourceSystem,
        x: refRootX,
        y: refRootY,
        width: 132,
        height: 54,
      },
    ];

    probBranches.forEach((b) => {
      treeEdges.push({
        id: `edge-root-prob-${b.id}`,
        side: "problem",
        fromX: probRootX + 66,
        fromY: probRootY,
        toX: b.x - 70,
        toY: b.y,
        fromId: "root-problem",
        toId: b.id,
        color: b.color,
      });
    });

    refBranches.forEach((b) => {
      treeEdges.push({
        id: `edge-root-ref-${b.id}`,
        side: "reference",
        fromX: refRootX - 66,
        fromY: refRootY,
        toX: b.x + 70,
        toY: b.y,
        fromId: "root-reference",
        toId: b.id,
        color: b.color,
      });
    });

    return {
      svgHeight,
      roots,
      branchNodes,
      leafNodes,
      treeEdges,
      bridges,
      problemLeafCount: leafNodes.filter((n) => n.side === "problem").length,
    };
  }, [analogy, structure, filteredMappings, collapsedBranches, compact]);

  // Compute highlighted path (Root -> Branch -> Leaf <-> Leaf <- Branch <- Root)
  const activeFocusId = hoveredId || selectedId;
  const highlightedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeFocusId) return ids;

    ids.add(activeFocusId);

    const bridge = treeModel.bridges.find((b) => b.id === activeFocusId);
    const leaf = treeModel.leafNodes.find((l) => l.id === activeFocusId);
    const branch = treeModel.branchNodes.find((b) => b.id === activeFocusId);

    if (bridge) {
      ids.add(bridge.problemLeafId);
      ids.add(bridge.refLeafId);
      ids.add(`branch-prob-${bridge.branchId}`);
      ids.add(`branch-ref-${bridge.branchId}`);
      ids.add("root-problem");
      ids.add("root-reference");
    } else if (leaf) {
      const relatedBridge = treeModel.bridges.find(
        (b) => b.problemLeafId === leaf.id || b.refLeafId === leaf.id
      );
      ids.add(`branch-${leaf.side === "problem" ? "prob" : "ref"}-${leaf.branchId}`);
      ids.add(leaf.side === "problem" ? "root-problem" : "root-reference");

      if (relatedBridge) {
        ids.add(relatedBridge.id);
        ids.add(relatedBridge.problemLeafId);
        ids.add(relatedBridge.refLeafId);
        ids.add(`branch-prob-${relatedBridge.branchId}`);
        ids.add(`branch-ref-${relatedBridge.branchId}`);
        ids.add("root-problem");
        ids.add("root-reference");
      }
    } else if (branch) {
      ids.add(`branch-prob-${branch.branchId}`);
      ids.add(`branch-ref-${branch.branchId}`);
      ids.add("root-problem");
      ids.add("root-reference");
      treeModel.leafNodes
        .filter((l) => l.branchId === branch.branchId)
        .forEach((l) => ids.add(l.id));
      treeModel.bridges
        .filter((b) => b.branchId === branch.branchId)
        .forEach((b) => ids.add(b.id));
    }

    treeModel.treeEdges.forEach((edge) => {
      if (ids.has(edge.fromId) && ids.has(edge.toId)) {
        ids.add(edge.id);
      }
    });

    return ids;
  }, [activeFocusId, treeModel]);

  // Inspector data
  const inspector = useMemo(() => {
    const focus = hoveredId || selectedId;
    const bridge = focus ? treeModel.bridges.find((b) => b.id === focus) : null;
    if (bridge) {
      return { kind: "bridge" as const, bridge };
    }

    const leaf = focus ? treeModel.leafNodes.find((l) => l.id === focus) : null;
    if (leaf) {
      const matchedBridge =
        treeModel.bridges.find(
          (b) => b.problemLeafId === leaf.id || b.refLeafId === leaf.id
        ) || null;
      const causalContext =
        mechanism?.causalLinks
          ?.filter(
            (cl) =>
              tokenOverlapScore(leaf.label, cl.cause) >= 0.4 ||
              tokenOverlapScore(leaf.label, cl.effect) >= 0.4
          )
          .slice(0, 2) || [];
      return { kind: "leaf" as const, leaf, bridge: matchedBridge, causalContext };
    }

    const branch = focus ? treeModel.branchNodes.find((b) => b.id === focus) : null;
    if (branch) {
      return { kind: "branch" as const, branch };
    }

    if (treeModel.bridges[0]) {
      return { kind: "bridge" as const, bridge: treeModel.bridges[0] };
    }
    return null;
  }, [hoveredId, selectedId, treeModel, mechanism]);

  const paperUrl = getCleanPaperUrl(analogy.sourceSystem, analogy.url);

  return (
    <div className={styles.isoGraph}>
      {/* Header */}
      <div className={styles.isoHeader}>
        <div className={styles.isoTitleWrap}>
          <div className={styles.isoTitle}>
            <span className={styles.isoDot} style={{ background: "var(--accent-blue)" }} />
            <span>Isomorphic Structure Tree ({treeModel.problemLeafCount} nodes)</span>
            <span className={styles.isoArrow}>⟷</span>
            <span className={styles.isoDot} style={{ background: "var(--accent-cyan)" }} />
            <span>{analogy.analogyName || analogy.sourceDomain}</span>
          </div>
          <div className={styles.isoSystemSub}>
            Hierarchical tree of your problem compared branch-by-branch with{" "}
            <strong>{analogy.sourceSystem}</strong>
          </div>
        </div>

        <div className={styles.isoHeaderRight}>
          <div className={styles.isoStrength}>
            <span className={styles.strengthLabel}>Isomorphism</span>
            <div className={styles.strengthMeter}>
              <div
                className={styles.strengthFill}
                style={{ width: `${Math.round(analogy.overallStrength * 100)}%` }}
              />
            </div>
            <span className={styles.strengthValue}>
              {Math.round(analogy.overallStrength * 100)}%
            </span>
          </div>

          <a
            href={paperUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.paperLink}
          >
            Source Paper ↗
          </a>
        </div>
      </div>

      {/* Controls Bar */}
      <div className={styles.controlsRow}>
        <div className={styles.filterPills} role="group" aria-label="Filter mappings by match strength">
          <span className={styles.filterLabel}>Bridge Strength:</span>
          <button
            type="button"
            className={`${styles.filterBtn} ${minStrength === 0 ? styles.filterBtnActive : ""}`}
            onClick={() => setMinStrength(0)}
          >
            All ({analogy.mappings.length})
          </button>
          <button
            type="button"
            className={`${styles.filterBtn} ${minStrength === 0.7 ? styles.filterBtnActive : ""}`}
            onClick={() => setMinStrength(0.7)}
          >
            Strong ≥70% ({strongCount})
          </button>
          <button
            type="button"
            className={`${styles.filterBtn} ${minStrength === 0.85 ? styles.filterBtnActive : ""}`}
            onClick={() => setMinStrength(0.85)}
          >
            Core ≥85% ({coreCount})
          </button>
        </div>

        <div className={styles.rightControls}>
          <div className={styles.viewModeGroup} role="tablist" aria-label="Visualization mode">
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === "tree"}
              className={`${styles.viewModeBtn} ${displayMode === "tree" ? styles.viewModeActive : ""}`}
              onClick={() => setDisplayMode("tree")}
            >
              Isomorphic Tree
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={displayMode === "sideBySide"}
              className={`${styles.viewModeBtn} ${displayMode === "sideBySide" ? styles.viewModeActive : ""}`}
              onClick={() => setDisplayMode("sideBySide")}
            >
              Side-by-Side Table ({filteredMappings.length})
            </button>
          </div>
        </div>
      </div>

      {/* Empty Filter State */}
      {filteredMappings.length === 0 ? (
        <div className={styles.emptyFilterState}>
          <p>No isomorphic bridges meet the ≥{Math.round(minStrength * 100)}% strength threshold.</p>
          <button
            type="button"
            className={styles.resetFilterBtn}
            onClick={() => setMinStrength(0)}
          >
            Show All {analogy.mappings.length} Mappings
          </button>
        </div>
      ) : displayMode === "tree" ? (
        <div className={styles.svgGraphContainer}>
          <svg
            viewBox={`0 0 1120 ${treeModel.svgHeight}`}
            className={styles.topologySvg}
            role="img"
            aria-label="Facing tree diagram showing structural isomorphism between your problem tree and the reference analogy tree"
          >
            <defs>
              <filter id={`glow-${reactUid}`} x="-25%" y="-25%" width="150%" height="150%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            {/* Tree Column Headers */}
            <text
              x="84"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#64748b"
            >
              PROBLEM ROOT
            </text>
            <text
              x="248"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#64748b"
            >
              CATEGORY BRANCHES
            </text>
            <text
              x="426"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#93c5fd"
            >
              PROBLEM NODES
            </text>
            <text
              x="560"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#a855f7"
            >
              MATCH
            </text>
            <text
              x="694"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#67e8f9"
            >
              ANALOGY NODES
            </text>
            <text
              x="872"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#64748b"
            >
              ANALOGY BRANCHES
            </text>
            <text
              x="1036"
              y="26"
              textAnchor="middle"
              fontFamily="Outfit, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="0.7"
              fill="#64748b"
            >
              ANALOGY ROOT
            </text>

            {/* Subtle Center Divide */}
            <line
              x1="560"
              y1="40"
              x2="560"
              y2={treeModel.svgHeight - 12}
              stroke="rgba(255, 255, 255, 0.05)"
              strokeWidth="1"
              strokeDasharray="4 4"
            />

            {/* 1. Hierarchical Tree Branch Edges (Root -> Branch -> Leaf) */}
            {treeModel.treeEdges.map((edge) => {
              const isHighlighted = highlightedIds.has(edge.id);
              const hasSelection = Boolean(activeFocusId);
              const opacity = hasSelection ? (isHighlighted ? 0.95 : 0.18) : 0.55;
              const midX = (edge.fromX + edge.toX) / 2;
              const d = `M ${edge.fromX} ${edge.fromY} C ${midX} ${edge.fromY}, ${midX} ${edge.toY}, ${edge.toX} ${edge.toY}`;

              return (
                <path
                  key={edge.id}
                  d={d}
                  fill="none"
                  stroke={isHighlighted ? "#00e5ff" : edge.color}
                  strokeWidth={isHighlighted ? 2.4 : 1.5}
                  strokeOpacity={opacity}
                />
              );
            })}

            {/* 2. Center Isomorphic Leaf-to-Leaf Bridges */}
            {treeModel.bridges.map((br, idx) => {
              const pLeaf = treeModel.leafNodes.find((l) => l.id === br.problemLeafId);
              const rLeaf = treeModel.leafNodes.find((l) => l.id === br.refLeafId);
              if (!pLeaf || !rLeaf) return null;

              const sx = pLeaf.x + pLeaf.width / 2;
              const sy = pLeaf.y;
              const ex = rLeaf.x - rLeaf.width / 2;
              const ey = rLeaf.y;
              const mx = (sx + ex) / 2;
              const my = (sy + ey) / 2;
              const pathD = `M ${sx} ${sy} C ${mx} ${sy}, ${mx} ${ey}, ${ex} ${ey}`;
              const color = getStrengthColor(br.strength);

              const isHighlighted =
                hoveredId === br.id ||
                highlightedIds.has(br.id);
              const hasSelection = Boolean(activeFocusId);
              const opacity = hasSelection ? (isHighlighted ? 1 : 0.22) : 0.9;
              const gradId = `treeBridge-${reactUid}-${idx}`;

              return (
                <g
                  key={br.id}
                  style={{ cursor: "pointer", opacity }}
                  onMouseEnter={() => setHoveredId(br.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => setSelectedId((prev) => (prev === br.id ? null : br.id))}
                >
                  <defs>
                    <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#4d7cff" />
                      <stop offset="50%" stopColor="#a855f7" />
                      <stop offset="100%" stopColor="#00e5ff" />
                    </linearGradient>
                  </defs>

                  <path d={pathD} fill="none" stroke="transparent" strokeWidth="14" />
                  <path
                    d={pathD}
                    fill="none"
                    stroke={`url(#${gradId})`}
                    strokeWidth={isHighlighted ? 3 : 1.8}
                    strokeDasharray={isHighlighted ? "none" : "4 3"}
                  />

                  <circle
                    r={isHighlighted ? 3.8 : 2.4}
                    fill={color}
                    filter={`url(#glow-${reactUid})`}
                  >
                    <animateMotion
                      dur={isHighlighted ? "1.4s" : "2.6s"}
                      repeatCount="indefinite"
                      path={pathD}
                    />
                  </circle>

                  <rect
                    x={mx - 20}
                    y={my - 10}
                    width="40"
                    height="20"
                    rx="10"
                    fill="#080d1c"
                    stroke={isHighlighted ? color : "rgba(255,255,255,0.2)"}
                    strokeWidth={isHighlighted ? 1.5 : 1}
                  />
                  <text
                    x={mx}
                    y={my + 3.5}
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="10.5"
                    fontWeight="700"
                    fill={color}
                  >
                    {Math.round(br.strength * 100)}%
                  </text>
                </g>
              );
            })}

            {/* 3. Level 0: Root Nodes */}
            {treeModel.roots.map((root) => {
              const isHighlighted = highlightedIds.has(root.id);
              const hasSelection = Boolean(activeFocusId);
              const opacity = hasSelection ? (isHighlighted ? 1 : 0.45) : 1;
              const isProb = root.side === "problem";
              const accent = isProb ? "#4d7cff" : "#00e5ff";

              return (
                <g key={root.id} style={{ opacity }}>
                  <rect
                    x={root.x - root.width / 2}
                    y={root.y - root.height / 2}
                    width={root.width}
                    height={root.height}
                    rx="11"
                    fill="rgba(15, 23, 42, 0.96)"
                    stroke={accent}
                    strokeWidth="1.8"
                  />
                  <text
                    x={root.x}
                    y={root.y - 5}
                    textAnchor="middle"
                    fontFamily="Outfit, Inter, sans-serif"
                    fontSize="11.5"
                    fontWeight="700"
                    fill="#f8fafc"
                  >
                    {truncateLabel(root.label, 16)}
                  </text>
                  <text
                    x={root.x}
                    y={root.y + 12}
                    textAnchor="middle"
                    fontFamily="Inter, sans-serif"
                    fontSize="9.5"
                    fill={accent}
                  >
                    {truncateLabel(root.sublabel, 18)}
                  </text>
                </g>
              );
            })}

            {/* 4. Level 1: Category Branch Nodes (clickable to collapse/expand) */}
            {treeModel.branchNodes.map((branch) => {
              const isHighlighted = highlightedIds.has(branch.id);
              const hasSelection = Boolean(activeFocusId);
              const opacity = hasSelection ? (isHighlighted ? 1 : 0.38) : 1;
              const leftX = branch.x - branch.width / 2;
              const topY = branch.y - branch.height / 2;

              return (
                <g
                  key={branch.id}
                  style={{ cursor: "pointer", opacity }}
                  onMouseEnter={() => setHoveredId(branch.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => toggleBranch(branch.branchId)}
                >
                  <rect
                    x={leftX}
                    y={topY}
                    width={branch.width}
                    height={branch.height}
                    rx="9"
                    fill="rgba(16, 22, 42, 0.94)"
                    stroke={isHighlighted ? "#00e5ff" : `${branch.color}88`}
                    strokeWidth={isHighlighted ? 1.8 : 1.2}
                  />
                  <circle cx={leftX + 11} cy={branch.y} r="3.5" fill={branch.color} />
                  <text
                    x={leftX + 20}
                    y={branch.y - 1}
                    fontFamily="Inter, sans-serif"
                    fontSize="10.5"
                    fontWeight="700"
                    fill="#f1f5f9"
                  >
                    {truncateLabel(branch.label, 16)}
                  </text>
                  <text
                    x={leftX + 20}
                    y={branch.y + 11}
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="8.5"
                    fill="#94a3b8"
                  >
                    {branch.leafCount} nodes {branch.isCollapsed ? "[+]" : "[−]"}
                  </text>
                </g>
              );
            })}

            {/* 5. Level 2: Leaf Nodes (All Problem Nodes + Reference Nodes) */}
            {treeModel.leafNodes.map((leaf) => {
              const slotColor = SLOT_COLORS[leaf.slotType] || "#00e5ff";
              const isHighlighted = highlightedIds.has(leaf.id);
              const hasSelection = Boolean(activeFocusId);
              const opacity = hasSelection ? (isHighlighted ? 1 : 0.3) : 1;
              const leftX = leaf.x - leaf.width / 2;
              const topY = leaf.y - leaf.height / 2;

              return (
                <g
                  key={leaf.id}
                  style={{ cursor: "pointer", opacity }}
                  onMouseEnter={() => setHoveredId(leaf.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => setSelectedId((prev) => (prev === leaf.id ? null : leaf.id))}
                >
                  <rect
                    x={leftX}
                    y={topY}
                    width={leaf.width}
                    height={leaf.height}
                    rx="8"
                    fill={
                      isHighlighted
                        ? "rgba(22, 34, 62, 0.98)"
                        : leaf.isMapped
                        ? "rgba(12, 19, 38, 0.94)"
                        : "rgba(10, 14, 28, 0.78)"
                    }
                    stroke={
                      isHighlighted
                        ? slotColor
                        : leaf.isMapped
                        ? leaf.side === "problem"
                          ? "rgba(77, 124, 255, 0.55)"
                          : "rgba(0, 229, 255, 0.55)"
                        : "rgba(255, 255, 255, 0.16)"
                    }
                    strokeWidth={isHighlighted ? 2 : 1.1}
                    strokeDasharray={leaf.isMapped ? "none" : "4 3"}
                  />

                  <circle cx={leftX + 10} cy={topY + 12} r="3" fill={slotColor} />
                  <text
                    x={leftX + 18}
                    y={topY + 14.5}
                    fontFamily="Inter, sans-serif"
                    fontSize="8.5"
                    fontWeight="700"
                    letterSpacing="0.4"
                    fill={slotColor}
                  >
                    {leaf.slotType.toUpperCase()}
                    {!leaf.isMapped ? " · CONTEXT" : ""}
                  </text>
                  <text
                    x={leftX + 10}
                    y={topY + 29}
                    fontFamily="Inter, sans-serif"
                    fontSize="11"
                    fontWeight={leaf.isMapped ? "600" : "500"}
                    fill={leaf.isMapped ? "#f8fafc" : "#cbd5e1"}
                  >
                    {truncateLabel(leaf.label, 19)}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className={styles.graphLegendRow}>
            <span>
              <i className={styles.legendSolidBlue} /> Mapped Problem Leaf
            </span>
            <span>
              <i className={styles.legendDashed} /> Unmapped Context Leaf
            </span>
            <span>
              <i className={styles.legendSolidCyan} /> Reference Analogy Leaf
            </span>
            <span>
              <i className={styles.legendBridge} /> Isomorphic Bridge (click branch to collapse/expand)
            </span>
          </div>
        </div>
      ) : (
        /* Side-by-Side Table View */
        <div className={styles.sideBySideContainer}>
          <div className={styles.sideBySideHeader}>
            <span>Your Problem</span>
            <span>Match</span>
            <span>{analogy.sourceDomain}</span>
          </div>
          <div className={styles.sideBySideList}>
            {filteredMappings.map((m, i) => {
              const strengthPct = Math.round(m.strength * 100);
              const color = getStrengthColor(m.strength);
              const bridgeId = treeModel.bridges[i]?.id;
              const isSelected = selectedId === bridgeId;
              return (
                <button
                  key={`${m.sourceNode}-${m.targetNode}-${i}`}
                  type="button"
                  className={`${styles.sideBySideRow} ${isSelected ? styles.sideBySideRowActive : ""}`}
                  onClick={() => setSelectedId(isSelected || !bridgeId ? null : bridgeId)}
                >
                  <div className={styles.sideBySideMain}>
                    <div className={styles.sideNodeLeft}>{m.targetNode}</div>
                    <div className={styles.sideBridgeCell}>
                      <span
                        className={styles.sideBridgeScore}
                        style={{ color, borderColor: `${color}44` }}
                      >
                        {strengthPct}%
                      </span>
                      <span className={styles.sideBridgeArrow}>⟷</span>
                    </div>
                    <div className={styles.sideNodeRight}>{m.sourceNode}</div>
                  </div>
                  {isSelected && <p className={styles.sideRowReason}>{m.reason}</p>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Inspector Footer */}
      {inspector && (
        <div className={styles.mappingReason}>
          {inspector.kind === "bridge" && (
            <>
              <div className={styles.mappingReasonHeader}>
                <span className={styles.mappingPairBadge}>
                  {inspector.bridge.targetLabel} ⟷ {inspector.bridge.sourceLabel}
                </span>
                <span
                  className={styles.mappingPctBadge}
                  style={{ color: getStrengthColor(inspector.bridge.strength) }}
                >
                  {Math.round(inspector.bridge.strength * 100)}% isomorphic match
                </span>
              </div>
              <p>{inspector.bridge.reason}</p>
            </>
          )}

          {inspector.kind === "leaf" && (
            <>
              <div className={styles.mappingReasonHeader}>
                <span className={styles.mappingPairBadge}>
                  <span
                    className={styles.inspectorTypePill}
                    style={{
                      color: SLOT_COLORS[inspector.leaf.slotType],
                      borderColor: `${SLOT_COLORS[inspector.leaf.slotType]}44`,
                    }}
                  >
                    {inspector.leaf.slotType}
                  </span>
                  {inspector.leaf.label}
                  {inspector.bridge && (
                    <>
                      {" "}
                      ⟷{" "}
                      {inspector.leaf.side === "problem"
                        ? inspector.bridge.sourceLabel
                        : inspector.bridge.targetLabel}
                    </>
                  )}
                </span>
                {inspector.bridge ? (
                  <span
                    className={styles.mappingPctBadge}
                    style={{ color: getStrengthColor(inspector.bridge.strength) }}
                  >
                    {Math.round(inspector.bridge.strength * 100)}% isomorphic match
                  </span>
                ) : (
                  <span className={styles.unmappedBadge}>Context Node in Problem Tree</span>
                )}
              </div>
              <p>{inspector.bridge ? inspector.bridge.reason : inspector.leaf.description}</p>
              {inspector.causalContext.length > 0 && (
                <div className={styles.internalLinksStrip}>
                  <span className={styles.internalLinksLabel}>Causal Links:</span>
                  {inspector.causalContext.map((cl, idx) => (
                    <span key={idx} className={styles.internalLinkChip}>
                      {cl.cause} → ({cl.type}) → {cl.effect}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}

          {inspector.kind === "branch" && (
            <>
              <div className={styles.mappingReasonHeader}>
                <span className={styles.mappingPairBadge}>
                  Branch: {inspector.branch.label}
                </span>
                <span className={styles.unmappedBadge}>
                  {inspector.branch.mappedCount} of {inspector.branch.leafCount} nodes mapped · Click branch to toggle
                </span>
              </div>
              <p>
                Groups all {inspector.branch.label.toLowerCase()} components so you can compare how this subsystem mirrors the {analogy.sourceDomain} reference tree.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

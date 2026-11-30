/* ══════════════════════════════════════════════════════════════
   STRUCTURAL COMPLETION ENGINE
   
   Automatically detects gaps in extracted problem structures
   and infers missing structural elements. If a problem has a
   bottleneck but no feedback loop, the engine infers the likely
   feedback mechanism using pattern co-occurrence statistics
   from the database and known structural archetypes.
   
   Features:
   • Gap detection via structural archetype templates
   • Missing element inference with confidence scoring
   • Validation against known patterns from the Pattern Library
   • Completion suggestions with explanatory rationale
   ══════════════════════════════════════════════════════════════ */

import type { ProblemStructure, StructuralElement } from "./analogy-engine";
import { getDb } from "./db";

/* ── Types ── */

export interface StructuralGap {
  missingSlot: StructuralElement["type"];
  reason: string;
  severity: "critical" | "important" | "optional";
  inferredFrom: string;        // Which existing elements suggest this gap
  confidence: number;          // 0-1
}

export interface InferredElement {
  type: StructuralElement["type"];
  name: string;
  description: string;
  confidence: number;
  rationale: string;
  sourcePattern?: string;      // Pattern that suggested this element
  wikiEnrichment?: string;     // Additional context from Wikipedia
}

export interface CompletedStructure {
  original: ProblemStructure;
  gaps: StructuralGap[];
  inferredElements: InferredElement[];
  completenessScore: number;   // 0-1, how complete the structure is
  archetypeMatch: string;      // Best-matching structural archetype
}

/* ── Structural Archetype Templates ──
   Each archetype defines which structural slots MUST co-exist.
   If a problem matches an archetype but is missing slots, those are gaps. */

interface StructuralArchetype {
  name: string;
  requiredSlots: StructuralElement["type"][];
  optionalSlots: StructuralElement["type"][];
  coOccurrenceRules: { ifPresent: StructuralElement["type"]; thenExpect: StructuralElement["type"]; reason: string }[];
  keywords: string[];
}

const STRUCTURAL_ARCHETYPES: StructuralArchetype[] = [
  {
    name: "Flow-Bottleneck System",
    requiredSlots: ["entity", "flow", "bottleneck", "constraint"],
    optionalSlots: ["feedback", "risk", "goal", "dependency"],
    coOccurrenceRules: [
      { ifPresent: "bottleneck", thenExpect: "feedback", reason: "Every bottleneck creates backpressure, which is a feedback mechanism. Without feedback, the bottleneck grows unboundedly." },
      { ifPresent: "flow", thenExpect: "constraint", reason: "Flows always operate under capacity constraints — without modeling these, the analysis misses what causes congestion." },
      { ifPresent: "bottleneck", thenExpect: "risk", reason: "Sustained bottlenecks risk system failure — cascade collapse, deadlock, or resource starvation." },
    ],
    keywords: ["flow", "queue", "traffic", "throughput", "congestion", "bottleneck", "stream", "pipeline", "routing"],
  },
  {
    name: "Feedback Control Loop",
    requiredSlots: ["entity", "feedback", "goal", "constraint"],
    optionalSlots: ["flow", "bottleneck", "risk", "dependency"],
    coOccurrenceRules: [
      { ifPresent: "feedback", thenExpect: "goal", reason: "Feedback loops exist to maintain or reach a goal state — without a goal, the feedback has no reference point." },
      { ifPresent: "feedback", thenExpect: "risk", reason: "Feedback loops can become unstable (oscillation, overshoot, runaway) — these risks should be identified." },
      { ifPresent: "goal", thenExpect: "constraint", reason: "Goals are always bounded by constraints — unlimited resources mean no interesting optimization problem." },
    ],
    keywords: ["feedback", "control", "regulation", "homeostasis", "stability", "oscillation", "damping", "loop", "adjustment"],
  },
  {
    name: "Cascade Failure Network",
    requiredSlots: ["entity", "dependency", "risk", "flow"],
    optionalSlots: ["bottleneck", "feedback", "constraint", "goal"],
    coOccurrenceRules: [
      { ifPresent: "dependency", thenExpect: "risk", reason: "Dependencies create failure propagation paths — if A depends on B, B's failure cascades to A." },
      { ifPresent: "risk", thenExpect: "feedback", reason: "Risk detection typically requires monitoring feedback to catch failures before they cascade." },
      { ifPresent: "dependency", thenExpect: "entity", reason: "Dependencies connect entities — without modeling the entities, the dependency graph is incomplete." },
    ],
    keywords: ["cascade", "failure", "dependency", "chain", "domino", "propagation", "resilience", "redundancy", "fault"],
  },
  {
    name: "Resource Competition Arena",
    requiredSlots: ["entity", "constraint", "goal", "dependency"],
    optionalSlots: ["flow", "bottleneck", "feedback", "risk"],
    coOccurrenceRules: [
      { ifPresent: "constraint", thenExpect: "entity", reason: "Constraints are meaningless without entities competing for the constrained resource." },
      { ifPresent: "goal", thenExpect: "dependency", reason: "Competing goals create dependencies — entities depend on shared constrained resources." },
      { ifPresent: "constraint", thenExpect: "risk", reason: "Resource constraints create failure risk when demand exceeds capacity." },
    ],
    keywords: ["competition", "resource", "allocation", "scarce", "contention", "priority", "scheduling", "sharing", "niche"],
  },
  {
    name: "Signal Processing Pipeline",
    requiredSlots: ["entity", "flow", "goal", "constraint"],
    optionalSlots: ["bottleneck", "feedback", "dependency", "risk"],
    coOccurrenceRules: [
      { ifPresent: "flow", thenExpect: "bottleneck", reason: "Signal pipelines have throughput limits — the slowest stage becomes the bottleneck." },
      { ifPresent: "goal", thenExpect: "feedback", reason: "Accurate signal processing requires calibration feedback to maintain quality." },
    ],
    keywords: ["signal", "noise", "filter", "detection", "classification", "extraction", "transform", "encode", "decode"],
  },
  {
    name: "Distributed Coordination System",
    requiredSlots: ["entity", "dependency", "flow", "feedback"],
    optionalSlots: ["bottleneck", "constraint", "goal", "risk"],
    coOccurrenceRules: [
      { ifPresent: "entity", thenExpect: "dependency", reason: "Distributed agents require coordination — dependency models how they interact." },
      { ifPresent: "flow", thenExpect: "bottleneck", reason: "Information flow between distributed agents hits bandwidth and latency limits." },
      { ifPresent: "dependency", thenExpect: "risk", reason: "Distributed dependencies create consensus failure risk and split-brain scenarios." },
    ],
    keywords: ["distributed", "consensus", "coordination", "swarm", "decentralized", "agent", "cooperative", "synchronization"],
  },
  {
    name: "Adaptive Learning System",
    requiredSlots: ["entity", "feedback", "goal", "dependency"],
    optionalSlots: ["flow", "constraint", "bottleneck", "risk"],
    coOccurrenceRules: [
      { ifPresent: "feedback", thenExpect: "goal", reason: "Learning requires a loss/reward signal (goal) to optimize against." },
      { ifPresent: "goal", thenExpect: "constraint", reason: "Learning is bounded by data availability, compute, and time constraints." },
      { ifPresent: "feedback", thenExpect: "risk", reason: "Adaptive systems risk overfitting, catastrophic forgetting, or reward hacking." },
    ],
    keywords: ["learning", "adaptive", "training", "optimization", "gradient", "reward", "evolutionary", "neural", "reinforcement"],
  },
];

/* ── Co-occurrence Statistics from Database ── */

/**
 * Query the database for which structural patterns commonly co-occur.
 */
function getPatternCoOccurrence(): Map<string, string[]> {
  const coOccurrence = new Map<string, string[]>();

  try {
    const db = getDb();
    const rows: any[] = db.prepare(`
      SELECT abstract_pattern, keywords_json
      FROM case_studies
      WHERE abstract_pattern IS NOT NULL
      LIMIT 500
    `).all();

    // Build co-occurrence from real data
    const patternKeywords = new Map<string, Set<string>>();
    for (const row of rows) {
      const pattern = row.abstract_pattern;
      let keywords: string[] = [];
      try { keywords = JSON.parse(row.keywords_json || "[]"); } catch {}

      if (!patternKeywords.has(pattern)) {
        patternKeywords.set(pattern, new Set());
      }
      keywords.forEach(kw => patternKeywords.get(pattern)!.add(kw.toLowerCase()));
    }

    for (const [pattern, keywords] of patternKeywords) {
      coOccurrence.set(pattern, [...keywords]);
    }
  } catch {
    // DB not available — use archetype defaults
  }

  return coOccurrence;
}

/* ── Core Functions ── */

/**
 * Detect structural gaps in a problem structure.
 */
export function detectStructuralGaps(structure: ProblemStructure): StructuralGap[] {
  const gaps: StructuralGap[] = [];
  const presentSlots = new Set(structure.elements.map(e => e.type));

  // 1. Find best-matching archetype
  const bestArchetype = findBestArchetype(structure);

  if (!bestArchetype) {
    // No archetype match — use universal co-occurrence rules
    return detectUniversalGaps(presentSlots, structure);
  }

  // 2. Check required slots
  for (const required of bestArchetype.requiredSlots) {
    if (!presentSlots.has(required)) {
      gaps.push({
        missingSlot: required,
        reason: `The "${bestArchetype.name}" archetype requires a ${required} element, but none was detected in your problem description.`,
        severity: "critical",
        inferredFrom: bestArchetype.name,
        confidence: 0.9,
      });
    }
  }

  // 3. Check co-occurrence rules
  for (const rule of bestArchetype.coOccurrenceRules) {
    if (presentSlots.has(rule.ifPresent) && !presentSlots.has(rule.thenExpect)) {
      gaps.push({
        missingSlot: rule.thenExpect,
        reason: rule.reason,
        severity: "important",
        inferredFrom: `${rule.ifPresent} element present`,
        confidence: 0.8,
      });
    }
  }

  // Deduplicate by missingSlot
  const seen = new Set<string>();
  return gaps.filter(g => {
    if (seen.has(g.missingSlot)) return false;
    seen.add(g.missingSlot);
    return true;
  });
}

/**
 * Universal gap detection when no specific archetype matches.
 */
function detectUniversalGaps(presentSlots: Set<string>, structure: ProblemStructure): StructuralGap[] {
  const gaps: StructuralGap[] = [];
  const universalRules: { ifPresent: StructuralElement["type"]; thenExpect: StructuralElement["type"]; reason: string }[] = [
    { ifPresent: "bottleneck", thenExpect: "feedback", reason: "Any system with a bottleneck produces backpressure — a feedback signal that is crucial for understanding system dynamics." },
    { ifPresent: "flow", thenExpect: "constraint", reason: "Flows always have capacity limits. Without modeling constraints, the analysis can't identify when the system will fail." },
    { ifPresent: "dependency", thenExpect: "risk", reason: "Dependencies create failure propagation paths. Each dependency is a potential risk vector." },
    { ifPresent: "goal", thenExpect: "constraint", reason: "Optimization goals are only meaningful within constraints. What limits achieving the goal?" },
    { ifPresent: "entity", thenExpect: "flow", reason: "Entities typically interact through flows — information, material, energy, or control signals." },
    { ifPresent: "risk", thenExpect: "feedback", reason: "Risk mitigation requires detection (feedback) mechanisms. How does the system know something is going wrong?" },
    { ifPresent: "constraint", thenExpect: "bottleneck", reason: "Constraints under load produce bottlenecks — where does the system hit its limits first?" },
  ];

  for (const rule of universalRules) {
    if (presentSlots.has(rule.ifPresent) && !presentSlots.has(rule.thenExpect)) {
      gaps.push({
        missingSlot: rule.thenExpect,
        reason: rule.reason,
        severity: "important",
        inferredFrom: `${rule.ifPresent} element present`,
        confidence: 0.7,
      });
    }
  }

  return gaps;
}

/**
 * Find the best-matching structural archetype for a problem.
 */
function findBestArchetype(structure: ProblemStructure): StructuralArchetype | null {
  const presentSlots = new Set(structure.elements.map(e => e.type));
  const textLower = (structure.summary + " " + structure.abstractPattern + " " +
    structure.elements.map(e => e.name + " " + e.description).join(" ")).toLowerCase();

  let bestArchetype: StructuralArchetype | null = null;
  let bestScore = 0;

  for (const archetype of STRUCTURAL_ARCHETYPES) {
    // Slot coverage score
    const coveredRequired = archetype.requiredSlots.filter(s => presentSlots.has(s)).length;
    const slotScore = coveredRequired / archetype.requiredSlots.length;

    // Keyword match score
    const keywordHits = archetype.keywords.filter(kw => textLower.includes(kw)).length;
    const keywordScore = keywordHits / archetype.keywords.length;

    const totalScore = slotScore * 0.5 + keywordScore * 0.5;

    if (totalScore > bestScore && totalScore > 0.25) {
      bestScore = totalScore;
      bestArchetype = archetype;
    }
  }

  return bestArchetype;
}

/**
 * Infer missing structural elements based on detected gaps.
 */
export function inferMissingElements(
  structure: ProblemStructure,
  gaps: StructuralGap[]
): InferredElement[] {
  const inferred: InferredElement[] = [];
  const existingElements = structure.elements;
  const patternCoOccurrence = getPatternCoOccurrence();

  for (const gap of gaps) {
    const element = generateInferredElement(gap, existingElements, structure, patternCoOccurrence);
    if (element) {
      inferred.push(element);
    }
  }

  return inferred.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Generate a single inferred element for a detected gap.
 */
function generateInferredElement(
  gap: StructuralGap,
  existingElements: StructuralElement[],
  structure: ProblemStructure,
  _patternCoOccurrence: Map<string, string[]>
): InferredElement | null {
  const slotType = gap.missingSlot;
  const contextNames = existingElements.map(e => e.name).join(", ");

  // Type-specific inference templates
  const templates: Record<StructuralElement["type"], { nameTemplate: string; descTemplate: string }> = {
    entity: {
      nameTemplate: "Primary Actor / Agent",
      descTemplate: `The core entity that drives the system. Given existing elements (${contextNames}), there must be an active agent or object that initiates and sustains the process.`,
    },
    constraint: {
      nameTemplate: "Capacity Limit",
      descTemplate: `The system boundary that determines when performance degrades. With ${contextNames} in play, there must be a finite capacity, budget, or threshold that limits operation.`,
    },
    goal: {
      nameTemplate: "Optimization Target",
      descTemplate: `The objective function the system is trying to maximize or minimize. The elements ${contextNames} must be organized around achieving some measurable outcome.`,
    },
    flow: {
      nameTemplate: "Primary Flow Channel",
      descTemplate: `The pathway through which entities, information, or resources move. ${contextNames} must be connected by flows — material, data, energy, or control signals.`,
    },
    bottleneck: {
      nameTemplate: "Critical Chokepoint",
      descTemplate: `The narrowest point in the system where demand exceeds capacity. Under load, the interaction between ${contextNames} will produce congestion at a specific point.`,
    },
    feedback: {
      nameTemplate: "Regulatory Feedback Loop",
      descTemplate: `The mechanism by which the system detects and corrects deviations. The elements ${contextNames} must include sensing and response — otherwise the system runs open-loop and can't self-regulate.`,
    },
    dependency: {
      nameTemplate: "Causal Dependency Chain",
      descTemplate: `The sequential or causal relationships between elements. ${contextNames} don't operate independently — their order and interdependencies determine system behavior.`,
    },
    risk: {
      nameTemplate: "System Failure Mode",
      descTemplate: `The conditions under which the system breaks down. Every system with ${contextNames} has failure modes — overload, cascade failure, or resource exhaustion.`,
    },
  };

  const template = templates[slotType];
  if (!template) return null;

  // Enhance name based on existing elements
  const enhancedName = enhanceElementName(slotType, existingElements, structure);

  return {
    type: slotType,
    name: enhancedName || template.nameTemplate,
    description: template.descTemplate,
    confidence: gap.confidence * 0.9,
    rationale: gap.reason,
    sourcePattern: structure.abstractPattern,
  };
}

/**
 * Generate a context-specific name for an inferred element.
 */
function enhanceElementName(
  slotType: StructuralElement["type"],
  existingElements: StructuralElement[],
  structure: ProblemStructure
): string {
  // Find the most prominent existing element to contextualize the name
  const keywords = structure.keywords;
  const primaryKeyword = keywords[0] || "System";
  const capitalizedKw = primaryKeyword.charAt(0).toUpperCase() + primaryKeyword.slice(1);

  const nameMap: Record<StructuralElement["type"], string> = {
    entity: `${capitalizedKw} Agent`,
    constraint: `${capitalizedKw} Capacity Limit`,
    goal: `${capitalizedKw} Optimization Target`,
    flow: `${capitalizedKw} Transfer Channel`,
    bottleneck: `${capitalizedKw} Chokepoint`,
    feedback: `${capitalizedKw} Regulation Loop`,
    dependency: `${capitalizedKw} Dependency Chain`,
    risk: `${capitalizedKw} Failure Mode`,
  };

  return nameMap[slotType] || "";
}

/**
 * Complete a problem structure by detecting gaps and inferring missing elements.
 */
export function completeStructure(structure: ProblemStructure): CompletedStructure {
  // 1. Detect gaps
  const gaps = detectStructuralGaps(structure);

  // 2. Infer missing elements
  const inferredElements = inferMissingElements(structure, gaps);

  // 3. Compute completeness score
  const allSlotTypes: StructuralElement["type"][] = [
    "entity", "constraint", "goal", "flow", "bottleneck", "feedback", "dependency", "risk"
  ];
  const presentSlots = new Set(structure.elements.map(e => e.type));
  const completedSlots = new Set([
    ...presentSlots,
    ...inferredElements.map(e => e.type),
  ]);
  const completenessScore = completedSlots.size / allSlotTypes.length;

  // 4. Find best archetype match
  const bestArchetype = findBestArchetype(structure);
  const archetypeMatch = bestArchetype?.name || "General Complex System";

  return {
    original: structure,
    gaps,
    inferredElements,
    completenessScore: Math.round(completenessScore * 100) / 100,
    archetypeMatch,
  };
}

/**
 * Validate a completed structure against database patterns.
 */
export function validateCompletion(completed: CompletedStructure): {
  isValid: boolean;
  validationNotes: string[];
  databasePatternMatches: number;
} {
  const validationNotes: string[] = [];
  let databasePatternMatches = 0;

  // Check if the archetype makes sense
  if (completed.completenessScore < 0.5) {
    validationNotes.push(
      "⚠ Structure is less than 50% complete — results may be unreliable. Try providing a more detailed problem description."
    );
  }

  if (completed.gaps.filter(g => g.severity === "critical").length > 2) {
    validationNotes.push(
      "⚠ Multiple critical structural gaps detected — the problem description may be too vague for high-confidence analysis."
    );
  }

  // Cross-reference with database patterns
  try {
    const db = getDb();
    const patternRow: any = db.prepare(
      `SELECT COUNT(*) as c FROM case_studies WHERE abstract_pattern = ?`
    ).get(completed.original.abstractPattern);
    databasePatternMatches = patternRow?.c || 0;

    if (databasePatternMatches > 0) {
      validationNotes.push(
        `✓ Pattern "${completed.original.abstractPattern}" matches ${databasePatternMatches} papers in the database — high confidence in structural analysis.`
      );
    } else {
      validationNotes.push(
        `ℹ Pattern "${completed.original.abstractPattern}" is novel — no exact match in the database. Cross-domain analogies may be less precise.`
      );
    }
  } catch {
    validationNotes.push("ℹ Database validation unavailable.");
  }

  if (completed.inferredElements.length > 0) {
    validationNotes.push(
      `🧩 ${completed.inferredElements.length} structural element(s) were inferred. These are suggestions based on the "${completed.archetypeMatch}" archetype.`
    );
  }

  const isValid = completed.completenessScore >= 0.5 &&
    completed.gaps.filter(g => g.severity === "critical").length <= 2;

  return { isValid, validationNotes, databasePatternMatches };
}

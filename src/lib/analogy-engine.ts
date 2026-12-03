/* ── Analogy Engine ──
   The AI backbone of the Universal Analogy Engine.
   Performs structural extraction, analogy matching, broken bridge analysis,
   hybrid synthesis, and impact finding.
   
   This module uses pre-computed seed data for demo mode and is structured
   to plug into real LLM APIs (Gemini, OpenAI) for production use. */

import {
  SEED_PATTERNS,
  SEED_ANALOGIES,
  type StructuralPattern,
  type CrossDomainAnalogy,
  type AnalogyMapping,
} from "./seed-data";
import { PRECOMPUTED_ANALYSES } from "./precomputed-analyses";
import {
  getAnalogies as getHarvestedAnalogies,
  getCaseStudies,
  addOrUpdateMappedAnalogy,
  type DatasetAnalogy
} from "./dataset-loader";
import {
  getCleanPaperUrl,
  cleanPaperText,
  cleanPaperTitle,
  summarizeAtBoundary,
  dedupeStrings,
  extractPlainMechanismSentence,
} from "./paper-utils";
import {
  generateDynamicELI5,
  ensureIntuitiveContent,
  type IntuitiveSlotContext,
} from "./intuitive-utils";
export { getCleanPaperUrl, ensureIntuitiveContent };

/* ── V2 Engine Imports ── */
import { discoverMechanism, type DiscoveredMechanism, type MechanismSignature } from "./mechanism-discovery";
import { completeStructure, type CompletedStructure } from "./structural-completion";
import { getPredictionsForDomain, type PredictedBridge } from "./analogy-predictor";
import { getWikiMechanismForTopic, type WikiMechanism } from "./wikipedia-engine";
export type { DiscoveredMechanism, MechanismSignature };
export type { CompletedStructure };
export type { PredictedBridge };
export type { WikiMechanism };

/* ── Types ── */

export interface StructuralElement {
  type: "entity" | "constraint" | "goal" | "flow" | "bottleneck" | "feedback" | "dependency" | "risk";
  name: string;
  description: string;
}

export interface ProblemStructure {
  summary: string;
  elements: StructuralElement[];
  abstractPattern: string;
  keywords: string[];
}

export interface KidFriendlyStep {
  stepNumber: number;
  title: string;
  simpleAction: string;
  playgroundAnalogy: string;
  icon: string;
}

export interface KidFriendlyExplanation {
  headline: string;
  storyMetaphor: string;
  steps: KidFriendlyStep[];
  keyTakeaway: string;
}

export interface VisualDiagramNode {
  id: string;
  label: string;
  sublabel: string;
  type: "source" | "buffer" | "controller" | "target";
  icon: string;
  color: string;
  description?: string;
}

export interface VisualDiagramData {
  title: string;
  nodes: VisualDiagramNode[];
  flowDescription: string;
}

export interface AnalogySuggestion {
  id: string;
  analogyName?: string;
  sourceDomain: string;
  sourceSystem: string;
  overallStrength: number;
  mappings: AnalogyMapping[];
  explanation: string;
  transferableSolutions: string[];
  url?: string;
  targetProblem?: string;
  problemMechanism?: string;
  targetSolution?: string;
  structuralComparison?: string;
  detailedTransferSolution?: string;
  kidFriendlyExplanation?: KidFriendlyExplanation;
  visualDiagramData?: VisualDiagramData;
}

export interface BrokenBridge {
  breakPoint: string;
  reason: string;
  innovation: string;
  severity: "low" | "medium" | "high";
}

export interface BrokenBridgeReport {
  analogyId: string;
  directTransfers: { element: string; explanation: string }[];
  adaptedTransfers: { element: string; adaptation: string; risk: string }[];
  failures: BrokenBridge[];
  innovationOpportunities: string[];
}

export interface HybridSolution {
  name: string;
  description: string;
  components: {
    sourceDomain: string;
    principle: string;
    contribution: string;
  }[];
  synthesis: string;
  risks: string[];
  testingRecommendations: string[];
}

export interface ImpactProblem {
  title: string;
  domain: string;
  description: string;
  structuralSimilarity: number;
  socialImpact: "low" | "medium" | "high" | "critical";
  scale: string;
  status: "solved" | "partially-solved" | "unsolved" | "untried";
  transferFeasibility: number;
}

export interface FullAnalysis {
  problem: string;
  structure: ProblemStructure;
  analogies: AnalogySuggestion[];
  brokenBridgeReports: BrokenBridgeReport[];
  hybridSolution: HybridSolution;
  impactProblems: ImpactProblem[];
  matchedPattern: StructuralPattern | null;
  /* ── V2 Engine Fields ── */
  discoveredMechanism?: DiscoveredMechanism;
  structuralCompletion?: CompletedStructure;
  predictedBridges?: PredictedBridge[];
  wikiEnrichment?: WikiMechanism | null;
}


/* ── Keyword Matching Engine ──
   Simple but effective text-based matching for demo purposes.
   In production, this would be replaced by embedding similarity. */

function computeKeywordSimilarity(input: string, keywords: string[]): number {
  const inputLower = input.toLowerCase();
  const inputWords = inputLower.split(/\s+/);
  let matches = 0;
  for (const keyword of keywords) {
    if (inputLower.includes(keyword.toLowerCase())) {
      matches++;
    }
  }
  return keywords.length > 0 ? matches / keywords.length : 0;
}

/* ── Problem Matching ──
   Matches user input to the closest pre-computed analysis or generates
   a generic response based on the best-matching pattern. */

function findBestMatch(input: string): string | null {
  const inputLower = input.toLowerCase();

  // Direct keyword matching to pre-computed analyses
  const matchScores: { key: string; score: number }[] = [
    {
      key: "er-waiting",
      score: computeKeywordSimilarity(inputLower, [
        "hospital", "emergency", "er", "waiting", "patient", "triage",
        "queue", "medical", "healthcare", "overcrowd",
      ]),
    },
    {
      key: "traffic-congestion",
      score: computeKeywordSimilarity(inputLower, [
        "traffic", "congestion", "road", "vehicle", "driving", "rush hour",
        "intersection", "highway", "commute", "transportation",
      ]),
    },
    {
      key: "data-center-cooling",
      score: computeKeywordSimilarity(inputLower, [
        "data center", "cooling", "hvac", "server", "heat", "dissipation",
        "thermal", "temperature", "energy", "rack", "pue",
      ]),
    },
    {
      key: "warehouse-bottleneck",
      score: computeKeywordSimilarity(inputLower, [
        "warehouse", "bottleneck", "picking", "packing", "order", "shipping",
        "inventory", "sku", "logistics", "storage",
      ]),
    },
    {
      key: "fake-news",
      score: computeKeywordSimilarity(inputLower, [
        "misinformation", "fake news", "social platform", "social media",
        "disinformation", "censorship", "viral", "spread", "speech",
      ]),
    },
    {
      key: "democracy-polarization",
      score: computeKeywordSimilarity(inputLower, [
        "democracy", "polarization", "democratic", "two-party", "electoral",
        "institution", "political", "conflict", "partisan", "compromise",
      ]),
    },
  ];

  matchScores.sort((a, b) => b.score - a.score);

  if (matchScores[0] && matchScores[0].score > 0.15) {
    return matchScores[0].key;
  }

  return null;
}

/* ── Generate a generic analysis for unmatched problems ── */
function generateGenericAnalysis(input: string): FullAnalysis {
  // Find the best matching pattern
  let bestPattern = SEED_PATTERNS[0];
  let bestScore = 0;

  for (const pattern of SEED_PATTERNS) {
    const score = computeKeywordSimilarity(
      input,
      pattern.structuralElements.concat(
        pattern.examples.map((e) => e.domain),
        pattern.commonSolutions
      )
    );
    if (score > bestScore) {
      bestScore = score;
      bestPattern = pattern;
    }
  }

  // Find the best matching analogy
  let bestAnalogy = SEED_ANALOGIES[0];
  let bestAnalogyScore = 0;
  for (const analogy of SEED_ANALOGIES) {
    const score = computeKeywordSimilarity(
      input,
      analogy.mappings.map((m) => m.sourceNode).concat(
        analogy.mappings.map((m) => m.targetNode),
        [analogy.sourceDomain, analogy.targetDomain]
      )
    );
    if (score > bestAnalogyScore) {
      bestAnalogyScore = score;
      bestAnalogy = analogy;
    }
  }

  const primaryMappings = bestAnalogy.mappings.slice(0, 4);
  const keyElementsList = bestPattern.structuralElements.slice(0, 4);

  return {
    problem: input,
    structure: {
      summary: `Matches the "${bestPattern.name}" pattern, driven by ${keyElementsList.join(", ")}.`,
      elements: bestPattern.structuralElements.slice(0, 8).map((el, i) => ({
        type: (["entity", "constraint", "goal", "flow", "bottleneck", "feedback", "dependency", "risk"] as const)[i % 8],
        name: el,
        description: `Core "${bestPattern.name}" factor governing how ${el.toLowerCase()} interacts with system capacity.`,
      })),
      abstractPattern: bestPattern.abstractDescription,
      keywords: bestPattern.structuralElements.slice(0, 5),
    },
    analogies: [
      {
        id: `generic-${bestAnalogy.id}`,
        analogyName: bestAnalogy.analogyName,
        sourceDomain: bestAnalogy.sourceDomain,
        sourceSystem: bestAnalogy.sourceSystem,
        overallStrength: bestAnalogy.overallStrength * 0.85,
        mappings: primaryMappings,
        explanation: `Maps directly to ${bestAnalogy.sourceSystem} (${bestAnalogy.sourceDomain}): both systems share ${keyElementsList.slice(0, 3).join(", ")} under the "${bestPattern.name}" pattern.`,
        transferableSolutions: dedupeStrings(bestAnalogy.transferableSolutions),
      },
    ],
    brokenBridgeReports: [
      {
        analogyId: `generic-${bestAnalogy.id}`,
        directTransfers: bestAnalogy.mappings.slice(0, 2).map((m) => ({
          element: m.sourceNode,
          explanation: cleanPaperText(m.reason),
        })),
        adaptedTransfers: [
          {
            element: bestAnalogy.mappings[2]?.sourceNode || "Scale & Parameter Mapping",
            adaptation: `Convert ${bestAnalogy.sourceDomain} thresholds into your system's units before transferring.`,
            risk: `Domain assumptions in ${bestAnalogy.sourceDomain} may break under extreme load — validate edge cases first.`,
          },
        ],
        failures: bestAnalogy.brokenBridges.map((bb) => ({
          ...bb,
          severity: "medium" as const,
        })),
        innovationOpportunities: [
          `Bridge the structural gap where ${bestAnalogy.sourceDomain} assumptions diverge from your local constraints.`,
          `Combine ${bestAnalogy.sourceDomain}'s control rule with "${bestPattern.commonSolutions[0] || bestPattern.name}" for a hybrid design.`,
        ],
      },
    ],
    hybridSolution: {
      name: `Cross-Domain Synthesis: ${bestAnalogy.sourceDomain} × ${bestPattern.name}`,
      description: `Combines proven mechanisms from ${bestAnalogy.sourceDomain} with "${bestPattern.name}" safeguards.`,
      components: [
        {
          sourceDomain: bestAnalogy.sourceDomain,
          principle: bestAnalogy.transferableSolutions[0] || "Primary control mechanism",
          contribution: `Supplies the core mechanism from ${bestAnalogy.sourceSystem}.`,
        },
        {
          sourceDomain: bestPattern.examples[0]?.domain || "Cross-Domain",
          principle: bestPattern.commonSolutions[0] || "Load-balancing safeguard",
          contribution: `Adds boundary protection drawn from "${bestPattern.name}" case studies.`,
        },
      ],
      synthesis: `Pair ${bestAnalogy.sourceDomain}'s primary mechanism (${summarizeAtBoundary(bestAnalogy.transferableSolutions[0] || "", 80)}) with ${bestPattern.commonSolutions[0] || "feedback throttling"} to resolve bottlenecks without scaling raw capacity.`,
      risks: [
        `Input relies on pattern-level matching — verify local domain constraints before implementation.`,
        `Cross-domain parameter scaling requires a bounded pilot before full rollout.`,
      ],
      testingRecommendations: [
        `Prototype the ${bestAnalogy.sourceDomain} rule on a small subset of your workload.`,
        `Measure bottleneck latency and failure rates against your current baseline.`,
      ],
    },
    impactProblems: bestPattern.examples.slice(0, 5).map((ex, i) => ({
      title: cleanPaperTitle(ex.problem),
      domain: ex.domain,
      description: cleanPaperText(ex.solution),
      structuralSimilarity: Math.max(0.5, 0.9 - i * 0.08),
      socialImpact: (["high", "medium", "critical", "high", "medium"] as const)[i],
      scale: `${ex.domain} application`,
      status: (["partially-solved", "solved", "unsolved", "partially-solved", "untried"] as const)[i],
      transferFeasibility: Math.max(0.4, 0.85 - i * 0.1),
    })),
    matchedPattern: bestPattern,
  };
}

import { getDb } from "./db";

/* ══════════════════════════════════════════════════════════════
   SLOT INDICATOR DICTIONARIES
   Weighted keyword indicators for each structural element type.
   Used to extract real structural elements from the input text.
   ══════════════════════════════════════════════════════════════ */

const SLOT_INDICATORS: Record<string, Record<string, number>> = {
  entity: {
    patient: 0.9, user: 0.8, vehicle: 0.9, agent: 0.8,
    particle: 0.8, packet: 0.9, signal: 0.8, cell: 0.8,
    robot: 0.9, drone: 0.9, worker: 0.8, student: 0.8,
    organism: 0.8, molecule: 0.8, server: 0.9, node: 0.8,
    aircraft: 0.9, spacecraft: 0.9, satellite: 0.9,
    water: 0.7, energy: 0.7, data: 0.7, information: 0.7,
    resource: 0.7, component: 0.7, device: 0.8, sensor: 0.8,
    qubit: 0.9, neuron: 0.9, blood: 0.8, material: 0.7,
    request: 0.8, order: 0.7, message: 0.8, product: 0.7, load: 0.7,
  },
  constraint: {
    limit: 0.9, capacity: 0.95, bandwidth: 0.9, budget: 0.9,
    threshold: 0.9, boundary: 0.85, restriction: 0.9,
    finite: 0.85, scarce: 0.9, limited: 0.9, maximum: 0.85,
    deadline: 0.9, quota: 0.9, shortage: 0.9, constraint: 0.95,
    saturation: 0.9, insufficient: 0.85,
    pressure: 0.7, stress: 0.7, strain: 0.7,
  },
  goal: {
    optimize: 0.95, maximize: 0.95, minimize: 0.95,
    reduce: 0.85, improve: 0.85, efficiency: 0.9, throughput: 0.9,
    performance: 0.85, stability: 0.9, reliability: 0.9,
    quality: 0.85, speed: 0.85, safety: 0.9, survival: 0.9,
    balance: 0.8, sustainability: 0.85, resilience: 0.85,
    prevent: 0.8, maintain: 0.8, achieve: 0.8, target: 0.8,
  },
  flow: {
    flow: 0.95, stream: 0.9, current: 0.85, circulation: 0.9,
    movement: 0.85, transport: 0.9, transfer: 0.85, routing: 0.9,
    path: 0.8, pipeline: 0.9, channel: 0.85, network: 0.8,
    propagation: 0.85, transmission: 0.85, distribution: 0.85,
    diffusion: 0.85, migration: 0.8, trajectory: 0.85,
    delivery: 0.8, dispatch: 0.8,
  },
  bottleneck: {
    bottleneck: 0.98, congestion: 0.95, blockage: 0.9,
    chokepoint: 0.95, backlog: 0.9, queue: 0.85, waiting: 0.8,
    delay: 0.8, latency: 0.85, slowdown: 0.9, deadlock: 0.95,
    contention: 0.9, collision: 0.85, overwhelm: 0.92,
    overload: 0.92, saturated: 0.9, crowding: 0.85, gridlock: 0.95,
  },
  feedback: {
    feedback: 0.98, loop: 0.8, cycle: 0.8, oscillation: 0.9,
    regulation: 0.85, control: 0.8, adjustment: 0.8,
    adaptation: 0.85, dampening: 0.9, amplification: 0.9,
    reinforcement: 0.9, homeostasis: 0.95, stabilization: 0.85,
    monitor: 0.8, convergence: 0.8, spiral: 0.85,
  },
  dependency: {
    dependency: 0.95, dependent: 0.9, coupling: 0.9,
    interconnection: 0.9, upstream: 0.9, downstream: 0.9,
    prerequisite: 0.9, sequential: 0.85, causal: 0.85,
    chain: 0.85, cascade: 0.85, cascading: 0.85, domino: 0.9, ripple: 0.85,
    interdependent: 0.95, supply: 0.7, demand: 0.7,
    trigger: 0.8, consequence: 0.8,
  },
  risk: {
    risk: 0.95, failure: 0.9, vulnerability: 0.95,
    threat: 0.9, hazard: 0.9, catastrophe: 0.95, collapse: 0.95,
    crash: 0.9, breakdown: 0.9, malfunction: 0.9, error: 0.8,
    fault: 0.85, instability: 0.9, deterioration: 0.85,
    degradation: 0.85, shutdown: 0.85, outage: 0.9,
    disruption: 0.85, attack: 0.8, breach: 0.85, overflow: 0.8,
    meltdown: 0.95,
  },
};

/* Known abstract patterns with keyword signatures */
const KNOWN_PATTERNS: [string, string[]][] = [
  ["Distributed Flow Under Variable Demand",
    ["flow", "routing", "queue", "traffic", "congestion", "throughput", "bottleneck", "network", "distribution", "channel", "stream"]],
  ["Rapid Spread Through Connected Population",
    ["spread", "propagation", "epidemic", "cascade", "diffusion", "viral", "contagion", "infection", "transmission", "outbreak"]],
  ["Uncertain Arrivals with Priority Queuing",
    ["schedule", "priority", "triage", "allocation", "queue", "arrival", "waiting", "urgent", "emergency", "scheduling"]],
  ["Decentralized Task Allocation Under Local Information",
    ["swarm", "decentralized", "agent", "consensus", "cooperative", "autonomous", "distributed", "foraging", "colony"]],
  ["Delayed Feedback Oscillations & System Instability",
    ["feedback", "oscillation", "instability", "delay", "control", "resonance", "damping", "overshoot", "undershoot"]],
  ["Impedance Matching & Peak Load Buffering",
    ["buffer", "peak", "load", "capacity", "impedance", "reservoir", "cache", "storage", "surge", "spike", "absorb"]],
  ["Resonant Frequency Phase Disruption & Damping",
    ["damping", "suppression", "vibration", "frequency", "phase", "resonance", "harmonic", "wave", "amplitude"]],
  ["Redundancy Fallback & Fail-Safe Topology",
    ["fault", "redundancy", "failover", "backup", "recovery", "replication", "resilient", "tolerance"]],
  ["Stigmergic Signaling & Environmental Memory",
    ["pheromone", "stigmergy", "signal", "trail", "memory", "marker", "trace", "scent"]],
  ["Modular Abstraction & Layered Protocol Coupling",
    ["modular", "layer", "abstraction", "protocol", "encapsulation", "interface", "stack", "separation"]],
  ["Cascading Failure Containment",
    ["cascade", "failure", "containment", "breaker", "isolation", "firewall", "bulkhead", "quarantine", "fuse"]],
  ["Resource Competition & Niche Partitioning",
    ["competition", "niche", "resource", "exclusion", "coexistence", "territory", "habitat", "species", "predator", "prey"]],
  ["Hierarchical Control & Multi-Scale Coordination",
    ["hierarchy", "scale", "coordination", "governance", "manager", "supervisor", "nested"]],
  ["Self-Organization & Emergent Collective Behavior",
    ["emergence", "organization", "collective", "flock", "formation", "spontaneous", "order"]],
  ["Signal Noise Separation & Information Extraction",
    ["noise", "signal", "filter", "detection", "separation", "extraction", "classification", "anomaly"]],
  // ── New patterns (matched to database reclassification) ──
  ["Adaptive Learning & Evolutionary Optimization",
    ["evolutionary", "genetic", "reinforcement", "adaptive", "neural", "gradient", "training", "backpropagation", "optimization"]],
  ["Graph Structure & Topological Analysis",
    ["graph", "topology", "isomorphism", "spectral", "adjacency", "embedding", "centrality", "community"]],
  ["Cryptographic Security & Trust Protocols",
    ["encryption", "cryptographic", "blockchain", "byzantine", "authentication", "signature", "hash", "zero-knowledge"]],
  ["Quantum State Control & Error Correction",
    ["qubit", "decoherence", "entanglement", "superposition", "fidelity", "quantum"]],
  ["Biological Network Regulation & Homeostasis",
    ["gene", "protein", "metabolism", "homeostasis", "circadian", "neuroplasticity", "synaptic", "receptor"]],
  ["Motion Planning & Path Optimization",
    ["motion", "trajectory", "navigation", "obstacle", "waypoint", "locomotion", "manipulator", "path"]],
  ["Constraint Satisfaction & Safety Verification",
    ["lyapunov", "barrier", "invariant", "reachability", "verification", "constraint", "safety"]],
  ["Analogical Reasoning & Knowledge Transfer",
    ["analogy", "transfer", "cross-domain", "mapping", "metaphor", "reasoning", "adaptation"]],
  ["Market Dynamics & Financial Contagion",
    ["volatility", "stock", "crash", "portfolio", "contagion", "garch", "asset", "pricing"]],
  ["Multi-Modal Sensing & Sensor Fusion",
    ["sensor", "fusion", "lidar", "radar", "multimodal", "perception", "pointcloud"]],
];

/* Domain group mapping for domain distance computation */
const DOMAIN_GROUPS: Record<string, number> = {
  "Healthcare": 1, "Medicine": 1, "Epidemiology": 1,
  "Computer Science": 2, "Networking": 2, "Cybersecurity": 2, "Quantum Computing": 2,
  "Biomimicry": 3, "Biology": 3, "Ecology": 3,
  "Aviation": 4, "Aerospace Engineering": 4, "Mechanical Engineering": 4,
  "Economics & Finance": 5, "Urban Planning": 5, "Logistics": 5,
  "Neuroscience": 6, "Cybernetics": 6,
  "Energy Systems": 7, "Chemical Engineering": 7,
  "Marine Hydrodynamics": 8,
  "Nanotechnology": 9, "Materials Science": 9,
  "Robotics & Autonomous Swarms": 10,
  "Architecture": 11,
};

/* Social impact classification per domain */
const SOCIAL_IMPACT_MAP: Record<string, "low" | "medium" | "high" | "critical"> = {
  "Healthcare": "critical", "Urban Planning": "critical",
  "Energy Systems": "high", "Ecology": "high",
  "Cybersecurity": "high", "Aviation": "critical",
  "Aerospace Engineering": "high", "Neuroscience": "high",
  "Economics & Finance": "high",
};

/* Stop words for keyword extraction */
const STOP_WORDS = new Set([
  "the", "and", "for", "are", "but", "not", "you", "all", "can",
  "had", "her", "was", "one", "our", "out", "get", "has",
  "him", "his", "how", "its", "may", "new", "now", "see",
  "way", "who", "did", "let", "say", "she", "too", "use",
  "been", "many", "some", "them", "than", "each", "make", "like",
  "long", "look", "come", "could", "first", "into", "just",
  "know", "most", "much", "made", "more", "only", "over", "such",
  "take", "that", "then", "this", "time", "very", "when", "which",
  "with", "have", "from", "they", "will", "what", "about",
  "would", "there", "their", "other", "after", "also",
  "these", "those", "being", "where", "does", "doing", "during",
  "before", "should", "through", "between", "problem", "system",
  "issue", "using", "based", "often",
]);

/* ── Compute domain distance (granular) ── */
const GROUP_DISTANCES: Record<string, number> = {
  "1-2": 0.7,  "1-3": 0.5,  "1-4": 0.8,  "1-5": 0.75,
  "1-6": 0.4,  "1-7": 0.6,  "1-8": 0.85, "1-9": 0.7,
  "1-10": 0.65, "1-11": 0.8,
  "2-3": 0.6,  "2-4": 0.65, "2-5": 0.55, "2-6": 0.45,
  "2-7": 0.7,  "2-8": 0.75, "2-9": 0.65, "2-10": 0.4,
  "2-11": 0.7,
  "3-4": 0.7,  "3-5": 0.75, "3-6": 0.5,  "3-7": 0.6,
  "3-8": 0.45, "3-9": 0.55, "3-10": 0.5, "3-11": 0.65,
  "4-5": 0.7,  "4-6": 0.75, "4-7": 0.5,  "4-8": 0.55,
  "4-9": 0.6,  "4-10": 0.5, "4-11": 0.65,
  "5-6": 0.65, "5-7": 0.6,  "5-8": 0.75, "5-9": 0.7,
  "5-10": 0.7, "5-11": 0.5,
  "6-7": 0.65, "6-8": 0.7,  "6-9": 0.6,  "6-10": 0.5,
  "6-11": 0.7,
  "7-8": 0.55, "7-9": 0.45, "7-10": 0.65, "7-11": 0.5,
  "8-9": 0.6,  "8-10": 0.65, "8-11": 0.7,
  "9-10": 0.55, "9-11": 0.6,
  "10-11": 0.65,
};

function computeDomainDistance(domainA: string, domainB: string): number {
  if (domainA === domainB) return 0.0;
  const groupA = DOMAIN_GROUPS[domainA] || 0;
  const groupB = DOMAIN_GROUPS[domainB] || 0;
  if (groupA === 0 || groupB === 0) return 0.85;
  if (groupA === groupB) return 0.1;
  const key = `${Math.min(groupA, groupB)}-${Math.max(groupA, groupB)}`;
  return GROUP_DISTANCES[key] || 0.8;
}

/* ── Classify abstract pattern from text ── */
function classifyAbstractPattern(text: string): string {
  const textLower = text.toLowerCase();
  const words = new Set(textLower.match(/\b\w+\b/g) || []);

  let bestPattern = "Complex System Dynamics & Optimization";
  let bestScore = -1;

  for (const [patternName, patternKeywords] of KNOWN_PATTERNS) {
    let score = 0;
    for (const kw of patternKeywords) {
      if (kw.includes(" ")) {
        if (textLower.includes(kw)) score += 3.0;
      } else {
        if (words.has(kw)) score += 1.0;
      }
    }
    const patternWords = patternName.toLowerCase().split(/\s+/).filter(w => w.length > 3 && !STOP_WORDS.has(w));
    for (const pw of patternWords) {
      if (words.has(pw)) score += 1.5;
    }

    if (score > bestScore && score > 0.5) {
      bestScore = score;
      bestPattern = patternName;
    }
  }
  return bestPattern;
}

/* ── Extract TF-IDF-style keywords ── */
function extractKeywords(text: string, topN: number = 8): string[] {
  const words = (text.toLowerCase().match(/\b[a-z]{3,}\b/g) || [])
    .filter(w => !STOP_WORDS.has(w));
  if (words.length === 0) return [];

  const freq: Record<string, number> = {};
  for (const w of words) freq[w] = (freq[w] || 0) + 1;

  const scored = Object.entries(freq)
    .map(([word, count]) => ({ word, score: count * Math.log(word.length) }))
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topN).map(s => s.word);
}

/* ── Score text against slot indicators ── */
function scoreAgainstIndicators(textWords: Set<string>, indicators: Record<string, number>): { score: number; matched: string[] } {
  let totalScore = 0;
  const matched: string[] = [];
  for (const [keyword, weight] of Object.entries(indicators)) {
    if (textWords.has(keyword)) {
      totalScore += weight;
      matched.push(keyword);
    }
  }
  return { score: totalScore, matched };
}

/* ── Compute keyword overlap similarity (Jaccard-style) ── */
function computeKeywordOverlap(wordsA: string[], wordsB: string[]): number {
  const setA = new Set(wordsA.filter(w => !STOP_WORDS.has(w)));
  const setB = new Set(wordsB.filter(w => !STOP_WORDS.has(w)));
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union > 0 ? intersection / union : 0;
}

/* ── Compute abstract pattern similarity score ── */
function computePatternSimilarity(patternA: string, patternB: string): number {
  if (patternA === patternB) return 1.0;
  const aLower = patternA.toLowerCase();
  const bLower = patternB.toLowerCase();
  
  // Shared structural vocabulary between patterns
  const aWords = new Set(aLower.split(/[\s&]+/).filter(w => w.length > 3 && !STOP_WORDS.has(w)));
  const bWords = new Set(bLower.split(/[\s&]+/).filter(w => w.length > 3 && !STOP_WORDS.has(w)));
  let shared = 0;
  for (const w of aWords) { if (bWords.has(w)) shared++; }
  const totalUnique = new Set([...aWords, ...bWords]).size;
  const wordSim = totalUnique > 0 ? shared / totalUnique : 0;
  
  // Pattern family similarity (patterns in same "family" are structurally close)
  const PATTERN_FAMILIES: string[][] = [
    ["flow", "distributed", "routing", "queue", "buffering", "impedance", "load"],
    ["spread", "cascade", "propagation", "failure", "contagion"],
    ["feedback", "oscillation", "instability", "damping", "resonant"],
    ["decentralized", "swarm", "emergent", "self-organization", "stigmergic"],
    ["learning", "adaptive", "evolutionary", "optimization"],
    ["hierarchy", "modular", "layered", "coordination"],
    ["graph", "topological", "network"],
    ["redundancy", "fail-safe", "containment"],
  ];
  
  let familyBoost = 0;
  for (const family of PATTERN_FAMILIES) {
    const aIn = family.some(f => aLower.includes(f));
    const bIn = family.some(f => bLower.includes(f));
    if (aIn && bIn) { familyBoost = 0.4; break; }
  }
  
  return Math.min(1.0, wordSim + familyBoost);
}

/* ── Compute structural role signature from problem text ── */
function extractFunctionalSignature(text: string): Set<string> {
  const textLower = text.toLowerCase();
  const roles = new Set<string>();
  
  // Map text to abstract functional roles (domain-agnostic)
  const FUNCTIONAL_INDICATORS: [string, string[]][] = [
    ["producer-consumer", ["generate", "produce", "consume", "demand", "supply", "arrival", "serve", "request", "process"]],
    ["bottleneck", ["bottleneck", "congestion", "saturate", "overflow", "chokepoint", "limit", "capacity", "overload"]],
    ["feedback-loop", ["feedback", "loop", "cycle", "oscillat", "resonan", "amplif", "dampen", "stabiliz", "homeostasis"]],
    ["cascade", ["cascade", "domino", "ripple", "propagat", "chain", "spread", "contagion", "epidemic"]],
    ["buffer", ["buffer", "cache", "reservoir", "storage", "queue", "pool", "absorb", "accumulate"]],
    ["scheduler", ["schedul", "priorit", "allocat", "triage", "dispatch", "assign", "route"]],
    ["redundancy", ["redundan", "backup", "failover", "replica", "fallback", "toleran"]],
    ["optimizer", ["optim", "maximiz", "minimiz", "efficien", "tradeoff", "pareto", "balance"]],
    ["coordinator", ["coordinat", "synchroniz", "consensus", "negotiat", "arbitrat"]],
    ["detector", ["detect", "monitor", "sensor", "alert", "diagnos", "anomal", "predict"]],
    ["barrier", ["barrier", "threshold", "boundary", "constraint", "limit", "wall", "gate"]],
    ["network-topology", ["network", "graph", "connect", "topolog", "cluster", "hub", "node"]],
  ];
  
  for (const [role, indicators] of FUNCTIONAL_INDICATORS) {
    for (const ind of indicators) {
      if (textLower.includes(ind)) {
        roles.add(role);
        break;
      }
    }
  }
  return roles;
}

/* ── Compute functional role overlap between two texts ── */
function computeRoleSimilarity(rolesA: Set<string>, rolesB: Set<string>): number {
  if (rolesA.size === 0 || rolesB.size === 0) return 0;
  let intersection = 0;
  for (const r of rolesA) { if (rolesB.has(r)) intersection++; }
  const union = new Set([...rolesA, ...rolesB]).size;
  return union > 0 ? intersection / union : 0;
}

/* ── Compute novelty score: high structural similarity × high domain distance = invention ── */
function computeNoveltyScore(
  structuralSim: number,
  domainDist: number,
  patternSim: number,
  roleSim: number
): number {
  // Weighted composite structural match
  const structMatch = structuralSim * 0.25 + patternSim * 0.40 + roleSim * 0.35;
  // Novelty = structural match × domain_distance² (rewards far-domain, penalizes same-domain)
  const novelty = structMatch * Math.pow(Math.max(domainDist, 0.1), 1.5);
  return Math.min(0.98, Math.round(novelty * 10000) / 10000);
}

/* ── Infer query domain from text ── */
function inferQueryDomain(text: string): string {
  const textLower = text.toLowerCase();
  const domainKeywords: Record<string, string[]> = {
    "Healthcare": ["hospital", "patient", "medical", "health", "clinical", "disease", "treatment", "triage"],
    "Computer Science": ["network", "server", "packet", "routing", "algorithm", "database", "software", "computing"],
    "Cybersecurity": ["cyber", "malware", "firewall", "intrusion", "security", "attack", "exploit"],
    "Urban Planning": ["traffic", "city", "urban", "road", "pedestrian", "transit", "intersection"],
    "Ecology": ["ecosystem", "species", "habitat", "biodiversity", "ecology", "predator", "prey"],
    "Biomimicry": ["biomimicry", "nature", "colony", "swarm"],
    "Energy Systems": ["energy", "solar", "grid", "battery", "renewable", "turbine", "power"],
    "Aviation": ["aircraft", "runway", "flight", "aviation", "aerospace"],
    "Neuroscience": ["brain", "neural", "neuron", "synapse", "cortical", "cognitive"],
    "Economics & Finance": ["market", "financial", "trading", "stock", "portfolio", "economic"],
    "Robotics & Autonomous Swarms": ["robot", "drone", "autonomous", "swarm", "navigation"],
    "Logistics": ["logistics", "warehouse", "supply chain", "shipping", "inventory"],
  };

  let bestDomain = "General";
  let bestScore = 0;
  for (const [domain, keywords] of Object.entries(domainKeywords)) {
    const score = keywords.filter(kw => textLower.includes(kw)).length;
    if (score > bestScore) { bestScore = score; bestDomain = domain; }
  }
  return bestDomain;
}

const CLAUSE_NON_NOUN_WORDS = new Set([
  "the", "a", "an", "and", "or", "but", "is", "are", "was", "were", "be", "been", "being",
  "has", "have", "had", "do", "does", "did", "can", "could", "will", "would", "should", "may", "might",
  "to", "of", "in", "on", "at", "by", "for", "with", "from", "into", "onto", "through", "during", "while",
  "because", "since", "when", "where", "which", "that", "this", "these", "those", "it", "its", "they", "their",
  "we", "our", "you", "your", "there", "here", "system", "systems", "often", "very", "too", "so", "than", "like", "such",
  "arrive", "arrives", "arriving", "create", "creates", "creating", "cause", "causes", "causing",
  "make", "makes", "making", "lead", "leads", "leading", "become", "becomes", "get", "gets", "getting",
  "enable", "enables", "enabling", "allow", "allows", "allowing", "provide", "provides", "providing",
  "use", "uses", "using", "include", "includes", "including", "help", "helps", "helping",
  "back", "up", "down", "out", "over", "under", "across", "within", "without", "unpredictably", "rapidly",
  "unexpectedly", "severely", "suddenly", "continuously", "gradually", "quickly", "slowly",
]);

const SLOT_ROLE_DESCRIPTIONS: Record<StructuralElement["type"], string> = {
  entity: "Active flow unit or actor",
  constraint: "Resource or capacity boundary",
  goal: "Target performance objective",
  flow: "Movement or routing pathway",
  bottleneck: "Chokepoint restricting throughput",
  feedback: "Regulatory or self-reinforcing loop",
  dependency: "Causal propagation across stages",
  risk: "Failure mode under stress",
};

function toTitleCase(phrase: string): string {
  return phrase
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectLocalNounPhrase(
  words: string[],
  kwIdx: number,
  lookBack: number,
  lookAhead: number
): string {
  const picked: string[] = [];
  const start = Math.max(0, kwIdx - lookBack);
  const end = Math.min(words.length - 1, kwIdx + lookAhead);

  for (let i = start; i <= end; i++) {
    const w = words[i];
    const lw = w.toLowerCase();
    if (i !== kwIdx && (CLAUSE_NON_NOUN_WORDS.has(lw) || lw.endsWith("ly") || lw.length <= 2)) {
      if (i < kwIdx) continue;
      break;
    }
    picked.push(w);
    if (picked.length >= 3) break;
  }

  return picked.join(" ").trim();
}

/**
 * Extract a concise, contextual 1–3 word noun phrase for a structural slot from its matched clause.
 */
function buildContextualSlotName(
  slotType: StructuralElement["type"],
  clause: string,
  matchedKw: string
): string {
  const words = clause
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const kwLower = matchedKw.toLowerCase();
  const kwIdx = words.findIndex((w) => w.toLowerCase().startsWith(kwLower));
  const contentWords = words.filter((w) => {
    const lw = w.toLowerCase();
    return lw.length > 2 && !CLAUSE_NON_NOUN_WORDS.has(lw) && !lw.endsWith("ly");
  });

  const subjectWords = contentWords.filter((w) => !w.toLowerCase().startsWith(kwLower));
  const primarySubject = subjectWords.slice(0, 2).join(" ");

  if (slotType === "bottleneck") {
    if (["overwhelm", "overload", "saturated", "crowding", "choke"].includes(kwLower)) {
      return toTitleCase(primarySubject ? `${subjectWords[0]} Overload` : "Capacity Overload");
    }
    if (kwIdx !== -1) {
      const nounPhrase = collectLocalNounPhrase(words, kwIdx, 2, 0);
      if (nounPhrase) return toTitleCase(nounPhrase);
    }
  }

  if (slotType === "constraint") {
    const isModifierConstraint =
      ["limit", "limited", "finite", "scarce", "insufficient", "shortage", "deficit"].includes(kwLower) ||
      (kwIdx !== -1 && /^(limited|finite|scarce|restricted|constrained)$/i.test(words[kwIdx]));
    if (isModifierConstraint) {
      return toTitleCase(primarySubject ? `${primarySubject} Capacity` : "Resource Capacity");
    }
    if (kwIdx !== -1) {
      const nounPhrase = collectLocalNounPhrase(words, kwIdx, 2, 0);
      if (nounPhrase) return toTitleCase(nounPhrase);
    }
  }

  if (slotType === "dependency") {
    if (["cascade", "cascading", "ripple", "domino", "propagate"].includes(kwLower)) {
      if (kwIdx !== -1) {
        const local = collectLocalNounPhrase(words, kwIdx, 1, 1);
        if (local && local.split(/\s+/).length >= 2) return toTitleCase(local);
      }
      const targetWord = subjectWords.find((w) => /delay|fail|error|queue|load|bottleneck|collision|outage/i.test(w)) || subjectWords[0];
      return toTitleCase(targetWord ? `Cascading ${targetWord}` : "Cascading Propagation");
    }
    if (kwIdx !== -1) {
      const nounPhrase = collectLocalNounPhrase(words, kwIdx, 1, 1);
      if (nounPhrase) return toTitleCase(nounPhrase);
    }
  }

  if (slotType === "feedback") {
    return toTitleCase(primarySubject ? `${subjectWords[0]} Feedback` : `${matchedKw} Regulation`);
  }

  if (slotType === "goal") {
    if (["minimize", "reduce", "decrease", "prevent", "avoid"].includes(kwLower) && primarySubject) {
      return toTitleCase(`${primarySubject} Reduction`);
    }
    if (["maximize", "optimize", "improve", "increase"].includes(kwLower) && primarySubject) {
      return toTitleCase(`${primarySubject} Optimization`);
    }
  }

  if (kwIdx !== -1) {
    const nounPhrase = collectLocalNounPhrase(words, kwIdx, 1, 1);
    if (nounPhrase) return toTitleCase(nounPhrase);
  }

  return toTitleCase(primarySubject || matchedKw);
}

/**
 * Dynamically extract structural elements from user input.
 * Extracts ONLY genuine structural components mentioned or directly implied in text.
 * NEVER fabricates fake filler slots or placeholder factors.
 */
function extractInputStructure(input: string): ProblemStructure {
  const cleanInput = cleanPaperText(input, input);
  const clauses = cleanInput
    .split(/[.!?;,]+|\b(?:and|but|while|because|since|so|which|that)\b/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 2);
  const searchClauses = clauses.length > 0 ? clauses : [cleanInput];

  const slotTypes: StructuralElement["type"][] = [
    "entity", "constraint", "goal", "flow", "bottleneck", "feedback", "dependency", "risk"
  ];

  const elements: StructuralElement[] = [];
  const seenNames = new Set<string>();
  const claimedKeywords = new Set<string>();
  const usedClauseIdx = new Set<number>();

  for (const slotType of slotTypes) {
    const indicators = SLOT_INDICATORS[slotType] || {};

    const matchedKeywords: { kw: string; weight: number; clause: string; clauseIdx: number }[] = [];
    for (const [kw, weight] of Object.entries(indicators)) {
      if (claimedKeywords.has(kw)) continue;
      const kwRegex = new RegExp(`\\b${escapeRegExp(kw)}`, "i");
      for (let idx = 0; idx < searchClauses.length; idx++) {
        if (kwRegex.test(searchClauses[idx])) {
          // Prefer unclaimed clauses slightly so distinct slots anchor to distinct clauses
          const effectiveWeight = weight + (usedClauseIdx.has(idx) ? 0 : 0.05);
          matchedKeywords.push({ kw, weight: effectiveWeight, clause: searchClauses[idx], clauseIdx: idx });
        }
      }
    }

    if (matchedKeywords.length === 0) {
      // Omit absent slots so structural completion detects genuine gaps.
      continue;
    }

    matchedKeywords.sort((a, b) => b.weight - a.weight);
    const topMatch = matchedKeywords[0];

    const elementName = buildContextualSlotName(slotType, topMatch.clause, topMatch.kw);
    if (!elementName || seenNames.has(elementName.toLowerCase())) continue;

    seenNames.add(elementName.toLowerCase());
    claimedKeywords.add(topMatch.kw);
    usedClauseIdx.add(topMatch.clauseIdx);

    const roleDesc = SLOT_ROLE_DESCRIPTIONS[slotType];
    const clauseSnippet = summarizeAtBoundary(topMatch.clause, 140).replace(/[.!?]+$/g, "");

    elements.push({
      type: slotType,
      name: elementName,
      description: `${roleDesc} ("${clauseSnippet}").`,
    });
  }

  // Fallback: If text was too terse to trigger slot indicators, extract main noun phrases as entities
  if (elements.length === 0) {
    const words = cleanInput.split(/\s+/).filter(w => w.length > 3 && !STOP_WORDS.has(w.toLowerCase()));
    const primaryName = toTitleCase(words.slice(0, 2).join(" ")) || "Core System Process";
    elements.push({
      type: "entity",
      name: primaryName,
      description: `${SLOT_ROLE_DESCRIPTIONS.entity} ("${summarizeAtBoundary(cleanInput, 140)}").`,
    });
    if (words.length > 3) {
      elements.push({
        type: "bottleneck",
        name: toTitleCase(words.slice(2, 4).join(" ")),
        description: `Operational limitation identified in the problem statement.`,
      });
    }
  }

  const abstractPattern = classifyAbstractPattern(cleanInput);
  const keywords = extractKeywords(cleanInput);

  const elementNames = elements.map(e => e.name);
  const summary = `Identified ${elements.length} structural element${elements.length !== 1 ? "s" : ""} (${elementNames.slice(0, 4).join(", ")}) matching the "${abstractPattern}" pattern.`;

  return { summary, elements, abstractPattern, keywords };
}

/**
 * DEEP STRUCTURAL ANALOGY ENGINE v2
 * 
 * Core algorithm: Pattern-First, Cross-Domain Novelty Matching
 * 
 * Instead of matching by shared keywords (which just finds same-domain papers),
 * this engine:
 * 1. Extracts the ABSTRACT FUNCTIONAL SIGNATURE of the user's problem
 * 2. Searches for papers with MATCHING PATTERNS across DIFFERENT domains
 * 3. Scores by NOVELTY = structural_match × domain_distance^1.5
 * 4. Hard-enforces 4+ domain diversity in results
 * 5. Generates specific mechanism transfer explanations
 */
export async function analyzeProblem(input: string): Promise<FullAnalysis> {
  const db = getDb();
  const inputStructure = extractInputStructure(input);
  const keywords = inputStructure.keywords;
  const queryDomain = inferQueryDomain(input);
  const queryPattern = inputStructure.abstractPattern;
  const queryRoles = extractFunctionalSignature(input);

  // ── 1. MULTI-STRATEGY SEARCH: Pattern-first + FTS supplementary ──
  let allCandidates: any[] = [];

  // Strategy A: Find papers with SAME abstract pattern but DIFFERENT domain
  try {
    const patternPapers = db.prepare(`
      SELECT * FROM case_studies
      WHERE abstract_pattern = ? AND domain != ?
      ORDER BY RANDOM()
      LIMIT 40
    `).all(queryPattern, queryDomain);
    allCandidates.push(...patternPapers);
  } catch (e) {
    console.warn("Pattern search failed:", e);
  }

  // Strategy B: Find papers with RELATED patterns (same family) in far domains
  try {
    const patternWords = queryPattern.toLowerCase().split(/[\s&]+/).filter(w => w.length > 3);
    if (patternWords.length > 0) {
      for (const pw of patternWords.slice(0, 3)) {
        const relatedPapers = db.prepare(`
          SELECT * FROM case_studies
          WHERE abstract_pattern LIKE ? AND domain != ?
          ORDER BY RANDOM()
          LIMIT 15
        `).all(`%${pw}%`, queryDomain);
        allCandidates.push(...relatedPapers);
      }
    }
  } catch (e) {
    console.warn("Related pattern search failed:", e);
  }

  // Strategy C: FTS keyword search but ONLY in different domains
  try {
    if (keywords.length > 0) {
      const searchTerms = keywords.slice(0, 4).join(" OR ");
      const ftsPapers = db.prepare(`
        SELECT cs.*, bm25(case_studies_fts) as rank_score
        FROM case_studies cs
        JOIN case_studies_fts fts ON cs.rowid = fts.rowid
        WHERE case_studies_fts MATCH ?
        AND cs.domain != ?
        ORDER BY bm25(case_studies_fts)
        LIMIT 20
      `).all(searchTerms, queryDomain);
      allCandidates.push(...ftsPapers);
    }
  } catch (e) {
    console.warn("FTS search failed:", e);
  }

  // Strategy D: If still sparse, pull from maximally distant domains
  if (allCandidates.length < 10) {
    try {
      const distantDomains = Object.keys(DOMAIN_GROUPS)
        .filter(d => computeDomainDistance(queryDomain, d) > 0.6)
        .slice(0, 5);
      for (const dd of distantDomains) {
        const distantPapers = db.prepare(`
          SELECT * FROM case_studies WHERE domain = ? ORDER BY RANDOM() LIMIT 5
        `).all(dd);
        allCandidates.push(...distantPapers);
      }
    } catch (e) {
      console.warn("Distant domain search failed:", e);
    }
  }

  // Deduplicate by paper ID
  const seenIds = new Set<string>();
  const uniqueCandidates = allCandidates.filter((p: any) => {
    if (seenIds.has(p.id)) return false;
    seenIds.add(p.id);
    return true;
  });

  // ── 2. NOVELTY-WEIGHTED SCORING ──
  const inputWordsAll = (input.toLowerCase().match(/\b[a-z]{3,}\b/g) || [])
    .filter(w => !STOP_WORDS.has(w));

  const scoredPapers = uniqueCandidates.map((paper: any) => {
    let paperKeywords: string[] = [];
    try {
      paperKeywords = JSON.parse(paper.keywords_json || "[]");
    } catch {
      paperKeywords = [];
    }

    const paperText = `${paper.title || ""} ${paper.problem || ""} ${paper.solution || ""}`;
    const paperWords = paperText.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
    const paperWordsFiltered = paperWords.filter(w => !STOP_WORDS.has(w));

    // Compute multi-dimensional similarity
    const keywordSim = computeKeywordOverlap(inputWordsAll, paperWordsFiltered);
    const patternSim = computePatternSimilarity(queryPattern, paper.abstract_pattern || "");
    const paperRoles = extractFunctionalSignature(paperText);
    const roleSim = computeRoleSimilarity(queryRoles, paperRoles);
    const domainDist = computeDomainDistance(queryDomain, paper.domain || "General");

    // NOVELTY SCORE: structural match × domain distance^1.5
    // This is the key insight: high structural similarity + high domain distance = inventive analogy
    const noveltyScore = computeNoveltyScore(keywordSim, domainDist, patternSim, roleSim);

    return {
      ...paper,
      paperKeywords,
      paperWordsFiltered,
      keywordSim,
      patternSim,
      roleSim,
      domainDist,
      computedSimilarity: noveltyScore
    };
  });

  // Sort by novelty score (descending)
  scoredPapers.sort((a: any, b: any) => b.computedSimilarity - a.computedSimilarity);

  // ── 3. ENFORCE DOMAIN DIVERSITY (guarantee 4+ different domains) ──
  const topPapers: any[] = [];
  const usedDomains = new Set<string>();
  const MIN_DOMAINS = 4;
  const MAX_RESULTS = 6;

  // First pass: take the top scorer from each unique domain
  for (const paper of scoredPapers) {
    if (topPapers.length >= MAX_RESULTS) break;
    const domain = paper.domain || "General";
    if (!usedDomains.has(domain)) {
      usedDomains.add(domain);
      topPapers.push(paper);
    }
  }

  // Second pass: if we haven't hit 4 domains, pull from distant domains
  if (usedDomains.size < MIN_DOMAINS) {
    for (const paper of scoredPapers) {
      if (topPapers.length >= MAX_RESULTS) break;
      const domain = paper.domain || "General";
      if (!usedDomains.has(domain) && computeDomainDistance(queryDomain, domain) > 0.5) {
        usedDomains.add(domain);
        topPapers.push(paper);
      }
    }
  }

  // Third pass: fill remaining slots with highest-scoring papers not yet picked
  for (const paper of scoredPapers) {
    if (topPapers.length >= MAX_RESULTS) break;
    if (!topPapers.some((p: any) => p.id === paper.id)) {
      topPapers.push(paper);
    }
  }

  // Resort final set by novelty score
  topPapers.sort((a: any, b: any) => b.computedSimilarity - a.computedSimilarity);

  // ── 4. Build INVENTION-QUALITY analogies ──
  const analogies: AnalogySuggestion[] = topPapers.map((paper: any) => {
    const sim = paper.computedSimilarity;
    const mappings = generateMappings(inputStructure, paper, inputWordsAll);
    const detailed = buildDetailedAnalogyFields(paper, sim, inputStructure, queryDomain);

    const cleanTitle = cleanPaperTitle(paper.title, "Cross-Domain Research System");

    return {
      id: paper.id,
      sourceDomain: paper.domain || "Cross-Domain Science",
      sourceSystem: cleanTitle,
      overallStrength: sim,
      url: getCleanPaperUrl(cleanTitle, paper.url),
      mappings,
      explanation: detailed.explanation,
      targetProblem: detailed.targetProblem,
      problemMechanism: detailed.problemMechanism,
      targetSolution: detailed.targetSolution,
      structuralComparison: detailed.structuralComparison,
      detailedTransferSolution: detailed.detailedTransferSolution,
      kidFriendlyExplanation: detailed.kidFriendlyExplanation,
      visualDiagramData: detailed.visualDiagramData,
      transferableSolutions: dedupeStrings([
        detailed.targetSolution,
        detailed.detailedTransferSolution
      ])
    };
  });

  // ── 5. Dynamic Broken Bridge Reports ──
  const brokenBridgeReports: BrokenBridgeReport[] = analogies.map(an => {
    const directTransfers: { element: string; explanation: string }[] = [];
    const adaptedTransfers: { element: string; adaptation: string; risk: string }[] = [];

    for (const m of an.mappings) {
      const cleanSource = m.sourceNode.toLowerCase() === an.sourceDomain.toLowerCase()
        ? summarizeAtBoundary(an.sourceSystem, 36)
        : m.sourceNode;

      if (m.strength >= 0.6) {
        directTransfers.push({
          element: cleanSource,
          explanation: `"${cleanSource}" (${an.sourceDomain}) maps directly to "${m.targetNode}": ${summarizeAtBoundary(m.reason, 140)}`
        });
      } else if (m.strength >= 0.35) {
        adaptedTransfers.push({
          element: cleanSource,
          adaptation: `"${cleanSource}" (${an.sourceDomain}) plays the same structural role as "${m.targetNode}" — rescale ${an.sourceDomain} thresholds to match ${queryDomain} units.`,
          risk: `${an.sourceDomain} assumptions may degrade under peak ${queryDomain} surges without bounds calibration.`
        });
      }
    }

    if (directTransfers.length === 0 && an.mappings.length > 0) {
      const best = an.mappings.reduce((a, b) => a.strength > b.strength ? a : b);
      const bestLabel = best.sourceNode.toLowerCase() === an.sourceDomain.toLowerCase()
        ? summarizeAtBoundary(an.sourceSystem, 36)
        : best.sourceNode;
      directTransfers.push({
        element: bestLabel,
        explanation: `Strongest structural parallel (${intPct(best.strength)}%): "${bestLabel}" (${an.sourceDomain}) ↔ "${best.targetNode}".`
      });
    }
    if (adaptedTransfers.length === 0) {
      adaptedTransfers.push({
        element: "Scale & Unit Translation",
        adaptation: `Convert ${an.sourceDomain} thresholds and response timing to match ${queryDomain}'s operating scale.`,
        risk: "Cross-domain transfers can degrade at boundary conditions without calibration."
      });
    }

    const failures = buildRealStructuralBreaks(an, queryDomain, inputStructure);

    return {
      analogyId: an.id,
      directTransfers,
      adaptedTransfers,
      failures,
      innovationOpportunities: dedupeStrings([
        ...failures.slice(0, 2).map(f => f.innovation),
        `Combine ${an.sourceDomain}'s core mechanism with ${queryDomain} intake safeguards to bypass brute-force capacity expansion.`
      ])
    };
  });

  // ── 6. Dynamic Hybrid Solution ──
  const hybridSolution = buildHybridSolution(topPapers, inputStructure, queryDomain);

  // ── 7. Impact Problems (cross-domain only) ──
  const impactProblems: ImpactProblem[] = scoredPapers
    .filter((p: any) => p.domain !== queryDomain && p.domainDist > 0.3)
    .slice(0, 6)
    .map((p: any) => {
      const structSim = p.computedSimilarity;
      const domDist = p.domainDist;
      const transferFeasibility = Math.min(0.95, Math.round(structSim * (0.5 + 0.5 * domDist) * 10000) / 10000);
      const socialImpact = SOCIAL_IMPACT_MAP[p.domain as string] || "medium";
      const status: ImpactProblem["status"] =
        structSim > 0.7 ? "partially-solved" :
        structSim > 0.4 ? "unsolved" : "untried";

      return {
        title: cleanPaperTitle(p.title),
        domain: p.domain,
        description: summarizeAtBoundary(cleanPaperText(p.problem, ""), 220),
        structuralSimilarity: Math.round(structSim * 10000) / 10000,
        socialImpact,
        scale: `${p.domain} → ${queryDomain} Transfer`,
        status,
        transferFeasibility
      };
    });

  // ── 8. Matched Pattern ──
  const primaryPaper = topPapers[0];
  const patternExamples: { domain: string; problem: string; solution: string; outcome: string }[] = [];
  const seenExampleDomains = new Set<string>();
  for (const p of [...topPapers, ...scoredPapers]) {
    if (patternExamples.length >= 6) break;
    const dom = cleanPaperText(p.domain, "General");
    const domKey = dom.toLowerCase();
    if (seenExampleDomains.has(domKey)) continue;
    seenExampleDomains.add(domKey);
    patternExamples.push({
      domain: dom,
      problem: cleanPaperTitle(p.title),
      solution: extractPlainMechanismSentence(p.solution, p.title, 140),
      outcome: `Novelty: ${intPct(p.computedSimilarity)}% (pattern: ${intPct(p.patternSim || 0)}%, distance: ${intPct(p.domainDist || 0)}%)`,
    });
  }

  const matchedPattern: StructuralPattern = primaryPaper ? {
    id: "db-pat-1",
    number: 1,
    name: inputStructure.abstractPattern,
    abstractDescription: `Matches "${inputStructure.abstractPattern}", a structural pattern recurring across ${patternExamples.length} distinct domains (${patternExamples.slice(0, 3).map(e => e.domain).join(", ")}).`,
    structuralElements: inputStructure.elements.map(e => e.name),
    domainCount: patternExamples.length,
    examples: patternExamples,
    commonSolutions: dedupeStrings(topPapers.map((p: any) => extractPlainMechanismSentence(p.solution, p.title, 160)), 5),
    commonFailures: dedupeStrings(brokenBridgeReports.flatMap(br => br.failures.map(f => f.breakPoint)), 3),
    relatedPatterns: []
  } : SEED_PATTERNS[0];

  // ── 9. Auto-persist ──
  try {
    if (analogies.length > 0) {
      const topAnalogy = analogies[0];
      const topBridgeReport = brokenBridgeReports.find(b => b.analogyId === topAnalogy.id);

      const cleanSlug = input.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30).replace(/^-|-$/g, "");
      const analogyId = `analogy-${cleanSlug || "q"}-${Date.now().toString().slice(-5)}`;

      const newMappedAnalogy: DatasetAnalogy = {
        id: analogyId,
        analogyName: `${topAnalogy.sourceDomain} → ${queryDomain}: ${summarizeAtBoundary(topAnalogy.sourceSystem, 42)}`,
        sourceDomain: topAnalogy.sourceDomain || "Cross-Domain Science",
        targetDomain: queryDomain || "Target System",
        sourceSystem: topAnalogy.sourceSystem || "Source Model",
        targetSystem: summarizeAtBoundary(input, 80),
        overallStrength: topAnalogy.overallStrength,
        patternId: matchedPattern ? matchedPattern.id : "distributed-flow-constrained-network",
        inspiringPaper: {
          title: topAnalogy.sourceSystem,
          authors: "Extracted via Universal Analogy Engine v2",
          url: topAnalogy.url
        },
        mappings: topAnalogy.mappings.map(m => ({
          sourceNode: m.sourceNode,
          targetNode: m.targetNode,
          strength: m.strength,
          reason: m.reason
        })),
        brokenBridges: topBridgeReport ? topBridgeReport.failures.map(f => ({
          breakPoint: f.breakPoint,
          reason: f.reason,
          severity: f.severity
        })) : [],
        transferableSolutions: topAnalogy.transferableSolutions && topAnalogy.transferableSolutions.length > 0
          ? topAnalogy.transferableSolutions
          : [hybridSolution.description],
        createdAt: new Date().toISOString()
      };

      addOrUpdateMappedAnalogy(newMappedAnalogy);
    }
  } catch (err) {
    console.warn("[analogy-engine] Failed to auto-persist mapped analogy:", err);
  }

  // ── 10. V2 ENGINE INTEGRATION ──
  let discoveredMechanism: DiscoveredMechanism | undefined;
  let structuralCompletion: CompletedStructure | undefined;
  let predictedBridges: PredictedBridge[] | undefined;
  let wikiEnrichment: WikiMechanism | null | undefined;

  try {
    discoveredMechanism = discoverMechanism(input);
  } catch (err) {
    console.warn("[analogy-engine] Mechanism discovery failed:", err);
  }

  try {
    structuralCompletion = completeStructure(inputStructure);
  } catch (err) {
    console.warn("[analogy-engine] Structural completion failed:", err);
  }

  try {
    predictedBridges = getPredictionsForDomain(queryDomain, 6, {
      queryDomain,
      abstractPattern: inputStructure.abstractPattern,
      entity: inputStructure.elements.find((e) => e.type === "entity")?.name,
      bottleneck: inputStructure.elements.find((e) => e.type === "bottleneck")?.name,
      constraint: inputStructure.elements.find((e) => e.type === "constraint")?.name,
    });
  } catch (err) {
    console.warn("[analogy-engine] Analogy prediction failed:", err);
  }

  try {
    if (analogies.length > 0) {
      // Try domain name first (more likely to be a Wikipedia article)
      const topDomain = analogies[0].sourceDomain;
      if (topDomain) {
        wikiEnrichment = await getWikiMechanismForTopic(topDomain);
      }
      // Fallback: try source system
      if (!wikiEnrichment) {
        wikiEnrichment = await getWikiMechanismForTopic(analogies[0].sourceSystem);
      }
    }
    // Fallback: try problem keywords
    if (!wikiEnrichment) {
      const keywords = input.replace(/[^\w\s]/g, "").split(/\s+/).filter(w => w.length > 4).slice(0, 3).join(" ");
      if (keywords) {
        wikiEnrichment = await getWikiMechanismForTopic(keywords);
      }
    }
  } catch (err) {
    console.warn("[analogy-engine] Wikipedia enrichment failed:", err);
  }

  return {
    problem: input,
    structure: inputStructure,
    analogies,
    brokenBridgeReports,
    hybridSolution,
    impactProblems,
    matchedPattern,
    discoveredMechanism,
    structuralCompletion,
    predictedBridges,
    wikiEnrichment,
  };
}

const ARXIV_TAG_RE = /^[a-z-]+\.[a-z-]+$/i;

function isCleanDomainTerm(term: string): boolean {
  const t = (term || "").trim();
  if (t.length < 3) return false;
  if (ARXIV_TAG_RE.test(t) || t.includes(".")) return false;
  return !CLAUSE_NON_NOUN_WORDS.has(t.toLowerCase());
}

function extractClauseNounFallback(clause: string, usedNames: Set<string>): string {
  const words = clause
    .replace(/[^\w\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => {
      const lw = w.toLowerCase();
      return lw.length > 2 && !CLAUSE_NON_NOUN_WORDS.has(lw) && !lw.endsWith("ly") && !ARXIV_TAG_RE.test(w);
    });

  for (let i = 0; i < words.length; i++) {
    const candidate = toTitleCase(words.slice(i, i + 2).join(" "));
    if (candidate && !usedNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return "";
}

/* ── Generate structural element-to-element mappings with functional role awareness ── */
function generateMappings(inputStructure: ProblemStructure, paper: any, inputWords: string[]): AnalogyMapping[] {
  let rawKeywords: string[] = paper.paperKeywords || [];
  if (rawKeywords.length === 0) {
    try { rawKeywords = JSON.parse(paper.keywords_json || "[]"); } catch { rawKeywords = []; }
  }
  const paperKeywords = rawKeywords
    .map((kw) => cleanPaperText(kw, "").trim())
    .filter(isCleanDomainTerm);

  const cleanTitle = cleanPaperTitle(paper.title, "");
  const cleanProblem = cleanPaperText(paper.problem, "");
  const cleanSolution = cleanPaperText(paper.solution, "");
  const paperText = `${cleanProblem}. ${cleanSolution}. ${cleanTitle}`.trim();

  const paperWords = (paper.paperWordsFiltered || paperText.toLowerCase().match(/\b[a-z]{3,}\b/g) || []) as string[];
  const paperWordSet = new Set(paperWords);
  const paperClauses = paperText
    .split(/[.!?;,]+|\b(?:and|but|while|because|since|so|which|that)\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);

  // Extract contextual structural elements directly from the source paper
  const paperStructure = extractInputStructure(paperText);
  const usedSourceNodes = new Set<string>();

  const mappings: AnalogyMapping[] = [];

  for (const element of inputStructure.elements) {
    const elWords = (`${element.name} ${element.description}`).toLowerCase()
      .match(/\b[a-z]{3,}\b/g)?.filter(w => !STOP_WORDS.has(w)) || [];

    // 1. Keyword overlap component
    const overlap = computeKeywordOverlap(elWords, paperWords);

    // 2. Functional role match: does the paper contain the same ABSTRACT ROLE?
    const elementRoles = extractFunctionalSignature(element.name + " " + element.description);
    const paperRoles = extractFunctionalSignature(paperText);
    const roleSim = computeRoleSimilarity(elementRoles, paperRoles);

    // 3. Structural type indicator match
    const typeIndicators = SLOT_INDICATORS[element.type] || {};
    let typeBonus = 0;
    let matchedIndicator = "";
    for (const [kw, weight] of Object.entries(typeIndicators)) {
      if (paperWordSet.has(kw)) {
        typeBonus += weight * 0.15;
        if (!matchedIndicator) matchedIndicator = kw;
      }
    }
    typeBonus = Math.min(typeBonus, 0.4);

    // Composite strength: role similarity weighted higher than keyword overlap
    const strength = Math.min(0.95, Math.round((overlap * 0.2 + roleSim * 0.5 + typeBonus + 0.05) * 10000) / 10000);

    // 4. Resolve a contextual, unique source-side term for this element
    let sourceNode = "";
    let bestPaperContext = "";

    // Priority A: Exact same structural slot extracted from the paper
    const sameTypePaperEl = paperStructure.elements.find(
      (pe) => pe.type === element.type && !usedSourceNodes.has(pe.name.toLowerCase())
    );
    if (sameTypePaperEl) {
      sourceNode = sameTypePaperEl.name;
      bestPaperContext = sameTypePaperEl.description;
    }

    // Priority B: Build contextual noun phrase from the matched indicator's clause in the paper
    if (!sourceNode && matchedIndicator) {
      const matchedClause = paperClauses.find((c) => c.toLowerCase().includes(matchedIndicator));
      if (matchedClause) {
        const candidate = buildContextualSlotName(element.type, matchedClause, matchedIndicator);
        if (candidate && !usedSourceNodes.has(candidate.toLowerCase())) {
          sourceNode = candidate;
          bestPaperContext = summarizeAtBoundary(matchedClause, 115);
        }
      }
    }

    // Priority C: Any unclaimed paper structural element (closest functional role)
    if (!sourceNode) {
      const altPaperEl = paperStructure.elements.find(
        (pe) => !usedSourceNodes.has(pe.name.toLowerCase())
      );
      if (altPaperEl) {
        sourceNode = altPaperEl.name;
        bestPaperContext = altPaperEl.description;
      }
    }

    // Priority D: Clean domain keyword (no arXiv tags like physics.optics)
    if (!sourceNode) {
      const unusedKw = paperKeywords.find(
        (kw) => !usedSourceNodes.has(toTitleCase(kw).toLowerCase())
      );
      if (unusedKw) {
        sourceNode = toTitleCase(unusedKw);
      }
    }

    // Priority E: Extract a clean 2-word noun phrase from paper solution/problem/title clauses
    if (!sourceNode) {
      for (const clause of paperClauses) {
        const candidate = extractClauseNounFallback(clause, usedSourceNodes);
        if (candidate) {
          sourceNode = candidate;
          bestPaperContext = summarizeAtBoundary(clause, 115);
          break;
        }
      }
    }

    if (!sourceNode) {
      sourceNode = toTitleCase(`${paper.domain || "Source"} Mechanism`);
    }

    usedSourceNodes.add(sourceNode.toLowerCase());

    if (!bestPaperContext && matchedIndicator) {
      const sent = paperClauses.find((c) => c.toLowerCase().includes(matchedIndicator));
      if (sent) bestPaperContext = summarizeAtBoundary(sent, 115);
    }

    const roleLabel =
      element.type === "bottleneck" ? "throughput limiter" :
      element.type === "feedback" ? "regulatory feedback loop" :
      element.type === "flow" ? "transport pathway" :
      element.type === "risk" ? "failure mode" :
      element.type === "constraint" ? "capacity boundary" :
      element.type === "goal" ? "optimization target" :
      element.type === "dependency" ? "causal dependency" :
      "primary actor";

    let reason: string;
    if (strength > 0.5) {
      reason = `"${sourceNode}" (${paper.domain}) acts as the ${roleLabel}, matching "${element.name}".${bestPaperContext ? ` Evidence: ${bestPaperContext}` : ""}`;
    } else if (strength > 0.25) {
      reason = `Both "${sourceNode}" (${paper.domain}) and "${element.name}" function as a ${roleLabel}.${bestPaperContext ? ` Context: ${bestPaperContext}` : ""}`;
    } else {
      reason = `Partial ${roleLabel} parallel between "${sourceNode}" (${paper.domain}) and "${element.name}" — requires adaptation where domain rules diverge.`;
    }

    mappings.push({
      sourceNode,
      targetNode: element.name,
      strength,
      reason
    });
  }

  // Sort by strength, return top 4
  mappings.sort((a, b) => b.strength - a.strength);
  return mappings.slice(0, 4);
}



/* ── Generate concise, high-signal mechanism transfer explanations ── */
function buildDetailedAnalogyFields(paper: any, similarity: number, inputStructure: ProblemStructure, queryDomain: string = "Target System") {
  const domain = cleanPaperText(paper.domain, "Cross-Domain Science");
  const title = cleanPaperTitle(paper.title, "Research System");
  const shortTitle = summarizeAtBoundary(title, 65);
  const targetProblem = cleanPaperText(paper.problem, "Operational bottleneck under constrained capacity.");
  const targetSolution = cleanPaperText(paper.solution, "Adaptive load balancing and structural regulation.");
  const patternName = inputStructure.abstractPattern || "Complex System Dynamics";
  const paperPattern = cleanPaperText(paper.abstract_pattern, patternName);

  const keyElements = inputStructure.elements.slice(0, 3).map(e => e.name).join(", ") || "core system variables";
  const primaryBottleneck = inputStructure.elements.find(e => e.type === "bottleneck")?.name || "system bottleneck";
  const primaryConstraint = inputStructure.elements.find(e => e.type === "constraint")?.name || "capacity limits";
  const rawEntity =
    inputStructure.elements.find(e => e.type === "entity")?.name ||
    inputStructure.elements.find(e => e.type !== "bottleneck" && e.type !== "constraint")?.name ||
    "core system units";
  const primaryEntity =
    rawEntity.toLowerCase() === primaryConstraint.toLowerCase() ||
    rawEntity.toLowerCase() === primaryBottleneck.toLowerCase()
      ? "core system units"
      : rawEntity;
  const primaryFeedback = inputStructure.elements.find(e => e.type === "feedback")?.name || "feedback regulation";
  const primaryGoal = inputStructure.elements.find(e => e.type === "goal")?.name || "system throughput";
  const primaryFlow = inputStructure.elements.find(e => e.type === "flow")?.name || `${primaryEntity} flow`;

  const shortProblem = summarizeAtBoundary(targetProblem, 115).replace(/[.!?]+$/g, "");
  const shortSolution = summarizeAtBoundary(targetSolution, 140).replace(/[.!?]+$/g, "");

  // Root-cause mechanism description
  const problemMechanism =
    `In ${domain} ("${shortTitle}"), ${shortProblem}. ` +
    `Like ${queryDomain}'s ${primaryBottleneck} under ${primaryConstraint}, it follows the "${paperPattern}" pattern where localized demand spikes overwhelm fixed capacity.`;

  // Concise structural comparison
  const structuralComparison = [
    `• Your System (${queryDomain}): ${keyElements} constrained by ${primaryConstraint}.`,
    `• Source System (${domain}): "${shortTitle}" — solves ${summarizeAtBoundary(targetProblem, 90).replace(/[.!?]+$/g, "")}.`,
    `• Shared Invariant: Both share the "${paperPattern}" bottleneck structure, allowing ${domain}'s rule (${summarizeAtBoundary(targetSolution, 90).replace(/[.!?]+$/g, "")}) to replace static capacity expansion.`
  ].join("\n");

  // Clean 4-step transfer blueprint
  const detailedTransferSolution = [
    `Transfer Blueprint (${domain} → ${queryDomain})`,
    `1. Core Mechanism: ${summarizeAtBoundary(targetSolution, 200)}`,
    `2. How to Apply in ${queryDomain}:`,
    `   • Track ${primaryEntity} as the primary state variable.`,
    `   • Route around ${primaryBottleneck} early using ${domain}'s coordination rule.`,
    `   • Bound control actions within ${primaryConstraint}.`,
    `3. Unit & Scale Adaptation: Map ${domain}'s thresholds and timing to ${queryDomain} units while keeping the same ${primaryFeedback} damping logic.`,
    `4. Expected Impact: Relieves ${primaryBottleneck} structurally without brute-force resource expansion.`
  ].join("\n");

  // High-level 2-sentence explanation (Problem -> Mechanism -> Transfer)
  const explanation =
    `${domain} researchers solved "${shortProblem}" via ${shortSolution}. ` +
    `Because both systems share the "${paperPattern}" structure, this mechanism transfers directly to relieve ${primaryBottleneck} in ${queryDomain}.`;

  const slotContext: IntuitiveSlotContext = {
    entity: primaryEntity,
    bottleneck: primaryBottleneck,
    constraint: primaryConstraint,
    feedback: primaryFeedback,
    goal: primaryGoal,
    flow: primaryFlow,
    referenceProblem: targetProblem,
  };

  const kidFriendlyExplanation = generateDynamicELI5(
    domain,
    title,
    targetSolution,
    keyElements,
    inputStructure.summary,
    slotContext
  );

  const visualDiagramData: VisualDiagramData = {
    title: `Solution Bridge: ${domain} → ${queryDomain}`,
    flowDescription: `${primaryEntity} (${primaryBottleneck}) → ${domain} Mechanism → Adapted ${queryDomain} Solution`,
    nodes: [
      {
        id: "node-1",
        label: summarizeAtBoundary(`${queryDomain}: ${primaryEntity}`, 38),
        sublabel: summarizeAtBoundary(primaryBottleneck, 38),
        type: "source",
        icon: "🔍",
        color: "var(--accent-cyan)",
        description: `Target bottleneck in ${queryDomain}: ${keyElements} under ${primaryConstraint}.`
      },
      {
        id: "node-2",
        label: `${domain} Mechanism`,
        sublabel: summarizeAtBoundary(targetSolution, 42),
        type: "buffer",
        icon: "⚡",
        color: "var(--accent-purple)",
        description: `Proven mechanism from "${shortTitle}": ${shortSolution}`
      },
      {
        id: "node-3",
        label: "Shared Topology",
        sublabel: summarizeAtBoundary(paperPattern, 38),
        type: "controller",
        icon: "🌉",
        color: "var(--accent-amber)",
        description: `Structural mapping translating ${domain}'s control rule onto ${queryDomain}'s ${primaryConstraint}.`
      },
      {
        id: "node-4",
        label: "Adapted Solution",
        sublabel: summarizeAtBoundary(`Relieve ${primaryBottleneck}`, 38),
        type: "target",
        icon: "💡",
        color: "var(--accent-green)",
        description: `Cross-domain adaptation eliminating ${primaryBottleneck} while preserving ${primaryConstraint}.`
      }
    ]
  };

  return {
    explanation,
    targetProblem,
    problemMechanism,
    targetSolution,
    structuralComparison,
    detailedTransferSolution,
    kidFriendlyExplanation,
    visualDiagramData
  };
}

function generateExplanation(paper: any, similarity: number, inputStructure: ProblemStructure): string {
  return buildDetailedAnalogyFields(paper, similarity, inputStructure).explanation;
}

function generateTransferableIdea(paper: any, inputStructure: ProblemStructure): string {
  return buildDetailedAnalogyFields(paper, 0.8, inputStructure).detailedTransferSolution;
}

function buildHybridSolution(
  topPapers: any[],
  inputStructure: ProblemStructure,
  queryDomain: string
): HybridSolution {
  if (topPapers.length === 0) {
    return {
      name: "No Hybrid Solution Available",
      description: "Insufficient cross-domain matches to synthesize a hybrid solution.",
      components: [],
      synthesis: "N/A",
      risks: ["No structurally similar papers found in distant domains."],
      testingRecommendations: [
        "Rephrase the problem in structural terms (entities, flow, bottleneck, and capacity limits).",
      ],
    };
  }

  const targetDomain = queryDomain === "General" ? "your system" : queryDomain;
  const primaryEntity =
    inputStructure.elements.find((e) => e.type === "entity")?.name || "incoming workload";
  const primaryBottleneck =
    inputStructure.elements.find((e) => e.type === "bottleneck")?.name || "core bottleneck";
  const primaryConstraint =
    inputStructure.elements.find((e) => e.type === "constraint")?.name || "capacity limits";
  const primaryDependency =
    inputStructure.elements.find((e) => e.type === "dependency" || e.type === "risk")?.name ||
    "cascading delays";

  const selectedPapers = topPapers.slice(0, 3);
  const topDomains = [...new Set(selectedPapers.map((p: any) => cleanPaperText(p.domain, "Cross-Domain")))];

  const slotAngles = [
    {
      focus: primaryEntity.toLowerCase(),
      verb: "organize and route",
      goal: `before ${primaryBottleneck.toLowerCase()} builds up`,
    },
    {
      focus: primaryBottleneck.toLowerCase(),
      verb: "relieve pressure at",
      goal: `within ${primaryConstraint.toLowerCase()}`,
    },
    {
      focus: primaryDependency.toLowerCase(),
      verb: "stop",
      goal: `from spreading across ${targetDomain}`,
    },
  ];

  const components = selectedPapers.map((p: any, idx: number) => {
    const domain = cleanPaperText(p.domain, "Cross-Domain Science");
    const principle = extractPlainMechanismSentence(p.solution, p.title, 130);
    const angle = slotAngles[idx % slotAngles.length];

    return {
      sourceDomain: domain,
      principle,
      contribution: `For ${targetDomain}: Use this ${domain} idea to ${angle.verb} ${angle.focus} ${angle.goal}.`,
    };
  });

  const synthesisParts = components.map((c, idx) => {
    const stepLead = idx === 0 ? "First" : idx === 1 ? "Second" : "Third";
    const angle = slotAngles[idx % slotAngles.length];
    const shortIdea = summarizeAtBoundary(c.principle.replace(/[.!?]+$/g, ""), 95, { preferSentence: true });
    return `${stepLead}, apply ${c.sourceDomain}'s approach (${shortIdea}) to ${angle.verb} ${angle.focus}`;
  });

  const domainList =
    topDomains.length > 1
      ? `${topDomains.slice(0, -1).join(", ")} and ${topDomains[topDomains.length - 1]}`
      : topDomains[0];

  return {
    name: `Combined Strategy: ${topDomains.join(" × ")}`,
    description: `Brings together ${components.length} practical ideas from ${topDomains.join(", ")} to ease ${primaryBottleneck.toLowerCase()} in ${targetDomain} while respecting ${primaryConstraint.toLowerCase()}.`,
    components,
    synthesis: `${synthesisParts.join(". ")}. Together, these steps stabilize ${primaryEntity.toLowerCase()} and prevent ${primaryDependency.toLowerCase()} without relying solely on extra capacity.`,
    risks: [
      `Combining rules from ${domainList} can create competing priorities if thresholds are not tuned together.`,
      `Verify edge cases in ${targetDomain} on a small pilot before deploying across all ${primaryEntity.toLowerCase()}.`,
    ],
    testingRecommendations: [
      `Test the first two steps (${topDomains.slice(0, 2).join(" + ")}) on a small slice of ${primaryEntity.toLowerCase()} first.`,
      `Check whether ${primaryBottleneck.toLowerCase()} drops without violating ${primaryConstraint.toLowerCase()}.`,
      `Monitor downstream stages to confirm ${primaryDependency.toLowerCase()} stays contained under peak load.`,
    ],
  };
}

function buildRealStructuralBreaks(
  an: AnalogySuggestion,
  queryDomain: string,
  inputStructure: ProblemStructure
): BrokenBridge[] {
  const failures: BrokenBridge[] = [];
  const seenBreakpoints = new Set<string>();

  const primaryEntity =
    inputStructure.elements.find((e) => e.type === "entity")?.name ||
    "core units";
  const primaryBottleneck =
    inputStructure.elements.find((e) => e.type === "bottleneck")?.name ||
    "peak bottleneck";
  const targetDomain = queryDomain === "General" ? "your target system" : queryDomain;
  const sourceBlob = `${an.sourceDomain} ${an.sourceSystem} ${an.targetSolution || ""}`.toLowerCase();

  const pushBreak = (b: BrokenBridge) => {
    const key = b.breakPoint.toLowerCase();
    if (seenBreakpoints.has(key)) return;
    seenBreakpoints.add(key);
    failures.push(b);
  };

  // 1. Domain-physics / operational invariant mismatch (always concrete, never generic boilerplate)
  if (/\b(optic|photon|laser|radiation|quantum|nanometer|micro|membrane|flexure)\b/.test(sourceBlob)) {
    pushBreak({
      breakPoint: "Physical Substrate & Scale Mismatch",
      reason: `${an.sourceDomain} relies on continuous physical material or optical properties (e.g., ${summarizeAtBoundary(an.sourceSystem, 55)}), whereas ${targetDomain} manages discrete ${primaryEntity.toLowerCase()} constrained by human and facility limits.`,
      innovation: `Extract only the proportional load-damping logic from ${an.sourceDomain} and implement it as a dynamic scheduling or overflow rule in ${targetDomain}.`,
      severity: "high",
    });
  } else if (/\b(biomimicry|ecology|swarm|colony|ant|cellular|immune|neural|stigmergy)\b/.test(sourceBlob)) {
    pushBreak({
      breakPoint: "Autonomous Emergence vs. Safety Compliance",
      reason: `${an.sourceDomain} systems tolerate individual unit loss and coordinate via decentralized local signals, whereas ${targetDomain} requires strict safety guarantees and human accountability for ${primaryEntity.toLowerCase()}.`,
      innovation: `Keep decentralized load-balancing triggers from ${an.sourceDomain}, but add hard safety thresholds and human override gates for high-risk cases.`,
      severity: "high",
    });
  } else if (/\b(packet|network|router|tcp|protocol|bandwidth|computing|server)\b/.test(sourceBlob)) {
    pushBreak({
      breakPoint: "Unit Loss & Preemption Tolerance",
      reason: `Digital networks can drop, pause, or retransmit packets at negligible cost; ${targetDomain} cannot discard or indefinitely stall ${primaryEntity.toLowerCase()} without serious harm.`,
      innovation: `Replace packet-drop rules with early intake throttling, priority fast-tracks, or diversion to overflow capacity before saturation hits.`,
      severity: "high",
    });
  } else if (/\b(space|orbital|debris|kessler|aviation|aircraft|flight|aerospace)\b/.test(sourceBlob)) {
    pushBreak({
      breakPoint: "Deterministic Trajectories vs. Unplanned Arrivals",
      reason: `${an.sourceDomain} tracks objects with predictable orbital physics or pre-filed schedules, whereas ${targetDomain} faces unscheduled surges driving ${primaryBottleneck.toLowerCase()}.`,
      innovation: `Combine ${an.sourceDomain}'s proactive bottleneck-removal rule with short-horizon demand forecasting based on live ${targetDomain} intake signals.`,
      severity: "medium",
    });
  } else if (/\b(market|price|pricing|financial|auction|economic|portfolio)\b/.test(sourceBlob)) {
    pushBreak({
      breakPoint: "Price-Driven Throttling vs. Urgency & Access",
      reason: `${an.sourceDomain} sheds congestion by raising prices, which breaks down in ${targetDomain} where priority must follow urgency or operational need rather than cost.`,
      innovation: `Replace price surges with urgency-weighted quotas or scheduled time slots that smooth peak load without blocking critical demand.`,
      severity: "medium",
    });
  } else {
    pushBreak({
      breakPoint: "Passive Physical Response vs. Active Workflow Control",
      reason: `${an.sourceDomain} absorbs load spikes through physical or structural properties (${summarizeAtBoundary(an.targetSolution || an.sourceSystem, 65)}), while ${targetDomain} must coordinate active people, queues, and ${primaryBottleneck.toLowerCase()}.`,
      innovation: `Mirror the passive buffer structurally using dedicated slack capacity or pre-staged overflow buffers that trigger automatically before queues stall.`,
      severity: "medium",
    });
  }

  // 2. Weak-mapping break grounded in the specific target slot (never repeating domain name as breakpoint)
  const weakMappings = an.mappings.filter((m) => m.strength < 0.35);
  for (const m of weakMappings) {
    if (failures.length >= 3) break;
    const targetEl = inputStructure.elements.find(
      (e) => e.name.toLowerCase() === m.targetNode.toLowerCase()
    );
    const sourceIsDomain = m.sourceNode.toLowerCase() === an.sourceDomain.toLowerCase();
    const sourceLabel = sourceIsDomain
      ? summarizeAtBoundary(an.sourceSystem, 34)
      : m.sourceNode;

    if (targetEl?.type === "dependency") {
      pushBreak({
        breakPoint: `${m.targetNode} Propagation Differences`,
        reason: `In ${an.sourceDomain}, "${sourceLabel}" spreads under domain-specific physical or environmental dynamics; in ${targetDomain}, "${m.targetNode}" is driven by uneven case complexity and handoff bottlenecks.`,
        innovation: `Decouple dependent stages in ${targetDomain} with isolated buffer queues and early escalation triggers before "${m.targetNode}" spreads.`,
        severity: m.strength < 0.15 ? "high" : "medium",
      });
    } else if (targetEl?.type === "bottleneck") {
      pushBreak({
        breakPoint: `${m.targetNode} Case Variability`,
        reason: `${an.sourceDomain} handles "${sourceLabel}" with relatively uniform, measurable thresholds, whereas "${m.targetNode}" in ${targetDomain} faces varied workloads with unpredictable service times.`,
        innovation: `Split "${m.targetNode}" into complexity-based lanes at intake so routine cases clear rapidly without blocking urgent ones.`,
        severity: m.strength < 0.15 ? "high" : "medium",
      });
    } else if (targetEl?.type === "entity") {
      const isMethodTerm = /\b(model|reduction|method|algorithm|imaging|simulation|analysis|control|system|sensor)\b/i.test(sourceLabel);
      pushBreak({
        breakPoint: isMethodTerm
          ? `Analytical Mechanism vs. Live ${m.targetNode}`
          : `Unit Homogeneity (${sourceLabel} vs. ${m.targetNode})`,
        reason: isMethodTerm
          ? `"${sourceLabel}" in ${an.sourceDomain} is an analytical or sensing mechanism, whereas "${m.targetNode}" in ${targetDomain} are active agents with varying urgency and waiting tolerance.`
          : `${an.sourceDomain} treats "${sourceLabel}" as largely interchangeable units, whereas "${m.targetNode}" in ${targetDomain} differ widely in urgency and tolerance for delay.`,
        innovation: `Classify incoming ${m.targetNode.toLowerCase()} by urgency tier before applying ${an.sourceDomain}'s load-balancing rule.`,
        severity: "medium",
      });
    } else {
      pushBreak({
        breakPoint: `${sourceLabel} → ${m.targetNode} Calibration Gap`,
        reason: `"${sourceLabel}" operates under ${an.sourceDomain} boundary conditions that do not hold 1-to-1 for "${m.targetNode}" in ${targetDomain}.`,
        innovation: `Calibrate ${an.sourceDomain}'s control thresholds to ${targetDomain} service-time limits and test edge cases under peak load.`,
        severity: m.strength < 0.15 ? "high" : "medium",
      });
    }
  }

  return failures.slice(0, 3);
}

function intPct(val: number): number {
  return Math.round(val * 100);
}

/* ── Pattern Library Access ── */
export function getAllPatterns(): StructuralPattern[] {
  return SEED_PATTERNS;
}

export function getPatternById(id: string): StructuralPattern | undefined {
  return SEED_PATTERNS.find((p) => p.id === id);
}

export function searchPatterns(query: string): StructuralPattern[] {
  const queryLower = query.toLowerCase();
  return SEED_PATTERNS.filter(
    (p) =>
      p.name.toLowerCase().includes(queryLower) ||
      p.abstractDescription.toLowerCase().includes(queryLower) ||
      p.examples.some(
        (e) =>
          e.domain.toLowerCase().includes(queryLower) ||
          e.problem.toLowerCase().includes(queryLower)
      ) ||
      p.structuralElements.some((el) => el.toLowerCase().includes(queryLower))
  );
}

/* ── Knowledge Graph Access ── */
export function getAllAnalogies(): CrossDomainAnalogy[] {
  try {
    const harvested = getHarvestedAnalogies();
    if (harvested && harvested.analogies && harvested.analogies.length > 0) {
      const combinedMap = new Map<string, CrossDomainAnalogy>();
      SEED_ANALOGIES.forEach((a) => combinedMap.set(a.id, a));
      harvested.analogies.forEach((a: any) => {
        combinedMap.set(a.id, {
          id: a.id,
          sourceDomain: a.sourceDomain,
          targetDomain: a.targetDomain,
          sourceSystem: a.sourceSystem,
          targetSystem: a.targetSystem,
          overallStrength: a.overallStrength,
          patternId: a.patternId || "distributed-flow-constrained-network",
          mappings: a.mappings || [],
          brokenBridges: (a.brokenBridges || []).map((b: any) => ({
            breakPoint: b.breakPoint,
            reason: b.reason,
            severity: b.severity,
            innovation: `Adaptive engineering modification to resolve ${b.breakPoint}`
          })),
          transferableSolutions: a.transferableSolutions || []
        });
      });
      return Array.from(combinedMap.values());
    }
  } catch (err) {
    console.warn("Using SEED_ANALOGIES fallback:", err);
  }
  return SEED_ANALOGIES;
}

/**
 * Normalize and deduplicate a FullAnalysis payload regardless of whether it came
 * from the Python ML backend, the TypeScript engine, or precomputed fixtures.
 */
export function normalizeFullAnalysis(raw: FullAnalysis, problemOverride?: string): FullAnalysis {
  const problem = cleanPaperText(problemOverride || raw.problem, raw.problem);

  const elements = (raw.structure?.elements || []).map((el) => ({
    ...el,
    name: cleanPaperText(el.name, el.type),
    description: summarizeAtBoundary(cleanPaperText(el.description, ""), 220),
  }));

  const structure: ProblemStructure = {
    summary: cleanPaperText(raw.structure?.summary, ""),
    abstractPattern: cleanPaperText(raw.structure?.abstractPattern, "Cross-Domain Dynamics"),
    keywords: dedupeStrings(raw.structure?.keywords || []),
    elements,
  };

  const slotCtx: IntuitiveSlotContext = {
    entity: elements.find((e) => e.type === "entity")?.name || elements[0]?.name,
    bottleneck: elements.find((e) => e.type === "bottleneck")?.name,
    constraint: elements.find((e) => e.type === "constraint")?.name,
    feedback: elements.find((e) => e.type === "feedback")?.name,
    goal: elements.find((e) => e.type === "goal")?.name,
    flow: elements.find((e) => e.type === "flow")?.name,
  };

  // Deduplicate and clean analogies
  const seenAnalogyKeys = new Set<string>();
  const analogies: AnalogySuggestion[] = [];

  for (const item of raw.analogies || []) {
    const cleanTitle = cleanPaperTitle(item.sourceSystem, "Cross-Domain Research System");
    const cleanDomain = cleanPaperText(item.sourceDomain, "Cross-Domain Science");
    const dedupeKey = `${cleanDomain.toLowerCase()}::${cleanTitle.toLowerCase()}`;
    if (seenAnalogyKeys.has(dedupeKey)) continue;
    seenAnalogyKeys.add(dedupeKey);

    const seenMappings = new Set<string>();
    const mappings: AnalogyMapping[] = [];
    for (const m of item.mappings || []) {
      const src = cleanPaperText(m.sourceNode, "Source Element");
      const tgt = cleanPaperText(m.targetNode, "Target Element");
      const mKey = `${src.toLowerCase()}->${tgt.toLowerCase()}`;
      if (seenMappings.has(mKey)) continue;
      seenMappings.add(mKey);
      mappings.push({
        sourceNode: src,
        targetNode: tgt,
        strength: m.strength,
        reason: cleanPaperText(m.reason, ""),
      });
    }

    const cleaned: AnalogySuggestion = {
      ...item,
      sourceDomain: cleanDomain,
      sourceSystem: cleanTitle,
      analogyName: item.analogyName ? cleanPaperText(item.analogyName) : undefined,
      url: getCleanPaperUrl(cleanTitle, item.url),
      mappings,
      explanation: cleanPaperText(item.explanation, ""),
      targetProblem: item.targetProblem ? cleanPaperText(item.targetProblem) : undefined,
      problemMechanism: item.problemMechanism ? cleanPaperText(item.problemMechanism) : undefined,
      targetSolution: item.targetSolution ? cleanPaperText(item.targetSolution) : undefined,
      structuralComparison: item.structuralComparison ? cleanPaperText(item.structuralComparison) : undefined,
      detailedTransferSolution: item.detailedTransferSolution ? cleanPaperText(item.detailedTransferSolution) : undefined,
      transferableSolutions: dedupeStrings(item.transferableSolutions || []),
    };

    analogies.push(ensureIntuitiveContent(cleaned, slotCtx));
  }

  // Deduplicate broken bridge reports
  const brokenBridgeReports: BrokenBridgeReport[] = (raw.brokenBridgeReports || []).map((report) => {
    const seenDirect = new Set<string>();
    const directTransfers = (report.directTransfers || [])
      .map((d) => ({
        element: cleanPaperText(d.element),
        explanation: cleanPaperText(d.explanation),
      }))
      .filter((d) => {
        const k = d.element.toLowerCase();
        if (!d.element || seenDirect.has(k)) return false;
        seenDirect.add(k);
        return true;
      });

    const seenAdapted = new Set<string>();
    const adaptedTransfers = (report.adaptedTransfers || [])
      .map((a) => ({
        element: cleanPaperText(a.element),
        adaptation: cleanPaperText(a.adaptation),
        risk: cleanPaperText(a.risk),
      }))
      .filter((a) => {
        const k = a.element.toLowerCase();
        if (!a.element || seenAdapted.has(k)) return false;
        seenAdapted.add(k);
        return true;
      });

    const seenFailures = new Set<string>();
    const failures = (report.failures || [])
      .map((f) => ({
        ...f,
        breakPoint: cleanPaperText(f.breakPoint),
        reason: cleanPaperText(f.reason),
        innovation: cleanPaperText(f.innovation),
      }))
      .filter((f) => {
        const k = f.breakPoint.toLowerCase();
        if (!f.breakPoint || seenFailures.has(k)) return false;
        seenFailures.add(k);
        return true;
      });

    return {
      analogyId: report.analogyId,
      directTransfers,
      adaptedTransfers,
      failures,
      innovationOpportunities: dedupeStrings(report.innovationOpportunities || []),
    };
  });

  // Deduplicate hybrid solution fields
  const seenComp = new Set<string>();
  const components = (raw.hybridSolution?.components || [])
    .map((c) => ({
      sourceDomain: cleanPaperText(c.sourceDomain),
      principle: cleanPaperText(c.principle),
      contribution: cleanPaperText(c.contribution),
    }))
    .filter((c) => {
      const k = `${c.sourceDomain.toLowerCase()}::${c.principle.toLowerCase()}`;
      if (!c.sourceDomain || seenComp.has(k)) return false;
      seenComp.add(k);
      return true;
    });

  const hybridSolution: HybridSolution = {
    name: cleanPaperText(raw.hybridSolution?.name, "Cross-Domain Synthesis"),
    description: cleanPaperText(raw.hybridSolution?.description, ""),
    components,
    synthesis: cleanPaperText(raw.hybridSolution?.synthesis, ""),
    risks: dedupeStrings(raw.hybridSolution?.risks || []),
    testingRecommendations: dedupeStrings(raw.hybridSolution?.testingRecommendations || []),
  };

  // Deduplicate impact problems
  const seenImpact = new Set<string>();
  const impactProblems: ImpactProblem[] = [];
  for (const imp of raw.impactProblems || []) {
    const title = cleanPaperTitle(imp.title, "");
    if (!title) continue;
    const key = title.toLowerCase();
    if (seenImpact.has(key)) continue;
    seenImpact.add(key);
    impactProblems.push({
      ...imp,
      title,
      domain: cleanPaperText(imp.domain, "Cross-Domain Science"),
      description: summarizeAtBoundary(cleanPaperText(imp.description, ""), 220),
      scale: cleanPaperText(imp.scale, ""),
    });
  }

  // Clean matched pattern and ensure domainCount always matches the displayed unique-domain examples
  let matchedPattern: StructuralPattern | null = null;
  if (raw.matchedPattern) {
    const seenPatternDomains = new Set<string>();
    const cleanExamples = [];
    for (const ex of raw.matchedPattern.examples || []) {
      if (cleanExamples.length >= 6) break;
      const domain = cleanPaperText(ex.domain, "Cross-Domain Science");
      const domKey = domain.toLowerCase();
      if (seenPatternDomains.has(domKey)) continue;
      seenPatternDomains.add(domKey);
      cleanExamples.push({
        ...ex,
        domain,
        problem: cleanPaperTitle(ex.problem),
        solution: extractPlainMechanismSentence(ex.solution, ex.problem, 160),
        outcome: cleanPaperText(ex.outcome, ""),
      });
    }

    const syncedCount = cleanExamples.length > 0 ? cleanExamples.length : raw.matchedPattern.domainCount;
    const rawDesc = cleanPaperText(raw.matchedPattern.abstractDescription);
    const syncedDesc = rawDesc.replace(
      /\brecurring across \d+ distinct domains\b/i,
      `recurring across ${syncedCount} distinct domains`
    );

    matchedPattern = {
      ...raw.matchedPattern,
      name: cleanPaperText(raw.matchedPattern.name),
      abstractDescription: syncedDesc,
      domainCount: syncedCount,
      commonSolutions: dedupeStrings(
        (raw.matchedPattern.commonSolutions || []).map((s) => extractPlainMechanismSentence(s, "", 160)),
        5
      ),
      commonFailures: dedupeStrings(raw.matchedPattern.commonFailures || [], 3),
      examples: cleanExamples,
    };
  }

  // Clean Wikipedia enrichment if present
  const wikiEnrichment = raw.wikiEnrichment
    ? {
        ...raw.wikiEnrichment,
        title: cleanPaperTitle(raw.wikiEnrichment.title),
        domain: cleanPaperText(raw.wikiEnrichment.domain),
        causalDescription: cleanPaperText(raw.wikiEnrichment.causalDescription),
        relatedConcepts: dedupeStrings(raw.wikiEnrichment.relatedConcepts || [], 12),
        sourceUrl: getCleanPaperUrl(raw.wikiEnrichment.title, raw.wikiEnrichment.sourceUrl),
      }
    : raw.wikiEnrichment;

  return {
    ...raw,
    problem,
    structure,
    analogies,
    brokenBridgeReports,
    hybridSolution,
    impactProblems,
    matchedPattern,
    wikiEnrichment,
  };
}




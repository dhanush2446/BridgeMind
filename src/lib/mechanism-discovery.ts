/* ══════════════════════════════════════════════════════════════
   MECHANISM DISCOVERY ENGINE
   
   Replaces static keyword retrieval with causal mechanism
   extraction. Instead of matching "what words they share",
   this engine discovers "how things work" — extracting typed
   causal DAGs from problem text and scoring structural
   isomorphism between mechanisms.
   
   Core abstractions:
   • CausalChain:  Trigger → Mediator → Effect → Regulator
   • MechanismSignature:  A typed DAG of functional roles
   • Isomorphism Score:  Graph-based structural match metric
   ══════════════════════════════════════════════════════════════ */

/* ── Types ── */

export interface CausalLink {
  cause: string;
  effect: string;
  mediator?: string;
  condition?: string;
  type: "enables" | "inhibits" | "amplifies" | "triggers" | "regulates" | "degrades";
  confidence: number;
}

export interface CausalChain {
  trigger: string;
  mediators: string[];
  effect: string;
  regulators: string[];
  chainType: "positive-feedback" | "negative-feedback" | "cascade" | "buffered" | "linear" | "cyclic";
}

export interface MechanismNode {
  id: string;
  label: string;
  role: "source" | "sink" | "processor" | "buffer" | "regulator" | "sensor" | "actuator" | "conductor";
  functionalType: string;
}

export interface MechanismEdge {
  from: string;
  to: string;
  type: CausalLink["type"];
  weight: number;
}

export interface MechanismSignature {
  nodes: MechanismNode[];
  edges: MechanismEdge[];
  dominantChainType: CausalChain["chainType"];
  roleProfile: Record<string, number>;   // e.g. { source: 2, regulator: 1, buffer: 1 }
  feedbackCount: number;
  cascadeDepth: number;
  abstractFingerprint: string;           // Compact hash-like string for quick comparison
}

export interface DiscoveredMechanism {
  inputText: string;
  causalLinks: CausalLink[];
  causalChains: CausalChain[];
  signature: MechanismSignature;
  mechanismSummary: string;
}

/* ── Causal Indicator Lexicon ── */

const CAUSAL_INDICATORS: { pattern: RegExp; type: CausalLink["type"]; confidence: number }[] = [
  // Direct causation
  { pattern: /(\w[\w\s]{2,30}?)\s+(?:causes?|leads?\s+to|results?\s+in|produces?|generates?|creates?)\s+(\w[\w\s]{2,30})/gi, type: "triggers", confidence: 0.9 },
  // Conditional causation
  { pattern: /(?:when|if|as)\s+(\w[\w\s]{2,25}?)\s+(?:increases?|rises?|grows?)[,;]?\s+(?:then\s+)?(\w[\w\s]{2,25}?)\s+(?:also\s+)?(?:increases?|rises?|grows?)/gi, type: "amplifies", confidence: 0.85 },
  { pattern: /(?:when|if|as)\s+(\w[\w\s]{2,25}?)\s+(?:increases?|rises?|grows?)[,;]?\s+(?:then\s+)?(\w[\w\s]{2,25}?)\s+(?:decreases?|falls?|drops?|shrinks?)/gi, type: "inhibits", confidence: 0.85 },
  // Enable / require
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:enables?|allows?|permits?|facilitates?)\s+(\w[\w\s]{2,25})/gi, type: "enables", confidence: 0.8 },
  // Regulation / control
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:regulates?|controls?|governs?|modulates?|maintains?)\s+(\w[\w\s]{2,25})/gi, type: "regulates", confidence: 0.85 },
  // Degradation / failure
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:degrades?|damages?|destroys?|disrupts?|undermines?|collapses?)\s+(\w[\w\s]{2,25})/gi, type: "degrades", confidence: 0.8 },
  // Feedback patterns
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:feeds?\s+back|reinforces?|amplifies?\s+itself)/gi, type: "amplifies", confidence: 0.9 },
  // Trigger patterns
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:triggers?|initiates?|activates?|starts?|sparks?)\s+(\w[\w\s]{2,25})/gi, type: "triggers", confidence: 0.85 },
  // Inhibition  
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:inhibits?|blocks?|prevents?|suppresses?|limits?)\s+(\w[\w\s]{2,25})/gi, type: "inhibits", confidence: 0.85 },
  // Reduction / decrease
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:reduces?|decreases?|lowers?|diminishes?|lessens?)\s+(\w[\w\s]{2,25})/gi, type: "inhibits", confidence: 0.8 },
  // Increase / amplification
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:increases?|raises?|heightens?|elevates?|boosts?|intensifies?)\s+(\w[\w\s]{2,25})/gi, type: "amplifies", confidence: 0.8 },
  // Dependency
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:requires?|depends?\s+on|relies?\s+on|needs?)\s+(\w[\w\s]{2,25})/gi, type: "enables", confidence: 0.75 },
  // Driving force
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:drives?|forces?|compels?|pushes?)\s+(\w[\w\s]{2,25})/gi, type: "triggers", confidence: 0.85 },
  // Contribution
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:contributes?\s+to|adds?\s+to)\s+(\w[\w\s]{2,25})/gi, type: "amplifies", confidence: 0.7 },
  // Exacerbation / worsening
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:worsens?|exacerbates?|aggravates?|compounds?)\s+(\w[\w\s]{2,25})/gi, type: "amplifies", confidence: 0.85 },
  // Improvement
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:improves?|enhances?|strengthens?|accelerates?)\s+(\w[\w\s]{2,25})/gi, type: "enables", confidence: 0.8 },
  // Impact / affect
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:affects?|impacts?|influences?)\s+(\w[\w\s]{2,25})/gi, type: "enables", confidence: 0.65 },
  // Transformation
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:transforms?|converts?|turns?\s+into)\s+(\w[\w\s]{2,25})/gi, type: "enables", confidence: 0.75 },
  // Making / rendering
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:makes?|renders?)\s+(\w[\w\s]{2,25}?)\s+(?:more|less|un|im)/gi, type: "enables", confidence: 0.7 },
  // Overwhelm / overload
  { pattern: /(\w[\w\s]{2,25}?)\s+(?:overwhelms?|overloads?|saturates?|floods?|strains?)\s+(\w[\w\s]{2,25})/gi, type: "degrades", confidence: 0.85 },
];

/* ── Role Classification Keywords ── */

const ROLE_INDICATORS: Record<MechanismNode["role"], string[]> = {
  source: ["input", "arrival", "origin", "generator", "producer", "supplier", "emitter", "source", "stimulus", "demand"],
  sink: ["output", "destination", "consumer", "receiver", "discharge", "target", "goal", "result"],
  processor: ["process", "transform", "convert", "compute", "calculate", "filter", "sort", "analyze", "metabolize"],
  buffer: ["buffer", "queue", "cache", "reservoir", "storage", "pool", "accumulator", "tank", "inventory"],
  regulator: ["controller", "regulator", "governor", "thermostat", "valve", "gate", "switch", "feedback", "moderator"],
  sensor: ["sensor", "detector", "monitor", "observer", "indicator", "meter", "gauge", "receptor"],
  actuator: ["actuator", "effector", "motor", "pump", "compressor", "valve", "mechanism", "executor"],
  conductor: ["channel", "pipe", "wire", "pathway", "conduit", "route", "link", "connection", "network", "medium"],
};

/* ── Chain Type Classifiers ── */

const CHAIN_TYPE_INDICATORS: Record<CausalChain["chainType"], string[]> = {
  "positive-feedback": ["positive feedback", "reinforcing", "amplifying", "exponential growth", "snowball", "vicious cycle", "virtuous cycle"],
  "negative-feedback": ["negative feedback", "stabilizing", "homeostasis", "equilibrium", "damping", "self-correcting", "thermostat"],
  "cascade": ["cascade", "domino", "chain reaction", "avalanche", "ripple effect", "contagion", "propagation"],
  "buffered": ["buffer", "capacitor", "reservoir", "damper", "shock absorber", "cache", "accumulator"],
  "linear": ["linear", "sequential", "pipeline", "assembly line", "conveyor", "one-way"],
  "cyclic": ["cycle", "oscillation", "periodic", "rhythm", "alternating", "wave", "rotation"],
};

/* ── Core Functions ── */

/**
 * Extract causal links from natural language text using pattern matching.
 */
export function extractCausalLinks(text: string): CausalLink[] {
  const links: CausalLink[] = [];
  const seen = new Set<string>();

  for (const indicator of CAUSAL_INDICATORS) {
    const regex = new RegExp(indicator.pattern.source, indicator.pattern.flags);
    let match;

    while ((match = regex.exec(text)) !== null) {
      const cause = cleanPhrase(match[1]);
      const effect = cleanPhrase(match[2] || "");

      if (!cause || !effect || cause.length < 2 || effect.length < 2) continue;

      const key = `${cause}|${effect}|${indicator.type}`;
      if (seen.has(key)) continue;
      seen.add(key);

      links.push({
        cause,
        effect,
        type: indicator.type,
        confidence: indicator.confidence,
      });
    }
  }

  // Also extract implicit causal relationships from sentence structure
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 15);
  for (const sentence of sentences) {
    const implicitLinks = extractImplicitCausality(sentence);
    for (const link of implicitLinks) {
      const key = `${link.cause}|${link.effect}|${link.type}`;
      if (!seen.has(key)) {
        seen.add(key);
        links.push(link);
      }
    }
  }

  return links.sort((a, b) => b.confidence - a.confidence);
}

/**
 * Extract implicit causal relationships from sentence structure.
 * Uses whole-word boundary matching to guarantee words are never sliced in half.
 */
function extractImplicitCausality(sentence: string): CausalLink[] {
  const links: CausalLink[] = [];
  const lower = sentence.toLowerCase().trim();

  // "X due to Y" → Y triggers X
  const dueToMatch = lower.match(/((?:\b[\w-]+\b\s*){1,8})\s+(?:due to|because of|owing to|as a result of)\s+((?:\b[\w-]+\b\s*){1,8})/);
  if (dueToMatch) {
    const cause = cleanPhrase(dueToMatch[2]);
    const effect = cleanPhrase(dueToMatch[1]);
    if (cause && effect) {
      links.push({ cause, effect, type: "triggers", confidence: 0.75 });
    }
  }

  // "X thereby Y" → X enables Y
  const therebyMatch = lower.match(/((?:\b[\w-]+\b\s*){1,8})\s+(?:thereby|thus|hence|therefore|consequently)\s+((?:\b[\w-]+\b\s*){1,8})/);
  if (therebyMatch) {
    const cause = cleanPhrase(therebyMatch[1]);
    const effect = cleanPhrase(therebyMatch[2]);
    if (cause && effect) {
      links.push({ cause, effect, type: "enables", confidence: 0.7 });
    }
  }

  // "X, causing Y" / "X causing Y" / "X leading to Y" / "X resulting in Y"
  const causingMatch = lower.match(/((?:\b[\w-]+\b\s*){1,8})\s*[,;]?\s*(?:causing|leading\s+to|resulting\s+in|creating|producing)\s+((?:\b[\w-]+\b\s*){1,8})/);
  if (causingMatch) {
    const cause = cleanPhrase(causingMatch[1]);
    const effect = cleanPhrase(causingMatch[2]);
    if (cause && effect) {
      links.push({ cause, effect, type: "triggers", confidence: 0.85 });
    }
  }

  // "X which leads to Y" / "X that causes Y"
  const whichMatch = lower.match(/((?:\b[\w-]+\b\s*){1,8})\s+(?:which|that)\s+(?:causes?|leads?\s+to|results?\s+in|creates?|produces?)\s+((?:\b[\w-]+\b\s*){1,8})/);
  if (whichMatch) {
    const cause = cleanPhrase(whichMatch[1]);
    const effect = cleanPhrase(whichMatch[2]);
    if (cause && effect) {
      links.push({ cause, effect, type: "triggers", confidence: 0.85 });
    }
  }

  // "X causes Y and Z" conjunction — split multi-effect clauses
  const conjMatch = lower.match(/((?:\b[\w-]+\b\s*){1,6})\s+(?:causes?|leads?\s+to|results?\s+in|creates?|causing)\s+((?:\b[\w-]+\b\s*){1,5})\s+(?:and|as well as|along with)\s+((?:\b[\w-]+\b\s*){1,6})/);
  if (conjMatch) {
    const cause = cleanPhrase(conjMatch[1]);
    const effect1 = cleanPhrase(conjMatch[2]);
    const effect2 = cleanPhrase(conjMatch[3]);
    if (cause && effect1) {
      links.push({ cause, effect: effect1, type: "triggers", confidence: 0.8 });
    }
    if (cause && effect2) {
      links.push({ cause, effect: effect2, type: "triggers", confidence: 0.78 });
    }
  }

  // "By X-ing, Y" → X enables Y
  const byMatch = lower.match(/by\s+((?:\b[\w-]+\b\s*){1,6})[,;]\s+((?:\b[\w-]+\b\s*){1,8})/);
  if (byMatch) {
    const cause = cleanPhrase(byMatch[1]);
    const effect = cleanPhrase(byMatch[2]);
    if (cause && effect) {
      links.push({ cause, effect, type: "enables", confidence: 0.65 });
    }
  }

  // "Without X, Y" → X inhibits Y (absence causation)
  const withoutMatch = lower.match(/without\s+((?:\b[\w-]+\b\s*){1,6})[,;]\s+((?:\b[\w-]+\b\s*){1,8})/);
  if (withoutMatch) {
    const cause = cleanPhrase(withoutMatch[1]);
    const effect = cleanPhrase(withoutMatch[2]);
    if (cause && effect) {
      links.push({ cause, effect, type: "inhibits", confidence: 0.65 });
    }
  }

  // "X → Y" or "X -> Y" (arrow notation)
  const arrowMatch = lower.match(/((?:\b[\w-]+\b\s*){1,6})\s*(?:→|->|=>)\s*((?:\b[\w-]+\b\s*){1,6})/);
  if (arrowMatch) {
    const cause = cleanPhrase(arrowMatch[1]);
    const effect = cleanPhrase(arrowMatch[2]);
    if (cause && effect) {
      links.push({ cause, effect, type: "triggers", confidence: 0.88 });
    }
  }

  return links;
}

/**
 * Build causal chains from individual causal links.
 */
export function buildCausalChains(links: CausalLink[]): CausalChain[] {
  if (links.length === 0) return [];

  const chains: CausalChain[] = [];

  // Build adjacency graph
  const graph = new Map<string, { targets: { node: string; type: CausalLink["type"] }[] }>();
  const allNodes = new Set<string>();

  for (const link of links) {
    allNodes.add(link.cause);
    allNodes.add(link.effect);

    if (!graph.has(link.cause)) {
      graph.set(link.cause, { targets: [] });
    }
    graph.get(link.cause)!.targets.push({ node: link.effect, type: link.type });
  }

  // Find chain roots (nodes with no incoming edges)
  const hasIncoming = new Set<string>();
  for (const link of links) hasIncoming.add(link.effect);
  const roots = [...allNodes].filter(n => !hasIncoming.has(n));

  // If no clear roots, use highest-confidence causes
  const startNodes = roots.length > 0 ? roots : [links[0].cause];

  // Trace chains from each root
  for (const root of startNodes.slice(0, 5)) {
    const visited = new Set<string>();
    const path: string[] = [root];
    const regulators: string[] = [];
    let current = root;
    let hasLoop = false;

    while (true) {
      visited.add(current);
      const entry = graph.get(current);
      if (!entry || entry.targets.length === 0) break;

      const next = entry.targets[0];

      // Detect feedback loops
      if (visited.has(next.node)) {
        hasLoop = true;
        break;
      }

      // Track regulators
      if (next.type === "regulates" || next.type === "inhibits") {
        regulators.push(current);
      }

      path.push(next.node);
      current = next.node;

      if (path.length > 8) break; // Safety limit
    }

    if (path.length >= 2) {
      const chainType = classifyChainType(path, links, hasLoop);
      chains.push({
        trigger: path[0],
        mediators: path.slice(1, -1),
        effect: path[path.length - 1],
        regulators,
        chainType,
      });
    }
  }

  return chains;
}

/**
 * Classify the type of a causal chain.
 */
function classifyChainType(
  path: string[],
  links: CausalLink[],
  hasLoop: boolean
): CausalChain["chainType"] {
  const pathText = path.join(" ").toLowerCase();

  // Check explicit chain type indicators
  for (const [type, keywords] of Object.entries(CHAIN_TYPE_INDICATORS)) {
    if (keywords.some(kw => pathText.includes(kw))) {
      return type as CausalChain["chainType"];
    }
  }

  // Infer from structure
  if (hasLoop) {
    const hasInhibition = links.some(l =>
      path.includes(l.cause) && path.includes(l.effect) && l.type === "inhibits"
    );
    return hasInhibition ? "negative-feedback" : "positive-feedback";
  }

  if (path.length >= 4) return "cascade";

  const hasBuffer = links.some(l =>
    path.includes(l.cause) && (l.type === "regulates" || l.type === "inhibits")
  );
  if (hasBuffer) return "buffered";

  return "linear";
}

/**
 * Build a MechanismSignature — the core abstraction for isomorphism matching.
 */
export function buildMechanismSignature(text: string): MechanismSignature {
  const links = extractCausalLinks(text);
  const chains = buildCausalChains(links);

  // Build nodes with classified roles
  const nodeMap = new Map<string, MechanismNode>();
  const textLower = text.toLowerCase();

  const addNode = (label: string) => {
    const id = label.toLowerCase().replace(/\s+/g, "-").substring(0, 30);
    if (nodeMap.has(id)) return id;

    const role = classifyRole(label, textLower);
    nodeMap.set(id, {
      id,
      label,
      role,
      functionalType: role,
    });
    return id;
  };

  // Build edges from causal links
  const edges: MechanismEdge[] = [];

  for (const link of links) {
    const fromId = addNode(link.cause);
    const toId = addNode(link.effect);
    edges.push({
      from: fromId,
      to: toId,
      type: link.type,
      weight: link.confidence,
    });
  }

  // If no causal links were extracted, build from structural analysis
  if (nodeMap.size === 0) {
    const keywords = extractMeaningfulTerms(text);
    keywords.slice(0, 6).forEach(kw => addNode(kw));
  }

  const nodes = [...nodeMap.values()];

  // Compute role profile
  const roleProfile: Record<string, number> = {};
  for (const node of nodes) {
    roleProfile[node.role] = (roleProfile[node.role] || 0) + 1;
  }

  // Compute feedback count
  const feedbackCount = chains.filter(
    c => c.chainType === "positive-feedback" || c.chainType === "negative-feedback" || c.chainType === "cyclic"
  ).length;

  // Compute cascade depth
  const cascadeDepth = Math.max(0, ...chains.map(c => c.mediators.length + 2));

  // Determine dominant chain type
  const chainTypeCounts: Record<string, number> = {};
  for (const chain of chains) {
    chainTypeCounts[chain.chainType] = (chainTypeCounts[chain.chainType] || 0) + 1;
  }
  const dominantChainType = Object.entries(chainTypeCounts)
    .sort((a, b) => b[1] - a[1])[0]?.[0] as CausalChain["chainType"] || "linear";

  // Build abstract fingerprint
  const roleKeys = Object.keys(roleProfile).sort();
  const abstractFingerprint = [
    `R:${roleKeys.join(",")}`,
    `F:${feedbackCount}`,
    `D:${cascadeDepth}`,
    `T:${dominantChainType}`,
    `N:${nodes.length}`,
    `E:${edges.length}`,
  ].join("|");

  return {
    nodes,
    edges,
    dominantChainType,
    roleProfile,
    feedbackCount,
    cascadeDepth,
    abstractFingerprint,
  };
}

/**
 * Classify the functional role of a node based on its label and context.
 */
function classifyRole(label: string, context: string): MechanismNode["role"] {
  const labelLower = label.toLowerCase();

  let bestRole: MechanismNode["role"] = "processor";
  let bestScore = 0;

  for (const [role, keywords] of Object.entries(ROLE_INDICATORS)) {
    let score = 0;
    for (const kw of keywords) {
      if (labelLower.includes(kw)) score += 2;
      // Check if the keyword appears near the label in context
      const labelPos = context.indexOf(labelLower);
      if (labelPos >= 0) {
        const neighborhood = context.substring(
          Math.max(0, labelPos - 60),
          Math.min(context.length, labelPos + labelLower.length + 60)
        );
        if (neighborhood.includes(kw)) score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRole = role as MechanismNode["role"];
    }
  }

  return bestRole;
}

/**
 * Score the structural isomorphism between two mechanism signatures.
 * Returns 0..1 where 1 = perfectly isomorphic mechanisms.
 */
export function scoreMechanismIsomorphism(sigA: MechanismSignature, sigB: MechanismSignature): number {
  if (!sigA || !sigB) return 0;

  // 1. Role profile similarity (Jaccard on role types, weighted by counts)
  const allRoles = new Set([...Object.keys(sigA.roleProfile), ...Object.keys(sigB.roleProfile)]);
  let roleOverlap = 0;
  let roleTotal = 0;
  for (const role of allRoles) {
    const a = sigA.roleProfile[role] || 0;
    const b = sigB.roleProfile[role] || 0;
    roleOverlap += Math.min(a, b);
    roleTotal += Math.max(a, b);
  }
  const roleSim = roleTotal > 0 ? roleOverlap / roleTotal : 0;

  // 2. Chain type compatibility
  const chainTypeSim = sigA.dominantChainType === sigB.dominantChainType ? 1.0 :
    areSimilarChainTypes(sigA.dominantChainType, sigB.dominantChainType) ? 0.6 : 0.2;

  // 3. Feedback complexity similarity
  const fbDiff = Math.abs(sigA.feedbackCount - sigB.feedbackCount);
  const fbMax = Math.max(sigA.feedbackCount, sigB.feedbackCount, 1);
  const fbSim = 1 - (fbDiff / fbMax);

  // 4. Cascade depth similarity
  const cdDiff = Math.abs(sigA.cascadeDepth - sigB.cascadeDepth);
  const cdMax = Math.max(sigA.cascadeDepth, sigB.cascadeDepth, 1);
  const cdSim = 1 - (cdDiff / cdMax);

  // 5. Edge type distribution similarity
  const edgeTypesA = computeEdgeTypeDistribution(sigA.edges);
  const edgeTypesB = computeEdgeTypeDistribution(sigB.edges);
  const edgeSim = computeDistributionSimilarity(edgeTypesA, edgeTypesB);

  // 6. Topological similarity (node count ratio)
  const nodeRatio = Math.min(sigA.nodes.length, sigB.nodes.length) /
                    Math.max(sigA.nodes.length, sigB.nodes.length, 1);

  // Weighted combination
  const score = (
    roleSim * 0.30 +
    chainTypeSim * 0.25 +
    fbSim * 0.15 +
    cdSim * 0.10 +
    edgeSim * 0.10 +
    nodeRatio * 0.10
  );

  return Math.min(0.99, Math.round(score * 10000) / 10000);
}

/**
 * Discover the full mechanism from problem text.
 */
export function discoverMechanism(text: string): DiscoveredMechanism {
  const causalLinks = extractCausalLinks(text);
  const causalChains = buildCausalChains(causalLinks);
  const signature = buildMechanismSignature(text);

  // Build natural language summary of the discovered mechanism
  const chainDescriptions = causalChains.slice(0, 3).map(chain => {
    const mediatorStr = chain.mediators.length > 0
      ? ` ➔ ${chain.mediators.join(" ➔ ")}`
      : "";
    const regulatorStr = chain.regulators.length > 0
      ? ` (moderated by ${chain.regulators.join(", ")})`
      : "";
    return `${chain.trigger}${mediatorStr} ➔ ${chain.effect}${regulatorStr} [${chain.chainType}]`;
  });

  const mechanismSummary = causalChains.length > 0
    ? `Identified ${causalChains.length} core causal chain${causalChains.length !== 1 ? "s" : ""}: ${chainDescriptions.join("; ")}. ` +
      `Dominant mechanism archetype is ${signature.dominantChainType} with ${signature.feedbackCount} feedback loop${signature.feedbackCount !== 1 ? "s" : ""} ` +
      `across a causal cascade depth of ${signature.cascadeDepth}.`
    : `Identified ${signature.nodes.length} structural mechanism nodes ` +
      `spanning key functional roles: ${Object.entries(signature.roleProfile).filter(([,v]) => (v as number) > 0).map(([k, v]) => `${k} (×${v})`).join(", ")}.`;

  return {
    inputText: text,
    causalLinks,
    causalChains,
    signature,
    mechanismSummary,
  };
}

/* ── Helpers ── */

function cleanPhrase(raw: string): string {
  if (!raw) return "";

  // Strip punctuation, quotes, brackets
  let cleaned = raw.replace(/[()[\]{}"'“”‘’]/g, " ").trim();

  // Strip leading conjunctions, relative pronouns, prepositions, articles, participles
  const leadingJunkRegex = /^(and\s+|or\s+|but\s+|which\s+|that\s+|where\s+|when\s+|while\s+|because\s+|causing\s+|leading\s+to\s+|resulting\s+in\s+|creating\s+|producing\s+|the\s+|a\s+|an\s+|this\s+|that\s+|these\s+|those\s+|its\s+|their\s+|our\s+|to\s+|in\s+|at\s+|of\s+|for\s+|with\s+|by\s+|from\s+)+/i;
  cleaned = cleaned.replace(leadingJunkRegex, "").trim();

  // Strip trailing conjunctions, prepositions, relative pronouns, punctuation
  const trailingJunkRegex = /(\s+(and|or|but|which|that|where|when|while|to|in|at|of|for|with|by|from|the|a|an|its|their|leading\s+to|resulting\s+in|causing)|[,;:\-–—\.]+)$/i;
  cleaned = cleaned.replace(trailingJunkRegex, "").trim();

  // Prevent slicing words in half: truncate cleanly at word boundary up to ~80 chars
  if (cleaned.length > 80) {
    const lastSpace = cleaned.lastIndexOf(" ", 80);
    cleaned = lastSpace > 15 ? cleaned.substring(0, lastSpace).trim() : cleaned.substring(0, 80).trim();
  }

  // Capitalize first character
  if (cleaned.length > 0) {
    cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }

  return cleaned;
}

function extractMeaningfulTerms(text: string): string[] {
  const stopWords = new Set([
    "the", "and", "for", "are", "but", "not", "you", "all", "can", "had",
    "was", "one", "our", "out", "has", "its", "how", "may", "new", "see",
    "way", "who", "did", "been", "many", "some", "them", "than", "each",
    "this", "that", "with", "from", "have", "will", "what", "about",
    "would", "there", "their", "other", "which", "into", "more", "very",
    "when", "also", "where", "after", "these", "through", "between",
    "problem", "system", "issue", "using", "based",
  ]);

  const words = (text.toLowerCase().match(/\b[a-z]{4,}\b/g) || [])
    .filter(w => !stopWords.has(w));

  const freq: Record<string, number> = {};
  for (const w of words) freq[w] = (freq[w] || 0) + 1;

  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([word]) => word);
}

function areSimilarChainTypes(a: CausalChain["chainType"], b: CausalChain["chainType"]): boolean {
  const families: string[][] = [
    ["positive-feedback", "negative-feedback", "cyclic"],
    ["cascade", "linear"],
    ["buffered", "negative-feedback"],
  ];
  return families.some(f => f.includes(a) && f.includes(b));
}

function computeEdgeTypeDistribution(edges: MechanismEdge[]): Record<string, number> {
  const dist: Record<string, number> = {};
  for (const e of edges) {
    dist[e.type] = (dist[e.type] || 0) + 1;
  }
  // Normalize
  const total = edges.length || 1;
  for (const key of Object.keys(dist)) {
    dist[key] /= total;
  }
  return dist;
}

function computeDistributionSimilarity(a: Record<string, number>, b: Record<string, number>): number {
  const allKeys = new Set([...Object.keys(a), ...Object.keys(b)]);
  if (allKeys.size === 0) return 0.5;

  let sumMin = 0;
  for (const key of allKeys) {
    sumMin += Math.min(a[key] || 0, b[key] || 0);
  }
  return sumMin; // Already normalized since distributions sum to 1
}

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

/* ── Causal Indicator Lexicon (bounded within clause punctuation) ── */

const CAUSAL_INDICATORS: { pattern: RegExp; type: CausalLink["type"]; confidence: number }[] = [
  // Direct causation (word-boundary anchored so words are never sliced mid-token)
  { pattern: /\b([a-z0-9][^.,;!?]{2,60}?)\s+(?:causes?|leads?\s+to|results?\s+in|produces?|generates?|creates?)\s+([a-z0-9][^.,;!?]{2,60}?)(?=$|[.,;!?])/gi, type: "triggers", confidence: 0.9 },
  // Conditional causation
  { pattern: /(?:when|if|as)\s+\b([a-z0-9][^.,;!?]{2,45}?)\s+(?:increases?|rises?|grows?|surges?)[,;]?\s+(?:then\s+)?([a-z0-9][^.,;!?]{2,45}?)\s+(?:also\s+)?(?:increases?|rises?|grows?|worsens?)/gi, type: "amplifies", confidence: 0.85 },
  { pattern: /(?:when|if|as)\s+\b([a-z0-9][^.,;!?]{2,45}?)\s+(?:increases?|rises?|grows?|surges?)[,;]?\s+(?:then\s+)?([a-z0-9][^.,;!?]{2,45}?)\s+(?:decreases?|falls?|drops?|shrinks?|slows?)/gi, type: "inhibits", confidence: 0.85 },
  // Enable / require
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:enables?|allows?|permits?|facilitates?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "enables", confidence: 0.8 },
  // Regulation / control
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:regulates?|controls?|governs?|modulates?|maintains?|balances?|throttles?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "regulates", confidence: 0.85 },
  // Degradation / failure
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:degrades?|damages?|destroys?|disrupts?|undermines?|collapses?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "degrades", confidence: 0.8 },
  // Feedback patterns
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:feeds?\s+back\s+(?:into|to)?|reinforces?|amplifies?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "amplifies", confidence: 0.9 },
  // Trigger patterns
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:triggers?|initiates?|activates?|starts?|sparks?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "triggers", confidence: 0.85 },
  // Inhibition
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:inhibits?|blocks?|prevents?|suppresses?|limits?|caps?|restricts?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "inhibits", confidence: 0.85 },
  // Reduction / decrease
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:reduces?|decreases?|lowers?|diminishes?|lessens?|mitigates?|relieves?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "inhibits", confidence: 0.8 },
  // Increase / amplification
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:increases?|raises?|heightens?|elevates?|boosts?|intensifies?|amplifies?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "amplifies", confidence: 0.8 },
  // Dependency
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:requires?|depends?\s+on|relies?\s+on|needs?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "enables", confidence: 0.75 },
  // Driving force
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:drives?|forces?|compels?|pushes?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "triggers", confidence: 0.85 },
  // Contribution
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:contributes?\s+to|adds?\s+to)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "amplifies", confidence: 0.7 },
  // Exacerbation / worsening
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:worsens?|exacerbates?|aggravates?|compounds?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "amplifies", confidence: 0.85 },
  // Improvement
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:improves?|enhances?|strengthens?|accelerates?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "enables", confidence: 0.8 },
  // Impact / affect
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:affects?|impacts?|influences?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "enables", confidence: 0.65 },
  // Transformation
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:transforms?|converts?|turns?\s+into)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "enables", confidence: 0.75 },
  // Overwhelm / overload / congestion
  { pattern: /\b([a-z0-9][^.,;!?]{2,55}?)\s+(?:overwhelms?|overloads?|saturates?|floods?|strains?|congests?|clogs?)\s+([a-z0-9][^.,;!?]{2,55}?)(?=$|[.,;!?])/gi, type: "degrades", confidence: 0.85 },
];

/* ── Expanded Role Classification Keywords ── */

const ROLE_INDICATORS: Record<MechanismNode["role"], string[]> = {
  regulator: [
    "controller", "regulator", "governor", "thermostat", "valve", "gate", "switch",
    "feedback", "moderator", "triage", "scheduler", "dispatcher", "protocol",
    "policy", "priority", "quota", "throttle", "limiter", "balancer", "overload", "overwhelm",
  ],
  sensor: [
    "sensor", "detector", "monitor", "monitors", "monitoring", "observer", "indicator",
    "meter", "gauge", "receptor", "tracking", "detection", "diagnostic", "inspection",
    "telemetry", "imaging", "drone", "alert",
  ],
  actuator: [
    "actuator", "effector", "motor", "pump", "compressor", "mechanism", "executor",
    "heater", "cooler", "staff", "nurse", "doctor", "driver", "worker", "agent",
    "robot", "server", "reroute",
  ],
  source: [
    "input", "arrival", "arrivals", "arriving", "origin", "generator", "producer", "supplier",
    "emitter", "source", "stimulus", "demand", "patient", "patients", "vehicle", "traffic",
    "packet", "request", "order", "surge", "spike", "load", "debris", "population",
  ],
  buffer: [
    "buffer", "queue", "queues", "cache", "reservoir", "storage", "pool", "accumulator",
    "tank", "inventory", "room", "rooms", "bed", "beds", "waiting", "holding",
    "backlog", "capacity", "parking", "lane", "lanes",
  ],
  conductor: [
    "channel", "pipe", "wire", "pathway", "conduit", "route", "routing", "link",
    "connection", "network", "medium", "flow", "stream", "cascade", "cascading",
    "propagation", "spread", "handoff", "chain", "pipeline", "distribution",
  ],
  processor: [
    "process", "transform", "convert", "compute", "calculate", "filter", "sort",
    "analyze", "metabolize", "treatment", "compile", "synthesis", "assess",
  ],
  sink: [
    "output", "destination", "consumer", "receiver", "discharge", "target", "goal",
    "result", "delay", "delays", "failure", "burnout", "deterioration", "breakdown",
    "loss", "crash", "outage", "deadlock", "exhaustion", "overflow", "congestion", "overheating",
  ],
};

/* ── Chain Type Classifiers ── */

const CHAIN_TYPE_INDICATORS: Record<CausalChain["chainType"], string[]> = {
  "positive-feedback": ["positive feedback", "reinforcing", "amplifying", "exponential growth", "snowball", "vicious cycle", "virtuous cycle"],
  "negative-feedback": ["negative feedback", "stabilizing", "homeostasis", "equilibrium", "damping", "self-correcting", "thermostat"],
  "cascade": ["cascade", "cascading", "domino", "chain reaction", "avalanche", "ripple effect", "contagion", "propagation"],
  "buffered": ["buffer", "capacitor", "reservoir", "damper", "shock absorber", "cache", "accumulator"],
  "linear": ["linear", "sequential", "pipeline", "assembly line", "conveyor", "one-way"],
  "cyclic": ["cycle", "oscillation", "periodic", "rhythm", "alternating", "wave", "rotation"],
};

/* ── Core Functions ── */

const REINFORCING_LOOP_RE =
  /\b(cascade|cascading|feedback|spiral|vicious\s+cycle|snowball|compound\w*|worsen\w*|exacerbat\w*|re-?enter|backpressure|domino|chain\s+reaction|loop)\b/i;

const REGULATING_LOOP_RE =
  /\b(negative\s+feedback|thermostat|homeostasis|self-correct\w*|dampen\w*|stabiliz\w*|regulat\w*|throttle\w*)\b/i;

/**
 * Normalize a clause into a concise, readable mechanism node label.
 */
function normalizeClauseNodeLabel(clause: string): string {
  const cleaned = cleanPhrase(clause)
    .replace(/\b(?:is|are|was|were|get|gets|become|becomes|through\s+the\s+system|across\s+the\s+system|during\s+peak\s+hours)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  // Convert common verb clauses into clean noun-phrase mechanism labels
  if (/\boverwhelmed?\b/i.test(cleaned)) {
    const subj = cleaned.replace(/\b(?:is|are|was|were|get|gets)?\s*overwhelmed?\b/i, "").trim();
    return subj ? `${subj} Overload` : "Capacity Overload";
  }
  if (/\boverloaded?\b/i.test(cleaned)) {
    const subj = cleaned.replace(/\b(?:is|are|was|were|get|gets)?\s*overloaded?\b/i, "").trim();
    return subj ? `${subj} Overload` : "System Overload";
  }
  if (/\bback(?:s|ing)?\s+up\b/i.test(cleaned)) {
    const subj = cleaned
      .replace(/\b(?:queues?\s+)?back(?:s|ing)?\s+up\b/i, "")
      .trim();
    return subj ? `${subj} Queue Backlog` : "Queue Backlog";
  }
  if (/\bcascade[sd]?\b/i.test(cleaned)) {
    const subj = cleaned.replace(/\bcascade[sd]?\b/i, "").trim();
    return subj ? `Cascading ${subj}` : "Cascading Propagation";
  }
  if (/\barrive[sd]?\s+(\w+)/i.test(cleaned)) {
    const m = cleaned.match(/^(.+?)\s+arrive[sd]?\s+(\w+)/i);
    if (m) {
      const actor = cleanPhrase(m[1]).replace(/s$/i, "");
      const adv = m[2].toLowerCase();
      return adv === "unpredictably" || adv === "unexpectedly"
        ? `Unpredictable ${actor} Arrivals`
        : `${actor} Arrivals`;
    }
  }

  return cleanPhrase(cleaned);
}

function inferLinkTypeFromClauses(causeClause: string, effectClause: string): CausalLink["type"] {
  const causeLower = causeClause.toLowerCase();
  const effectLower = effectClause.toLowerCase();

  if (/\b(overwhelm|overload|saturat|congest|degrad|fail|collapse|burnout|deteriorat|back\s+up)\b/.test(effectLower)) {
    return "degrades";
  }
  if (/\b(regulat|control|stabiliz|balanc|dampen|throttl)\b/.test(causeLower)) {
    return "regulates";
  }
  if (/\b(cascade|amplif|worsen|compound|escalat|spread|grow|surge|spike|snowball)\b/.test(`${causeLower} ${effectLower}`)) {
    return "amplifies";
  }
  if (/\b(limit|block|inhibit|prevent|restrict|reduce|delay)\b/.test(causeLower)) {
    return "inhibits";
  }
  return "triggers";
}

/**
 * Extract causal links from natural language text using explicit patterns,
 * clause-level "because" / passive relations, and ordered progression fallback.
 */
export function extractCausalLinks(text: string): CausalLink[] {
  const links: CausalLink[] = [];
  const seen = new Set<string>();

  const pushLink = (link: CausalLink) => {
    const cause = cleanPhrase(link.cause);
    const effect = cleanPhrase(link.effect);
    if (!cause || !effect || cause.length < 2 || effect.length < 2) return;
    if (cause.toLowerCase() === effect.toLowerCase()) return;
    const key = `${cause.toLowerCase()}|${effect.toLowerCase()}|${link.type}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ ...link, cause, effect });
  };

  const sentences = text
    .split(/[.!?;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 5);

  for (const sentence of sentences) {
    // Split on "because"/"since" first so individual cause/effect sub-clauses match cleanly without spanning across "because"
    const subParts = sentence.split(/\s+\b(?:because|since)\b\s+/i).map((s) => s.trim()).filter(Boolean);

    // 1. Explicit causal verb patterns within each clause
    for (const part of subParts) {
      for (const indicator of CAUSAL_INDICATORS) {
        const regex = new RegExp(indicator.pattern.source, indicator.pattern.flags);
        let match;
        while ((match = regex.exec(part)) !== null) {
          // If the cause contains "X and Y", trim to the clean clause
          pushLink({
            cause: match[1],
            effect: match[2] || "",
            type: indicator.type,
            confidence: indicator.confidence,
          });
        }
      }
    }

    // 2. Implicit causal syntax ("due to", "causing", "X because Y")
    const implicitLinks = extractImplicitCausality(sentence);
    for (const link of implicitLinks) {
      pushLink(link);
    }

    // 3. Clause-progression extraction for natural multi-clause descriptions
    //    e.g. "Patients arrive unpredictably, triage is overwhelmed, and delays cascade through the system."
    const subClauses = sentence
      .split(/\s*[,;]+\s*(?:and\s+|then\s+|so\s+)?|\s+\band\s+(?:then\s+)?|\s+\bwhile\s+/i)
      .map((c) => c.trim())
      .filter((c) => c.length > 4 && !/\bbecause\b/i.test(c));

    if (subClauses.length >= 2) {
      const clauseNodes = subClauses.map(normalizeClauseNodeLabel).filter((n) => n.length >= 3);
      for (let i = 0; i < clauseNodes.length - 1; i++) {
        const fromNode = clauseNodes[i];
        const toNode = clauseNodes[i + 1];
        // Avoid duplicating an explicit link covering the exact same endpoints
        const alreadyCovered = links.some(
          (l) =>
            (l.cause.toLowerCase().includes(fromNode.toLowerCase()) ||
              fromNode.toLowerCase().includes(l.cause.toLowerCase())) &&
            (l.effect.toLowerCase().includes(toNode.toLowerCase()) ||
              toNode.toLowerCase().includes(l.effect.toLowerCase()))
        );
        if (!alreadyCovered) {
          pushLink({
            cause: fromNode,
            effect: toNode,
            type: inferLinkTypeFromClauses(subClauses[i], subClauses[i + 1]),
            confidence: 0.78,
          });
        }
      }
    }
  }

  // 4. Detect implicit feedback/cascade loop back to bottleneck when text explicitly describes cascading/spiraling dynamics
  if (links.length >= 2 && (REINFORCING_LOOP_RE.test(text) || REGULATING_LOOP_RE.test(text))) {
    const hasExplicitCycle = links.some((a) =>
      links.some((b) => a.effect.toLowerCase() === b.cause.toLowerCase() && b.effect.toLowerCase() === a.cause.toLowerCase())
    );
    if (!hasExplicitCycle) {
      const lastEffect = links[links.length - 1].effect;
      const bottleneckNode =
        links.find((l) => /\b(overload|triage|queue|backlog|bottleneck|capacity|system)\b/i.test(l.effect))?.effect ||
        links[0].effect;
      if (bottleneckNode && lastEffect.toLowerCase() !== bottleneckNode.toLowerCase()) {
        pushLink({
          cause: lastEffect,
          effect: bottleneckNode,
          type: REGULATING_LOOP_RE.test(text) ? "regulates" : "amplifies",
          confidence: 0.72,
        });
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
    const cause = normalizeClauseNodeLabel(dueToMatch[2]);
    const effect = normalizeClauseNodeLabel(dueToMatch[1]);
    if (cause && effect) {
      links.push({ cause, effect, type: "triggers", confidence: 0.78 });
    }
  }

  // "X because Y" (clause-level causation) → Y triggers X
  const becauseClauseMatch = lower.match(/^([^,;]{4,85}?)\s+(?:because|since)\s+(.{4,95})$/i);
  if (becauseClauseMatch && !/^of\b/i.test(becauseClauseMatch[2])) {
    const effect = normalizeClauseNodeLabel(becauseClauseMatch[1]);
    const causeRaw = becauseClauseMatch[2];
    // If causeRaw itself contains a causal verb like "A create B", link A -> B -> effect
    const innerCauseMatch = causeRaw.match(/^(.+?)\s+(?:creates?|causes?|leads?\s+to|produces?|triggers?)\s+(.+)$/i);
    if (innerCauseMatch) {
      const c1 = normalizeClauseNodeLabel(innerCauseMatch[1]);
      const c2 = normalizeClauseNodeLabel(innerCauseMatch[2]);
      if (c1 && c2) links.push({ cause: c1, effect: c2, type: "triggers", confidence: 0.88 });
      if (c2 && effect) links.push({ cause: c2, effect, type: "triggers", confidence: 0.84 });
    } else {
      const cause = normalizeClauseNodeLabel(causeRaw);
      if (cause && effect) {
        links.push({ cause, effect, type: "triggers", confidence: 0.82 });
      }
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
export function buildCausalChains(links: CausalLink[], fullText: string = ""): CausalChain[] {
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

  // If no clear roots (pure cycle), use highest-confidence causes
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

      // Prefer unvisited target first so the full forward chain is traced before closing a loop
      const unvisitedNext = entry.targets.find((t) => !visited.has(t.node));
      const next = unvisitedNext || entry.targets[0];

      // Detect feedback loops
      if (visited.has(next.node)) {
        hasLoop = true;
        if (next.type === "regulates" || next.type === "inhibits" || next.type === "amplifies") {
          regulators.push(`${current} ↺ ${next.node}`);
        }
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
      const chainType = classifyChainType(path, links, hasLoop, fullText);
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
 * Classify the type of a causal chain using both path topology and mechanism text signals.
 */
function classifyChainType(
  path: string[],
  links: CausalLink[],
  hasLoop: boolean,
  fullText: string = ""
): CausalChain["chainType"] {
  const combinedText = `${path.join(" ")} ${fullText}`.toLowerCase();

  // Check explicit chain type indicators first
  for (const [type, keywords] of Object.entries(CHAIN_TYPE_INDICATORS)) {
    if (keywords.some(kw => combinedText.includes(kw))) {
      return type as CausalChain["chainType"];
    }
  }

  // Infer from graph structure
  if (hasLoop) {
    const hasInhibition = links.some(l =>
      path.includes(l.cause) && (l.type === "inhibits" || l.type === "regulates")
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
export function buildMechanismSignature(
  text: string,
  precomputedLinks?: CausalLink[],
  precomputedChains?: CausalChain[]
): MechanismSignature {
  const links = precomputedLinks ?? extractCausalLinks(text);
  const chains = precomputedChains ?? buildCausalChains(links, text);

  // Compute directional degree counts per normalized node label to inform role classification
  const inDegreeMap = new Map<string, number>();
  const outDegreeMap = new Map<string, number>();
  const labelToId = (label: string) => label.toLowerCase().replace(/\s+/g, "-").substring(0, 40);

  for (const link of links) {
    const fromId = labelToId(link.cause);
    const toId = labelToId(link.effect);
    outDegreeMap.set(fromId, (outDegreeMap.get(fromId) || 0) + 1);
    inDegreeMap.set(toId, (inDegreeMap.get(toId) || 0) + 1);
  }

  // Build nodes with classified roles
  const nodeMap = new Map<string, MechanismNode>();
  const textLower = text.toLowerCase();

  const addNode = (label: string) => {
    const id = labelToId(label);
    if (nodeMap.has(id)) return id;

    const inDeg = inDegreeMap.get(id) || 0;
    const outDeg = outDegreeMap.get(id) || 0;
    const role = classifyRole(label, textLower, inDeg, outDeg);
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

  // Compute feedback count via graph cycle detection + regulating edges + feedback chains
  const feedbackChainCount = chains.filter(
    c => c.chainType === "positive-feedback" || c.chainType === "negative-feedback" || c.chainType === "cyclic"
  ).length;
  const graphCycleCount = countDirectedCycles(edges);
  const regulatorEdgeCount = edges.filter((e) => e.type === "regulates").length;
  const feedbackCount = Math.max(
    feedbackChainCount,
    graphCycleCount,
    regulatorEdgeCount
  );

  // Compute cascade depth (edges in longest extracted causal chain)
  const cascadeDepth = chains.length > 0
    ? Math.max(...chains.map(c => c.mediators.length + 1))
    : 0;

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
 * Classify the functional role of a node based on its label, local context, and graph topology.
 */
function classifyRole(
  label: string,
  context: string,
  inDegree: number = 0,
  outDegree: number = 0
): MechanismNode["role"] {
  const labelLower = label.toLowerCase();

  let bestRole: MechanismNode["role"] | null = null;
  let bestScore = 0;

  for (const [role, keywords] of Object.entries(ROLE_INDICATORS)) {
    let score = 0;
    for (const kw of keywords) {
      if (labelLower.includes(kw)) score += 3;
      const labelPos = context.indexOf(labelLower);
      if (labelPos >= 0) {
        const neighborhood = context.substring(
          Math.max(0, labelPos - 50),
          Math.min(context.length, labelPos + labelLower.length + 50)
        );
        if (neighborhood.includes(kw)) score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRole = role as MechanismNode["role"];
    }
  }

  if (bestRole && bestScore >= 2) {
    return bestRole;
  }

  // Topology-aware tie-breaker when keywords aren't decisive
  if (outDegree > 0 && inDegree === 0) return "source";
  if (inDegree > 0 && outDegree === 0) return "sink";
  if (bestRole) return bestRole;
  return "processor";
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
  const causalChains = buildCausalChains(causalLinks, text);
  const signature = buildMechanismSignature(text, causalLinks, causalChains);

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

function countDirectedCycles(edges: MechanismEdge[]): number {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from)!.push(e.to);
  }

  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  let cycles = 0;

  const dfs = (u: string) => {
    state.set(u, 1);
    for (const v of adj.get(u) || []) {
      const s = state.get(v) || 0;
      if (s === 1) {
        cycles++;
      } else if (s === 0) {
        dfs(v);
      }
    }
    state.set(u, 2);
  };

  for (const node of adj.keys()) {
    if ((state.get(node) || 0) === 0) dfs(node);
  }
  return cycles;
}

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

import type {
  AnalogySuggestion,
  KidFriendlyExplanation,
  VisualDiagramData,
} from "./analogy-engine";
import {
  cleanPaperText,
  cleanPaperTitle,
  extractFirstCompleteSentence,
  summarizeAtBoundary,
} from "./paper-utils";

export interface IntuitiveSlotContext {
  entity?: string;
  bottleneck?: string;
  constraint?: string;
  feedback?: string;
  goal?: string;
  flow?: string;
  referenceProblem?: string;
}

/**
 * Extract the core mechanism sentence(s) cleanly without stray citations or mid-word cuts.
 */
function extractCoreMechanismPhrase(text: string, maxChars: number = 150): string {
  const firstSentence = extractFirstCompleteSentence(text, "adaptive structural regulation");
  return summarizeAtBoundary(firstSentence, maxChars, { preferSentence: true, ellipsis: false });
}

function extractSecondaryMechanismPhrase(text: string, maxChars: number = 140): string {
  const clean = cleanPaperText(text, "");
  if (!clean) return "";
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);
  if (sentences.length < 2) return "";
  return summarizeAtBoundary(sentences[1], maxChars, { preferSentence: true, ellipsis: false });
}

/**
 * Strip trailing terminal punctuation so phrases embed cleanly inside sentences or parentheses.
 */
function stripTrailingPeriod(text: string): string {
  return text.replace(/[.!?]+$/g, "").trim();
}

/**
 * Infer concrete slot names from explicit context or fallback keyElements/problemSummary text.
 */
function resolveSlotContext(
  keyElements: string,
  problemSummary: string,
  slots?: IntuitiveSlotContext
): Required<IntuitiveSlotContext> {
  const parsedElements = cleanPaperText(keyElements, "")
    .split(/[,→]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1 && s.toLowerCase() !== "key system variables");

  const summary = cleanPaperText(problemSummary, "");
  const bottleneck = cleanPaperText(slots?.bottleneck, "") || parsedElements[1] || "capacity congestion";
  const constraint = cleanPaperText(slots?.constraint, "") || parsedElements[2] || "resource limits";
  const rawEntity = cleanPaperText(slots?.entity, "") || parsedElements[0] || "core components";
  const entity =
    rawEntity.toLowerCase() === constraint.toLowerCase() ||
    rawEntity.toLowerCase() === bottleneck.toLowerCase()
      ? "core system units"
      : rawEntity;
  const feedback = cleanPaperText(slots?.feedback, "") || "adaptive feedback signals";
  const goal = cleanPaperText(slots?.goal, "") || (summary ? summarizeAtBoundary(summary, 60) : "stable throughput");
  const flow = cleanPaperText(slots?.flow, "") || `${entity} flow`;
  const referenceProblem = cleanPaperText(slots?.referenceProblem, "");

  return { entity, bottleneck, constraint, feedback, goal, flow, referenceProblem };
}

function splitCleanSentences(text: string): string[] {
  const clean = cleanPaperText(text, "");
  if (!clean) return [];
  return clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8 && !hasCorruptedToken(s));
}

function hasCorruptedToken(sentence: string): boolean {
  const tokens = sentence.split(/\s+/);
  return tokens.some((tok) => {
    const clean = tok.replace(/[^a-zA-Z-]/g, "");
    if (!clean) return false;
    // Catch garbled OCR/concatenation artifacts without false positives on normal long words
    if (/(.)\1\1/i.test(clean)) return true;
    if (/(?:daanalyzeal|big-bitmaps-big|analyzeal)/i.test(clean)) return true;
    if (!clean.includes("-") && clean.length > 26) return true;
    return false;
  });
}

const PROBLEM_SIGNAL_RE =
  /\b(problem|challenge|issue|limit\w*|bottleneck|delay\w*|overload\w*|overwhelm\w*|friction|backlash|wear|fail\w*|risk\w*|unusable|growing|surge\w*|congestion|queue\w*|shortage|deficit|unable|cannot|hard|difficult|cost\w*|waste\w*|slow\w*|inaccura\w*|lack\w*|loss|damage|unstable|instability|cascade|syndrome)\b/i;

const IMPACT_SIGNAL_RE =
  /\b(render|unusable|collapse|fail\w*|cascad\w*|degrad\w*|slow\w*|cost\w*|waste\w*|loss|risk\w*|prevent\w*|limit\w*|burnout|outage|crash\w*|deteriorat\w*|damage|unsafe|impossible|without|runaway|exhaust\w*|overwhelm\w*)\b/i;

const SETUP_STEP_RE =
  /^\s*(?:you\s+\w+|they\s+involve|we\s+(?:propose|present|install|use)|install\b|apart\s+from|this\s+(?:paper|study|work))/i;

function extractTopicFromTitle(shortTitle: string, domain: string): string {
  const forMatch = shortTitle.match(/\bfor\s+(.+)$/i);
  if (forMatch && forMatch[1] && forMatch[1].trim().length >= 4) {
    return forMatch[1].trim();
  }
  const cleaned = shortTitle
    .replace(/^(?:the\s+)?potential\s+of\s+/i, "")
    .replace(/^(?:a|an|the)\s+/i, "")
    .trim();
  return cleaned || `${domain} operations`;
}

function lowerFirst(text: string): string {
  if (!text) return text;
  // Preserve acronyms and mixed-case proper terms like IoT, LEO, Monte Carlo, HVAC, AI
  if (/^(?:[A-Z]{2,}|[A-Z][a-z]*[A-Z]|Monte\b|Kessler\b)/i.test(text)) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/**
 * Derive a clean, logical problem statement from the reference text,
 * or infer the underlying operational challenge when the source field is descriptive prose.
 */
function resolveReferenceProblem(
  problemSentences: string[],
  rawRefProblem: string,
  shortTitle: string,
  coreMechanism: string,
  domain: string
): { whatProblemIs: string; isExplicitProblem: boolean } {
  const explicit = problemSentences.find((s) => PROBLEM_SIGNAL_RE.test(s) && !SETUP_STEP_RE.test(s));
  if (explicit) {
    return {
      whatProblemIs: stripTrailingPeriod(summarizeAtBoundary(explicit, 150, { preferSentence: true })),
      isExplicitProblem: true,
    };
  }

  const topic = extractTopicFromTitle(shortTitle, domain);
  const solLower = coreMechanism.toLowerCase();

  if (/\b(data|monitor|sensor|detect|tracking|real-time|telemetry|imaging)\b/.test(solLower)) {
    return {
      whatProblemIs: `Without continuous visibility in ${domain}, critical changes go unnoticed until manual checks fall behind`,
      isExplicitProblem: false,
    };
  }
  if (/\b(route|routing|schedule|queue|priority|allocat|load|balance|buffer)\b/.test(solLower)) {
    return {
      whatProblemIs: `Unpredictable demand spikes overwhelm fixed capacity and create severe bottlenecks in ${domain}`,
      isExplicitProblem: false,
    };
  }

  return {
    whatProblemIs: `Static methods in ${domain} struggle to keep ${lowerFirst(topic)} balanced as conditions change`,
    isExplicitProblem: false,
  };
}

/**
 * Derive a clear explanation of WHY the reference problem is a problem (consequence/risk),
 * avoiding solution setup steps.
 */
function deriveWhyItIsAProblem(
  problemSentences: string[],
  whatProblemIs: string,
  isExplicitProblem: boolean,
  coreMechanism: string,
  domain: string
): string {
  if (isExplicitProblem) {
    const impactSentence = problemSentences.find(
      (s) =>
        s !== whatProblemIs &&
        !whatProblemIs.includes(stripTrailingPeriod(s)) &&
        IMPACT_SIGNAL_RE.test(s) &&
        !SETUP_STEP_RE.test(s)
    );
    if (impactSentence) {
      return stripTrailingPeriod(summarizeAtBoundary(impactSentence, 150, { preferSentence: true }));
    }

    const impactMatch = whatProblemIs.match(/\b(?:causing|leading to|resulting in|limiting|preventing|creating|making|which)\s+(.+)$/i);
    if (impactMatch && impactMatch[1]) {
      const impact = stripTrailingPeriod(summarizeAtBoundary(impactMatch[1], 130));
      return `Because this leads to ${lowerFirst(impact)}, the ${domain} system cannot run reliably at full capability`;
    }
  }

  const solLower = coreMechanism.toLowerCase();
  if (/\b(yields?|water|irrigat\w*|crops?|waste|resources?|energy|cost)\b/.test(solLower)) {
    return `Acting too late or applying resources blindly wastes capacity, raises costs, and reduces overall ${domain} output`;
  }
  if (/\b(collision|safety|failure|cascade|breakdown|risk|damage)\b/.test(solLower)) {
    return `Small unresolved disruptions compound into chain-reaction failures that put the entire ${domain} system at risk`;
  }

  return `When bottlenecks go unaddressed early, delays and wasted effort spread across the entire ${domain} operation`;
}

/**
 * Dynamically synthesizes a clear, plain-English intuitive explanation focused strictly
 * on the reference analogy: what it is about, what the problem is, why it is a problem,
 * and how it was solved (never mentioning "paper" or the user's problem).
 */
export function generateDynamicELI5(
  domain: string,
  title: string,
  targetSolution: string,
  keyElements: string,
  problemSummary: string,
  slots?: IntuitiveSlotContext
): KidFriendlyExplanation {
  const cleanDomain = cleanPaperText(domain, "Cross-Domain Science");
  const cleanTitle = cleanPaperTitle(title, "Cross-Domain System");
  const shortTitle = summarizeAtBoundary(cleanTitle, 64, { preferSentence: false, ellipsis: false });

  const rawRefProblem = cleanPaperText(slots?.referenceProblem, "");
  const problemSentences = splitCleanSentences(rawRefProblem);
  const coreMechanism = stripTrailingPeriod(extractCoreMechanismPhrase(targetSolution, 155));
  const secondaryMechanism = stripTrailingPeriod(extractSecondaryMechanismPhrase(targetSolution, 145));

  const { whatProblemIs, isExplicitProblem } = resolveReferenceProblem(
    problemSentences,
    rawRefProblem,
    shortTitle,
    coreMechanism,
    cleanDomain
  );
  const whyItIsAProblem = deriveWhyItIsAProblem(
    problemSentences,
    whatProblemIs,
    isExplicitProblem,
    coreMechanism,
    cleanDomain
  );
  const shortProbForTakeaway = stripTrailingPeriod(
    summarizeAtBoundary(whatProblemIs, 130, { preferSentence: true, ellipsis: false })
  );

  const headline = `How ${cleanDomain} Solves "${shortTitle}"`;

  const storyMetaphor =
    `In ${cleanDomain} ("${shortTitle}"), the core challenge is: ${whatProblemIs}. ` +
    `To solve this, the system relies on a clear mechanism: ${coreMechanism}.` +
    (secondaryMechanism ? ` ${secondaryMechanism}.` : "");

  const steps = [
    {
      stepNumber: 1,
      title: `What It Is About`,
      simpleAction: `In ${cleanDomain}, "${shortTitle}" works through a clear mechanism: ${coreMechanism}.`,
      playgroundAnalogy: `Rather than relying on manual guesswork or rigid rules, this ${cleanDomain} approach uses active feedback to keep operations efficient.`,
      icon: "💡",
    },
    {
      stepNumber: 2,
      title: `What the Problem Is`,
      simpleAction: `${whatProblemIs}.`,
      playgroundAnalogy: `Without a way to catch this early, pressure builds at the weakest point faster than the system can respond.`,
      icon: "🔍",
    },
    {
      stepNumber: 3,
      title: `Why It Is a Problem`,
      simpleAction: `${whyItIsAProblem}.`,
      playgroundAnalogy: `That risk is prevented by: ${coreMechanism}.`,
      icon: "⚠️",
    },
  ];

  const keyTakeaway =
    `${cleanDomain} addresses "${shortProbForTakeaway}" through: ${coreMechanism}.`;

  return {
    headline,
    storyMetaphor,
    steps,
    keyTakeaway,
  };
}

function sanitizeExistingELI5(kid: KidFriendlyExplanation): KidFriendlyExplanation {
  return {
    headline: cleanPaperText(kid.headline, "Intuitive Solution Overview"),
    storyMetaphor: cleanPaperText(kid.storyMetaphor, ""),
    steps: (kid.steps || []).map((step, idx) => ({
      stepNumber: step.stepNumber || idx + 1,
      title: cleanPaperText(step.title, `Step ${idx + 1}`),
      simpleAction: cleanPaperText(step.simpleAction, ""),
      playgroundAnalogy: cleanPaperText(step.playgroundAnalogy, ""),
      icon: step.icon || "⚡",
    })),
    keyTakeaway: cleanPaperText(kid.keyTakeaway, ""),
  };
}

function sanitizeExistingDiagram(diagram: VisualDiagramData): VisualDiagramData {
  return {
    title: cleanPaperText(diagram.title, "Cross-Domain Solution Flow"),
    flowDescription: cleanPaperText(diagram.flowDescription, ""),
    nodes: (diagram.nodes || []).map((node, idx) => ({
      ...node,
      id: node.id || `node-${idx + 1}`,
      label: summarizeAtBoundary(cleanPaperText(node.label, `Stage ${idx + 1}`), 44),
      sublabel: summarizeAtBoundary(cleanPaperText(node.sublabel, ""), 44),
      description: cleanPaperText(node.description, node.sublabel || ""),
    })),
  };
}

/**
 * Ensure clean, non-truncated Intuitive View & Visual Diagram content for any analogy,
 * whether produced by the TypeScript engine, Python ML backend, or precomputed fixtures.
 */
export function ensureIntuitiveContent(
  analogy: AnalogySuggestion,
  slots?: IntuitiveSlotContext
): AnalogySuggestion {
  const domain = cleanPaperText(analogy.sourceDomain, "Cross-Domain Science");
  const title = cleanPaperTitle(analogy.sourceSystem, "Research System");
  const rawSolution =
    analogy.targetSolution ||
    analogy.transferableSolutions?.[0] ||
    analogy.explanation ||
    "Adaptive structural optimization";
  const solution = cleanPaperText(rawSolution, "Adaptive structural optimization");

  const mappings = analogy.mappings || [];
  const firstMapping = mappings[0];
  const mappingsSummary =
    mappings.length > 0
      ? mappings
        .slice(0, 3)
        .map((m) => `${cleanPaperText(m.targetNode)} → ${cleanPaperText(m.sourceNode)}`)
        .join(", ")
      : "core system elements";

  const ctx = resolveSlotContext(
    mappings.map((m) => cleanPaperText(m.targetNode)).join(", "),
    analogy.explanation || "",
    {
      ...slots,
      referenceProblem: slots?.referenceProblem || analogy.targetProblem,
    }
  );

  const kidFriendlyExplanation = analogy.kidFriendlyExplanation?.steps?.length
    ? sanitizeExistingELI5(analogy.kidFriendlyExplanation)
    : generateDynamicELI5(domain, title, solution, mappingsSummary, analogy.explanation || "", ctx);

  const shortTitle = summarizeAtBoundary(title, 44);
  const shortSolution = extractCoreMechanismPhrase(solution, 96);
  const shortBridgeSummary = summarizeAtBoundary(mappingsSummary, 48);

  const visualDiagramData: VisualDiagramData = analogy.visualDiagramData?.nodes?.length
    ? sanitizeExistingDiagram(analogy.visualDiagramData)
    : {
      title: `Solution Bridge: ${domain} → Target System`,
      flowDescription: `${ctx.entity} (${ctx.bottleneck}) → ${domain} Mechanism → Adapted Solution`,
      nodes: [
        {
          id: "node-1",
          label: summarizeAtBoundary(cleanPaperText(firstMapping?.targetNode, ctx.entity), 36),
          sublabel: summarizeAtBoundary(ctx.bottleneck, 38),
          type: "source",
          icon: "🔍",
          color: "var(--accent-cyan)",
          description: `Target bottleneck involving ${cleanPaperText(firstMapping?.targetNode, ctx.entity)} under ${ctx.constraint}.`,
        },
        {
          id: "node-2",
          label: `${domain} Mechanism`,
          sublabel: summarizeAtBoundary(cleanPaperText(firstMapping?.sourceNode, shortTitle), 38),
          type: "buffer",
          icon: "⚡",
          color: "var(--accent-purple)",
          description: `${domain} principle from "${shortTitle}": ${cleanPaperText(firstMapping?.reason, shortSolution)}`,
        },
        {
          id: "node-3",
          label: "Structural Mapping",
          sublabel: shortBridgeSummary,
          type: "controller",
          icon: "🌉",
          color: "var(--accent-amber)",
          description: `Maps ${domain}'s control logic onto your system's ${ctx.constraint} while preserving structural invariants.`,
        },
        {
          id: "node-4",
          label: "Adapted Solution",
          sublabel: summarizeAtBoundary(shortSolution, 38),
          type: "target",
          icon: "💡",
          color: "var(--accent-green)",
          description: `Actionable transfer: ${shortSolution}`,
        },
      ],
    };

  return {
    ...analogy,
    sourceDomain: domain,
    sourceSystem: title,
    kidFriendlyExplanation,
    visualDiagramData,
  };
}

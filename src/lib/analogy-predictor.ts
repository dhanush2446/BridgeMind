/* ══════════════════════════════════════════════════════════════
   UNDISCOVERED ANALOGY PREDICTOR
   
   Uses structural gap analysis to predict cross-domain
   connections that nobody has made yet. Treats the existing
   domain×pattern matrix as sparse and predicts missing entries
   to surface high-potential novel bridges.
   
   Core idea:
   If Domain A and Domain B share many structural patterns but
   have ZERO existing analogies between them, there's a high
   probability of undiscovered transferable mechanisms.
   
   Algorithm:
   1. Build the domain×pattern co-occurrence matrix from DB
   2. Compute pairwise structural similarity (cosine)
   3. Check which pairs lack direct analogies
   4. Score: undiscovered_potential = structural_sim × domain_distance × (1 - existing_ratio)
   5. For top predictions, suggest specific mechanism transfers
   ══════════════════════════════════════════════════════════════ */

import { getDb } from "./db";
import { cleanPaperText, cleanPaperTitle, extractPlainMechanismSentence, summarizeAtBoundary } from "./paper-utils";

export interface PredictionContext {
  queryDomain?: string;
  abstractPattern?: string;
  entity?: string;
  bottleneck?: string;
  constraint?: string;
}

/* ── Types ── */

export interface PredictedBridge {
  id: string;
  domainA: string;
  domainB: string;
  structuralSimilarity: number;      // How structurally similar the domains are
  domainDistance: number;             // How conceptually far apart they are
  existingConnectionStrength: number; // How many analogies already exist (0 = none)
  noveltyScore: number;              // Final prediction score
  confidence: number;                // How confident we are in this prediction
  sharedPatterns: string[];          // Patterns both domains exhibit
  uniquePatternsA: string[];         // Patterns only in A (transfer candidates A→B)
  uniquePatternsB: string[];         // Patterns only in B (transfer candidates B→A)
  suggestedMechanismTransfer: string; // Natural language description of the prediction
  potentialImpact: "breakthrough" | "significant" | "incremental" | "speculative";
}

export interface MatrixCompletionResult {
  domains: string[];
  existingMatrix: number[][];         // Current cosine similarity matrix
  predictedMatrix: number[][];        // Completed matrix with predicted values
  topPredictions: PredictedBridge[];
  stats: {
    totalDomains: number;
    totalPatterns: number;
    totalPapers: number;
    sparsity: number;                 // % of matrix cells that are zero/near-zero
    predictionsGenerated: number;
  };
}

/* ── Domain Distance Map (conceptual distance between fields) ── */

const DOMAIN_CONCEPTUAL_GROUPS: Record<string, number> = {
  "Healthcare": 1, "Medicine": 1, "Epidemiology": 1,
  "Computer Science": 2, "Networking": 2, "Cybersecurity": 2,
  "Biology": 3, "Ecology": 3, "Biomimicry": 3,
  "Aviation": 4, "Aerospace Engineering": 4,
  "Economics & Finance": 5, "Urban Planning": 5, "Logistics": 5,
  "Neuroscience": 6, "Cybernetics": 6,
  "Energy Systems": 7, "Chemical Engineering": 7,
  "Marine Hydrodynamics": 8,
  "Nanotechnology": 9, "Materials Science": 9,
  "Robotics & Autonomous Swarms": 10,
  "Quantum Computing": 11,
  "Architecture": 12,
  "Mechanical Engineering": 13,
};

function getDomainDistance(domA: string, domB: string): number {
  if (domA === domB) return 0;
  const groupA = DOMAIN_CONCEPTUAL_GROUPS[domA] || 99;
  const groupB = DOMAIN_CONCEPTUAL_GROUPS[domB] || 99;
  if (groupA === groupB) return 0.15;
  if (groupA === 99 || groupB === 99) return 0.7;

  // Normalized distance based on group difference
  const diff = Math.abs(groupA - groupB);
  return Math.min(1.0, 0.2 + diff * 0.08);
}

/* ── Impact Classification ── */

function classifyImpact(
  noveltyScore: number,
  domainDistance: number,
  sharedPatterns: number
): PredictedBridge["potentialImpact"] {
  if (noveltyScore > 0.75 && domainDistance > 0.6 && sharedPatterns >= 2) return "breakthrough";
  if (noveltyScore > 0.55 && domainDistance > 0.4) return "significant";
  if (noveltyScore > 0.35) return "incremental";
  return "speculative";
}

/* ── Core Functions ── */

/**
 * Build the domain×pattern co-occurrence matrix from the database.
 */
function buildCoOccurrenceMatrix(): {
  domains: string[];
  patterns: string[];
  matrix: number[][];          // domains × patterns count matrix
  domainPaperCounts: Record<string, number>;
} {
  const db = getDb();

  // Get all domains with >= 2 papers
  const domainRows: any[] = db.prepare(`
    SELECT domain, COUNT(*) as count
    FROM case_studies
    WHERE domain IS NOT NULL
    GROUP BY domain
    HAVING count >= 2
    ORDER BY count DESC
  `).all();

  const domains = domainRows.map(r => r.domain);
  const domainPaperCounts: Record<string, number> = {};
  domainRows.forEach(r => { domainPaperCounts[r.domain] = r.count; });

  // Get all patterns
  const patternRows: any[] = db.prepare(`
    SELECT DISTINCT abstract_pattern
    FROM case_studies
    WHERE abstract_pattern IS NOT NULL
  `).all();
  const patterns = patternRows.map(r => r.abstract_pattern);

  // Build co-occurrence matrix
  const matrix: number[][] = [];
  for (const domain of domains) {
    const row: number[] = new Array(patterns.length).fill(0);
    const counts: any[] = db.prepare(`
      SELECT abstract_pattern, COUNT(*) as c
      FROM case_studies
      WHERE domain = ? AND abstract_pattern IS NOT NULL
      GROUP BY abstract_pattern
    `).all(domain);

    for (const c of counts) {
      const patIdx = patterns.indexOf(c.abstract_pattern);
      if (patIdx >= 0) row[patIdx] = c.c;
    }
    matrix.push(row);
  }

  return { domains, patterns, matrix, domainPaperCounts };
}

/**
 * Compute cosine similarity between two vectors.
 */
function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Count existing analogies between two domains.
 */
function countExistingAnalogies(domA: string, domB: string): number {
  try {
    const db = getDb();
    const row: any = db.prepare(`
      SELECT COUNT(*) as c FROM cross_domain_analogies
      WHERE (source_domain = ? AND target_domain = ?)
         OR (source_domain = ? AND target_domain = ?)
    `).get(domA, domB, domB, domA);
    return row?.c || 0;
  } catch {
    return 0;
  }
}

/**
 * Fetch a concise, plain-English mechanism example from the DB for a domain & target pattern.
 */
function getDomainMechanismExample(
  domain: string,
  preferredPatterns: string[]
): { title: string; mechanism: string } | null {
  try {
    const db = getDb();
    for (const pat of preferredPatterns.filter(Boolean)) {
      const row: any = db.prepare(`
        SELECT title, solution FROM case_studies
        WHERE domain = ? AND abstract_pattern = ? AND solution IS NOT NULL AND length(solution) > 25
        ORDER BY RANDOM()
        LIMIT 1
      `).get(domain, pat);
      if (row) {
        return {
          title: cleanPaperTitle(row.title),
          mechanism: extractPlainMechanismSentence(row.solution, row.title, 115),
        };
      }
    }

    const fallback: any = db.prepare(`
      SELECT title, solution FROM case_studies
      WHERE domain = ? AND solution IS NOT NULL AND length(solution) > 25
      ORDER BY RANDOM()
      LIMIT 1
    `).get(domain);
    if (fallback) {
      return {
        title: cleanPaperTitle(fallback.title),
        mechanism: extractPlainMechanismSentence(fallback.solution, fallback.title, 115),
      };
    }
  } catch {
    // Ignore DB lookup issues and fall back cleanly
  }
  return null;
}

/**
 * Predict novel bridges between domains, optionally tailored to an analyzed problem.
 */
export function predictNovelBridges(
  topN = 15,
  minNovelty = 0.2,
  context?: PredictionContext
): PredictedBridge[] {
  const { domains, patterns, matrix, domainPaperCounts } = buildCoOccurrenceMatrix();
  const n = domains.length;

  if (n < 2) return [];

  const targetPattern = context?.abstractPattern?.trim() || "";
  const targetDomainLower = context?.queryDomain?.trim().toLowerCase() || "";
  const patternKeywords = targetPattern
    .toLowerCase()
    .split(/[\s&]+/)
    .filter((w) => w.length > 3);

  const scoredCandidates: {
    i: number;
    j: number;
    domA: string;
    domB: string;
    structSim: number;
    domDist: number;
    existingCount: number;
    existingRatio: number;
    noveltyScore: number;
    confidence: number;
    sharedPatterns: string[];
    uniqueA: string[];
    uniqueB: string[];
    relevanceScore: number;
  }[] = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const domA = domains[i];
      const domB = domains[j];

      const structSim = cosineSimilarity(matrix[i], matrix[j]);
      const domDist = getDomainDistance(domA, domB);

      const existingCount = countExistingAnalogies(domA, domB);
      const maxExpected = Math.min(domainPaperCounts[domA] || 1, domainPaperCounts[domB] || 1);
      const existingRatio = Math.min(1.0, existingCount / Math.max(maxExpected * 0.1, 1));

      const sharedPatterns: string[] = [];
      const uniqueA: string[] = [];
      const uniqueB: string[] = [];

      for (let p = 0; p < patterns.length; p++) {
        const inA = matrix[i][p] > 0;
        const inB = matrix[j][p] > 0;
        if (inA && inB) sharedPatterns.push(patterns[p]);
        else if (inA && !inB) uniqueA.push(patterns[p]);
        else if (!inA && inB) uniqueB.push(patterns[p]);
      }

      // Order shared patterns so ones matching the analyzed problem appear first
      if (targetPattern) {
        sharedPatterns.sort((a, b) => {
          const scoreA = a === targetPattern ? 2 : patternKeywords.some((k) => a.toLowerCase().includes(k)) ? 1 : 0;
          const scoreB = b === targetPattern ? 2 : patternKeywords.some((k) => b.toLowerCase().includes(k)) ? 1 : 0;
          return scoreB - scoreA;
        });
      }

      const rawNovelty = structSim * Math.pow(Math.max(domDist, 0.1), 1.2) * (1 - existingRatio);
      const noveltyScore = Math.min(0.98, Math.round(rawNovelty * 10000) / 10000);
      if (noveltyScore < minNovelty) continue;

      const dataQuality = Math.min(1.0, (
        (domainPaperCounts[domA] || 0) + (domainPaperCounts[domB] || 0)
      ) / 100);
      const confidence = Math.min(0.95, Math.round(
        (structSim * 0.4 + dataQuality * 0.3 + (sharedPatterns.length > 0 ? 0.3 : 0.1))
        * 10000
      ) / 10000);

      // Problem-relevance weighting when invoked from /analyze
      let relevanceBonus = 0;
      if (targetDomainLower && targetDomainLower !== "general") {
        if (domA.toLowerCase() === targetDomainLower || domB.toLowerCase() === targetDomainLower) {
          relevanceBonus += 0.35;
        }
      }
      if (targetPattern) {
        const allPat = [...sharedPatterns, ...uniqueA, ...uniqueB];
        if (sharedPatterns.includes(targetPattern)) relevanceBonus += 0.30;
        else if (allPat.some((p) => p === targetPattern)) relevanceBonus += 0.18;
        else if (allPat.some((p) => patternKeywords.some((k) => p.toLowerCase().includes(k)))) relevanceBonus += 0.10;
      }

      scoredCandidates.push({
        i,
        j,
        domA,
        domB,
        structSim,
        domDist,
        existingCount,
        existingRatio,
        noveltyScore,
        confidence,
        sharedPatterns,
        uniqueA,
        uniqueB,
        relevanceScore: noveltyScore + relevanceBonus,
      });
    }
  }

  scoredCandidates.sort((a, b) => b.relevanceScore - a.relevanceScore);

  return scoredCandidates.slice(0, topN).map((c, idx) => ({
    id: `pred-${c.i}-${c.j}`,
    domainA: c.domA,
    domainB: c.domB,
    structuralSimilarity: Math.round(c.structSim * 10000) / 10000,
    domainDistance: Math.round(c.domDist * 10000) / 10000,
    existingConnectionStrength: c.existingRatio,
    noveltyScore: c.noveltyScore,
    confidence: c.confidence,
    sharedPatterns: c.sharedPatterns.slice(0, 5),
    uniquePatternsA: c.uniqueA.slice(0, 3),
    uniquePatternsB: c.uniqueB.slice(0, 3),
    suggestedMechanismTransfer: generateTransferSuggestion(
      c.domA,
      c.domB,
      c.sharedPatterns,
      c.uniqueA,
      c.uniqueB,
      c.existingCount,
      idx,
      context
    ),
    potentialImpact: classifyImpact(c.noveltyScore, c.domDist, c.sharedPatterns.length),
  }));
}

/**
 * Generate a distinct, problem-grounded transfer prediction backed by real DB mechanisms.
 */
function generateTransferSuggestion(
  domA: string,
  domB: string,
  shared: string[],
  uniqueA: string[],
  uniqueB: string[],
  existingCount: number,
  cardIdx: number,
  context?: PredictionContext
): string {
  const focusPattern =
    (context?.abstractPattern && shared.includes(context.abstractPattern)
      ? context.abstractPattern
      : shared[0]) || "shared bottleneck dynamics";

  const exA = getDomainMechanismExample(domA, [focusPattern, ...uniqueA]);
  const exB = getDomainMechanismExample(domB, [focusPattern, ...uniqueB]);

  const gapNote =
    existingCount === 0
      ? "no direct analogies exist between these fields yet"
      : `only ${existingCount} existing cross-domain link${existingCount > 1 ? "s" : ""} exist`;

  const targetBottleneck = context?.bottleneck ? context.bottleneck.toLowerCase() : "";
  const targetEntity = context?.entity ? context.entity.toLowerCase() : "";

  const mechA = exA
    ? summarizeAtBoundary(exA.mechanism.replace(/[.!?]+$/g, ""), 125, { preferSentence: true })
    : `${domA}'s ${uniqueA[0] || focusPattern} methods`;
  const mechB = exB
    ? summarizeAtBoundary(exB.mechanism.replace(/[.!?]+$/g, ""), 125, { preferSentence: true })
    : `${domB}'s ${uniqueB[0] || focusPattern} methods`;

  // Rotate natural phrasing across cards so each prediction reads distinctly
  const style = cardIdx % 3;
  if (style === 0) {
    return (
      `Both ${domA} and ${domB} address "${focusPattern}", even though ${gapNote}. ` +
      `${domA} achieves this via ${mechA}, while ${domB} uses ${mechB}.` +
      (targetBottleneck
        ? ` For ${targetEntity || "your workflow"}, combining these two approaches offers a fresh way to ease ${targetBottleneck}.`
        : ` Combining them creates an untested cross-domain transfer path.`)
    );
  }

  if (style === 1) {
    return (
      `Untapped overlap around "${focusPattern}" (${gapNote}): ` +
      `${domA} brings "${mechA}", which complements ${domB}'s "${mechB}".` +
      (targetBottleneck
        ? ` Adapting ${domA}'s rule with ${domB}'s safeguards can directly reduce ${targetBottleneck}.`
        : ` Cross-applying these mechanisms bridges a gap neither field has explored together.`)
    );
  }

  return (
    `In ${domA}, teams handle "${uniqueA[0] || focusPattern}" through ${mechA}; ` +
    `meanwhile, ${domB} addresses "${uniqueB[0] || focusPattern}" via ${mechB}. ` +
    `Because ${gapNote}, transferring solutions between ${domA} and ${domB} is especially promising` +
    (targetBottleneck ? ` for relieving ${targetBottleneck}.` : `.`)
  );
}

/**
 * Run full matrix completion and return predictions + stats.
 */
export function runMatrixCompletion(): MatrixCompletionResult {
  const { domains, patterns, matrix, domainPaperCounts } = buildCoOccurrenceMatrix();
  const n = domains.length;

  // Compute existing similarity matrix
  const existingMatrix: number[][] = [];
  for (let i = 0; i < n; i++) {
    const row: number[] = [];
    for (let j = 0; j < n; j++) {
      row.push(i === j ? 1.0 : cosineSimilarity(matrix[i], matrix[j]));
    }
    existingMatrix.push(row);
  }

  // Matrix completion: predict missing values
  // Simple approach: for each zero cell, predict using weighted average of neighbors
  const predictedMatrix = existingMatrix.map(row => [...row]);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      if (existingMatrix[i][j] < 0.01) {
        // Predict using transitive similarity: sim(A,C) ≈ Σ sim(A,k)×sim(k,C) / Σ sim(A,k)
        let weightedSum = 0;
        let weightTotal = 0;
        for (let k = 0; k < n; k++) {
          if (k === i || k === j) continue;
          const wA = existingMatrix[i][k];
          const wB = existingMatrix[k][j];
          if (wA > 0.1 && wB > 0.1) {
            weightedSum += wA * wB;
            weightTotal += wA;
          }
        }
        predictedMatrix[i][j] = weightTotal > 0
          ? Math.min(0.95, weightedSum / weightTotal)
          : 0;
      }
    }
  }

  // Count sparsity
  let zeroCount = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j && existingMatrix[i][j] < 0.05) zeroCount++;
    }
  }
  const totalCells = n * (n - 1);
  const sparsity = totalCells > 0 ? Math.round((zeroCount / totalCells) * 100) : 0;

  // Get predictions
  const topPredictions = predictNovelBridges(15, 0.15);

  // Total papers
  let totalPapers = 0;
  for (const count of Object.values(domainPaperCounts)) totalPapers += count;

  return {
    domains,
    existingMatrix,
    predictedMatrix,
    topPredictions,
    stats: {
      totalDomains: n,
      totalPatterns: patterns.length,
      totalPapers,
      sparsity,
      predictionsGenerated: topPredictions.length,
    },
  };
}

/**
 * Get predictions relevant to a specific domain and optional problem context.
 */
export function getPredictionsForDomain(
  domain: string,
  topN = 6,
  context?: PredictionContext
): PredictedBridge[] {
  const effectiveContext: PredictionContext = {
    ...context,
    queryDomain: context?.queryDomain || domain,
  };
  const allPredictions = predictNovelBridges(80, 0.08, effectiveContext);
  const domLower = (domain || "").toLowerCase();
  const targetPattern = (context?.abstractPattern || "").toLowerCase();

  const matched = allPredictions
    .filter((p) => {
      const domHit =
        domLower &&
        domLower !== "general" &&
        (p.domainA.toLowerCase() === domLower ||
          p.domainB.toLowerCase() === domLower ||
          p.domainA.toLowerCase().includes(domLower) ||
          p.domainB.toLowerCase().includes(domLower));
      const patHit =
        targetPattern &&
        p.sharedPatterns.some((sp) => sp.toLowerCase() === targetPattern);
      return domHit || patHit;
    })
    .slice(0, topN);

  if (matched.length >= topN) return matched;

  const seenIds = new Set(matched.map((m) => m.id));
  for (const pred of allPredictions) {
    if (matched.length >= topN) break;
    if (!seenIds.has(pred.id)) {
      seenIds.add(pred.id);
      matched.push(pred);
    }
  }

  return matched;
}

/**
 * Get predictions relevant to a specific pattern.
 */
export function getPredictionsForPattern(pattern: string, topN = 5): PredictedBridge[] {
  const allPredictions = predictNovelBridges(50, 0.1);
  return allPredictions
    .filter(p => p.sharedPatterns.includes(pattern) ||
                 p.uniquePatternsA.includes(pattern) ||
                 p.uniquePatternsB.includes(pattern))
    .slice(0, topN);
}

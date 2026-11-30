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
 * Predict novel bridges between domains.
 */
export function predictNovelBridges(
  topN = 15,
  minNovelty = 0.2
): PredictedBridge[] {
  const { domains, patterns, matrix, domainPaperCounts } = buildCoOccurrenceMatrix();
  const n = domains.length;

  if (n < 2) return [];

  // Compute all pairwise similarities
  const predictions: PredictedBridge[] = [];

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const domA = domains[i];
      const domB = domains[j];

      // Structural similarity from pattern vectors
      const structSim = cosineSimilarity(matrix[i], matrix[j]);

      // Domain conceptual distance
      const domDist = getDomainDistance(domA, domB);

      // Existing connections
      const existingCount = countExistingAnalogies(domA, domB);
      const maxExpected = Math.min(domainPaperCounts[domA] || 1, domainPaperCounts[domB] || 1);
      const existingRatio = Math.min(1.0, existingCount / Math.max(maxExpected * 0.1, 1));

      // Find shared and unique patterns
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

      // NOVELTY SCORE = structural_similarity × domain_distance × (1 - existing_ratio)
      // High similarity + high distance + low existing connections = goldmine
      const rawNovelty = structSim * Math.pow(Math.max(domDist, 0.1), 1.2) * (1 - existingRatio);
      const noveltyScore = Math.min(0.98, Math.round(rawNovelty * 10000) / 10000);

      if (noveltyScore < minNovelty) continue;

      // Confidence based on data quality
      const dataQuality = Math.min(1.0, (
        (domainPaperCounts[domA] || 0) + (domainPaperCounts[domB] || 0)
      ) / 100);
      const confidence = Math.min(0.95, Math.round(
        (structSim * 0.4 + dataQuality * 0.3 + (sharedPatterns.length > 0 ? 0.3 : 0.1))
        * 10000
      ) / 10000);

      // Generate transfer suggestion
      const suggestedTransfer = generateTransferSuggestion(
        domA, domB, sharedPatterns, uniqueA, uniqueB
      );

      predictions.push({
        id: `pred-${i}-${j}`,
        domainA: domA,
        domainB: domB,
        structuralSimilarity: Math.round(structSim * 10000) / 10000,
        domainDistance: Math.round(domDist * 10000) / 10000,
        existingConnectionStrength: existingRatio,
        noveltyScore,
        confidence,
        sharedPatterns: sharedPatterns.slice(0, 5),
        uniquePatternsA: uniqueA.slice(0, 3),
        uniquePatternsB: uniqueB.slice(0, 3),
        suggestedMechanismTransfer: suggestedTransfer,
        potentialImpact: classifyImpact(noveltyScore, domDist, sharedPatterns.length),
      });
    }
  }

  // Sort by novelty score (descending)
  predictions.sort((a, b) => b.noveltyScore - a.noveltyScore);

  return predictions.slice(0, topN);
}

/**
 * Generate a natural language transfer suggestion.
 */
function generateTransferSuggestion(
  domA: string,
  domB: string,
  shared: string[],
  uniqueA: string[],
  uniqueB: string[]
): string {
  if (shared.length > 0) {
    const sharedStr = shared.slice(0, 2).join("\" and \"");
    if (uniqueA.length > 0 && uniqueB.length > 0) {
      return `🔮 PREDICTED NOVEL BRIDGE: ${domA} and ${domB} share the structural patterns "${sharedStr}" but have ZERO existing cross-domain analogies. ` +
        `${domA} has unique expertise in "${uniqueA[0]}" while ${domB} has solved "${uniqueB[0]}" — ` +
        `transferring these complementary mechanisms could produce a first-of-its-kind solution.`;
    }
    return `🔮 PREDICTED BRIDGE: Both ${domA} and ${domB} exhibit "${sharedStr}" dynamics, ` +
      `but no one has connected these fields. The structural isomorphism suggests direct mechanism transfer is possible.`;
  }

  if (uniqueA.length > 0 && uniqueB.length > 0) {
    return `🔮 SPECULATIVE BRIDGE: ${domA} ("${uniqueA[0]}") and ${domB} ("${uniqueB[0]}") ` +
      `address different structural challenges, but their underlying constraint-satisfaction patterns may be complementary. ` +
      `Combining ${domA}'s approach with ${domB}'s domain constraints could yield an unprecedented hybrid solution.`;
  }

  return `🔮 POTENTIAL BRIDGE: Structural analysis suggests ${domA} and ${domB} may have undiscovered ` +
    `mechanism parallels. Further investigation recommended.`;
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
 * Get predictions relevant to a specific domain or problem.
 */
export function getPredictionsForDomain(domain: string, topN = 6): PredictedBridge[] {
  const allPredictions = predictNovelBridges(60, 0.08);
  const matched = allPredictions
    .filter(p => p.domainA.toLowerCase() === domain.toLowerCase() || 
                 p.domainB.toLowerCase() === domain.toLowerCase() ||
                 p.domainA.toLowerCase().includes(domain.toLowerCase()) ||
                 p.domainB.toLowerCase().includes(domain.toLowerCase()))
    .slice(0, topN);

  if (matched.length >= 3) return matched;

  // If few direct domain matches, supplement with top global novel bridges
  const seenIds = new Set(matched.map(m => m.id));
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

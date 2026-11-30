import { NextResponse } from "next/server";
import { getAllPatterns, searchPatterns } from "@/lib/analogy-engine";
import { getDb } from "@/lib/db";
import type { StructuralPattern } from "@/lib/seed-data";

/**
 * Merge seed patterns with real patterns discovered in the DB.
 */
function getDbPatterns(): StructuralPattern[] {
  try {
    const db = getDb();

    // Get distinct abstract patterns with domain counts and example papers
    const rows: any[] = db.prepare(`
      SELECT
        abstract_pattern,
        COUNT(*) as paper_count,
        COUNT(DISTINCT domain) as domain_count,
        GROUP_CONCAT(DISTINCT domain) as domains
      FROM case_studies
      WHERE abstract_pattern IS NOT NULL AND abstract_pattern != ''
      GROUP BY abstract_pattern
      HAVING paper_count >= 2
      ORDER BY domain_count DESC, paper_count DESC
    `).all();

    return rows.map((row, i) => {
      const domains = (row.domains || "").split(",").filter(Boolean);

      // Get example papers for this pattern
      const examples: any[] = db.prepare(`
        SELECT title, domain, problem, solution
        FROM case_studies
        WHERE abstract_pattern = ?
        ORDER BY RANDOM()
        LIMIT 5
      `).all(row.abstract_pattern);

      // Get solutions
      const solutions: string[] = examples
        .map((e: any) => e.solution)
        .filter(Boolean)
        .slice(0, 5);

      return {
        id: `db-pat-${i + 100}`,
        number: 100 + i,
        name: row.abstract_pattern,
        abstractDescription: `A structural pattern found across ${row.domain_count} domains with ${row.paper_count} published papers. Domains: ${domains.slice(0, 5).join(", ")}.`,
        structuralElements: domains.slice(0, 8),
        domainCount: row.domain_count,
        examples: examples.map((ex: any) => ({
          domain: ex.domain || "General",
          problem: ex.title || ex.problem || "Research paper",
          solution: ex.solution || "See paper for details",
          outcome: `Part of ${row.abstract_pattern} pattern cluster`,
        })),
        commonSolutions: solutions,
        commonFailures: ["Scale mismatch in cross-domain transfer", "Hidden assumptions in source domain"],
        relatedPatterns: [],
      } satisfies StructuralPattern;
    });
  } catch (err) {
    console.warn("[patterns] DB query failed:", err);
    return [];
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q");

  if (query) {
    const results = searchPatterns(query);
    return NextResponse.json(results);
  }

  // Merge seed patterns with DB patterns, deduplicating by name
  const seedPatterns = getAllPatterns();
  const dbPatterns = getDbPatterns();

  const seenNames = new Set(seedPatterns.map(p => p.name.toLowerCase()));
  const merged = [
    ...seedPatterns,
    ...dbPatterns.filter(p => !seenNames.has(p.name.toLowerCase())),
  ];

  return NextResponse.json(merged);
}

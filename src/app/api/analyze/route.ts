import { NextRequest, NextResponse } from "next/server";
import { analyzeProblem } from "@/lib/analogy-engine";
import { discoverMechanism } from "@/lib/mechanism-discovery";
import { completeStructure } from "@/lib/structural-completion";
import { getPredictionsForDomain } from "@/lib/analogy-predictor";
import { getWikiMechanismForTopic } from "@/lib/wikipedia-engine";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { problem } = body;

    if (!problem || typeof problem !== "string" || problem.trim().length === 0) {
      return NextResponse.json(
        { error: "Please provide a problem description." },
        { status: 400 }
      );
    }

    const trimmedProblem = problem.trim();

    let baseAnalysis: any = null;
    let mlPowered = false;

    // Try calling Python ML Backend (FastAPI on port 8000) with SHORT timeout
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000); // 3s max

      const pyResponse = await fetch("http://localhost:8000/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problem: trimmedProblem }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (pyResponse.ok) {
        baseAnalysis = await pyResponse.json();
        mlPowered = true;
      }
    } catch (pyError) {
      console.warn("[API Route] Python ML Backend offline or timed out. Using TypeScript Engine.");
    }

    // If Python backend didn't respond, use TypeScript engine
    if (!baseAnalysis) {
      baseAnalysis = await analyzeProblem(trimmedProblem);
    }

    // ── ALWAYS run V2 engines on top of any backend result ──
    // This ensures mechanism discovery, structural completion, predictions,
    // and Wikipedia enrichment are always present in the response.

    // 1. Mechanism Discovery
    if (!baseAnalysis.discoveredMechanism) {
      try {
        baseAnalysis.discoveredMechanism = discoverMechanism(trimmedProblem);
      } catch (err) {
        console.warn("[API Route] Mechanism discovery failed:", err);
      }
    }

    // 2. Structural Completion
    if (!baseAnalysis.structuralCompletion && baseAnalysis.structure) {
      try {
        baseAnalysis.structuralCompletion = completeStructure(baseAnalysis.structure);
      } catch (err) {
        console.warn("[API Route] Structural completion failed:", err);
      }
    }

    // 3. Predicted Bridges
    if (!baseAnalysis.predictedBridges) {
      try {
        const queryDomain = baseAnalysis.analogies?.[0]?.sourceDomain ? "General" : "Healthcare";
        baseAnalysis.predictedBridges = getPredictionsForDomain(queryDomain, 8);
      } catch (err) {
        console.warn("[API Route] Analogy prediction failed:", err);
      }
    }

    // 4. Wikipedia Enrichment — try domain, then analogy source, then problem keywords
    if (!baseAnalysis.wikiEnrichment) {
      try {
        const topDomain = baseAnalysis.analogies?.[0]?.sourceDomain;
        const topSource = baseAnalysis.analogies?.[0]?.sourceSystem;
        // Extract key noun phrases from problem for Wikipedia search
        const problemKeywords = trimmedProblem
          .replace(/[^\w\s]/g, "")
          .split(/\s+/)
          .filter((w: string) => w.length > 4)
          .slice(0, 3)
          .join(" ");

        // Try domain first (most likely to be a Wikipedia article)
        if (topDomain) {
          baseAnalysis.wikiEnrichment = await getWikiMechanismForTopic(topDomain);
        }
        // Fallback: try source system name
        if (!baseAnalysis.wikiEnrichment && topSource) {
          baseAnalysis.wikiEnrichment = await getWikiMechanismForTopic(topSource);
        }
        // Fallback: try problem keywords
        if (!baseAnalysis.wikiEnrichment && problemKeywords) {
          baseAnalysis.wikiEnrichment = await getWikiMechanismForTopic(problemKeywords);
        }
      } catch (err) {
        console.warn("[API Route] Wikipedia enrichment failed:", err);
      }
    }

    return NextResponse.json({
      ...baseAnalysis,
      mlPowered,
      engineInfo: mlPowered
        ? "Python ML Backend + V2 Engines (Mechanism · Completion · Predictions · Wikipedia)"
        : "TypeScript Engine + V2 Engines (Mechanism · Completion · Predictions · Wikipedia)",
      analogiesUpdated: true,
    });
  } catch (error) {
    console.error("Analysis error:", error);
    return NextResponse.json(
      { error: "An error occurred during analysis." },
      { status: 500 }
    );
  }
}


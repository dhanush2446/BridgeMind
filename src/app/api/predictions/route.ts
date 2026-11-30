import { NextRequest, NextResponse } from "next/server";
import { predictNovelBridges, runMatrixCompletion, getPredictionsForDomain } from "@/lib/analogy-predictor";

/**
 * GET /api/predictions
 * 
 * Returns predicted undiscovered cross-domain analogies.
 * 
 * Query params:
 *   ?domain=Healthcare   — filter predictions for a specific domain
 *   ?full=true           — include full matrix completion data
 *   ?limit=10            — max predictions to return
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const domain = searchParams.get("domain");
    const full = searchParams.get("full") === "true";
    const limit = parseInt(searchParams.get("limit") || "15", 10);

    if (domain) {
      const predictions = getPredictionsForDomain(domain, limit);
      return NextResponse.json({
        domain,
        predictions,
        count: predictions.length,
      });
    }

    if (full) {
      const result = runMatrixCompletion();
      return NextResponse.json(result);
    }

    const predictions = predictNovelBridges(limit, 0.15);
    return NextResponse.json({
      predictions,
      count: predictions.length,
    });
  } catch (error: any) {
    console.error("Predictions API error:", error);
    return NextResponse.json(
      { error: error.message },
      { status: 500 }
    );
  }
}

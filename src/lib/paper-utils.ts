/**
 * Client-safe research paper and text formatting utilities.
 * Has 0 Node.js native dependencies (fs, path, better-sqlite3) so it can be safely imported
 * by Next.js React Client Components ("use client").
 */

const DANGLING_WORDS_RE =
  /\s+(?:and|or|but|the|a|an|to|of|in|on|at|by|for|with|from|via|into|onto|as|that|which|is|are|was|were|zero|no|non|without|using|through|during|under|over|between|among|across|within|reducing|causing|making|creating|allowing|enabling|improving|limiting|increasing|decreasing|daily|rapid|high|low|\d+)$/i;

/**
 * Strip stray paper IDs, citation brackets, URLs, and markdown artifacts from text.
 */
export function cleanPaperText(raw?: string, fallback: string = ""): string {
  if (!raw || typeof raw !== "string") return fallback;

  let text = raw
    // Strip raw LaTeX math expressions like \(...\), \[...\], $$...$$, $...$, and \command{...}
    .replace(/\\\([\s\S]*?\\\)/g, " ")
    .replace(/\\\[[\s\S]*?\\\]/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/\$[^$\n]{1,120}\$/g, " ")
    .replace(/\\[a-zA-Z]+(?:\{[^}]*\})*/g, " ")
    // Convert markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, "$1")
    // Remove raw URLs
    .replace(/https?:\/\/\S+/gi, "")
    // Remove stray Paper IDs like (Paper #123), [Paper 123], Paper #45
    .replace(/[\(\[]\s*Paper\s*#?\d+\s*[\)\]]/gi, "")
    .replace(/\bPaper\s*#?\d+\b[:\-–—]?\s*/gi, "")
    // Remove numeric/citation brackets like [1], [1, 2], [12-15], [citation needed]
    .replace(/\[\s*(?:\d+(?:\s*[-–,]\s*\d+)*|citation needed)\s*\]/gi, "")
    // Strip markdown bold/italic/code/headings/blockquotes
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    // Clean dangling LaTeX intro clauses and stray punctuation spacing
    .replace(/,\s*,+/g, ",")
    .replace(/,\s*(?:where\s+is\s+the\s+ratio|where\s+is\s+the\b[^.]*)/gi, "")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\.{2,}/g, ".")
    .replace(/\(\s*\)/g, "")
    .replace(/\[\s*\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return text || fallback;
}

/**
 * Normalize a research paper title by removing IDs, citations, and trailing delimiters.
 */
export function cleanPaperTitle(title?: string, fallback: string = "Cross-Domain Research System"): string {
  const cleaned = cleanPaperText(title, "")
    .replace(/^[\s\-–—:;,.]+|[\s\-–—:;,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || fallback;
}

/**
 * Extract the first meaningful sentence from cleaned prose.
 */
export function extractFirstCompleteSentence(raw?: string, fallback: string = ""): string {
  const clean = cleanPaperText(raw, "");
  if (!clean) return fallback;

  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);

  return sentences[0] || clean;
}

const NON_MECHANISM_SENTENCE_RE =
  /\b(?:synthetic suite|reproduces all|deliberately|we derive|we show that|we show how|here we show|we begin by|we prove|first,\s*we\s+used|in this (?:paper|study|work)|compared with|derivation tracks?|theorem|lemma|proof|corollary|table \d|fig\.|figure \d|outperforms? baseline|state-of-the-art|sota|ablation|benchmark|experiments? show|we evaluate|that can be obtained|where is the)\b/i;

/**
 * Pick the clearest practical mechanism sentence from a paper's solution text,
 * skipping benchmark results and math derivations.
 */
export function extractPlainMechanismSentence(rawSolution?: string, titleFallback?: string, maxChars: number = 140): string {
  const clean = cleanPaperText(rawSolution, "");
  if (clean) {
    const sentences = clean
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 15);

    const practical = sentences.find(
      (s) => !NON_MECHANISM_SENTENCE_RE.test(s) && !/[=<>±∑∫∂]{2,}/.test(s)
    );
    if (practical) {
      return summarizeAtBoundary(practical, maxChars, { preferSentence: true, ellipsis: false });
    }
  }

  const cleanTitle = cleanPaperTitle(titleFallback, "");
  if (cleanTitle) {
    return summarizeAtBoundary(cleanTitle, maxChars, { preferSentence: false, ellipsis: false });
  }

  return "Adaptive load regulation and bottleneck relief";
}

/**
 * Trim text cleanly at a sentence boundary (preferred) or word boundary—never mid-word.
 */
export function summarizeAtBoundary(
  raw: string,
  maxChars: number,
  options: { preferSentence?: boolean; ellipsis?: boolean } = {}
): string {
  const { preferSentence = true, ellipsis = false } = options;
  const clean = cleanPaperText(raw, "").replace(/\s+/g, " ").trim();
  if (!clean || maxChars <= 0) return "";
  if (clean.length <= maxChars) return clean;

  const slice = clean.slice(0, maxChars + 1);

  if (preferSentence) {
    const sentenceMatches = [...slice.matchAll(/[.!?](?=\s|$)/g)];
    if (sentenceMatches.length > 0) {
      const lastEnd = sentenceMatches[sentenceMatches.length - 1].index;
      if (lastEnd !== undefined && lastEnd >= Math.floor(maxChars * 0.45)) {
        return slice.slice(0, lastEnd + 1).trim();
      }
    }

    // Next, prefer a clean clause boundary (comma or semicolon) if it preserves >= 55% of budget
    const clauseMatches = [...slice.matchAll(/[,;](?=\s)/g)];
    if (clauseMatches.length > 0) {
      const lastClause = clauseMatches[clauseMatches.length - 1].index;
      if (lastClause !== undefined && lastClause >= Math.floor(maxChars * 0.55)) {
        return slice.slice(0, lastClause).trim();
      }
    }
  }

  // Fall back to word boundary
  const lastSpace = slice.lastIndexOf(" ");
  let candidate = (lastSpace > Math.floor(maxChars * 0.4) ? slice.slice(0, lastSpace) : clean.slice(0, maxChars)).trim();

  // Strip trailing punctuation and dangling conjunctions/articles/prepositions
  let prev = "";
  while (candidate !== prev) {
    prev = candidate;
    candidate = candidate
      .replace(/[,;:\-–—]+$/g, "")
      .replace(DANGLING_WORDS_RE, "")
      .trim();
  }

  if (!candidate) return clean.slice(0, maxChars).trim();
  return ellipsis && !/[.!?]$/.test(candidate) ? `${candidate}…` : candidate;
}

/**
 * Deduplicate string arrays case-insensitively while preserving order and cleaning items.
 */
export function dedupeStrings(items: (string | undefined | null)[], maxItems?: number): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const cleaned = cleanPaperText(item ?? "", "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (maxItems && result.length >= maxItems) break;
  }

  return result;
}

/**
 * Validate raw paper URLs and fall back to a clean Google Scholar query URL.
 */
export function getCleanPaperUrl(title: string, rawUrl?: string): string {
  if (rawUrl && typeof rawUrl === "string") {
    const trimmed = rawUrl.trim();
    if (trimmed.length > 0 && !trimmed.includes("scholar.google.com")) {
      try {
        const parsed = new URL(trimmed);
        const isHttp = parsed.protocol === "http:" || parsed.protocol === "https:";
        const isLocal = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|example\.com)$/i.test(parsed.hostname);
        if (isHttp && !isLocal && parsed.hostname.includes(".")) {
          return parsed.toString();
        }
      } catch {
        // Malformed URL — fall through to Scholar search
      }
    }
  }

  const normalizedTitle = cleanPaperTitle(title, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const searchTerms = normalizedTitle.split(" ").slice(0, 10).join(" ");

  return `https://scholar.google.com/scholar?q=${encodeURIComponent(searchTerms || title || "cross-domain analogy")}`;
}

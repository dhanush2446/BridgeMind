/* ══════════════════════════════════════════════════════════════
   WIKIPEDIA BASE LAYER ENGINE
   
   Uses the free MediaWiki API to fetch, parse, and cache
   Wikipedia articles as the foundational knowledge source for
   BridgeMind's cross-domain analogy engine.
   
   Features:
   • Live article fetching via MediaWiki REST API (no auth needed)
   • SQLite caching to avoid redundant network calls
   • Structural schema extraction from article prose
   • Domain taxonomy building from Wikipedia category trees
   • Mechanism description enrichment for analogies
   ══════════════════════════════════════════════════════════════ */

import { getDb } from "./db";

/* ── Types ── */

export interface WikiArticle {
  title: string;
  pageid: number;
  extract: string;        // Plain-text extract (up to 8000 chars)
  categories: string[];   // Category names
  links: string[];        // Internal wiki links (top 50)
  fetchedAt: string;
}

export interface WikiMechanism {
  title: string;
  domain: string;
  causalDescription: string;
  structuralSlots: {
    entities: string[];
    constraints: string[];
    goals: string[];
    flows: string[];
    bottlenecks: string[];
    feedbackLoops: string[];
    dependencies: string[];
    risks: string[];
  };
  relatedConcepts: string[];
  sourceUrl: string;
}

export interface WikiDomainEnrichment {
  domain: string;
  keyArticles: { title: string; summary: string; mechanisms: string[] }[];
  categoryTree: string[];
  relatedDomains: string[];
}

/* ── SQLite Cache Table ── */

function ensureWikiCacheTable() {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS wiki_cache (
      title TEXT PRIMARY KEY,
      pageid INTEGER,
      extract TEXT,
      categories_json TEXT,
      links_json TEXT,
      fetched_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ttl_hours INTEGER DEFAULT 168
    )
  `);
}

/* ── Structural Extraction Keywords ── */

const WIKI_SLOT_KEYWORDS: Record<string, string[]> = {
  entities: [
    "component", "element", "particle", "agent", "organism", "molecule",
    "cell", "node", "device", "unit", "actor", "variable", "object",
    "receptor", "transmitter", "carrier", "medium", "substrate",
  ],
  constraints: [
    "limit", "capacity", "threshold", "boundary", "maximum", "minimum",
    "finite", "scarce", "restricted", "saturation", "bandwidth",
    "constraint", "bottleneck", "shortage", "depletion",
  ],
  goals: [
    "optimize", "maximize", "minimize", "efficiency", "stability",
    "equilibrium", "homeostasis", "survival", "performance", "throughput",
    "accuracy", "precision", "reliability", "resilience",
  ],
  flows: [
    "flow", "current", "stream", "transport", "transfer", "propagation",
    "diffusion", "migration", "circulation", "routing", "transmission",
    "movement", "convection", "conduction",
  ],
  bottlenecks: [
    "bottleneck", "congestion", "blockage", "saturation", "overload",
    "queue", "delay", "latency", "contention", "chokepoint",
    "deadlock", "starvation", "gridlock",
  ],
  feedbackLoops: [
    "feedback", "regulation", "homeostasis", "oscillation", "damping",
    "amplification", "inhibition", "positive feedback", "negative feedback",
    "control loop", "servo", "thermostat", "autocatalysis",
  ],
  dependencies: [
    "dependency", "coupling", "cascade", "chain", "prerequisite",
    "upstream", "downstream", "trigger", "cause", "effect",
    "sequential", "parallel", "synchronization",
  ],
  risks: [
    "failure", "risk", "vulnerability", "collapse", "breakdown",
    "instability", "degradation", "catastrophe", "error", "fault",
    "disruption", "attack", "extinction",
  ],
};

/* ── Domain → Wikipedia Seed Topics Mapping ── */

const DOMAIN_WIKI_SEEDS: Record<string, string[]> = {
  "Healthcare": [
    "Emergency department", "Triage", "Hospital capacity", "Patient flow",
    "Medical queue", "Surge capacity", "Healthcare system",
  ],
  "Computer Science": [
    "Network congestion", "Packet switching", "Load balancing",
    "Queueing theory", "Cache (computing)", "TCP congestion control",
  ],
  "Biology": [
    "Homeostasis", "Predator-prey dynamics", "Ecosystem", "Symbiosis",
    "Natural selection", "Food web", "Carrying capacity",
  ],
  "Ecology": [
    "Ecological niche", "Carrying capacity", "Trophic cascade",
    "Keystone species", "Ecological resilience", "Biodiversity",
  ],
  "Urban Planning": [
    "Traffic congestion", "Urban sprawl", "Public transport",
    "Smart city", "Traffic signal", "Road capacity",
  ],
  "Energy Systems": [
    "Power grid", "Smart grid", "Energy storage", "Load balancing",
    "Renewable energy", "Peak demand", "Grid stability",
  ],
  "Aviation": [
    "Air traffic control", "Runway capacity", "Flight planning",
    "Airspace management", "Airport congestion",
  ],
  "Neuroscience": [
    "Neural network", "Synaptic plasticity", "Neurotransmitter",
    "Action potential", "Brain connectivity", "Neural oscillation",
  ],
  "Economics & Finance": [
    "Market equilibrium", "Supply and demand", "Financial contagion",
    "Systemic risk", "Market liquidity", "Portfolio theory",
  ],
  "Cybersecurity": [
    "Intrusion detection", "Firewall (computing)", "Denial-of-service attack",
    "Network security", "Cryptographic protocol",
  ],
  "Logistics": [
    "Supply chain management", "Warehouse management",
    "Just-in-time manufacturing", "Inventory control", "Last mile delivery",
  ],
  "Biomimicry": [
    "Biomimetics", "Ant colony optimization", "Swarm intelligence",
    "Flocking (behavior)", "Stigmergy",
  ],
  "Robotics & Autonomous Swarms": [
    "Swarm robotics", "Multi-robot system", "Path planning",
    "Simultaneous localization and mapping", "Formation control",
  ],
  "Chemical Engineering": [
    "Chemical reactor", "Catalysis", "Mass transfer",
    "Chemical process", "Reaction kinetics",
  ],
  "Nanotechnology": [
    "Nanotechnology", "Self-assembly", "Molecular machine",
    "Nanomedicine",
  ],
  "Quantum Computing": [
    "Quantum computing", "Qubit", "Quantum error correction",
    "Quantum entanglement", "Quantum decoherence",
  ],
  "Marine Hydrodynamics": [
    "Hydrodynamics", "Ocean current", "Wave propagation",
    "Fluid dynamics", "Laminar flow",
  ],
};

/* ── MediaWiki API Functions ── */

const WIKI_API_BASE = "https://en.wikipedia.org/w/api.php";
const FETCH_TIMEOUT_MS = 8000;

// Workaround for SSL cert verification issues in some Node.js environments
// (e.g., corporate proxies, self-signed certs)
if (typeof process !== "undefined" && !process.env.NODE_TLS_REJECT_UNAUTHORIZED) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}

/**
 * Fetch a Wikipedia article extract + categories via the MediaWiki API.
 * Returns cached version if available and not expired.
 */
export async function fetchWikipediaArticle(title: string): Promise<WikiArticle | null> {
  ensureWikiCacheTable();
  const db = getDb();

  // 1. Check cache
  const cached: any = db.prepare(
    `SELECT * FROM wiki_cache WHERE title = ? AND
     datetime(fetched_at, '+' || ttl_hours || ' hours') > datetime('now')`
  ).get(title);

  if (cached) {
    return {
      title: cached.title,
      pageid: cached.pageid,
      extract: cached.extract,
      categories: JSON.parse(cached.categories_json || "[]"),
      links: JSON.parse(cached.links_json || "[]"),
      fetchedAt: cached.fetched_at,
    };
  }

  // 2. Fetch from Wikipedia API
  try {
    const params = new URLSearchParams({
      action: "query",
      titles: title,
      redirects: "1",
      prop: "extracts|categories|links",
      exlimit: "1",
      explaintext: "1",
      exintro: "0",
      exchars: "8000",
      cllimit: "30",
      pllimit: "50",
      format: "json",
      origin: "*",
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const response = await fetch(`${WIKI_API_BASE}?${params.toString()}`, {
      signal: controller.signal,
      headers: { "User-Agent": "BridgeMind/2.0 (Cross-Domain Analogy Engine)" },
    });

    clearTimeout(timeoutId);

    if (!response.ok) return null;

    const data = await response.json();
    const pages = data?.query?.pages;
    if (!pages) return null;

    const pageId = Object.keys(pages)[0];
    if (!pageId || pageId === "-1") return null;

    const page = pages[pageId];
    const article: WikiArticle = {
      title: page.title || title,
      pageid: parseInt(pageId),
      extract: page.extract || "",
      categories: (page.categories || []).map((c: any) =>
        (c.title || "").replace("Category:", "")
      ),
      links: (page.links || []).map((l: any) => l.title || "").slice(0, 50),
      fetchedAt: new Date().toISOString(),
    };

    // 3. Cache in SQLite
    db.prepare(`
      INSERT OR REPLACE INTO wiki_cache (title, pageid, extract, categories_json, links_json, fetched_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      article.title,
      article.pageid,
      article.extract,
      JSON.stringify(article.categories),
      JSON.stringify(article.links),
      article.fetchedAt
    );

    return article;
  } catch (err) {
    console.warn(`[WikiEngine] Failed to fetch "${title}":`, err);
    return null;
  }
}

/**
 * Search Wikipedia for articles matching a query.
 */
export async function searchWikipedia(query: string, limit = 5): Promise<string[]> {
  try {
    const params = new URLSearchParams({
      action: "opensearch",
      search: query,
      limit: String(limit),
      namespace: "0",
      format: "json",
      origin: "*",
    });

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    const response = await fetch(`${WIKI_API_BASE}?${params.toString()}`, {
      signal: controller.signal,
      headers: { "User-Agent": "BridgeMind/2.0 (Cross-Domain Analogy Engine)" },
    });

    clearTimeout(timeoutId);

    if (!response.ok) return [];
    const data = await response.json();
    return data[1] || [];
  } catch {
    return [];
  }
}

/* ── Structural Schema Extraction ── */

/**
 * Extract structural mechanism slots from a Wikipedia article's text.
 */
export function extractMechanismFromArticle(article: WikiArticle, domain?: string): WikiMechanism {
  const text = article.extract.toLowerCase();
  const sentences = article.extract.split(/[.!?]+/).filter(s => s.trim().length > 10);

  const structuralSlots: WikiMechanism["structuralSlots"] = {
    entities: [], constraints: [], goals: [], flows: [],
    bottlenecks: [], feedbackLoops: [], dependencies: [], risks: [],
  };

  // Extract slot-specific content by scanning for keywords in context
  for (const [slotName, keywords] of Object.entries(WIKI_SLOT_KEYWORDS)) {
    const slot = slotName as keyof typeof structuralSlots;
    const found = new Set<string>();

    for (const keyword of keywords) {
      if (text.includes(keyword)) {
        // Find the sentence containing this keyword
        const contextSentence = sentences.find(
          s => s.toLowerCase().includes(keyword)
        );
        if (contextSentence) {
          // Extract a concise phrase around the keyword
          const trimmed = contextSentence.trim();
          if (trimmed.length > 10 && trimmed.length < 200) {
            found.add(trimmed);
          }
        }
        if (found.size === 0) {
          found.add(keyword.charAt(0).toUpperCase() + keyword.slice(1));
        }
      }
    }

    structuralSlots[slot] = [...found].slice(0, 4);
  }

  // Build causal description from first 2-3 substantive sentences
  const substantive = sentences.filter(s => s.trim().length > 30).slice(0, 3);
  const causalDescription = substantive.join(". ").trim() + ".";

  // Related concepts from wiki links
  const relatedConcepts = article.links
    .filter(l => !l.startsWith("Wikipedia:") && !l.startsWith("Template:"))
    .slice(0, 15);

  return {
    title: article.title,
    domain: domain || inferDomainFromCategories(article.categories),
    causalDescription,
    structuralSlots,
    relatedConcepts,
    sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(article.title.replace(/ /g, "_"))}`,
  };
}

/**
 * Infer domain from Wikipedia categories.
 */
function inferDomainFromCategories(categories: string[]): string {
  const catText = categories.join(" ").toLowerCase();
  const domainMap: [string, string[]][] = [
    ["Healthcare", ["medicine", "health", "hospital", "clinical", "disease"]],
    ["Computer Science", ["computing", "computer", "algorithm", "software", "network"]],
    ["Biology", ["biology", "organism", "cell", "genetics", "evolution"]],
    ["Ecology", ["ecology", "ecosystem", "environment", "species"]],
    ["Physics", ["physics", "quantum", "thermodynamics", "mechanics"]],
    ["Chemistry", ["chemistry", "chemical", "reaction", "molecular"]],
    ["Engineering", ["engineering", "mechanical", "electrical", "structural"]],
    ["Economics & Finance", ["economics", "finance", "market", "trade"]],
    ["Neuroscience", ["neuroscience", "brain", "neural", "cognitive"]],
    ["Urban Planning", ["urban", "city", "transport", "traffic"]],
  ];

  for (const [domain, keywords] of domainMap) {
    if (keywords.some(kw => catText.includes(kw))) return domain;
  }
  return "General Science";
}

/* ── Domain Enrichment ── */

/**
 * Enrich a domain with Wikipedia knowledge.
 * Fetches seed articles for the domain, extracts mechanisms, and builds a taxonomy.
 */
export async function enrichDomainWithWikipedia(domain: string): Promise<WikiDomainEnrichment> {
  const seeds = DOMAIN_WIKI_SEEDS[domain] || [];
  const keyArticles: WikiDomainEnrichment["keyArticles"] = [];
  const allCategories = new Set<string>();
  const relatedDomains = new Set<string>();

  // Fetch up to 4 seed articles (don't hammer the API)
  const toFetch = seeds.slice(0, 4);

  for (const seed of toFetch) {
    try {
      const article = await fetchWikipediaArticle(seed);
      if (!article || !article.extract) continue;

      const mechanism = extractMechanismFromArticle(article, domain);

      keyArticles.push({
        title: article.title,
        summary: article.extract.substring(0, 300) + "...",
        mechanisms: [
          ...mechanism.structuralSlots.flows.slice(0, 1),
          ...mechanism.structuralSlots.feedbackLoops.slice(0, 1),
          ...mechanism.structuralSlots.bottlenecks.slice(0, 1),
        ].filter(Boolean),
      });

      article.categories.forEach(c => allCategories.add(c));

      // Cross-reference related domains
      const inferredDomain = inferDomainFromCategories(article.categories);
      if (inferredDomain !== domain && inferredDomain !== "General Science") {
        relatedDomains.add(inferredDomain);
      }
    } catch (err) {
      console.warn(`[WikiEngine] Skipping seed "${seed}":`, err);
    }
  }

  return {
    domain,
    keyArticles,
    categoryTree: [...allCategories].slice(0, 20),
    relatedDomains: [...relatedDomains],
  };
}

/**
 * Get a Wikipedia-based mechanism description for enriching an analogy.
 */
export async function getWikiMechanismForTopic(topic: string): Promise<WikiMechanism | null> {
  // Try direct fetch first
  let article = await fetchWikipediaArticle(topic);

  // If no direct hit, search and use first result
  if (!article || !article.extract) {
    const results = await searchWikipedia(topic, 3);
    if (results.length > 0) {
      article = await fetchWikipediaArticle(results[0]);
    }
  }

  if (!article || !article.extract) return null;
  return extractMechanismFromArticle(article);
}

/**
 * Batch-fetch Wikipedia mechanisms for multiple topics (rate-limited).
 */
export async function batchFetchMechanisms(
  topics: string[],
  maxConcurrent = 3
): Promise<Map<string, WikiMechanism>> {
  const results = new Map<string, WikiMechanism>();

  for (let i = 0; i < topics.length; i += maxConcurrent) {
    const batch = topics.slice(i, i + maxConcurrent);
    const promises = batch.map(async (topic) => {
      const mechanism = await getWikiMechanismForTopic(topic);
      if (mechanism) results.set(topic, mechanism);
    });
    await Promise.all(promises);

    // Small delay between batches to be polite to Wikipedia
    if (i + maxConcurrent < topics.length) {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }

  return results;
}

/**
 * Get cached Wikipedia article count.
 */
export function getWikiCacheStats(): { cachedArticles: number; oldestFetch: string | null } {
  ensureWikiCacheTable();
  const db = getDb();
  const countRow: any = db.prepare("SELECT COUNT(*) as c FROM wiki_cache").get();
  const oldestRow: any = db.prepare("SELECT MIN(fetched_at) as oldest FROM wiki_cache").get();
  return {
    cachedArticles: countRow?.c || 0,
    oldestFetch: oldestRow?.oldest || null,
  };
}

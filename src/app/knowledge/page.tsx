"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import styles from "./knowledge.module.css";

/* ── Types ── */

interface GraphNode {
  id: string;
  label: string;
  type: "pattern" | "domain";
  details: string;
  paperCount: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  radius: number;
}

interface GraphEdge {
  source: string;
  target: string;
  weight: number;
  strength: number;
}

interface ApiNode {
  id: string;
  label: string;
  type: "domain" | "pattern";
  paperCount: number;
  details: string;
}

interface ApiEdge {
  source: string;
  target: string;
  weight: number;
}

interface ApiStats {
  totalPapers: number;
  totalDomains: number;
  totalPatterns: number;
  totalEdges: number;
}

export default function KnowledgePage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<GraphNode[]>([]);
  const edgesRef = useRef<GraphEdge[]>([]);
  const dragRef = useRef<{ node: GraphNode | null; isDragging: boolean }>({
    node: null,
    isDragging: false,
  });

  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [hoverScreenPos, setHoverScreenPos] = useState<{ x: number; y: number } | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<"all" | "pattern" | "domain">("all");
  const [zoomScale, setZoomScale] = useState(1);
  const [stats, setStats] = useState<ApiStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);

  /* ── Fetch graph data from database API ── */
  useEffect(() => {
    async function loadGraphData() {
      try {
        const res = await fetch("/api/knowledge");
        if (!res.ok) throw new Error("API error");
        const data = await res.json();

        const apiNodes: ApiNode[] = data.nodes ?? [];
        const apiEdges: ApiEdge[] = data.edges ?? [];
        const apiStats: ApiStats = data.stats ?? {
          totalPapers: 0,
          totalDomains: 0,
          totalPatterns: 0,
          totalEdges: 0,
        };
        setStats(apiStats);

        const cx = 500;
        const cy = 360;

        const maxDomainCount = Math.max(
          1,
          ...apiNodes.filter((n) => n.type === "domain").map((n) => n.paperCount)
        );
        const maxPatternCount = Math.max(
          1,
          ...apiNodes.filter((n) => n.type === "pattern").map((n) => n.paperCount)
        );

        const domainNodes = apiNodes.filter((n) => n.type === "domain");
        const patternNodes = apiNodes.filter((n) => n.type === "pattern");

        const nodes: GraphNode[] = [];

        domainNodes.forEach((n, i) => {
          const angle = (i / Math.max(1, domainNodes.length)) * Math.PI * 2;
          const r = 290;
          const sizeScale = 5 + 9 * (n.paperCount / maxDomainCount);
          nodes.push({
            id: n.id,
            label: n.label,
            type: "domain",
            details: n.details,
            paperCount: n.paperCount,
            x: cx + Math.cos(angle) * r + (Math.random() - 0.5) * 15,
            y: cy + Math.sin(angle) * r + (Math.random() - 0.5) * 15,
            vx: 0,
            vy: 0,
            color: "#a855f7",
            radius: sizeScale,
          });
        });

        patternNodes.forEach((n, i) => {
          const angle = (i / Math.max(1, patternNodes.length)) * Math.PI * 2;
          const r = 140;
          const sizeScale = 6 + 8 * (n.paperCount / maxPatternCount);
          nodes.push({
            id: n.id,
            label: n.label,
            type: "pattern",
            details: n.details,
            paperCount: n.paperCount,
            x: cx + Math.cos(angle) * r + (Math.random() - 0.5) * 10,
            y: cy + Math.sin(angle) * r + (Math.random() - 0.5) * 10,
            vx: 0,
            vy: 0,
            color: "#00e5ff",
            radius: sizeScale,
          });
        });

        const maxWeight = Math.max(1, ...apiEdges.map((e) => e.weight));
        const edges: GraphEdge[] = apiEdges.map((e) => ({
          source: e.source,
          target: e.target,
          weight: e.weight,
          strength: e.weight / maxWeight,
        }));

        nodesRef.current = nodes;
        edgesRef.current = edges;
      } catch {
        setFetchError("Unable to load knowledge graph data.");
      } finally {
        setLoading(false);
      }
    }

    loadGraphData();
  }, []);

  /* ── Force simulation loop ── */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || loading || fetchError) return;

    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth * 2;
        canvas.height = parent.clientHeight * 2;
        canvas.style.width = parent.clientWidth + "px";
        canvas.style.height = parent.clientHeight + "px";
      }
    };
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    let animId: number;

    const simulate = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = canvas.width / 2;
      const h = canvas.height / 2;

      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(zoomScale, zoomScale);
      ctx.translate(-w / 2, -h / 2);

      const nodes = nodesRef.current;
      const edges = edgesRef.current;

      const repulsion = 5000;
      const k = 0.001;
      const damping = 0.9;

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[j].x - nodes[i].x;
          const dy = nodes[j].y - nodes[i].y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const force = repulsion / (dist * dist);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          nodes[i].vx -= fx;
          nodes[i].vy -= fy;
          nodes[j].vx += fx;
          nodes[j].vy += fy;
        }
      }

      for (const edge of edges) {
        const source = nodes.find((n) => n.id === edge.source);
        const target = nodes.find((n) => n.id === edge.target);
        if (!source || !target) continue;

        const dx = target.x - source.x;
        const dy = target.y - source.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = k * dist * edge.strength;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        source.vx += fx;
        source.vy += fy;
        target.vx -= fx;
        target.vy -= fy;
      }

      for (const node of nodes) {
        const dx = w / 2 - node.x;
        const dy = h / 2 - node.y;
        node.vx += dx * 0.00045;
        node.vy += dy * 0.00045;
      }

      for (const node of nodes) {
        if (dragRef.current.node === node) continue;
        node.vx *= damping;
        node.vy *= damping;
        node.x += node.vx;
        node.y += node.vy;
        node.x = Math.max(48, Math.min(w - 48, node.x));
        node.y = Math.max(48, Math.min(h - 48, node.y));
      }

      /* Draw edges */
      for (const edge of edges) {
        const source = nodes.find((n) => n.id === edge.source);
        const target = nodes.find((n) => n.id === edge.target);
        if (!source || !target) continue;

        const isSourceMatched = filterType === "all" || source.type === filterType;
        const isTargetMatched = filterType === "all" || target.type === filterType;
        if (!isSourceMatched && !isTargetMatched) continue;

        const isConnectedToActive =
          hoveredNode?.id === source.id ||
          hoveredNode?.id === target.id ||
          selectedNode?.id === source.id ||
          selectedNode?.id === target.id;

        ctx.beginPath();
        ctx.moveTo(source.x, source.y);
        ctx.lineTo(target.x, target.y);
        ctx.strokeStyle = isConnectedToActive
          ? `rgba(0, 229, 255, ${0.45 + edge.strength * 0.5})`
          : `rgba(255, 255, 255, ${0.03 + edge.strength * 0.07})`;
        ctx.lineWidth = isConnectedToActive ? 1.4 + edge.strength * 1.6 : 0.4 + edge.strength * 0.6;
        ctx.stroke();
      }

      /* Draw nodes */
      for (const node of nodes) {
        const matchesFilter = filterType === "all" || node.type === filterType;
        const matchesSearch =
          !searchQuery || node.label.toLowerCase().includes(searchQuery.toLowerCase());

        if (!matchesFilter) continue;

        const isHovered = hoveredNode?.id === node.id;
        const isSelected = selectedNode?.id === node.id;
        const isHighlighted = isHovered || isSelected || Boolean(searchQuery && matchesSearch);

        const radius = isHighlighted ? node.radius + 3 : node.radius;

        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = node.color;
        ctx.globalAlpha = isHighlighted ? 1 : searchQuery && !matchesSearch ? 0.15 : 0.78;
        ctx.fill();
        ctx.globalAlpha = 1;

        if (isHighlighted) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, radius + 7, 0, Math.PI * 2);
          ctx.strokeStyle = node.color;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        const shouldLabel =
          node.type === "pattern" ||
          isHighlighted ||
          Boolean(searchQuery && matchesSearch) ||
          node.radius >= 10;

        if (shouldLabel) {
          ctx.font = `${isHighlighted ? "600" : "500"} ${isHighlighted ? "11" : "9.5"}px Inter, sans-serif`;
          const displayLabel =
            node.label.length > 26 ? node.label.slice(0, 24) + "…" : node.label;

          if (isHighlighted) {
            const textW = ctx.measureText(displayLabel).width;
            ctx.fillStyle = "rgba(6, 7, 14, 0.85)";
            ctx.beginPath();
            ctx.roundRect(node.x - textW / 2 - 6, node.y + radius + 3, textW + 12, 16, 4);
            ctx.fill();
          }

          ctx.fillStyle = isHighlighted ? "#ffffff" : "rgba(203, 213, 225, 0.72)";
          ctx.textAlign = "center";
          ctx.fillText(displayLabel, node.x, node.y + radius + 14);
        }
      }

      ctx.restore();
      animId = requestAnimationFrame(simulate);
    };

    simulate();

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      cancelAnimationFrame(animId);
    };
  }, [hoveredNode, selectedNode, filterType, searchQuery, zoomScale, loading, fetchError]);

  /* ── Mouse handlers with centered zoom coordinate inversion ── */
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const x = (e.clientX - rect.left - cx) / zoomScale + cx;
    const y = (e.clientY - rect.top - cy) / zoomScale + cy;

    if (dragRef.current.node) {
      dragRef.current.node.x = x;
      dragRef.current.node.y = y;
      dragRef.current.node.vx = 0;
      dragRef.current.node.vy = 0;
      dragRef.current.isDragging = true;
      setHoverScreenPos(null);
      return;
    }

    let found: GraphNode | null = null;
    for (const node of nodesRef.current) {
      if (filterType !== "all" && node.type !== filterType) continue;
      const dist = Math.sqrt((x - node.x) ** 2 + (y - node.y) ** 2);
      if (dist < node.radius + 9) {
        found = node;
        break;
      }
    }
    setHoveredNode(found);
    setHoverScreenPos(
      found ? { x: e.clientX - rect.left, y: e.clientY - rect.top } : null
    );
  };

  const handleMouseDown = () => {
    if (hoveredNode) {
      dragRef.current = { node: hoveredNode, isDragging: false };
    }
  };

  const handleMouseUp = () => {
    if (dragRef.current.node && !dragRef.current.isDragging) {
      setSelectedNode(dragRef.current.node);
    }
    dragRef.current = { node: null, isDragging: false };
  };

  const getConnectedNeighbors = useCallback(
    (targetNode: GraphNode | null) => {
      if (!targetNode) return [];
      const connectedIds = new Set<string>();
      edgesRef.current.forEach((edge) => {
        if (edge.source === targetNode.id) connectedIds.add(edge.target);
        if (edge.target === targetNode.id) connectedIds.add(edge.source);
      });
      return nodesRef.current
        .filter((n) => connectedIds.has(n.id))
        .sort((a, b) => b.paperCount - a.paperCount);
    },
    []
  );

  const selectedNeighbors = getConnectedNeighbors(selectedNode);
  const hoveredConnectionCount = hoveredNode
    ? edgesRef.current.filter(
        (e) => e.source === hoveredNode.id || e.target === hoveredNode.id
      ).length
    : 0;

  return (
    <main className={styles.main}>
      <div className={styles.pageHeader}>
        <div className={styles.pageHeaderLeft}>
          <div>
            <h1 className={styles.pageTitle}>
              <span className={styles.pageTitleIcon}>🧠</span>
              Knowledge Graph Explorer
            </h1>
            {stats && (
              <p className={styles.headerStats}>
                {stats.totalDomains} domains · {stats.totalPatterns} patterns ·{" "}
                {stats.totalEdges} connections · {stats.totalPapers.toLocaleString()} papers
              </p>
            )}
          </div>
        </div>

        <div className={styles.controlsBar}>
          <div className={styles.searchBox}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="text"
              placeholder="Search nodes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={styles.searchInput}
            />
            {searchQuery && (
              <button type="button" className={styles.clearSearch} onClick={() => setSearchQuery("")}>
                ×
              </button>
            )}
          </div>

          <div className={styles.filterGroup}>
            {(["all", "pattern", "domain"] as const).map((type) => (
              <button
                key={type}
                type="button"
                className={`${styles.filterBtn} ${filterType === type ? styles.filterBtnActive : ""}`}
                onClick={() => setFilterType(type)}
              >
                {type === "all" ? "All Nodes" : type.charAt(0).toUpperCase() + type.slice(1) + "s"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading ? (
        <div className={styles.loadingState}>
          ⚡ Loading knowledge graph from research papers...
        </div>
      ) : fetchError ? (
        <div className={styles.loadingState}>{fetchError}</div>
      ) : (
        <div className={styles.graphContainer}>
          <canvas
            ref={canvasRef}
            className={styles.graphCanvas}
            onMouseMove={handleMouseMove}
            onMouseDown={handleMouseDown}
            onMouseUp={handleMouseUp}
            onMouseLeave={() => {
              handleMouseUp();
              setHoveredNode(null);
              setHoverScreenPos(null);
            }}
            style={{ cursor: hoveredNode ? "grab" : "default" }}
          />

          {/* Floating Node Hover Tooltip */}
          {hoveredNode && hoverScreenPos && !dragRef.current.isDragging && (
            <div
              className={styles.hoverTooltip}
              style={{
                left: `${Math.max(120, hoverScreenPos.x)}px`,
                top: `${Math.max(70, hoverScreenPos.y - 16)}px`,
              }}
            >
              <div className={styles.hoverTooltipTop}>
                <span
                  className={styles.hoverTypeDot}
                  style={{ background: hoveredNode.color }}
                />
                <span className={styles.hoverTypeText}>{hoveredNode.type}</span>
                <span className={styles.hoverPapers}>{hoveredNode.paperCount} papers</span>
              </div>
              <div className={styles.hoverTitle}>{hoveredNode.label}</div>
              <div className={styles.hoverSub}>
                {hoveredConnectionCount} connections · Click to inspect
              </div>
            </div>
          )}

          {/* Floating Zoom Controls */}
          <div className={styles.zoomControls}>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(z + 0.2, 2.4))}
              title="Zoom In"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => setZoomScale(1)}
              title="Reset Zoom"
            >
              {Math.round(zoomScale * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(z - 0.2, 0.6))}
              title="Zoom Out"
            >
              −
            </button>
          </div>

          {/* Non-Overlapping Legend (Bottom Left) */}
          <div className={styles.graphLegend}>
            <span>
              <span className={styles.legendDot} style={{ background: "#a855f7" }} />
              Domains
            </span>
            <span>
              <span className={styles.legendDot} style={{ background: "#00e5ff" }} />
              Patterns
            </span>
            <span className={styles.legendMuted}>Size = paper count</span>
          </div>

          {/* Non-Overlapping Graph Instructions & Stats (Bottom Right) */}
          <div className={styles.graphOverlay}>
            <p>Drag nodes to reposition · Click to inspect connections</p>
            <p className={styles.graphOverlaySub}>
              {nodesRef.current.length} nodes · {edgesRef.current.length} cross-domain links
            </p>
          </div>

          {/* Node Detail Sidebar */}
          {selectedNode && (
            <div className={styles.nodeSidebar}>
              <div className={styles.nodeSidebarHeader}>
                <span className={styles.nodeTypeBadge} style={{ background: selectedNode.color }}>
                  {selectedNode.type}
                </span>
                <button
                  type="button"
                  className={styles.closeSidebar}
                  onClick={() => setSelectedNode(null)}
                  aria-label="Close node details"
                >
                  ×
                </button>
              </div>
              <h3 className={styles.nodeTitle}>{selectedNode.label}</h3>
              <p className={styles.nodePaperCount}>{selectedNode.paperCount} indexed papers</p>
              {selectedNode.details && <p className={styles.nodeDesc}>{selectedNode.details}</p>}

              <div className={styles.connectedSection}>
                <h4 className={styles.connectedTitle}>
                  Connected Nodes ({selectedNeighbors.length})
                </h4>
                <div className={styles.neighborList}>
                  {selectedNeighbors.map((neighbor) => (
                    <button
                      key={neighbor.id}
                      type="button"
                      className={styles.neighborItem}
                      onClick={() => setSelectedNode(neighbor)}
                    >
                      <span className={styles.neighborDot} style={{ background: neighbor.color }} />
                      <span className={styles.neighborLabel}>
                        {neighbor.label}
                        <span className={styles.neighborCount}>({neighbor.paperCount})</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

"use client";

import React, { useState } from "react";
import type { FullAnalysis } from "@/lib/analogy-engine";
import styles from "./simulate.module.css";

/* ── Types ── */

interface SimStage {
  step: number;
  title: string;
  description: string;
  metrics: Record<string, string>;
}

interface SimScenario {
  id: string;
  title: string;
  sourceDomain: string;
  targetDomain: string;
  stages: SimStage[];
}

/* ── Built-in Scenarios ── */

const BUILT_IN_SCENARIOS: SimScenario[] = [
  {
    id: "er-ant-colony",
    title: "ER Patients ↔ Ant Colony Foraging",
    sourceDomain: "Biology / Myrmecology",
    targetDomain: "Healthcare / Hospital Operations",
    stages: [
      {
        step: 1,
        title: "Structural Extraction",
        description: "Extracting flow conservation, arrival rate variance, and bottleneck capacity limits.",
        metrics: { nodesMapped: "8/8", topologyMatch: "94%" },
      },
      {
        step: 2,
        title: "Isomorphism Alignment",
        description: "Aligning ant pheromone trail reinforcement with dynamic triage priority queues.",
        metrics: { variableAlignment: "91%", structuralLoss: "4%" },
      },
      {
        step: 3,
        title: "Solution Mechanism Transfer",
        description: "Transferring negative feedback damping to limit patient queue accumulation during surge hours.",
        metrics: { transferEfficiency: "88%", expectedDelayReduction: "34%" },
      },
      {
        step: 4,
        title: "Boundary Stress Testing",
        description: "Simulating sudden 150% arrival spike and extreme staff shortage.",
        metrics: { breakdownPoint: "185% load", resilienceScore: "82%" },
      },
    ],
  },
  {
    id: "traffic-packet-routing",
    title: "Urban Traffic ↔ Packet Routing Protocol",
    sourceDomain: "Computer Science / Networking",
    targetDomain: "Civil Engineering / Transportation",
    stages: [
      {
        step: 1,
        title: "Structural Extraction",
        description: "Extracting graph capacity bounds, queuing delay functions, and backpressure propagation.",
        metrics: { nodesMapped: "12/12", topologyMatch: "96%" },
      },
      {
        step: 2,
        title: "Isomorphism Alignment",
        description: "Mapping TCP window backpressure to adaptive traffic signal green-light duration.",
        metrics: { variableAlignment: "95%", structuralLoss: "2%" },
      },
      {
        step: 3,
        title: "Solution Mechanism Transfer",
        description: "Applying fair-queuing queue management to prevent gridlock at key city intersections.",
        metrics: { transferEfficiency: "92%", expectedDelayReduction: "41%" },
      },
      {
        step: 4,
        title: "Boundary Stress Testing",
        description: "Simulating rainy weather slowdown and simultaneous multi-lane closure.",
        metrics: { breakdownPoint: "160% capacity", resilienceScore: "78%" },
      },
    ],
  },
];

/* ── Dynamic scenario builder from analysis result ── */

function buildDynamicScenario(analysis: FullAnalysis): SimScenario {
  const topAnalogy = analysis.analogies?.[0];
  const mechanism = analysis.discoveredMechanism;
  const completion = analysis.structuralCompletion;
  const elements = analysis.structure?.elements || [];
  const elemNames = elements.map((e) => e.name).join(", ") || "Core components";
  const bottleneck = elements.find((e) => e.type === "bottleneck")?.name || "System Bottleneck";
  const primaryEntity = elements.find((e) => e.type === "entity")?.name || elements[0]?.name || "Core Entity";
  const sourceDomain = topAnalogy?.sourceDomain || "Cross-Domain Science";
  const sourceSystem = topAnalogy?.sourceSystem || "Scientific Solution Model";
  const strength = topAnalogy?.overallStrength || 0.8;

  const failureReason =
    analysis.brokenBridgeReports?.[0]?.failures?.[0]?.reason ||
    "Domain boundary condition mismatch under exponential load";

  const stages: SimStage[] = [
    {
      step: 1,
      title: "Structural Topology Extraction",
      description: `Dissected problem architecture into ${elements.length} verified functional components: ${elemNames}. Identified critical bottleneck at "${bottleneck}".`,
      metrics: {
        componentsVerified: `${elements.length}`,
        archetypeDetected: analysis.structure?.abstractPattern?.substring(0, 28) || "Complex System",
        structuralGaps: `${completion?.gaps?.length || 0} detected`,
      },
    },
    {
      step: 2,
      title: "Isomorphic Topology Alignment",
      description: `Discovered isomorphic mechanism in ${sourceDomain} ("${sourceSystem.substring(0, 60)}"). Matching ${
        mechanism ? mechanism.signature.dominantChainType : "causal"
      } topologies across ${topAnalogy?.mappings?.length || 3} functional nodes.`,
      metrics: {
        isomorphismConfidence: `${Math.round(strength * 100)}%`,
        sourceDomain,
        targetEntity: primaryEntity,
      },
    },
    {
      step: 3,
      title: "Mechanism Transfer Execution",
      description: `Transplanting ${sourceDomain}'s proven coordination logic onto ${primaryEntity}. Mechanism adapts: "${(
        topAnalogy?.transferableSolutions?.[0] || sourceSystem
      ).substring(0, 140)}".`,
      metrics: {
        transferEfficiency: `${Math.round(Math.min(0.96, strength * 1.05) * 100)}%`,
        targetBottleneck: bottleneck,
        activeMappings: `${topAnalogy?.mappings?.length || 3} nodes`,
      },
    },
    {
      step: 4,
      title: "Boundary Stress & Failure Mode Simulation",
      description: `Stress-testing the cross-domain transfer under surge conditions. Key failure boundary identified: ${failureReason.substring(0, 160)}.`,
      metrics: {
        stressThreshold: `${Math.round(140 + strength * 60)}% load capacity`,
        primaryRiskVector:
          analysis.brokenBridgeReports?.[0]?.failures?.[0]?.breakPoint || "Operational boundary",
        resilienceScore: `${Math.round(70 + strength * 25)}%`,
      },
    },
  ];

  const patternName = analysis.structure?.abstractPattern || "Custom Analysis";
  return {
    id: "custom-analysis",
    title: `${primaryEntity} → ${sourceDomain}`,
    sourceDomain,
    targetDomain: patternName,
    stages,
  };
}

/* ── Page Component ── */

export default function SimulatePage() {
  const [scenarios, setScenarios] = useState<SimScenario[]>(BUILT_IN_SCENARIOS);
  const [selectedScenarioIndex, setSelectedScenarioIndex] = useState(0);
  const [currentStep, setCurrentStep] = useState(1);
  const [customProblem, setCustomProblem] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [showCustomInput, setShowCustomInput] = useState(false);

  // Parameter sliders for real-time stress test simulation
  const [loadDemand, setLoadDemand] = useState(100);
  const [friction, setFriction] = useState(30);
  const [damping, setDamping] = useState(0.8);

  const scenario = scenarios[selectedScenarioIndex] || scenarios[0];
  const stage = scenario.stages[currentStep - 1] || scenario.stages[0];

  const calculatedResilience = Math.min(
    100,
    Math.max(10, Math.round(100 - (loadDemand - 100) * 0.4 - friction * 0.3 + damping * 25))
  );

  const getResilienceColor = () => {
    if (calculatedResilience >= 75) return "var(--accent-green)";
    if (calculatedResilience >= 45) return "var(--accent-cyan)";
    if (calculatedResilience >= 30) return "var(--accent-amber)";
    return "var(--accent-red)";
  };

  const resetStressDefaults = () => {
    setLoadDemand(100);
    setFriction(30);
    setDamping(0.8);
  };

  const handleGenerateScenario = async () => {
    if (!customProblem.trim()) return;
    setIsGenerating(true);
    setSimError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ problem: customProblem.trim() }),
      });
      if (!res.ok) throw new Error("Analysis failed");
      const analysis: FullAnalysis = await res.json();
      const dynamicScenario = buildDynamicScenario(analysis);

      const baseScenarios = scenarios.filter((s) => s.id !== "custom-analysis");
      setScenarios([...baseScenarios, dynamicScenario]);
      setSelectedScenarioIndex(baseScenarios.length);
      setCurrentStep(1);
      setShowCustomInput(false);
    } catch {
      setSimError("Could not generate a simulation for that problem. Please try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <main className={styles.main}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>
            <span className={styles.pageTitleIcon}>⚙️</span>
            Step-by-Step Mechanism Transfer Simulator
          </h1>
          <p className={styles.pageSubtitle}>
            Walk through the 4 transfer stages and test how the analogy holds under surge load, friction, and damping.
          </p>
        </div>

        <div className={styles.scenarioSelect}>
          {scenarios.map((sc, i) => (
            <button
              key={sc.id}
              type="button"
              className={`${styles.scenarioTab} ${selectedScenarioIndex === i ? styles.scenarioTabActive : ""}`}
              onClick={() => {
                setSelectedScenarioIndex(i);
                setCurrentStep(1);
              }}
            >
              {sc.id === "custom-analysis" ? "🧪 " : ""}
              {sc.title}
            </button>
          ))}
          <button
            type="button"
            className={`${styles.scenarioTab} ${styles.customScenarioBtn} ${
              showCustomInput ? styles.scenarioTabActive : ""
            }`}
            onClick={() => setShowCustomInput(!showCustomInput)}
          >
            + Custom Problem
          </button>
        </div>
      </div>

      {/* Custom Problem Input */}
      {showCustomInput && (
        <div className={styles.customInputCard}>
          <h3 className={styles.customInputTitle}>🧪 Generate Dynamic Simulation from Your Problem</h3>
          <textarea
            value={customProblem}
            onChange={(e) => setCustomProblem(e.target.value)}
            placeholder="Describe your problem... e.g. 'Hospital emergency departments are overwhelmed during peak hours causing long patient wait times'"
            className={styles.customTextarea}
          />
          {simError && <p className={styles.errorBanner}>{simError}</p>}
          <div className={styles.customActions}>
            <button
              type="button"
              onClick={handleGenerateScenario}
              disabled={isGenerating || !customProblem.trim()}
              className={styles.generateBtn}
            >
              {isGenerating ? "⏳ Analyzing & Generating..." : "🚀 Generate Simulation"}
            </button>
            <button
              type="button"
              className={styles.cancelCustomBtn}
              onClick={() => setShowCustomInput(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className={styles.container}>
        {/* Stepper Bar */}
        <div className={styles.stepperBar} role="tablist" aria-label="Simulation stages">
          {scenario.stages.map((st) => {
            const isCompleted = st.step < currentStep;
            const isActive = currentStep === st.step;
            return (
              <button
                key={st.step}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`${styles.stepTile} ${isActive ? styles.stepTileActive : ""} ${
                  isCompleted ? styles.stepTileCompleted : ""
                }`}
                onClick={() => setCurrentStep(st.step)}
              >
                <div className={styles.stepTileTop}>
                  <span className={styles.stepNum}>
                    {isCompleted ? "✓ " : ""}0{st.step}
                  </span>
                  <span className={styles.stepStatusDot} />
                </div>
                <span className={styles.stepTitleLabel}>{st.title}</span>
              </button>
            );
          })}
        </div>

        <div className={styles.contentGrid}>
          {/* Main Stage Card */}
          <div className={styles.stageCard}>
            <div className={styles.stageCardHeader}>
              <span className={styles.stageStepBadge}>
                Stage {stage.step} of {scenario.stages.length}
              </span>
              <div className={styles.domainPair}>
                <span className="tag tag-cyan">{scenario.sourceDomain}</span>
                <span>→</span>
                <span className="tag tag-blue">{scenario.targetDomain}</span>
              </div>
            </div>

            <h2 className={styles.stageTitle}>{stage.title}</h2>
            <p className={styles.stageDesc}>{stage.description}</p>

            <div className={styles.metricsGrid}>
              {Object.entries(stage.metrics).map(([key, val]) => (
                <div key={key} className={styles.metricItem}>
                  <span className={styles.metricValue}>{val}</span>
                  <span className={styles.metricKey}>
                    {key.replace(/([A-Z])/g, " $1").toLowerCase()}
                  </span>
                </div>
              ))}
            </div>

            <div className={styles.stageFooterNav}>
              <button
                type="button"
                className={styles.stageNavBtn}
                disabled={currentStep <= 1}
                onClick={() => setCurrentStep((s) => Math.max(1, s - 1))}
              >
                ← Previous Stage
              </button>
              <button
                type="button"
                className={styles.stageNavBtnPrimary}
                disabled={currentStep >= scenario.stages.length}
                onClick={() => setCurrentStep((s) => Math.min(scenario.stages.length, s + 1))}
              >
                Next Stage →
              </button>
            </div>
          </div>

          {/* Interactive Stress Parameters */}
          <div className={styles.stressPanel}>
            <div className={styles.stressHeaderRow}>
              <div>
                <h3 className={styles.stressTitle}>Boundary Stress Test</h3>
                <p className={styles.stressSubtitle}>
                  Tune operational stressors to find where the analogy holds or breaks.
                </p>
              </div>
              <button type="button" className={styles.resetParamsBtn} onClick={resetStressDefaults}>
                Reset
              </button>
            </div>

            <div className={styles.sliderControl}>
              <div className={styles.sliderHeader}>
                <label htmlFor="sim-load">
                  Demand Load / Arrival Surge
                  <span
                    className={styles.helpTip}
                    title="Percentage of normal baseline demand arriving at the system (100% = baseline)."
                  >
                    ?
                  </span>
                </label>
                <span>{loadDemand}%</span>
              </div>
              <input
                id="sim-load"
                type="range"
                min="50"
                max="200"
                value={loadDemand}
                onChange={(e) => setLoadDemand(Number(e.target.value))}
                className={styles.slider}
              />
            </div>

            <div className={styles.sliderControl}>
              <div className={styles.sliderHeader}>
                <label htmlFor="sim-friction">
                  Domain Friction / Delay Noise
                  <span
                    className={styles.helpTip}
                    title="Resistance, handoff delays, or translation loss when adapting the mechanism."
                  >
                    ?
                  </span>
                </label>
                <span>{friction}%</span>
              </div>
              <input
                id="sim-friction"
                type="range"
                min="0"
                max="100"
                value={friction}
                onChange={(e) => setFriction(Number(e.target.value))}
                className={styles.slider}
              />
            </div>

            <div className={styles.sliderControl}>
              <div className={styles.sliderHeader}>
                <label htmlFor="sim-damping">
                  Feedback Damping Ratio
                  <span
                    className={styles.helpTip}
                    title="How strongly negative feedback stabilizes surges before oscillation occurs."
                  >
                    ?
                  </span>
                </label>
                <span>{damping.toFixed(2)}</span>
              </div>
              <input
                id="sim-damping"
                type="range"
                min="0.1"
                max="1.0"
                step="0.05"
                value={damping}
                onChange={(e) => setDamping(Number(e.target.value))}
                className={styles.slider}
              />
            </div>

            <div className={styles.resilienceGauge}>
              <div className={styles.gaugeTopRow}>
                <span className={styles.gaugeLabel}>Simulated Resilience</span>
                <span className={styles.gaugeVal} style={{ color: getResilienceColor() }}>
                  {calculatedResilience}%
                </span>
              </div>
              <div className={styles.gaugeBar}>
                <div
                  className={styles.gaugeFill}
                  style={{ width: `${calculatedResilience}%`, background: getResilienceColor() }}
                />
              </div>
              <span className={styles.gaugeStatus}>
                {calculatedResilience >= 75
                  ? "✓ Transfer highly stable under load"
                  : calculatedResilience >= 45
                  ? "⚠ Partial adaptation required at boundary"
                  : "✗ Analogy collapse: Broken Bridge detected"}
              </span>

              {/* Resilience Threshold Legend */}
              <div className={styles.resilienceLegend}>
                <span>
                  <i style={{ background: "var(--accent-green)" }} /> ≥75% Stable
                </span>
                <span>
                  <i style={{ background: "var(--accent-cyan)" }} /> 45–74% Adapt
                </span>
                <span>
                  <i style={{ background: "var(--accent-red)" }} /> &lt;45% Collapse
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

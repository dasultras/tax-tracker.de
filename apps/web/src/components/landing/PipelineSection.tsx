"use client";

import { CheckCircle2, Pause, Play } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";

interface HeroScenario {
  id: string;
  label: string;
  chatPrompt: string;
  ruleCalculation: string;
  ericField: string;
  ericStatus: string;
}

const DEFAULT_SCENARIO: HeroScenario = {
  id: "homeoffice",
  label: "Homeoffice-Pauschale",
  chatPrompt: "142 Homeoffice-Tage & MacBook-Beleg 2025",
  ruleCalculation: "142 × 6 € = 852,00 €",
  ericField: "E0102102",
  ericStatus: "Anlage N bereit",
};

const SCENARIOS: readonly HeroScenario[] = [
  DEFAULT_SCENARIO,
  {
    id: "arbeitsmittel",
    label: "Arbeitsmittel",
    chatPrompt: 'MacBook Pro 14" für berufliche Nutzung (1.799 €)',
    ruleCalculation: "§ 9 EStG · 1.799,00 €",
    ericField: "E0103401",
    ericStatus: "Anlage N bereit",
  },
  {
    id: "depot",
    label: "Depot & Krypto",
    chatPrompt: "Trade Republic PDF + 0,45 ETH (> 1 Jahr)",
    ruleCalculation: "Pauschbetrag 1.000,00 €",
    ericField: "E0201100",
    ericStatus: "KAP / SO bereit",
  },
];

const STEP_LABELS = [
  { num: 1, title: "Chat-Eingabe" },
  { num: 2, title: "Server-Regel" },
  { num: 3, title: "ERiC-Validierung" },
] as const;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(callback: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

export function PipelineSection() {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [activeStep, setActiveStep] = useState(0); // 0 -> 1 -> 2
  const [paused, setPaused] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveStep((prevStep) => {
        if (prevStep < 2) return prevStep + 1;
        setScenarioIdx((prevScenario) => (prevScenario + 1) % SCENARIOS.length);
        return 0;
      });
    }, 2300);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  const scenario = SCENARIOS[scenarioIdx] ?? DEFAULT_SCENARIO;

  const handleSelectScenario = (index: number) => {
    setScenarioIdx(index);
    setActiveStep(0);
  };

  return (
    <section id="ablauf" className="mx-auto w-full max-w-5xl px-4 pt-8 pb-16 sm:px-6 sm:pt-12 sm:pb-24">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="text-3xl font-bold tracking-[-0.03em] text-[#220B1E] sm:text-4xl">
          Vom Chat bis ELSTER. In drei Schritten.
        </h2>
        <p className="mt-3 text-base leading-relaxed text-[#70536A]">
          Du beschreibst den Beleg. Der Server rechnet nach festen Regeln. ERiC prüft das Ergebnis, bevor etwas gesendet
          wird.
        </p>
      </div>

      {/* Animated 3-Step Pipeline Card */}
      <div className="mx-auto mt-10 w-full max-w-4xl">
        <div className="rounded-[12px] border border-[#EBDBE5] bg-white p-4 shadow-[var(--shadow-stage)] sm:p-8">
          <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center md:gap-3">
            {/* Step 1: Chat-Eingabe */}
            <button
              type="button"
              onClick={() => setActiveStep(0)}
              className={`group flex flex-col items-center rounded-[10px] p-3 text-center transition-all duration-250 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                activeStep === 0
                  ? "-translate-y-0.5 bg-[#FAF8FB] ring-1 ring-[#6B143C]/25"
                  : "opacity-80 hover:opacity-100"
              }`}
            >
              <span className="text-[11px] font-semibold tracking-wide text-[#70536A]">Step {STEP_LABELS[0].num}</span>
              <span className="mt-1 text-base font-bold tracking-[-0.02em] text-[#220B1E]">{STEP_LABELS[0].title}</span>
              <div
                key={`${scenario.id}-prompt`}
                className="animate-stage-enter mt-3.5 w-full rounded-[10px] border border-[#EBDBE5] bg-[#FAF8FB] px-3.5 py-2.5 text-left text-[13px] leading-snug font-medium text-[#220B1E]"
              >
                {scenario.chatPrompt}
              </div>
            </button>

            {/* Connector 1 -> 2 */}
            <div aria-hidden="true" className="hidden items-center justify-center md:flex">
              <div className="relative h-[2px] w-10 overflow-hidden rounded-full bg-[#EBDBE5]">
                <div
                  className="h-full w-full origin-left bg-[#6B143C] transition-transform duration-300 ease-out"
                  style={{ transform: activeStep >= 1 ? "scaleX(1)" : "scaleX(0)" }}
                />
              </div>
            </div>

            {/* Step 2: Server-Regel */}
            <button
              type="button"
              onClick={() => setActiveStep(1)}
              className={`group flex flex-col items-center rounded-[10px] p-3 text-center transition-all duration-250 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                activeStep === 1
                  ? "-translate-y-0.5 bg-[#FAF8FB] ring-1 ring-[#6B143C]/25"
                  : "opacity-80 hover:opacity-100"
              }`}
            >
              <span className="text-[11px] font-semibold tracking-wide text-[#70536A]">Step {STEP_LABELS[1].num}</span>
              <span className="mt-1 text-base font-bold tracking-[-0.02em] text-[#220B1E]">{STEP_LABELS[1].title}</span>
              <div
                key={`${scenario.id}-calc`}
                className="animate-stage-enter mt-3.5 flex w-full items-center justify-center rounded-[10px] border border-[#EBDBE5] bg-white px-3.5 py-2.5 text-[13px] font-semibold text-[#220B1E] shadow-xs"
              >
                <span className="tabular-nums-mono">{scenario.ruleCalculation}</span>
              </div>
            </button>

            {/* Connector 2 -> 3 */}
            <div aria-hidden="true" className="hidden items-center justify-center md:flex">
              <div className="relative h-[2px] w-10 overflow-hidden rounded-full bg-[#EBDBE5]">
                <div
                  className="h-full w-full origin-left bg-[#6B143C] transition-transform duration-300 ease-out"
                  style={{ transform: activeStep >= 2 ? "scaleX(1)" : "scaleX(0)" }}
                />
              </div>
            </div>

            {/* Step 3: ERiC-Validierung */}
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className={`group flex flex-col items-center rounded-[10px] p-3 text-center transition-all duration-250 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                activeStep === 2
                  ? "-translate-y-0.5 bg-[#FAF8FB] ring-1 ring-[#6B143C]/25"
                  : "opacity-80 hover:opacity-100"
              }`}
            >
              <span className="text-[11px] font-semibold tracking-wide text-[#70536A]">Step {STEP_LABELS[2].num}</span>
              <span className="mt-1 text-base font-bold tracking-[-0.02em] text-[#220B1E]">{STEP_LABELS[2].title}</span>
              <div key={`${scenario.id}-eric`} className="animate-stage-enter mt-3.5 flex w-full flex-col gap-2">
                <div className="tabular-nums-mono rounded-[8px] border border-[#EBDBE5] bg-[#FAF8FB] px-3 py-1.5 text-[13px] font-medium text-[#220B1E]">
                  {scenario.ericField}
                </div>
                <div
                  className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-200 ${
                    activeStep === 2 ? "bg-[#EAF6EE] text-[#166534]" : "bg-[#F7E8EF] text-[#6B143C]"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{scenario.ericStatus}</span>
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Scenario switcher + motion control */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {SCENARIOS.map((item, idx) => {
            const isSelected = idx === scenarioIdx;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectScenario(idx)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C] ${
                  isSelected
                    ? "bg-[#220B1E] text-white"
                    : "border border-[#EBDBE5] bg-white text-[#70536A] hover:text-[#220B1E]"
                }`}
              >
                {isSelected && !paused && !reducedMotion ? (
                  <span className="animate-hero-pulse h-1.5 w-1.5 rounded-full bg-[#F7E8EF]" aria-hidden="true" />
                ) : null}
                <span>{item.label}</span>
              </button>
            );
          })}

          {!reducedMotion ? (
            <button
              type="button"
              onClick={() => setPaused((prev) => !prev)}
              aria-label={paused ? "Animation fortsetzen" : "Animation pausieren"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EBDBE5] bg-white text-[#70536A] transition-colors hover:text-[#220B1E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B143C]"
            >
              {paused ? <Play className="h-3 w-3" strokeWidth={2} /> : <Pause className="h-3 w-3" strokeWidth={2} />}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

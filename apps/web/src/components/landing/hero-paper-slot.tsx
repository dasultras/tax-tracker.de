"use client";

import { cn } from "cn";
import { Check } from "lucide-react";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { STAMMFELDER, STEUERJAHR } from "@/lib/mock/tax-year";

const BARCODE = [
  [0, 2.5],
  [4.5, 1.2],
  [7.5, 3.5],
  [13, 1.5],
  [16.5, 2.5],
  [21, 4],
  [27, 1.2],
  [30, 2.5],
  [35, 1.5],
  [39, 3.5],
  [45, 1.5],
  [49, 4],
  [55, 1.2],
  [59, 3],
  [64, 1.5],
  [68, 3.5],
  [74, 2],
  [78, 1.2],
  [82, 4],
  [88, 1.5],
  [92, 3.5],
] as const;

const HOVER_LIMIT = 0.6;

function stammwert(feld: string): string {
  return STAMMFELDER.find((eintrag) => eintrag.feld === feld)?.anzeige ?? "";
}

function settle(paper: HTMLElement) {
  paper.dataset.hover = "false";
  paper.style.transform = "";
  paper.style.boxShadow = "";
}

function Zeile({ nr, className, children }: { nr?: number; className?: string; children: ReactNode }) {
  return (
    <>
      <span className="relative flex items-center justify-end pr-[0.5em] font-mono text-[0.95em] font-bold">{nr}</span>
      <div className={cn("relative", className)}>{children}</div>
    </>
  );
}

function Kreuz() {
  return (
    <span className="grid size-[1.4em] shrink-0 place-items-center bg-accent text-accent-foreground">
      <Check className="size-[1em]" strokeWidth={3.5} />
    </span>
  );
}

function Wert({ children }: { children: ReactNode }) {
  return (
    <span className="border border-foreground bg-white px-[0.6em] py-[0.2em] font-mono text-[1.05em] font-semibold whitespace-nowrap">
      {children}
    </span>
  );
}

function Feld({ label, wert }: { label: string; wert: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center justify-between gap-[0.6em] border border-foreground bg-white px-[0.8em] py-[0.45em]">
      <span className="truncate text-[0.95em] text-[#5E4258]">{label}</span>
      <span className="font-mono text-[1.05em] font-semibold whitespace-nowrap">{wert}</span>
    </span>
  );
}

// WHY: every size is in em and the font-size follows the width (cqw), so the scene keeps its proportions everywhere
export function HeroPaperSlot({ className }: { className?: string }) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const reducedMotion = useRef(true);

  useEffect(() => {
    const scene = sceneRef.current;
    const feed = feedRef.current;
    const paper = paperRef.current;
    if (!scene || !feed || !paper) return;

    reducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion.current) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      const vh = window.innerHeight;
      const slot = scene.getBoundingClientRect().bottom;
      const p = Math.min(1, Math.max(0, (vh * 0.75 - slot) / (vh * 0.45)));
      progress.current = p;
      feed.style.transform = `translateY(${(p * 104).toFixed(2)}%) scale(${(1 - p * 0.04).toFixed(3)})`;
      scene.dataset.ingested = String(p >= 0.95);
      if (p > HOVER_LIMIT) settle(paper);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  function tilt(event: PointerEvent<HTMLDivElement>) {
    const paper = paperRef.current;
    if (!paper || event.pointerType === "touch" || reducedMotion.current || progress.current > HOVER_LIMIT) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = (event.clientY - rect.top) / rect.height;
    paper.dataset.hover = "true";
    paper.style.transform = `rotateX(${(11 - ny * 4).toFixed(2)}deg) rotateY(${(nx * 6.5).toFixed(2)}deg) translateY(${(-1.25 + ny * 0.375).toFixed(3)}em)`;
    paper.style.boxShadow = `${(-nx * 1.25).toFixed(2)}em -1em 3.25em -0.75em rgb(34 11 30 / 0.2), 0 3.25em 5.75em -1.5em rgb(34 11 30 / 0.36), 0 0 0 1px rgb(107 20 60 / 0.22)`;
  }

  function release() {
    if (paperRef.current) settle(paperRef.current);
  }

  return (
    <div className={cn("@container mx-auto w-full max-w-[760px]", className)}>
      <div
        ref={sceneRef}
        role="img"
        aria-label={`Beispiel: Hauptvordruck ESt 1 A ${STEUERJAHR} mit maskierten Angaben, der in einem Schlitz verschwindet`}
        className="group/slot relative pb-[3em] text-[length:1.3cqw] text-foreground select-none"
      >
        <div className="absolute inset-x-0 bottom-[0.75em] z-[1] h-[4.5em] rounded-full border-[1.5px] border-accent/55 bg-[radial-gradient(ellipse_88%_74%_at_50%_58%,#060105_0%,#140411_46%,#3D1131_78%,#6B143C_100%)] shadow-[inset_0_1.4em_2.25em_rgb(0_0_0/0.94),inset_0_0.25em_0.75em_rgb(0_0_0/0.88),inset_0_-0.4em_1.25em_rgb(154_48_98/0.55),0_1px_0_rgb(255_255_255/0.95),0_1em_2.75em_-1.5em_rgb(34_11_30/0.35)] transition-shadow duration-300 group-data-[ingested=true]/slot:shadow-[inset_0_1.4em_2.25em_rgb(0_0_0/0.95),inset_0_0_2em_rgb(173_46_105/0.85),0_0_2.75em_-0.5em_rgb(107_20_60/0.55),0_1px_0_rgb(255_255_255/0.95)]" />

        <div className="relative z-[2] mx-auto h-[35em] w-[86%] translate-y-[0.25em] overflow-hidden px-[2em] pt-[2em]">
          <div
            ref={feedRef}
            onPointerMove={tilt}
            onPointerLeave={release}
            className="h-full origin-bottom transition-transform duration-[90ms] ease-linear will-change-transform [perspective:110em]"
          >
            <div
              ref={paperRef}
              className="group/paper relative min-h-[45em] origin-bottom [transform:rotateX(7deg)] bg-[linear-gradient(180deg,#FFFFFF_0%,#FCFAFB_85%,#F2EAEF_100%)] pt-[1.4em] pr-[2em] pb-[5em] pl-[3.6em] shadow-[0_-0.5em_2.25em_-0.75em_rgb(34_11_30/0.14),0_2.25em_4.25em_-1.25em_rgb(34_11_30/0.28),0_0_0_1px_rgb(34_11_30/0.12)] transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
            >
              <span className="pointer-events-none absolute inset-0 z-[8] bg-[linear-gradient(115deg,transparent_20%,rgb(255_255_255/0.55)_48%,transparent_76%)] opacity-0 transition-opacity duration-300 group-data-[hover=true]/paper:opacity-100" />
              <span className="absolute top-[0.9em] left-[0.9em] size-[1.4em] border-t-2 border-l-2 border-foreground" />
              <span className="absolute top-[0.9em] right-[0.9em] size-[1.4em] border-t-2 border-r-2 border-foreground" />

              <div className="absolute top-[4.4em] left-[1em] flex items-center gap-[0.3em]">
                <svg viewBox="0 0 12 100" className="h-[11.5em] w-[1.25em] fill-foreground">
                  {BARCODE.map(([y, height]) => (
                    <rect key={y} y={y} width="12" height={height} />
                  ))}
                </svg>
                <span className="rotate-180 font-mono text-[0.75em] tracking-[0.05em] text-muted-foreground [writing-mode:vertical-rl]">
                  202500315201
                </span>
              </div>

              <p className="text-center font-mono text-[0.9em] font-semibold tracking-[0.18em] text-muted-foreground uppercase">
                Hauptvordruck ESt 1 A · {STEUERJAHR}
              </p>
              <div className="mt-[0.8em] flex items-end justify-between gap-[1em] border-b-[1.5px] border-foreground pb-[0.9em] pl-[1.6em]">
                <div className="min-w-0">
                  <p className="text-[1.75em] leading-[1.15] font-extrabold tracking-[-0.02em]">
                    Einkommensteuererklärung {STEUERJAHR}
                  </p>
                  <p className="mt-[0.35em] truncate text-[0.95em] text-muted-foreground">
                    Zur Vorlage beim zuständigen Finanzamt · Vereinfachte Vorschau mit Beispieldaten
                  </p>
                </div>
                <span className="font-mono text-[3.2em] leading-none font-extrabold">{STEUERJAHR}</span>
              </div>

              <div className="relative mt-[1.1em] grid grid-cols-[1.6em_minmax(0,1fr)_14em]">
                <span className="absolute inset-y-0 right-0 left-[1.6em] border-[1.5px] border-foreground bg-[#E8DCE4]" />

                <div className="relative col-start-3 row-span-4 row-start-1 my-[0.8em] mr-[0.8em] flex flex-col items-center justify-center gap-[0.7em] border border-foreground bg-white p-[0.6em]">
                  <span className="font-mono text-[0.75em] tracking-[0.14em] text-muted-foreground uppercase">
                    Eingangsstempel
                  </span>
                  <span className="-rotate-6 rounded-full border-2 border-accent/80 bg-accent-subtle/50 px-[1em] py-[0.35em] text-center font-mono text-accent">
                    <span className="block text-[1.05em] font-extrabold tracking-[0.08em]">BEISPIEL {STEUERJAHR}</span>
                    <span className="block text-[0.8em]">ELSTER geplant</span>
                  </span>
                </div>

                <Zeile nr={1} className="flex items-center gap-[0.6em] px-[1em] pt-[1em] pb-[0.35em]">
                  <Kreuz />
                  <span className="text-[1.05em] font-semibold">Einkommensteuererklärung</span>
                </Zeile>
                <Zeile nr={2} className="flex items-center gap-[0.6em] px-[1em] py-[0.35em]">
                  <Kreuz />
                  <span className="text-[1.05em] font-semibold">Anlagen N, KAP, SO</span>
                </Zeile>
                <Zeile nr={3} className="flex items-center gap-[0.6em] px-[1em] py-[0.4em]">
                  <span className="text-[1.05em] font-semibold whitespace-nowrap">Steuernummer:</span>
                  <Wert>•••/••••/•••3</Wert>
                </Zeile>
                <Zeile nr={4} className="flex items-center gap-[0.6em] px-[1em] pt-[0.4em] pb-[1em]">
                  <span className="text-[1.05em] font-semibold whitespace-nowrap">An das Finanzamt:</span>
                  <Wert>Beispiel-Finanzamt</Wert>
                </Zeile>

                <Zeile className="col-span-2 mx-[1em] mb-[0.5em] flex items-center justify-between gap-[1em] bg-foreground px-[0.9em] py-[0.45em] text-primary-foreground">
                  <span className="text-[1.05em] font-bold">Allgemeine Angaben</span>
                  <span className="truncate font-mono text-[0.9em]">Bleibt auf deinem Server</span>
                </Zeile>

                <Zeile nr={6} className="col-span-2 flex gap-[0.8em] px-[1em] py-[0.3em]">
                  <Feld label="Identifikationsnummer" wert={stammwert("E0100081")} />
                  <Feld label="Geburtsdatum" wert={stammwert("E0100401")} />
                </Zeile>
                <Zeile nr={7} className="col-span-2 flex px-[1em] py-[0.3em]">
                  <Feld label="Name" wert={stammwert("E0100201")} />
                </Zeile>
                <Zeile nr={8} className="col-span-2 flex px-[1em] py-[0.3em]">
                  <Feld label="Vorname" wert={stammwert("E0100301")} />
                </Zeile>
                <Zeile nr={9} className="col-span-2 flex px-[1em] py-[0.3em]">
                  <Feld label="Straße (derzeitige Adresse)" wert="Beispielstraße ••" />
                </Zeile>
                <Zeile nr={10} className="col-span-2 flex gap-[0.8em] px-[1em] pt-[0.3em] pb-[1em]">
                  <Feld label="Postleitzahl" wert="•••••" />
                  <Feld label="Wohnort" wert="Beispielstadt" />
                </Zeile>
              </div>
            </div>
          </div>

          <span className="pointer-events-none absolute inset-x-[2em] bottom-0 z-[15] h-[6.75em] bg-[linear-gradient(to_top,rgb(8_2_7/0.72)_0%,rgb(24_6_20/0.32)_28%,rgb(34_11_30/0.08)_58%,transparent_100%)]" />
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-[0.75em] z-20 h-[2.25em] rounded-b-full border-x-[1.5px] border-b-[1.5px] border-accent/50 bg-[linear-gradient(to_bottom,transparent_0%,rgb(12_3_10/0.55)_38%,rgb(72_16_44/0.82)_78%,#8A4E6E_100%)] shadow-[0_1.5px_0_rgb(255_255_255/0.96)]" />
      </div>
    </div>
  );
}

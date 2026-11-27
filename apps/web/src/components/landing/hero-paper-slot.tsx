"use client";

import { cn } from "cn";
import { Check } from "lucide-react";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { STAMMFELDER, STEUERJAHR } from "@/lib/mock/tax-year";
import {
  applyScrollDelta,
  clampScrollY,
  computeShredDistance,
  computeUpperHover,
  createShredderState,
  REST_HOVER_POSE,
  stepShredder,
  type HoverPose,
} from "./shredder-state";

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

const STRIP_COUNT = 16;
const RIBBON_SEGMENTS = 12;
const PAPER_WIDTH_FRAC = 0.86;
const PAPER_STAGE_EM = 33;
const BEZEL_EM = 2.25;
const CHUTE_EM = 8.4;
const BEZEL_RATIO = BEZEL_EM / PAPER_STAGE_EM;
const CHUTE_RATIO = CHUTE_EM / PAPER_STAGE_EM;

interface StripSpec {
  splay: number;
  curlPhase: number;
  swayAmp: number;
  shadeBias: number;
  releaseDelay: number;
  dropDrift: number;
  dropSpin: number;
  tipJitter: number;
}

const STRIP_SPECS: readonly StripSpec[] = Array.from({ length: STRIP_COUNT }, (_, index) => {
  const norm = (index + 0.5) / STRIP_COUNT - 0.5;
  const alt = index % 2 === 0 ? 1 : -1;
  const wave = Math.sin(index * 1.9 + 0.5);
  return {
    splay: norm * 22 + alt * 3.8 + wave * 2.2,
    curlPhase: index * 1.05 + (alt > 0 ? 0.3 : 1.85),
    swayAmp: 0.72 + ((index * 37) % 10) * 0.055,
    shadeBias: alt > 0 ? 0.012 : 0.048,
    releaseDelay: Math.abs(norm) * 0.11 + ((index * 19) % 7) * 0.011,
    dropDrift: norm * 22 + wave * 9,
    dropSpin: alt * 0.075 + wave * 0.045,
    tipJitter: wave * 2.1,
  };
});

function stammwert(feld: string): string {
  return STAMMFELDER.find((eintrag) => eintrag.feld === feld)?.anzeige ?? "";
}

function easeOutQuart(t: number): number {
  const inv = 1 - Math.min(1, Math.max(0, t));
  return 1 - inv * inv * inv * inv;
}

// WHY: 16px per em matches the upper 66em × 35.25em ESt 1 A sheet 1:1 (exact multiple of 16 strips)
const TEX_EM = 16;
const TEX_WIDTH = 66 * TEX_EM;
const TEX_HEIGHT = Math.round((PAPER_STAGE_EM + BEZEL_EM) * TEX_EM);

function texEm(v: number): number {
  return v * TEX_EM;
}

function texFont(weight: number, sizeEm: number, family: string): string {
  return `${weight} ${texEm(sizeEm)}px ${family}`;
}

function resolveFormFonts(): { sans: string; mono: string } {
  const styles = getComputedStyle(document.documentElement);
  const sansVar = styles.getPropertyValue("--font-plus-jakarta-sans").trim();
  const monoVar = styles.getPropertyValue("--font-jetbrains-mono").trim();
  return {
    sans: sansVar ? `${sansVar}, system-ui, -apple-system, sans-serif` : "system-ui, -apple-system, sans-serif",
    mono: monoVar ? `${monoVar}, ui-monospace, Menlo, monospace` : "ui-monospace, Menlo, monospace",
  };
}

function paintFormTexture(canvas: HTMLCanvasElement): void {
  canvas.width = TEX_WIDTH;
  canvas.height = TEX_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { sans, mono } = resolveFormFonts();

  const W = TEX_WIDTH;
  const H = TEX_HEIGHT;
  const FG = "#220B1E";
  const MUTED = "#70536A";
  const LABEL = "#5E4258";
  const ACCENT = "#6B143C";

  // Paper gradient
  const paperGrad = ctx.createLinearGradient(0, 0, 0, H);
  paperGrad.addColorStop(0, "#FFFFFF");
  paperGrad.addColorStop(0.84, "#FCFAFB");
  paperGrad.addColorStop(1, "#F3ECEF");
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, W, H);

  // Top registration corners
  ctx.strokeStyle = FG;
  ctx.lineWidth = texEm(0.18);
  ctx.beginPath();
  ctx.moveTo(texEm(0.9), texEm(2.3));
  ctx.lineTo(texEm(0.9), texEm(0.9));
  ctx.lineTo(texEm(2.3), texEm(0.9));
  ctx.moveTo(W - texEm(2.3), texEm(0.9));
  ctx.lineTo(W - texEm(0.9), texEm(0.9));
  ctx.lineTo(W - texEm(0.9), texEm(2.3));
  ctx.stroke();

  // Left vertical barcode + rotated serial
  ctx.fillStyle = FG;
  for (const [y, h] of BARCODE) {
    ctx.fillRect(texEm(1), texEm(4.4 + (y / 100) * 11.5), texEm(1.25), Math.max(1.5, texEm((h / 100) * 11.5)));
  }
  ctx.save();
  ctx.translate(texEm(2.85), texEm(10.15));
  ctx.rotate(-Math.PI / 2);
  ctx.font = texFont(500, 0.75, mono);
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("202500315201", 0, 0);
  ctx.restore();

  // Content area: pl=3.6em, pr=2em
  const contentLeft = texEm(3.6);
  const contentRight = W - texEm(2);
  const contentCenter = (contentLeft + contentRight) * 0.5;

  // Eyebrow
  ctx.font = texFont(600, 0.9, mono);
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(`HAUPTVORDRUCK EST 1 A · ${STEUERJAHR}`, contentCenter, texEm(1.45));

  // Header title + subtitle + big year
  const headerLeft = texEm(5.2);
  ctx.textAlign = "left";
  ctx.font = texFont(800, 1.75, sans);
  ctx.fillStyle = FG;
  ctx.fillText(`Einkommensteuererklärung ${STEUERJAHR}`, headerLeft, texEm(3.15));

  ctx.font = texFont(400, 0.95, sans);
  ctx.fillStyle = MUTED;
  ctx.fillText(
    "Zur Vorlage beim zuständigen Finanzamt · Vereinfachte Vorschau mit Beispieldaten",
    headerLeft,
    texEm(5.4),
    contentRight - headerLeft - texEm(10.5),
  );

  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.font = texFont(800, 3.2, mono);
  ctx.fillStyle = FG;
  ctx.fillText(String(STEUERJAHR), contentRight, texEm(6.35));

  // Header divider
  ctx.strokeStyle = FG;
  ctx.lineWidth = texEm(0.14);
  ctx.beginPath();
  ctx.moveTo(contentLeft, texEm(7.25));
  ctx.lineTo(contentRight, texEm(7.25));
  ctx.stroke();

  // Main form grid frame
  const tableLeft = texEm(5.2);
  const tableTop = texEm(8.35);
  const tableWidth = contentRight - tableLeft;
  const tableHeight = texEm(25.3);
  ctx.fillStyle = "#E8DCE4";
  ctx.fillRect(tableLeft, tableTop, tableWidth, tableHeight);
  ctx.strokeStyle = FG;
  ctx.lineWidth = texEm(0.14);
  ctx.strokeRect(tableLeft, tableTop, tableWidth, tableHeight);

  // Stamp box (right column of rows 1-4)
  const stampW = texEm(13.2);
  const stampX = contentRight - texEm(0.8) - stampW;
  const stampY = tableTop + texEm(0.8);
  const stampH = texEm(8.75);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(stampX, stampY, stampW, stampH);
  ctx.strokeStyle = FG;
  ctx.lineWidth = texEm(0.09);
  ctx.strokeRect(stampX, stampY, stampW, stampH);

  ctx.font = texFont(500, 0.72, mono);
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("EINGANGSSTEMPEL", stampX + stampW * 0.5, stampY + texEm(1.45));

  // Rotated pill stamp
  ctx.save();
  ctx.translate(stampX + stampW * 0.5, stampY + texEm(5.35));
  ctx.rotate((-6 * Math.PI) / 180);
  const pillW = texEm(10.6);
  const pillH = texEm(3.15);
  const pillR = pillH * 0.5;
  ctx.beginPath();
  ctx.arc(-pillW * 0.5 + pillR, 0, pillR, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(pillW * 0.5 - pillR, 0, pillR, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.closePath();
  ctx.fillStyle = "rgba(247, 232, 239, 0.55)";
  ctx.fill();
  ctx.strokeStyle = "rgba(107, 20, 60, 0.8)";
  ctx.lineWidth = texEm(0.18);
  ctx.stroke();

  ctx.fillStyle = ACCENT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = texFont(800, 1.0, mono);
  ctx.fillText(`BEISPIEL ${STEUERJAHR}`, 0, -texEm(0.45));
  ctx.font = texFont(500, 0.78, mono);
  ctx.fillText("ELSTER geplant", 0, texEm(0.65));
  ctx.restore();

  const drawRowNumber = (nr: number, centerY: number) => {
    ctx.font = texFont(700, 0.95, mono);
    ctx.fillStyle = FG;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(String(nr), tableLeft - texEm(0.5), centerY);
  };

  const drawCheckboxRow = (nr: number, centerY: number, text: string) => {
    drawRowNumber(nr, centerY);
    const boxX = tableLeft + texEm(1);
    const boxSize = texEm(1.4);
    const boxY = centerY - boxSize * 0.5;
    ctx.fillStyle = ACCENT;
    ctx.fillRect(boxX, boxY, boxSize, boxSize);

    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = texEm(0.2);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(boxX + boxSize * 0.24, boxY + boxSize * 0.53);
    ctx.lineTo(boxX + boxSize * 0.43, boxY + boxSize * 0.73);
    ctx.lineTo(boxX + boxSize * 0.78, boxY + boxSize * 0.3);
    ctx.stroke();

    ctx.font = texFont(600, 1.05, sans);
    ctx.fillStyle = FG;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, boxX + boxSize + texEm(0.6), centerY);
  };

  const drawInlineValueRow = (nr: number, centerY: number, label: string, value: string) => {
    drawRowNumber(nr, centerY);
    const startX = tableLeft + texEm(1);
    ctx.font = texFont(600, 1.05, sans);
    ctx.fillStyle = FG;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, startX, centerY);
    const labelW = ctx.measureText(label).width;

    ctx.font = texFont(600, 1.05, mono);
    const valW = ctx.measureText(value).width;
    const boxX = startX + labelW + texEm(0.6);
    const boxW = Math.min(stampX - texEm(0.9) - boxX, valW + texEm(1.2));
    const boxH = texEm(1.85);
    const boxY = centerY - boxH * 0.5;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(boxX, boxY, boxW, boxH);
    ctx.strokeStyle = FG;
    ctx.lineWidth = texEm(0.09);
    ctx.strokeRect(boxX, boxY, boxW, boxH);

    ctx.fillStyle = FG;
    ctx.fillText(value, boxX + texEm(0.6), centerY, Math.max(1, boxW - texEm(1.2)));
  };

  // Rows 1-4
  drawCheckboxRow(1, tableTop + texEm(1.75), "Einkommensteuererklärung");
  drawCheckboxRow(2, tableTop + texEm(3.85), "Anlagen N, KAP, SO");
  drawInlineValueRow(3, tableTop + texEm(6.15), "Steuernummer:", "•••/••••/•••3");
  drawInlineValueRow(4, tableTop + texEm(8.55), "An das Finanzamt:", "Beispiel-Finanzamt");

  // Dark section bar ("Allgemeine Angaben")
  const barX = tableLeft + texEm(1);
  const barY = tableTop + texEm(10.35);
  const barW = tableWidth - texEm(2);
  const barH = texEm(2.1);
  ctx.fillStyle = FG;
  ctx.fillRect(barX, barY, barW, barH);

  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "left";
  ctx.font = texFont(700, 1.05, sans);
  ctx.fillText("Allgemeine Angaben", barX + texEm(0.9), barY + barH * 0.5);
  ctx.textAlign = "right";
  ctx.font = texFont(400, 0.9, mono);
  ctx.fillText("Bleibt auf deinem Server", barX + barW - texEm(0.9), barY + barH * 0.5);

  const drawFieldBox = (x: number, y: number, w: number, h: number, label: string, value: string) => {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = FG;
    ctx.lineWidth = texEm(0.09);
    ctx.strokeRect(x, y, w, h);

    const cy = y + h * 0.5;
    ctx.textBaseline = "middle";
    ctx.font = texFont(600, 1.05, mono);
    const valW = ctx.measureText(value).width;
    ctx.fillStyle = FG;
    ctx.textAlign = "right";
    ctx.fillText(value, x + w - texEm(0.8), cy);

    const maxLabelW = Math.max(1, w - texEm(2.2) - valW);
    ctx.font = texFont(400, 0.95, sans);
    ctx.fillStyle = LABEL;
    ctx.textAlign = "left";
    ctx.fillText(label, x + texEm(0.8), cy, maxLabelW);
  };

  // Rows 6-10
  const fieldRows: readonly { nr: number; fields: readonly [string, string][] }[] = [
    {
      nr: 6,
      fields: [
        ["Identifikationsnummer", stammwert("E0100081")],
        ["Geburtsdatum", stammwert("E0100401")],
      ],
    },
    { nr: 7, fields: [["Name", stammwert("E0100201")]] },
    { nr: 8, fields: [["Vorname", stammwert("E0100301")]] },
    { nr: 9, fields: [["Straße (derzeitige Adresse)", "Beispielstraße ••"]] },
    {
      nr: 10,
      fields: [
        ["Postleitzahl", "•••••"],
        ["Wohnort", "Beispielstadt"],
      ],
    },
  ];

  const fieldH = texEm(2.05);
  const rowStep = texEm(2.5);
  const gap = texEm(0.8);
  let rowY = barY + barH + texEm(0.65);

  for (const row of fieldRows) {
    drawRowNumber(row.nr, rowY + fieldH * 0.5);
    const count = row.fields.length;
    const cellW = (barW - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const entry = row.fields[i];
      if (!entry) continue;
      drawFieldBox(barX + i * (cellW + gap), rowY, cellW, fieldH, entry[0], entry[1]);
    }
    rowY += rowStep;
  }
}

// WHY: offscreen texture mirrors the full ESt 1 A sheet so shredded strips carry real text, values and stamp slices
function buildFormTexture(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  paintFormTexture(canvas);
  return canvas;
}

function drawShredStrips(
  ctx: CanvasRenderingContext2D,
  texture: HTMLCanvasElement,
  width: number,
  height: number,
  shredProgress: number,
  isClearing: boolean,
  clearTime: number,
  sway: number,
) {
  ctx.clearRect(0, 0, width, height);
  if (!isClearing && shredProgress <= 0.002) return;

  const paperWidth = width * PAPER_WIDTH_FRAC;
  const paperLeft = (width - paperWidth) * 0.5;
  const stripBaseW = paperWidth / STRIP_COUNT;
  const texStripW = texture.width / STRIP_COUNT;
  const scale = paperWidth / 650;
  const totalTexNorm = 1 + BEZEL_RATIO;

  for (let i = 0; i < STRIP_COUNT; i++) {
    const spec = STRIP_SPECS[i];
    if (!spec) continue;

    let yStart = 0;
    let yEnd = height;
    let alpha = 1;
    let extraDrift = 0;
    let dropSpin = 0;

    if (isClearing) {
      const localT = Math.max(0, clearTime - spec.releaseDelay);
      const dropFrac = 0.45 * localT + 4.1 * localT * localT;
      if (dropFrac >= 1.08) continue;
      yStart = dropFrac * height;
      yEnd = height;
      alpha = Math.min(1, Math.max(0, 1 - Math.max(0, dropFrac - 0.32) / 0.66));
      extraDrift = spec.dropDrift * localT * localT * 2.4 * scale;
      dropSpin = spec.dropSpin * Math.min(1.5, localT * 3.2);
    } else {
      const visibleFrac = Math.min(1, shredProgress / CHUTE_RATIO);
      if (visibleFrac <= 0.005) continue;
      yStart = 0;
      yEnd = Math.min(height, visibleFrac * height + spec.tipJitter * scale * visibleFrac);
    }

    const span = yEnd - yStart;
    if (span <= 0.5 || alpha <= 0.01) continue;

    const baseCenterX = paperLeft + (i + 0.5) * stripBaseW;
    const segments = Math.max(4, Math.round((span / height) * RIBBON_SEGMENTS));

    ctx.save();
    ctx.globalAlpha = alpha;

    for (let seg = 0; seg < segments; seg++) {
      const f0 = seg / segments;
      const f1 = (seg + 1) / segments;
      const py0 = yStart + f0 * span;
      const py1 = yStart + f1 * span;
      const u0 = py0 / height;
      const u1 = py1 / height;

      const xShift0 = (spec.splay * u0 * u0 + sway * spec.swayAmp * u0 * u0) * scale + extraDrift * u0;
      const xShift1 = (spec.splay * u1 * u1 + sway * spec.swayAmp * u1 * u1) * scale + extraDrift * u1;

      const curl0 = Math.sin(u0 * 2.3 + spec.curlPhase);
      const curl1 = Math.sin(u1 * 2.3 + spec.curlPhase);
      const gapTaper0 = 0.468 - 0.048 * u0;
      const gapTaper1 = 0.468 - 0.048 * u1;
      const halfW0 = stripBaseW * gapTaper0 * (1 - 0.14 * Math.abs(curl0));
      const halfW1 = stripBaseW * gapTaper1 * (1 - 0.14 * Math.abs(curl1));

      const cx0 = baseCenterX + xShift0;
      const cx1 = baseCenterX + xShift1;
      const segH = py1 - py0 + 0.7;
      const avgHalfW = (halfW0 + halfW1) * 0.5;
      const avgCx = (cx0 + cx1) * 0.5;

      const sheetV0 = isClearing
        ? (((py0 - yStart) / height) * CHUTE_RATIO) / totalTexNorm
        : (1 - shredProgress + BEZEL_RATIO + u0 * CHUTE_RATIO) / totalTexNorm;
      const sheetV1 = isClearing
        ? (((py1 - yStart) / height) * CHUTE_RATIO) / totalTexNorm
        : (1 - shredProgress + BEZEL_RATIO + u1 * CHUTE_RATIO) / totalTexNorm;
      const sy = Math.min(texture.height - 2, Math.max(0, sheetV0 * texture.height));
      const sh = Math.max(1, Math.min(texture.height - sy, (sheetV1 - sheetV0) * texture.height));

      const angle = Math.atan2(cx1 - cx0, Math.max(0.5, py1 - py0)) - dropSpin * f0;
      const edgePx = Math.max(0.65, 0.75 * scale);

      ctx.save();
      ctx.translate(avgCx, py0);
      ctx.rotate(-angle);

      ctx.fillStyle = "rgb(34 11 30 / 0.075)";
      ctx.fillRect(-avgHalfW + 1.5 * scale, 1.3 * scale, avgHalfW * 2, segH);

      ctx.drawImage(texture, i * texStripW, sy, texStripW, sh, -avgHalfW, 0, avgHalfW * 2, segH);

      const bendShade = spec.shadeBias + Math.max(0, -curl0) * 0.095;
      if (bendShade > 0.005) {
        ctx.fillStyle = `rgb(34 11 30 / ${bendShade.toFixed(3)})`;
        ctx.fillRect(-avgHalfW, 0, avgHalfW * 2, segH);
      }

      if (py0 < height * 0.22) {
        const ao = (1 - py0 / (height * 0.22)) * 0.36;
        ctx.fillStyle = `rgb(18 4 15 / ${ao.toFixed(3)})`;
        ctx.fillRect(-avgHalfW, 0, avgHalfW * 2, segH);
      }

      ctx.fillStyle = "rgb(34 11 30 / 0.16)";
      ctx.fillRect(-avgHalfW, 0, edgePx, segH);
      ctx.fillStyle = "rgb(255 255 255 / 0.65)";
      ctx.fillRect(avgHalfW - edgePx, 0, edgePx, segH);

      ctx.restore();
    }

    ctx.restore();
  }

  ctx.save();
  ctx.globalCompositeOperation = "destination-in";
  const fade = ctx.createLinearGradient(0, 0, 0, height);
  fade.addColorStop(0, "rgb(0 0 0 / 1)");
  fade.addColorStop(0.54, "rgb(0 0 0 / 0.96)");
  fade.addColorStop(0.84, "rgb(0 0 0 / 0.28)");
  fade.addColorStop(1, "rgb(0 0 0 / 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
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
  const stageRef = useRef<HTMLDivElement>(null);
  const hingeRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const sheenRef = useRef<HTMLSpanElement>(null);
  const contactShadowRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const stateRef = useRef(createShredderState());
  const hoverTargetRef = useRef<HoverPose>(REST_HOVER_POSE);
  const hoverCurrentRef = useRef<HoverPose>({ ...REST_HOVER_POSE });
  const reducedMotionRef = useRef(true);
  const wakeLoopRef = useRef<() => void>(() => {});

  useEffect(() => {
    const scene = sceneRef.current;
    const stage = stageRef.current;
    const hinge = hingeRef.current;
    const feed = feedRef.current;
    const sheen = sheenRef.current;
    const contactShadow = contactShadowRef.current;
    const canvas = canvasRef.current;
    if (!scene || !stage || !hinge || !feed || !sheen || !contactShadow || !canvas) return;

    reducedMotionRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotionRef.current) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const formTexture = buildFormTexture();
    const state = stateRef.current;
    let disposed = false;

    const readScrollY = () => {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      return clampScrollY(window.scrollY, maxScroll);
    };

    let canvasCssWidth = 0;
    let canvasCssHeight = 0;
    let swayPos = 0;
    let swayVel = 0;
    let lastScrollY = readScrollY();
    let wasInActiveZone = false;
    let touchActive = false;
    let momentumUntil = 0;
    let frame = 0;
    let lastTime = 0;

    const measureZone = () => {
      const rect = scene.getBoundingClientRect();
      const stageHeight = stage.getBoundingClientRect().height;
      const vh = window.innerHeight;
      return {
        inActiveZone: rect.bottom > vh * 0.12 && rect.top < vh * 0.92,
        isVisible: rect.bottom > 0 && rect.top < vh,
        stageHeight,
        shredDistance: computeShredDistance(stageHeight),
      };
    };

    const syncScroll = (zone: ReturnType<typeof measureZone>) => {
      const currentY = readScrollY();
      const deltaY = currentY - lastScrollY;
      lastScrollY = currentY;
      if (deltaY === 0) return false;

      applyScrollDelta(state, {
        deltaY,
        scrollY: currentY,
        shredDistance: zone.shredDistance,
        inActiveZone: zone.inActiveZone,
        wasInActiveZone,
      });
      return true;
    };

    wasInActiveZone = measureZone().inActiveZone;

    const syncCanvasSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvasCssWidth = rect.width;
      canvasCssHeight = rect.height;
      const targetW = Math.max(1, Math.round(rect.width * dpr));
      const targetH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const render = (now: number) => {
      frame = 0;
      const dt = lastTime ? Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000)) : 1 / 60;
      lastTime = now;

      const zone = measureZone();
      // WHY: iOS Safari can throttle scroll events during touch drag/momentum; polling in rAF keeps feed in sync
      const scrolled = syncScroll(zone);
      wasInActiveZone = zone.inActiveZone;
      if (scrolled && !touchActive) momentumUntil = Math.max(momentumUntil, now + 220);

      const shredMoving = stepShredder(state, dt, zone.isVisible);

      if (state.feedVelocity > 0.02) {
        swayVel += Math.sin(state.displayShred * 42) * state.feedVelocity * 28 * dt;
      }
      swayVel += (-26 * swayPos - 5.2 * swayVel) * dt;
      swayPos += swayVel * dt;
      const swaySettled = Math.abs(swayPos) < 0.01 && Math.abs(swayVel) < 0.01;
      if (swaySettled) {
        swayPos = 0;
        swayVel = 0;
      }

      const hoverTarget =
        state.phase === "clearing" || state.phase === "returning" || state.feedVelocity > 0.2
          ? REST_HOVER_POSE
          : hoverTargetRef.current;
      const cur = hoverCurrentRef.current;
      const hoverBlend = 1 - Math.exp(-dt * 12);
      cur.tiltX += (hoverTarget.tiltX - cur.tiltX) * hoverBlend;
      cur.skewX += (hoverTarget.skewX - cur.skewX) * hoverBlend;
      cur.flex += (hoverTarget.flex - cur.flex) * hoverBlend;
      cur.sheenX += (hoverTarget.sheenX - cur.sheenX) * hoverBlend;

      const hoverMoving =
        Math.abs(hoverTarget.tiltX - cur.tiltX) > 0.015 ||
        Math.abs(hoverTarget.skewX - cur.skewX) > 0.008 ||
        Math.abs(hoverTarget.flex - cur.flex) > 0.005;

      // INVARIANT: origin-bottom + rotateX/skewX keeps the bottom edge stationary inside the shredder jaws
      const cuttingActive = state.phase === "ready" && state.feedVelocity > 0.04;
      const cutterJitterDeg = cuttingActive ? Math.sin(state.displayShred * 95) * 0.11 : 0;
      hinge.style.transform = `rotateX(${cur.tiltX.toFixed(2)}deg) skewX(${(cur.skewX + cutterJitterDeg).toFixed(2)}deg)`;

      // WHY: pure pixel translate3d avoids WebKit dropping mixed calc(% + px) inside 3D transforms
      let shadowOpacity = 1;
      if (state.phase === "returning") {
        const eased = easeOutQuart(state.returnProgress);
        const dropPx = (1 - eased) * -(zone.stageHeight * (2.2 / PAPER_STAGE_EM));
        const scale = 0.986 + eased * 0.014;
        const fadeIn = Math.min(1, state.returnProgress * 1.65);
        feed.style.opacity = fadeIn.toFixed(3);
        feed.style.transform = `translate3d(0, ${dropPx.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        shadowOpacity = eased;
      } else if (state.phase === "clearing") {
        feed.style.opacity = "0";
        feed.style.transform = `translate3d(0, ${(zone.stageHeight * 1.02).toFixed(2)}px, 0)`;
        shadowOpacity = 0;
      } else {
        const bitePx = cuttingActive ? Math.sin(state.displayShred * 135) * 0.45 : 0;
        const feedPx = state.displayShred * zone.stageHeight * 1.02 + bitePx;
        feed.style.opacity = "1";
        feed.style.transform = `translate3d(0, ${feedPx.toFixed(2)}px, 0)`;
        shadowOpacity = Math.min(1, Math.max(0, (1 - state.displayShred) / 0.08));
      }

      contactShadow.style.opacity = shadowOpacity.toFixed(3);
      sheen.style.opacity = (cur.flex * 0.85).toFixed(3);
      sheen.style.backgroundPosition = `${(cur.sheenX * 100).toFixed(1)}% 0%`;

      scene.dataset.shredding = String(cuttingActive);
      scene.dataset.phase = state.phase;

      if (canvasCssWidth > 0 && canvasCssHeight > 0) {
        drawShredStrips(
          ctx,
          formTexture,
          canvasCssWidth,
          canvasCssHeight,
          state.displayShred,
          state.phase === "clearing",
          state.phaseTime,
          swayPos,
        );
      }

      const trackingTouch = (touchActive || now < momentumUntil) && (zone.isVisible || wasInActiveZone);
      if (
        shredMoving ||
        hoverMoving ||
        !swaySettled ||
        trackingTouch ||
        state.phase === "clearing" ||
        state.phase === "returning"
      ) {
        frame = requestAnimationFrame(render);
      } else {
        lastTime = 0;
      }
    };

    const wake = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    wakeLoopRef.current = wake;

    const onScroll = () => {
      const zone = measureZone();
      if (!syncScroll(zone)) return;
      wasInActiveZone = zone.inActiveZone;
      wake();
    };

    const onTouchStart = () => {
      touchActive = true;
      if (measureZone().isVisible) wake();
    };

    const onTouchMove = () => {
      if (measureZone().isVisible || wasInActiveZone) wake();
    };

    const onTouchEnd = () => {
      touchActive = false;
      if (measureZone().isVisible || wasInActiveZone) {
        momentumUntil = performance.now() + 650;
        wake();
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      syncCanvasSize();
      wake();
    });
    resizeObserver.observe(canvas);
    syncCanvasSize();
    wake();

    // Repaint offscreen texture once Plus Jakarta Sans / JetBrains Mono finish loading
    void document.fonts?.ready.then(() => {
      if (disposed) return;
      paintFormTexture(formTexture);
      wake();
    });

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", wake, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      disposed = true;
      wakeLoopRef.current = () => {};
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", wake);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      resizeObserver.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" || reducedMotionRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const state = stateRef.current;
    hoverTargetRef.current = computeUpperHover({
      pointerX: event.clientX - rect.left,
      pointerY: event.clientY - rect.top,
      stageWidth: rect.width,
      stageHeight: rect.height,
      shredProgress: state.displayShred,
      phase: state.phase,
      feedVelocity: state.feedVelocity,
    });
    wakeLoopRef.current();
  }

  function handlePointerLeave() {
    if (reducedMotionRef.current) return;
    hoverTargetRef.current = REST_HOVER_POSE;
    wakeLoopRef.current();
  }

  return (
    <div className={cn("@container mx-auto w-full max-w-[760px]", className)}>
      <div
        ref={sceneRef}
        role="img"
        aria-label={`Beispiel: Hauptvordruck ESt 1 A ${STEUERJAHR} mit maskierten Angaben, der beim Scrollen geschreddert wird`}
        className="group/shredder relative text-[length:1.3cqw] text-foreground select-none"
      >
        <div className="relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[5.5%] bottom-[-0.2em] z-[4] h-[0.95em] rounded-t-[0.45em] border-x border-t border-primary-border/75 bg-[linear-gradient(180deg,#2A1025_0%,#0B020A_55%,#050104_100%)]"
          >
            <span className="absolute inset-x-[1.6%] bottom-[0.18em] h-[0.42em] rounded-full bg-[#050104] shadow-[inset_0_2px_4px_rgb(0_0_0/0.92)]" />
            <span className="absolute inset-x-[1.6%] bottom-[0.18em] h-[0.42em] bg-[repeating-linear-gradient(90deg,transparent_0,transparent_calc(6.25%-1px),rgb(255_255_255/0.09)_calc(6.25%-1px),rgb(255_255_255/0.09)_6.25%)]" />
          </div>

          {/* WHY: overflow-hidden mask avoids WebKit compositing bugs with negative clip-path inset around 3D transforms */}
          <div className="pointer-events-none relative isolate z-[10] -mt-[5em] overflow-hidden pt-[5em]">
            <div
              ref={stageRef}
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              className="pointer-events-auto relative mx-auto h-[33em] w-[86%]"
            >
              <div className="h-full [perspective:115em]">
                <div ref={hingeRef} className="h-full origin-bottom [transform:rotateX(2.5deg)] will-change-transform">
                  <div ref={feedRef} className="h-full will-change-transform">
                    <div className="relative min-h-[38em] bg-[linear-gradient(180deg,#FFFFFF_0%,#FCFAFB_84%,#F3ECEF_100%)] pt-[1.4em] pr-[2em] pb-[4em] pl-[3.6em] shadow-[0_-0.4em_1.8em_-0.7em_rgb(34_11_30/0.12),0_1.6em_3.4em_-1.2em_rgb(34_11_30/0.22),0_0_0_1px_rgb(34_11_30/0.12)]">
                      <span
                        ref={sheenRef}
                        aria-hidden="true"
                        style={{
                          opacity: 0,
                          backgroundSize: "200% 100%",
                          maskImage: "linear-gradient(to bottom, black 0%, black 48%, transparent 78%)",
                          WebkitMaskImage: "linear-gradient(to bottom, black 0%, black 48%, transparent 78%)",
                        }}
                        className="pointer-events-none absolute inset-0 z-[8] bg-[linear-gradient(112deg,transparent_28%,rgb(255_255_255/0.62)_50%,transparent_72%)]"
                      />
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
                            <span className="block text-[1.05em] font-extrabold tracking-[0.08em]">
                              BEISPIEL {STEUERJAHR}
                            </span>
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
                </div>
              </div>

              <span
                ref={contactShadowRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-[2.5em] bg-[linear-gradient(to_top,rgb(14_3_12/0.5)_0%,rgb(34_11_30/0.14)_45%,transparent_100%)]"
              />
            </div>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="relative z-[20] -mt-[0.12em] h-[2.25em] rounded-[0.65em] border border-primary-border/80 bg-[linear-gradient(180deg,#351630_0%,#220B1E_48%,#150512_100%)] shadow-[inset_0_1px_0_rgb(255_255_255/0.2),inset_0_-1px_0_rgb(107_20_60/0.35),0_1.1em_2.4em_-0.9em_rgb(34_11_30/0.38)]"
        >
          <span className="absolute inset-x-[6.8%] top-0 h-[0.16em] rounded-b-full bg-[#070206]/90" />
          <span className="absolute top-1/2 right-[2.6%] size-[0.42em] -translate-y-1/2 rounded-full bg-primary-border transition-[background-color,box-shadow] duration-200 group-data-[shredding=true]/shredder:bg-[#E04E8E] group-data-[shredding=true]/shredder:shadow-[0_0_0.75em_rgb(224_78_142/0.75)]" />
        </div>

        <div aria-hidden="true" className="pointer-events-none relative z-[12] h-[5.8em] w-full">
          <span className="absolute inset-x-[7%] top-0 h-[0.35em] bg-[linear-gradient(to_bottom,rgb(14_3_12/0.34),transparent)]" />
          <canvas ref={canvasRef} className="absolute inset-x-0 top-0 h-[8.4em] w-full" />
        </div>
      </div>
    </div>
  );
}

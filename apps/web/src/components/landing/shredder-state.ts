export type ShredPhase = "ready" | "clearing" | "returning" | "cooldown";

export interface ShredderState {
  phase: ShredPhase;
  targetShred: number;
  displayShred: number;
  feedVelocity: number;
  phaseTime: number;
  returnProgress: number;
  cooldownUpScroll: number;
  scrolledUpSinceComplete: boolean;
}

export interface ScrollInput {
  deltaY: number;
  scrollY: number;
  shredDistance: number;
  inActiveZone: boolean;
  wasInActiveZone: boolean;
}

export interface HoverInput {
  pointerX: number;
  pointerY: number;
  stageWidth: number;
  stageHeight: number;
  shredProgress: number;
  phase: ShredPhase;
  feedVelocity: number;
}

export interface HoverPose {
  active: boolean;
  tiltX: number;
  skewX: number;
  flex: number;
  sheenX: number;
}

export const REST_TILT_X = 2.5;
export const HOVER_SHRED_LIMIT = 0.65;
export const HOVER_CLAMP_START = 0.54;
export const CLEAR_DURATION = 0.78;
export const RETURN_DURATION = 0.72;
export const REARM_UP_SCROLL_PX = 24;
export const MIN_SHRED_DISTANCE_PX = 120;
export const MAX_SHRED_DISTANCE_PX = 430;

const SHRED_COMPLETE_EPS = 0.992;
const TOP_REARM_SCROLL_Y = 16;

export function clampScrollY(rawScrollY: number, maxScrollY: number): number {
  return Math.min(Math.max(0, maxScrollY), Math.max(0, rawScrollY));
}

export function computeShredDistance(stageHeight: number): number {
  return Math.min(MAX_SHRED_DISTANCE_PX, Math.max(MIN_SHRED_DISTANCE_PX, stageHeight * 1.18));
}

export const REST_HOVER_POSE: HoverPose = {
  active: false,
  tiltX: REST_TILT_X,
  skewX: 0,
  flex: 0,
  sheenX: 0.5,
};

export function createShredderState(): ShredderState {
  return {
    phase: "ready",
    targetShred: 0,
    displayShred: 0,
    feedVelocity: 0,
    phaseTime: 0,
    returnProgress: 1,
    cooldownUpScroll: 0,
    scrolledUpSinceComplete: false,
  };
}

function resetToFresh(state: ShredderState, nextPhase: "ready" | "cooldown") {
  state.phase = nextPhase;
  state.targetShred = 0;
  state.displayShred = 0;
  state.feedVelocity = 0;
  state.phaseTime = 0;
  state.returnProgress = 1;
  state.cooldownUpScroll = 0;
  state.scrolledUpSinceComplete = false;
}

export function applyScrollDelta(state: ShredderState, input: ScrollInput): void {
  const { deltaY, scrollY, shredDistance, inActiveZone, wasInActiveZone } = input;
  if (deltaY === 0 || shredDistance <= 0) return;

  if (deltaY < 0) {
    if (state.phase === "clearing" || state.phase === "returning") {
      state.scrolledUpSinceComplete = true;
      return;
    }
    if (state.phase === "cooldown") {
      state.cooldownUpScroll += -deltaY;
      if (state.cooldownUpScroll >= REARM_UP_SCROLL_PX || scrollY <= TOP_REARM_SCROLL_Y) {
        state.phase = "ready";
        state.cooldownUpScroll = 0;
      }
    }
    return;
  }

  if (state.phase === "clearing" || state.phase === "returning") {
    state.scrolledUpSinceComplete = false;
    return;
  }

  if (state.phase === "cooldown") {
    state.cooldownUpScroll = 0;
    return;
  }

  if (!inActiveZone && !wasInActiveZone) return;
  state.targetShred = Math.min(1, state.targetShred + deltaY / shredDistance);
}

export function stepShredder(state: ShredderState, rawDt: number, isVisible: boolean): boolean {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));

  if (state.phase === "ready") {
    if (state.targetShred >= 1 && !isVisible) {
      resetToFresh(state, "cooldown");
      return false;
    }

    const prev = state.displayShred;
    const blend = 1 - Math.exp(-dt * 15);
    let next = prev + (state.targetShred - prev) * blend;
    if (Math.abs(state.targetShred - next) < 0.0005) next = state.targetShred;

    state.displayShred = next;
    state.feedVelocity = Math.max(0, (next - prev) / dt);

    if (state.targetShred >= 1 && next >= SHRED_COMPLETE_EPS) {
      state.phase = "clearing";
      state.displayShred = 1;
      state.feedVelocity = 0;
      state.phaseTime = 0;
      state.scrolledUpSinceComplete = false;
      return true;
    }

    return Math.abs(state.targetShred - next) > 0.0005 || state.feedVelocity > 0.005;
  }

  if (state.phase === "clearing") {
    state.phaseTime += dt;
    state.feedVelocity = 0;

    if (state.phaseTime >= CLEAR_DURATION) {
      if (!isVisible) {
        resetToFresh(state, state.scrolledUpSinceComplete ? "ready" : "cooldown");
        return false;
      }
      state.phase = "returning";
      state.phaseTime = 0;
      state.targetShred = 0;
      state.displayShred = 0;
      state.returnProgress = 0;
    }
    return true;
  }

  if (state.phase === "returning") {
    state.phaseTime += dt;
    state.returnProgress = Math.min(1, state.phaseTime / RETURN_DURATION);

    if (state.returnProgress >= 1) {
      resetToFresh(state, state.scrolledUpSinceComplete ? "ready" : "cooldown");
      return false;
    }
    return true;
  }

  state.feedVelocity = 0;
  return false;
}

export function computeUpperHover(input: HoverInput): HoverPose {
  const { pointerX, pointerY, stageWidth, stageHeight, shredProgress, phase, feedVelocity } = input;
  if (phase !== "ready" && phase !== "cooldown") return REST_HOVER_POSE;
  if (shredProgress >= HOVER_SHRED_LIMIT || feedVelocity > 0.25) return REST_HOVER_POSE;
  if (stageWidth <= 0 || stageHeight <= 0) return REST_HOVER_POSE;

  const paperTop = shredProgress * stageHeight;
  const visibleHeight = stageHeight - paperTop;
  if (pointerY < paperTop || pointerY > stageHeight || visibleHeight <= 0) return REST_HOVER_POSE;

  // INVARIANT: bottom zone sits clamped inside the shredder jaws and must not react to hover
  const sheetY = (pointerY - paperTop) / visibleHeight;
  if (sheetY >= HOVER_CLAMP_START) return REST_HOVER_POSE;

  const ramp = Math.min(1, Math.max(0, (HOVER_CLAMP_START - sheetY) / (HOVER_CLAMP_START - 0.06)));
  const smooth = ramp * ramp * (3 - 2 * ramp);
  const lengthFactor = Math.min(1, Math.max(0, (HOVER_SHRED_LIMIT - shredProgress) / HOVER_SHRED_LIMIT));
  const flex = smooth * Math.sqrt(lengthFactor);
  if (flex <= 0.005) return REST_HOVER_POSE;

  const nx = Math.min(1, Math.max(-1, (pointerX / stageWidth) * 2 - 1));
  const sheenX = Math.min(1, Math.max(0, pointerX / stageWidth));

  return {
    active: true,
    tiltX: REST_TILT_X + flex * 6.8,
    skewX: -nx * flex * 0.75,
    flex,
    sheenX,
  };
}

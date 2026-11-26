import { describe, expect, test } from "bun:test";
import {
  applyScrollDelta,
  clampScrollY,
  CLEAR_DURATION,
  computeShredDistance,
  computeUpperHover,
  createShredderState,
  HOVER_CLAMP_START,
  HOVER_SHRED_LIMIT,
  MAX_SHRED_DISTANCE_PX,
  MIN_SHRED_DISTANCE_PX,
  REARM_UP_SCROLL_PX,
  REST_TILT_X,
  RETURN_DURATION,
  stepShredder,
} from "./shredder-state";

function runFrames(state: ReturnType<typeof createShredderState>, seconds: number, isVisible = true) {
  const dt = 1 / 60;
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    stepShredder(state, dt, isVisible);
  }
}

describe("shredder-state", () => {
  test("shreds monotonically on downward scroll and never un-shreds on upward scroll", () => {
    const state = createShredderState();

    applyScrollDelta(state, {
      deltaY: 160,
      scrollY: 160,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    expect(state.targetShred).toBeCloseTo(0.4, 5);
    runFrames(state, 0.5);
    expect(state.displayShred).toBeCloseTo(0.4, 2);

    applyScrollDelta(state, {
      deltaY: -160,
      scrollY: 0,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    runFrames(state, 0.3);
    expect(state.targetShred).toBeCloseTo(0.4, 5);
    expect(state.displayShred).toBeCloseTo(0.4, 2);
    expect(state.phase).toBe("ready");

    applyScrollDelta(state, {
      deltaY: 120,
      scrollY: 120,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    expect(state.targetShred).toBeCloseTo(0.7, 5);
  });

  test("returns completely after reaching 100% shredded and re-arms on scroll up", () => {
    const state = createShredderState();

    applyScrollDelta(state, {
      deltaY: 420,
      scrollY: 420,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    expect(state.targetShred).toBe(1);

    runFrames(state, 0.5);
    expect(state.phase).toBe("clearing");
    expect(state.displayShred).toBe(1);

    runFrames(state, CLEAR_DURATION);
    expect(state.phase).toBe("returning");
    expect(state.displayShred).toBe(0);

    runFrames(state, RETURN_DURATION + 0.05);
    expect(state.phase).toBe("cooldown");
    expect(state.targetShred).toBe(0);
    expect(state.displayShred).toBe(0);
    expect(state.returnProgress).toBe(1);

    applyScrollDelta(state, {
      deltaY: 200,
      scrollY: 620,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    expect(state.targetShred).toBe(0);

    applyScrollDelta(state, {
      deltaY: -REARM_UP_SCROLL_PX,
      scrollY: 596,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    expect(state.phase).toBe("ready");

    applyScrollDelta(state, {
      deltaY: 100,
      scrollY: 696,
      shredDistance: 400,
      inActiveZone: true,
      wasInActiveZone: true,
    });
    expect(state.targetShred).toBeCloseTo(0.25, 5);
  });

  test("ignores downward scroll when scene is offscreen and snaps fresh when completed offscreen", () => {
    const state = createShredderState();

    applyScrollDelta(state, {
      deltaY: 300,
      scrollY: 1800,
      shredDistance: 400,
      inActiveZone: false,
      wasInActiveZone: false,
    });
    expect(state.targetShred).toBe(0);

    applyScrollDelta(state, {
      deltaY: 900,
      scrollY: 900,
      shredDistance: 400,
      inActiveZone: false,
      wasInActiveZone: true,
    });
    expect(state.targetShred).toBe(1);
    stepShredder(state, 1 / 60, false);
    expect(state.phase).toBe("cooldown");
    expect(state.displayShred).toBe(0);
  });

  test("allows hover only on the free upper region, never on the bottom clamped zone", () => {
    const topHover = computeUpperHover({
      pointerX: 480,
      pointerY: 30,
      stageWidth: 600,
      stageHeight: 330,
      shredProgress: 0,
      phase: "ready",
      feedVelocity: 0,
    });
    expect(topHover.active).toBe(true);
    expect(topHover.tiltX).toBeGreaterThan(REST_TILT_X);
    expect(topHover.flex).toBeGreaterThan(0.8);

    const bottomHover = computeUpperHover({
      pointerX: 300,
      pointerY: 330 * HOVER_CLAMP_START + 5,
      stageWidth: 600,
      stageHeight: 330,
      shredProgress: 0,
      phase: "ready",
      feedVelocity: 0,
    });
    expect(bottomHover.active).toBe(false);
    expect(bottomHover.tiltX).toBe(REST_TILT_X);
    expect(bottomHover.skewX).toBe(0);

    const aboveShortened = computeUpperHover({
      pointerX: 300,
      pointerY: 80,
      stageWidth: 600,
      stageHeight: 330,
      shredProgress: 0.4,
      phase: "ready",
      feedVelocity: 0,
    });
    expect(aboveShortened.active).toBe(false);

    const partialTopHover = computeUpperHover({
      pointerX: 300,
      pointerY: 330 * 0.4 + 12,
      stageWidth: 600,
      stageHeight: 330,
      shredProgress: 0.4,
      phase: "ready",
      feedVelocity: 0,
    });
    expect(partialTopHover.active).toBe(true);
    expect(partialTopHover.flex).toBeLessThan(topHover.flex);

    const deepStub = computeUpperHover({
      pointerX: 300,
      pointerY: 330 * HOVER_SHRED_LIMIT + 5,
      stageWidth: 600,
      stageHeight: 330,
      shredProgress: HOVER_SHRED_LIMIT,
      phase: "ready",
      feedVelocity: 0,
    });
    expect(deepStub.active).toBe(false);
  });

  test("scales shred distance proportionally on mobile heights and clamps overscroll bounce", () => {
    expect(computeShredDistance(150)).toBeCloseTo(177, 5);
    expect(computeShredDistance(80)).toBe(MIN_SHRED_DISTANCE_PX);
    expect(computeShredDistance(326)).toBeCloseTo(384.68, 2);
    expect(computeShredDistance(500)).toBe(MAX_SHRED_DISTANCE_PX);

    expect(clampScrollY(-45, 2000)).toBe(0);
    expect(clampScrollY(0, 2000)).toBe(0);
    expect(clampScrollY(2060, 2000)).toBe(2000);
    expect(clampScrollY(50, -10)).toBe(0);
  });
});

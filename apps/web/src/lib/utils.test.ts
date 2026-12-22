import { afterEach, describe, expect, test } from "bun:test";
import { randomId } from "./utils";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const originalRandomUUID = Object.getOwnPropertyDescriptor(crypto, "randomUUID");

afterEach(() => {
  if (originalRandomUUID) Object.defineProperty(crypto, "randomUUID", originalRandomUUID);
});

describe("randomId", () => {
  test("returns a UUIDv4 with native crypto.randomUUID", () => {
    expect(randomId()).toMatch(UUID_V4);
  });

  test("falls back to crypto.getRandomValues when crypto.randomUUID is unavailable", () => {
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true, writable: true });
    const first = randomId();
    const second = randomId();
    expect(first).toMatch(UUID_V4);
    expect(second).toMatch(UUID_V4);
    expect(first).not.toBe(second);
  });
});

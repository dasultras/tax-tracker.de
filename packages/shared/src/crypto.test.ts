import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { open, seal } from "./crypto";

const key = randomBytes(32);
const aad = "profiles:user-1";
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

test("round-trips strings and bytes with the v1 wire format", () => {
  const sealed = seal("Größe 💶", key, aad);

  expect(sealed[0]).toBe(0x01);
  expect(sealed.length).toBe(1 + 12 + 16 + Buffer.byteLength("Größe 💶"));
  expect(text(open(sealed, key, aad))).toBe("Größe 💶");
  expect(open(seal(Uint8Array.of(0, 1, 255), key, aad), key, aad)).toEqual(Buffer.of(0, 1, 255));
});

test("uses a fresh IV per seal", () => {
  expect(seal("same", key, aad)).not.toEqual(seal("same", key, aad));
});

test.each([
  ["ciphertext", 1 + 12 + 16],
  ["tag", 1 + 12],
  ["iv", 1],
])("detects tampering with the %s", (_, offset) => {
  const sealed = seal("secret", key, aad);
  sealed[offset]! ^= 0x01;
  expect(() => open(sealed, key, aad)).toThrow();
});

test("rejects the wrong key, the wrong AAD and unknown versions", () => {
  const sealed = seal("secret", key, aad);

  expect(() => open(sealed, randomBytes(32), aad)).toThrow();
  expect(() => open(sealed, key, "profiles:user-2")).toThrow();
  expect(() => open(Uint8Array.of(0x02, ...sealed.subarray(1)), key, aad)).toThrow("Unsupported");
  expect(() => open(sealed.subarray(0, 28), key, aad)).toThrow("Unsupported");
});

test("rejects invalid keys and empty AAD", () => {
  expect(() => seal("secret", randomBytes(16), aad)).toThrow("32 bytes");
  expect(() => seal("secret", key, "")).toThrow("AAD");
  expect(() => open(seal("secret", key, aad), key, "")).toThrow("AAD");
});

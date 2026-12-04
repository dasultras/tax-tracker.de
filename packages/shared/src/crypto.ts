import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 0x01;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + IV_BYTES + TAG_BYTES;

function assertKeyAndAad(key: Uint8Array, aad: string): void {
  if (key.length !== 32) throw new Error("Key must be 32 bytes");
  if (!aad) throw new Error("AAD must not be empty");
}

export function seal(plaintext: Uint8Array | string, key: Uint8Array, aad: string): Uint8Array {
  assertKeyAndAad(key, aad);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([Buffer.of(VERSION), iv, cipher.getAuthTag(), ciphertext]);
}

export function open(sealed: Uint8Array, key: Uint8Array, aad: string): Uint8Array {
  assertKeyAndAad(key, aad);
  if (sealed.length < HEADER_BYTES || sealed[0] !== VERSION) throw new Error("Unsupported sealed payload");

  const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(1, 1 + IV_BYTES)).setAAD(Buffer.from(aad));
  decipher.setAuthTag(sealed.subarray(1 + IV_BYTES, HEADER_BYTES));
  const plaintext = decipher.update(sealed.subarray(HEADER_BYTES));
  // INVARIANT: GCM emits no bytes in final(), so callers can wipe the only plaintext copy.
  try {
    decipher.final();
  } catch (error) {
    plaintext.fill(0);
    throw error;
  }
  return plaintext;
}

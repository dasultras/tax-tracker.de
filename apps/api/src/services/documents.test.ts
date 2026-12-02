import { afterAll, describe, expect, test } from "bun:test";
import { parseEnv } from "@tax-tracker/shared/env";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv as parseDotenv } from "node:util";
import { documentStorage } from "./documents";

const root = await mkdtemp(join(tmpdir(), "tax-tracker-documents-"));
afterAll(() => rm(root, { recursive: true, force: true }));

const devS3 = parseDotenv(readFileSync(new URL("../../../../dev/s3.env", import.meta.url), "utf8"));
const backends = [
  ["filesystem", { DOCUMENTS_PATH: root }],
  ["s3", { DOCUMENT_STORAGE: "s3", ...devS3 }],
] as const;
const missingKey = () => `user-1/${crypto.randomUUID()}.enc`;

describe.each(backends)("%s document storage", (name, config) => {
  const storage = documentStorage(parseEnv(config));
  const run = test.skipIf(name === "s3" && !process.env.TEST_S3);

  run("writes, reads and deletes nested keys", async () => {
    const key = missingKey();
    const bytes = new Uint8Array([1, 2, 3]);

    expect(await storage.write(key, bytes)).toBe(bytes.length);
    expect(await storage.file(key).bytes()).toEqual(bytes);
    await storage.delete(key);
    await expect(storage.file(key).bytes()).rejects.toThrow();
  });

  run("ignores deleting a missing key", async () => {
    await storage.delete(missingKey());
  });

  run("rejects reading a missing key", async () => {
    await expect(storage.file(missingKey()).bytes()).rejects.toThrow();
  });
});

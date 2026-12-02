import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { filesystemStorage } from "./documents";

const root = await mkdtemp(join(tmpdir(), "tax-tracker-documents-"));
afterAll(() => rm(root, { recursive: true, force: true }));

test("filesystem storage writes, reads and deletes nested keys", async () => {
  const storage = filesystemStorage(root);
  const bytes = new Uint8Array([1, 2, 3]);

  expect(await storage.write("user-1/doc.enc", bytes)).toBe(bytes.length);
  expect(await storage.file("user-1/doc.enc").bytes()).toEqual(bytes);
  await storage.delete("user-1/doc.enc");
  expect(await Bun.file(join(root, "user-1/doc.enc")).exists()).toBe(false);
});

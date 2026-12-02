import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { collectMedia, formatComment, isCurrentPrHead, pushMedia, updateComment } from "./pr-media";

const testDirs: string[] = [];
afterEach(() => {
  for (const directory of testDirs.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function testDirectory() {
  const directory = mkdtempSync(resolve(".pr-media-test-"));
  testDirs.push(directory);
  return directory;
}

test("collects only regular media files and sanitizes their published names", () => {
  const directory = testDirectory();
  const screenshot = join(directory, "Belege #1.PNG");
  writeFileSync(screenshot, "screenshot");
  writeFileSync(join(directory, "trace.zip"), "trace");
  mkdirSync(join(directory, "nested.png"));
  symlinkSync(screenshot, join(directory, "link.png"));

  expect(collectMedia(directory)).toEqual([{ filename: "belege-1.png", source: screenshot }]);
  expect(collectMedia(join(directory, "missing"))).toEqual([]);

  writeFileSync(join(directory, "Belege 1.png"), "other screenshot");
  expect(() => collectMedia(directory)).toThrow("Duplicate media filename: belege-1.png");
});

test("formats the sticky comment using encoded private-repo image URLs", () => {
  expect(formatComment("owner/private-repo", 42, ["Beleg #1.png", "ablauf.gif"])).toBe(
    [
      "<!-- pr-media-comment -->",
      "## Nachweis",
      "![Beleg #1.png](https://github.com/owner/private-repo/blob/pr-media/pr-42/Beleg%20%231.png?raw=true)",
      "![ablauf.gif](https://github.com/owner/private-repo/blob/pr-media/pr-42/ablauf.gif?raw=true)",
    ].join("\n\n"),
  );
});

test("creates an orphan media branch and replaces only the current PR folder", () => {
  const repo = testDirectory();
  function git(...args: string[]) {
    const result = Bun.spawnSync(["git", ...args], { cwd: repo });
    if (!result.success) throw new Error(result.stderr.toString());
    return result.stdout.toString().trim();
  }
  git("init", "--bare", "--initial-branch=main");
  const content = new TextEncoder().encode("screenshot");

  pushMedia(repo, 42, [{ filename: "old.png", source: content }]);
  expect(git("rev-list", "--parents", "pr-media")).toMatch(/^[a-f0-9]+$/);
  expect(git("ls-tree", "-r", "--name-only", "pr-media")).toBe("pr-42/old.png");

  pushMedia(repo, 43, [{ filename: "other.png", source: content }]);
  const replacement = [{ filename: "new.png", source: content }];
  pushMedia(repo, 42, replacement);
  pushMedia(repo, 42, replacement);
  expect(git("rev-list", "--count", "pr-media")).toBe("3");
  expect(git("ls-tree", "-r", "--name-only", "pr-media")).toBe("pr-42/new.png\npr-43/other.png");
  expect(git("show", "pr-media:pr-42/new.png")).toBe("screenshot");
  pushMedia(repo, 42, []);
  expect(git("ls-tree", "-r", "--name-only", "pr-media")).toBe("pr-43/other.png");
});

test("creates a bot comment and updates that same comment on the next run", async () => {
  const endpoint = "https://api.github.com/repos/owner/private-repo/issues";
  const userComment = { id: 5, body: "<!-- pr-media-comment -->", user: { login: "reviewer" } };
  const botComment = { id: 6, body: "<!-- pr-media-comment -->", user: { login: "github-actions[bot]" } };
  const github = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json([userComment]))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, () => userComment)))
    .mockResolvedValueOnce(Response.json([botComment]))
    .mockResolvedValueOnce(Response.json({}));

  try {
    await updateComment("owner/private-repo", 42, "fixture-token", ["first.png"]);
    await updateComment("owner/private-repo", 42, "fixture-token", ["second.png"]);
    expect(github.mock.calls[3]?.[0]).toBe(`${endpoint}/42/comments?per_page=100&page=2`);
    const mutations = github.mock.calls
      .filter(([, init]) => init?.method)
      .map(([url, init]) => ({ url, method: init?.method, body: init?.body }));
    expect(mutations).toEqual([
      {
        url: `${endpoint}/42/comments`,
        method: "POST",
        body: JSON.stringify({ body: formatComment("owner/private-repo", 42, ["first.png"]) }),
      },
      {
        url: `${endpoint}/comments/6`,
        method: "PATCH",
        body: JSON.stringify({ body: formatComment("owner/private-repo", 42, ["second.png"]) }),
      },
    ]);
  } finally {
    github.mockRestore();
  }
});

test("checks whether the tested commit is still the current PR head", async () => {
  const currentSha = "a".repeat(40);
  const staleSha = "b".repeat(40);
  const github = spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ head: { sha: currentSha } }))
    .mockResolvedValueOnce(Response.json({ head: { sha: currentSha } }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));

  try {
    expect(await isCurrentPrHead("owner/private-repo", 42, currentSha, "fixture-token")).toBe(true);
    expect(await isCurrentPrHead("owner/private-repo", 42, staleSha, "fixture-token")).toBe(false);
    await expect(isCurrentPrHead("owner/private-repo", 42, currentSha, "fixture-token")).rejects.toThrow("HTTP 503");
    expect(github.mock.calls[0]?.[0]).toBe("https://api.github.com/repos/owner/private-repo/pulls/42");
  } finally {
    github.mockRestore();
  }
});

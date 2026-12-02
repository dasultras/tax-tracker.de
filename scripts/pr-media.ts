import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { prMediaOutputDir } from "../e2e/pr-media";

const mediaBranch = "pr-media";
const ref = `refs/heads/${mediaBranch}`;
const botLogin = "github-actions[bot]";
const marker = "<!-- pr-media-comment -->";
type Media = { filename: string; source: string | Uint8Array };

export function collectMedia(directory: string): Media[] {
  if (!existsSync(directory)) return [];
  const media: Media[] = [];
  const ffmpeg = Bun.which("ffmpeg");
  const entries = readdirSync(directory, { withFileTypes: true });
  for (const entry of entries.toSorted((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) continue;
    const extension = extname(entry.name);
    const kind = extension.toLowerCase();
    if (kind !== ".png" && kind !== ".webm") continue;

    const stem = basename(entry.name, extension)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (!stem) throw new Error(`Invalid media filename: ${entry.name}`);
    const input = join(directory, entry.name);
    const filename = stem + (kind === ".png" ? ".png" : ".gif");
    if (media.some((item) => item.filename === filename)) throw new Error(`Duplicate media filename: ${filename}`);

    if (kind === ".png") {
      media.push({ filename, source: input });
      continue;
    }
    if (!ffmpeg) {
      console.warn(`Skipping ${entry.name}: ffmpeg is unavailable`);
      continue;
    }

    const conversion = Bun.spawnSync([
      ffmpeg,
      "-v",
      "error",
      "-i",
      input,
      "-filter_complex",
      "fps=6,scale='min(960,iw)':-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse",
      "-f",
      "gif",
      "pipe:1",
    ]);
    if (!conversion.success) {
      console.warn(`Skipping ${entry.name}: ffmpeg conversion failed`);
      continue;
    }
    media.push({ filename, source: conversion.stdout });
  }
  return media;
}

export function formatComment(repo: string, prNumber: number, filenames: string[]): string {
  const images = filenames.map(
    (filename) =>
      `![${filename}](https://github.com/${repo}/blob/${mediaBranch}/pr-${prNumber}/${encodeURIComponent(filename)}?raw=true)`,
  );
  return [marker, "## Nachweis", ...(images.length ? images : ["Keine E2E-Aufnahmen in diesem Lauf."])].join("\n\n");
}

export function pushMedia(
  remote: string,
  prNumber: number,
  media: Media[],
  gitEnv: Record<string, string | undefined> = process.env,
) {
  const staging = mkdtempSync(".pr-media-");
  try {
    function git(args: string[], allowedExitCodes = [0]) {
      const result = Bun.spawnSync(["git", ...args], { cwd: staging, env: gitEnv });
      if (!allowedExitCodes.includes(result.exitCode)) {
        throw new Error(`git ${args[0]} failed: ${result.stderr.toString().trim()}`);
      }
      return result;
    }

    git(["init", `--initial-branch=${mediaBranch}`]);
    git(["remote", "add", "origin", remote]);
    git(["config", "user.name", botLogin]);
    git(["config", "user.email", `41898282+${botLogin}@users.noreply.github.com`]);

    const folder = `pr-${prNumber}`;
    const destination = join(staging, folder);
    for (let attempt = 0; attempt < 5; attempt++) {
      const branch = git(["ls-remote", "--exit-code", "origin", ref], [0, 2]);
      if (branch.success) {
        git(["fetch", "--depth=1", "origin", ref]);
        git(["switch", "--detach", "FETCH_HEAD"]);
      } else if (attempt > 0) {
        throw new Error("Remote media branch disappeared after a failed push");
      }

      git(["rm", "-r", "--ignore-unmatch", "--", folder]);
      if (media.length) {
        mkdirSync(destination, { recursive: true });
        for (const { filename, source } of media) {
          const output = join(destination, filename);
          if (typeof source === "string") copyFileSync(source, output);
          else writeFileSync(output, source);
        }
        git(["add", "--", folder]);
      }
      if (!git(["status", "--porcelain", "--", folder]).stdout.length) return;

      git(["commit", "-m", `chore: update PR #${prNumber} media`]);
      const push = git(["push", "--porcelain", "origin", `HEAD:${ref}`], [0, 1]);
      if (push.success) return;

      const latest = git(["ls-remote", "--exit-code", "origin", ref], [0, 2]);
      if (latest.stdout.equals(branch.stdout) || attempt === 4) {
        throw new Error(`Could not push PR media: ${push.stdout.toString()}${push.stderr.toString()}`);
      }
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

function githubHeaders(token: string) {
  return {
    accept: "application/vnd.github+json",
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
}

export async function isCurrentPrHead(
  repo: string,
  prNumber: number,
  expectedHeadSha: string,
  token: string,
): Promise<boolean> {
  const response = await fetch(`https://api.github.com/repos/${repo}/pulls/${prNumber}`, {
    headers: githubHeaders(token),
  });
  if (!response.ok) throw new Error(`Could not read PR head: HTTP ${response.status}`);
  const pull: unknown = await response.json();
  if (
    !pull ||
    typeof pull !== "object" ||
    !("head" in pull) ||
    !pull.head ||
    typeof pull.head !== "object" ||
    !("sha" in pull.head) ||
    typeof pull.head.sha !== "string"
  ) {
    throw new Error("Invalid PR response");
  }
  return pull.head.sha === expectedHeadSha;
}

export async function updateComment(repo: string, prNumber: number, token: string, filenames: string[]) {
  const endpoint = `https://api.github.com/repos/${repo}/issues`;
  const commentsUrl = `${endpoint}/${prNumber}/comments`;
  const headers = githubHeaders(token);

  async function findComment(page: number): Promise<number | undefined> {
    const response = await fetch(`${commentsUrl}?per_page=100&page=${page}`, { headers });
    if (!response.ok) throw new Error(`Could not list PR comments: HTTP ${response.status}`);
    const comments: unknown = await response.json();
    if (!Array.isArray(comments)) throw new Error("Invalid PR comments response");
    for (const comment of comments as unknown[]) {
      if (
        comment &&
        typeof comment === "object" &&
        "user" in comment &&
        comment.user &&
        typeof comment.user === "object" &&
        "login" in comment.user &&
        comment.user.login === botLogin &&
        "body" in comment &&
        typeof comment.body === "string" &&
        comment.body.startsWith(marker) &&
        "id" in comment &&
        typeof comment.id === "number" &&
        Number.isSafeInteger(comment.id) &&
        comment.id > 0
      ) {
        return comment.id;
      }
    }
    return comments.length === 100 ? findComment(page + 1) : undefined;
  }

  const commentId = await findComment(1);
  if (!commentId && !filenames.length) return;
  const response = await fetch(commentId ? `${endpoint}/comments/${commentId}` : commentsUrl, {
    method: commentId ? "PATCH" : "POST",
    headers,
    body: JSON.stringify({ body: formatComment(repo, prNumber, filenames) }),
  });
  if (!response.ok) throw new Error(`Could not publish PR comment: HTTP ${response.status}`);
}

if (import.meta.main) {
  const { GITHUB_REPOSITORY: repo, PR_NUMBER, PR_HEAD_SHA: headSha, GITHUB_TOKEN: token } = process.env;
  const prNumber = Number(PR_NUMBER);
  if (
    !repo ||
    !/^[a-z\d_.-]+\/[a-z\d_.-]+$/i.test(repo) ||
    !Number.isSafeInteger(prNumber) ||
    prNumber < 1 ||
    !headSha ||
    !/^[a-f0-9]{40}$/i.test(headSha) ||
    !token
  ) {
    throw new Error("GITHUB_REPOSITORY, PR_NUMBER, PR_HEAD_SHA, and GITHUB_TOKEN are required");
  }

  if (!(await isCurrentPrHead(repo, prNumber, headSha, token))) {
    console.log(`Skipping PR #${prNumber} media publish: ${headSha} is no longer the current PR head`);
    process.exit(0);
  }

  const media = collectMedia(prMediaOutputDir);
  pushMedia(`https://github.com/${repo}.git`, prNumber, media, {
    ...process.env,
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
  });
  await updateComment(
    repo,
    prNumber,
    token,
    media.map(({ filename }) => filename),
  );
}
